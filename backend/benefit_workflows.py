"""Reward issuance ledger and partial returns, all mutations in one transaction."""

import json
from datetime import datetime, timezone
from fastapi import APIRouter, Header, HTTPException
from campus_operations import query, one, text, timestamp, camelize
import inventory
from daily_tools import integer


def notify(connection, user, key, title, message, resource):
    query(
        connection,
        "select notify_user(%s,%s,'reward',%s,%s,'reward',%s)",
        (user, key, title, message, resource),
    )


def lock_batch(connection, batch_id):
    batch = one(
        connection,
        "select student_id from reward_redemption_batches where id=%s",
        (batch_id,),
        "REWARD_BATCH_NOT_FOUND",
    )
    one(
        connection,
        "select id from users where id=%s for update",
        (batch["student_id"],),
    )
    return one(
        connection,
        "select * from reward_redemption_batches where id=%s for update",
        (batch_id,),
    )


def request_award(
    connection, program_id, user_id, actor_id, reference, note, source="manual_award"
):
    # Program lock serializes quotas and bulk retries as well as manual requests.
    program = one(
        connection,
        "select * from reward_programs where id=%s for update",
        (program_id,),
        "PROGRAM_NOT_FOUND",
    )
    if actor_id == user_id:
        raise HTTPException(403, "SELF_AWARD_FORBIDDEN")
    old = query(
        connection,
        "select * from reward_award_requests where program_id=%s and user_id=%s and source_reference=%s",
        (program_id, user_id, reference),
    )
    if old:
        if old[0]["source_kind"] != source:
            raise HTTPException(409, "CLIENT_REQUEST_CONFLICT")
        return old[0]
    one(
        connection,
        "select id from users where id=%s and status='active' and role<>'admin'",
        (user_id,),
        "INVALID_REWARD_RECIPIENT",
    )
    if (
        program["status"] != "active"
        or not program["starts_at"] <= datetime.now(timezone.utc) < program["ends_at"]
    ):
        raise HTTPException(409, "PROGRAM_OUTSIDE_WINDOW")
    return one(
        connection,
        "insert into reward_award_requests(program_id,user_id,source_kind,source_reference,note,requested_by) values(%s,%s,%s,%s,%s,%s) returning *",
        (program_id, user_id, source, reference, note, actor_id),
    )


def approve_award(connection, request_id, actor_id, note):
    initial = one(
        connection,
        "select program_id from reward_award_requests where id=%s",
        (request_id,),
    )
    program = one(
        connection,
        "select * from reward_programs where id=%s for update",
        (initial["program_id"],),
    )
    row = one(
        connection,
        "select * from reward_award_requests where id=%s for update",
        (request_id,),
    )
    if row["user_id"] == actor_id or (
        program["requires_second_approval"] and row["requested_by"] == actor_id
    ):
        raise HTTPException(403, "INDEPENDENT_APPROVAL_REQUIRED")
    if row["status"] == "approved":
        return row
    if row["status"] != "pending":
        raise HTTPException(409, "INVALID_AWARD_STATUS")
    now = datetime.now(timezone.utc)
    if (
        program["status"] != "active"
        or not program["starts_at"] <= now < program["ends_at"]
    ):
        raise HTTPException(409, "PROGRAM_OUTSIDE_WINDOW")
    counts = one(
        connection,
        "select count(*) as total,count(*) filter(where user_id=%s) as personal from reward_award_requests where program_id=%s and status='approved'",
        (row["user_id"], program["id"]),
    )
    if (
        counts["total"] >= program["max_grants"]
        or counts["personal"] >= program["max_per_user"]
    ):
        raise HTTPException(409, "AWARD_QUOTA_EXCEEDED")
    if row["source_kind"] == "badge_award":
        # Award validity is checked again at approval, never inferred from a client flag.
        one(
            connection,
            "select a.id from recognition_awards a join recognition_benefits b on b.id=split_part(%s,':',2) where a.id=split_part(%s,':',1) and a.user_id=%s and a.status='issued' and (a.expires_at is null or a.expires_at>now()) and b.definition_id=a.definition_id and b.program_id=%s for share of a,b",
            (
                row["source_reference"],
                row["source_reference"],
                row["user_id"],
                program["id"],
            ),
            "BADGE_BENEFIT_INELIGIBLE",
        )
    deadline = program["ends_at"]
    if row["source_kind"] == "badge_award":
        deadline = min(
            deadline,
            one(
                connection,
                "select expires_at from recognition_awards where id=split_part(%s,':',1)",
                (row["source_reference"],),
            )["expires_at"],
        )
    ttl = max(1, min(43200, int((deadline - now).total_seconds() / 60)))
    batch = one(
        connection,
        "select reserve_campus_reward(%s,%s::jsonb,%s,%s,%s,%s,%s,%s,%s) as result",
        (
            row["user_id"],
            json.dumps(
                [{"rewardId": program["reward_id"], "quantity": program["quantity"]}]
            ),
            ttl,
            row["source_kind"],
            row["id"],
            program["id"],
            actor_id,
            program["pickup_bin_id"],
            note,
        ),
    )["result"]
    row = one(
        connection,
        "update reward_award_requests set status='approved',reviewed_by=%s,review_note=%s,reviewed_at=now(),batch_id=%s where id=%s returning *",
        (actor_id, note, batch["id"], request_id),
    )
    notify(
        connection,
        row["user_id"],
        "award:" + row["id"],
        "Bạn được cấp phần thưởng",
        program["title"],
        batch["id"],
    )
    return row


def revoke_batch(connection, batch_id, actor_id, reason):
    batch = lock_batch(connection, batch_id)
    if batch["status"] in ("pending", "suspended"):
        query(
            connection,
            "update reward_redemption_batches set status='revoked',revoked_by=%s,revoke_reason=%s,updated_at=now() where id=%s",
            (actor_id, reason, batch_id),
        )
        notify(
            connection,
            batch["student_id"],
            "revoke:" + batch_id,
            "Quyền nhận quà đã thu hồi",
            reason,
            batch_id,
        )
        return "revoked"
    if batch["status"] in ("fulfilled", "partially_returned"):
        query(
            connection,
            "insert into benefit_reconciliations(batch_id,user_id,reason,created_by) values(%s,%s,%s,%s) on conflict(batch_id) do nothing",
            (batch_id, batch["student_id"], reason, actor_id),
        )
        return "reconciliation_required"
    return batch["status"]


def overview(connection, user_id=None):
    restriction = " where b.student_id=%s" if user_id else ""
    args = (user_id,) if user_id else ()
    batches = query(
        connection,
        "select b.*,u.name as user_name,station.name as pickup_bin_name from reward_redemption_batches b join users u on u.id=b.student_id left join bins station on station.id=b.pickup_bin_id"
        + restriction
        + " order by b.created_at desc limit 500",
        args,
    )
    ids = [b["id"] for b in batches]
    items = query(
        connection,
        "select * from reward_redemption_items where batch_id=any(%s) order by reward_title",
        (ids,),
    )
    for batch in batches:
        batch["items"] = [i for i in items if i["batch_id"] == batch["id"]]
    returns = query(
        connection,
        "select r.* from reward_returns r join reward_redemption_batches b on b.id=r.batch_id"
        + restriction
        + " order by r.created_at desc limit 500",
        args,
    )
    lines = query(
        connection,
        "select l.*,i.reward_title,i.points_each from reward_return_lines l join reward_redemption_items i on i.id=l.item_id where l.return_id=any(%s)",
        ([r["id"] for r in returns],),
    )
    for row in returns:
        row["lines"] = [i for i in lines if i["return_id"] == row["id"]]
    return camelize({"grants": batches, "returns": returns})


def build_router(require_admin, current_user, require_operator, connect, getdb):
    router = APIRouter()

    @router.get("/api/admin/benefits")
    def all_data(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as conn:
            data = overview(conn)
            data.update(
                camelize(
                    {
                        "programs": query(
                            conn,
                            "select * from reward_programs order by created_at desc",
                        ),
                        "requests": query(
                            conn,
                            "select * from reward_award_requests order by created_at desc limit 500",
                        ),
                        "inventory": query(
                            conn,
                            "select id,title,fulfillment_kind,stock,reserved_reward_quantity(id) as reserved,stock-reserved_reward_quantity(id) as available from rewards order by title",
                        ),
                    }
                )
            )
        return {"data": data}

    @router.get("/api/mobile/benefits")
    def mine(authorization: str | None = Header(default=None)):
        user = current_user(authorization)
        with connect(getdb()) as conn:
            return {"data": overview(conn, user["id"])}

    @router.post("/api/admin/benefits/inventory/{reward_id}/kind")
    def reward_kind(
        reward_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        require_admin(authorization)
        kind = text(payload, "kind", True)
        reason = text(payload, "reason", True)
        if kind not in ("physical", "voucher", "service"):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(getdb()) as conn:
            query(conn, "select set_config('ecoloop.reason',%s,true)", (reason,))
            row = one(
                conn,
                "update rewards set fulfillment_kind=%s where id=%s returning id,fulfillment_kind",
                (kind, reward_id),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/benefits/programs")
    def program(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        start, end = timestamp(payload, "startsAt"), timestamp(payload, "endsAt")
        if end <= start:
            raise HTTPException(400, "INVALID_OPERATION_TIME")
        independent = payload.get("requiresSecondApproval", True)
        if not isinstance(independent, bool):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(getdb()) as conn:
            one(
                conn,
                "select id from rewards where id=%s",
                (text(payload, "rewardId", True),),
                "REWARD_NOT_FOUND",
            )
            one(
                conn,
                "select id from bins where id=%s",
                (text(payload, "pickupBinId", True),),
                "BIN_NOT_FOUND",
            )
            row = one(
                conn,
                "insert into reward_programs(title,reward_id,quantity,pickup_bin_id,starts_at,ends_at,max_per_user,max_grants,requires_second_approval,created_by) values(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) returning *",
                (
                    text(payload, "title", True),
                    text(payload, "rewardId"),
                    integer(payload.get("quantity", 1), 1, 1000),
                    text(payload, "pickupBinId"),
                    start,
                    end,
                    integer(payload.get("maxPerUser", 1), 1, 1000),
                    integer(payload.get("maxGrants"), 1, 1000000),
                    independent,
                    actor["id"],
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/benefits/programs/{program_id}/status")
    def program_status(
        program_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        status = text(payload, "status", True)
        reason = text(payload, "reason", True)
        if status not in ("active", "paused", "recalled", "closed"):
            raise HTTPException(400, "INVALID_AWARD_STATUS")
        with connect(getdb()) as conn:
            row = one(
                conn,
                "select * from reward_programs where id=%s for update",
                (program_id,),
            )
            if row["status"] in ("recalled", "closed"):
                raise HTTPException(409, "PROGRAM_CLOSED")
            row = one(
                conn,
                "update reward_programs set status=%s where id=%s returning *",
                (status, program_id),
            )
            if status == "recalled":
                for batch in query(
                    conn,
                    "select id from reward_redemption_batches where program_id=%s order by student_id,id",
                    (program_id,),
                ):
                    revoke_batch(conn, batch["id"], actor["id"], reason)
                query(
                    conn,
                    "update reward_award_requests set status='rejected',reviewed_by=%s,review_note=%s,reviewed_at=now() where program_id=%s and status='pending'",
                    (actor["id"], reason, program_id),
                )
        return {"data": camelize(row)}

    @router.post("/api/admin/benefits/requests")
    def request(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            row = request_award(
                conn,
                text(payload, "programId", True),
                text(payload, "userId", True),
                actor["id"],
                text(payload, "reference", True),
                text(payload, "reason", True),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/benefits/requests/{request_id}/{action}")
    def review(
        request_id: str,
        action: str,
        payload: dict,
        authorization: str | None = Header(default=None),
    ):
        actor = require_admin(authorization)
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            if action == "approve":
                row = approve_award(conn, request_id, actor["id"], note)
            elif action == "reject":
                row = one(
                    conn,
                    "update reward_award_requests set status='rejected',reviewed_by=%s,review_note=%s,reviewed_at=now() where id=%s and status='pending' returning *",
                    (actor["id"], note, request_id),
                    "INVALID_AWARD_STATUS",
                )
            else:
                raise HTTPException(404, "OPERATION_NOT_FOUND")
        return {"data": camelize(row)}

    @router.post("/api/admin/benefits/grants/{batch_id}/revoke")
    def revoke(
        batch_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            status = revoke_batch(
                conn, batch_id, actor["id"], text(payload, "reason", True)
            )
        return {"data": {"id": batch_id, "status": status}}

    @router.post("/api/mobile/benefits/grants/{batch_id}/returns")
    @router.post("/api/admin/benefits/grants/{batch_id}/returns")
    def return_request(
        batch_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = current_user(authorization)
        reason = text(payload, "reason", True)
        lines = payload.get("lines")
        if not isinstance(lines, list) or not 1 <= len(lines) <= 100:
            raise HTTPException(400, "RETURN_LINES_REQUIRED")
        with connect(getdb()) as conn:
            batch = lock_batch(conn, batch_id)
            if actor["role"] != "admin" and actor["id"] != batch["student_id"]:
                raise HTTPException(403, "OPERATION_FORBIDDEN")
            if batch["status"] not in ("fulfilled", "partially_returned"):
                raise HTTPException(409, "INVALID_RETURN_STATUS")
            row = one(
                conn,
                "insert into reward_returns(batch_id,requested_by,reason) values(%s,%s,%s) returning *",
                (batch_id, actor["id"], reason),
            )
            seen = set()
            for line in lines:
                item_id = text(line, "itemId", True)
                qty = integer(line.get("quantity"), 1, 1000000)
                if item_id in seen:
                    raise HTTPException(400, "DUPLICATE_RETURN_ITEM")
                seen.add(item_id)
                item = one(
                    conn,
                    "select * from reward_redemption_items where id=%s and batch_id=%s",
                    (item_id, batch_id),
                    "RETURN_ITEM_NOT_FOUND",
                )
                used = one(
                    conn,
                    "select coalesce(sum(case when r.status='approved' then l.received_quantity else l.quantity end),0) as n from reward_return_lines l join reward_returns r on r.id=l.return_id where l.item_id=%s and r.status<>'rejected'",
                    (item_id,),
                )["n"]
                if used + qty > item["quantity"]:
                    raise HTTPException(409, "RETURN_QUANTITY_EXCEEDED")
                query(
                    conn,
                    "insert into reward_return_lines(return_id,item_id,quantity) values(%s,%s,%s)",
                    (row["id"], item_id, qty),
                )
        return {"data": camelize(row)}

    def return_context(conn, return_id):
        initial = one(
            conn, "select batch_id from reward_returns where id=%s", (return_id,)
        )
        batch = lock_batch(conn, initial["batch_id"])
        row = one(
            conn, "select * from reward_returns where id=%s for update", (return_id,)
        )
        return batch, row

    @router.post("/api/admin/benefits/returns/{return_id}/receive")
    @router.post("/api/mobile/benefits/returns/{return_id}/receive")
    @router.post("/api/mobile/inventory/returns/{return_id}/receive")
    def receive(
        return_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = current_user(authorization)
        if actor["role"] != "admin" and not set(
            actor.get("capabilities", [])
        ).intersection({"reward.fulfill", "inventory.receive"}):
            raise HTTPException(403, "OPERATION_PERMISSION_REQUIRED")
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            inventory.begin(conn, False)
            if one(
                conn,
                "select exists(select 1 from inventory_runtime where mode='counting') as blocked",
            )["blocked"]:
                raise HTTPException(409, "INVENTORY_CUTOVER_IN_PROGRESS")
            batch, row = return_context(conn, return_id)
            per_location = inventory.active(conn)
            loc = payload.get("locationId") or batch.get("inventory_location_id")
            allowed = (
                one(
                    conn,
                    "select inventory_can(%s,'inventory.receive',%s) or inventory_can(%s,'reward.fulfill',%s) as ok",
                    (actor["id"], loc, actor["id"], loc),
                )["ok"]
                if per_location
                else one(
                    conn,
                    "select has_campus_permission(%s,'reward.fulfill',%s) as ok",
                    (actor["id"], batch["pickup_bin_id"]),
                )["ok"]
            )
            if actor["id"] == batch["student_id"] or not allowed:
                raise HTTPException(403, "OPERATION_FORBIDDEN")
            if row["status"] != "requested":
                raise HTTPException(409, "INVALID_RETURN_STATUS")
            lines = payload.get("lines", [])
            expected = query(
                conn,
                "select id from reward_return_lines where return_id=%s",
                (return_id,),
            )
            if (
                not isinstance(lines, list)
                or len(lines) != len(expected)
                or {text(l, "id", True) for l in lines} != {l["id"] for l in expected}
            ):
                raise HTTPException(400, "RETURN_LINES_REQUIRED")
            for line in lines:
                condition = text(line, "condition", True)
                if condition not in (
                    "restockable",
                    "damaged",
                    "external_unused",
                    "external_consumed",
                ):
                    raise HTTPException(400, "INVALID_RETURN_CONDITION")
                kind = one(
                    conn,
                    "select i.fulfillment_kind from reward_return_lines l join reward_redemption_items i on i.id=l.item_id where l.id=%s and l.return_id=%s",
                    (line["id"], return_id),
                )["fulfillment_kind"]
                if (kind == "physical") != (condition in ("restockable", "damaged")):
                    raise HTTPException(400, "INVALID_RETURN_CONDITION")
                good = integer(
                    line.get(
                        "goodQuantity",
                        line.get("receivedQuantity", 0)
                        if condition == "restockable"
                        else 0,
                    ),
                    0,
                )
                bad = integer(
                    line.get(
                        "damagedQuantity",
                        line.get("receivedQuantity", 0)
                        if condition == "damaged"
                        else 0,
                    ),
                    0,
                )
                qty = (
                    good + bad
                    if kind == "physical"
                    else integer(line.get("receivedQuantity"), 0)
                )
                if kind == "physical" and (
                    "goodQuantity" in line or "damagedQuantity" in line
                ):
                    condition = "restockable" if good else "damaged"
                if kind == "physical":
                    query(
                        conn,
                        "update reward_return_lines set good_quantity=%s,damaged_quantity=%s where id=%s",
                        (good, bad, line["id"]),
                    )
                if per_location and kind == "physical" and qty:
                    if not loc:
                        raise HTTPException(409, "INVENTORY_LOCATION_REQUIRED")
                    inventory.move(
                        conn,
                        actor,
                        loc,
                        one(
                            conn,
                            "select reward_id from reward_redemption_items where id=(select item_id from reward_return_lines where id=%s)",
                            (line["id"],),
                        )["reward_id"],
                        0,
                        qty,
                        "return_received",
                        line["id"],
                        note,
                    )
                    query(
                        conn,
                        "update reward_return_lines set inventory_location_id=%s,good_quantity=%s,damaged_quantity=%s,inventory_received_at=now() where id=%s",
                        (loc, good, bad, line["id"]),
                    )
                one(
                    conn,
                    "update reward_return_lines set received_quantity=%s,condition=%s,inspection_note=%s where id=%s and return_id=%s and quantity>=%s returning id",
                    (
                        qty,
                        condition,
                        note,
                        line["id"],
                        return_id,
                        qty,
                    ),
                    "RETURN_QUANTITY_EXCEEDED",
                )
            row = one(
                conn,
                "update reward_returns set status='received',received_by=%s,receipt_note=%s,received_at=now() where id=%s returning *",
                (actor["id"], note, return_id),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/benefits/returns/{return_id}/resolve")
    def resolve(
        return_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        note = text(payload, "reason", True)
        decision = text(payload, "status", True)
        if decision not in ("approved", "rejected"):
            raise HTTPException(400, "INVALID_RETURN_STATUS")
        with connect(getdb()) as conn:
            batch, row = return_context(conn, return_id)
            if actor["id"] == batch["student_id"]:
                raise HTTPException(403, "SELF_AWARD_FORBIDDEN")
            if row["status"] == decision:
                return {"data": camelize(row)}
            if row["status"] not in (
                ("received",) if decision == "approved" else ("requested", "received")
            ):
                raise HTTPException(409, "INVALID_RETURN_STATUS")
            refund = 0
            if decision == "approved":
                refund = one(
                    conn,
                    "select coalesce(sum(l.received_quantity*i.points_each) filter(where l.condition<>'external_consumed'),0)::integer as points from reward_return_lines l join reward_redemption_items i on i.id=l.item_id where l.return_id=%s",
                    (return_id,),
                )["points"]
                if refund:
                    query(
                        conn,
                        "update users set points=points+%s where id=%s",
                        (refund, batch["student_id"]),
                    )
                    query(
                        conn,
                        "insert into point_history(user_id,class,bin_group,action,points,source,description,reference_type,reference_id) values(%s,'reward','Hoàn thưởng','Hoàn điểm từng phần',%s,'reward_return',%s,'reward_return',%s)",
                        (batch["student_id"], refund, note, return_id),
                    )
            row = one(
                conn,
                "update reward_returns set status=%s,refunded_points=%s,reviewed_by=%s,review_note=%s,reviewed_at=now() where id=%s returning *",
                (decision, refund, actor["id"], note, return_id),
            )
            if decision == "approved":
                totals = one(
                    conn,
                    "select coalesce(sum(i.quantity),0) as expected,(select coalesce(sum(l.received_quantity),0) from reward_return_lines l join reward_returns r on r.id=l.return_id where r.batch_id=%s and r.status='approved' and l.condition<>'external_consumed') as received from reward_redemption_items i where i.batch_id=%s",
                    (batch["id"], batch["id"]),
                )
                batch_status = (
                    "returned"
                    if totals["received"] >= totals["expected"]
                    else "partially_returned"
                    if totals["received"] > 0
                    else "fulfilled"
                )
                query(
                    conn,
                    "update reward_redemption_batches set status=%s,updated_at=now() where id=%s",
                    (batch_status, batch["id"]),
                )
            notify(
                conn,
                batch["student_id"],
                "return:" + return_id,
                "Kết quả hoàn trả",
                note,
                return_id,
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/benefits/return-lines/{line_id}/restock")
    def restock(
        line_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            inventory.begin(conn, False)
            initial = one(
                conn,
                "select return_id from reward_return_lines where id=%s",
                (line_id,),
            )
            batch, row = return_context(conn, initial["return_id"])
            if actor["id"] == batch["student_id"]:
                raise HTTPException(403, "SELF_AWARD_FORBIDDEN")
            line = one(
                conn,
                "select l.*,i.reward_id from reward_return_lines l join reward_redemption_items i on i.id=l.item_id where l.id=%s for update of l",
                (line_id,),
            )
            if line["restocked_at"]:
                return {"data": camelize(line)}
            if (
                row["status"] != "approved"
                or line["condition"] != "restockable"
                or line["received_quantity"] <= 0
            ):
                raise HTTPException(409, "RETURN_NOT_RESTOCKABLE")
            query(
                conn,
                "select set_config('ecoloop.stock_kind','return_inspected',true),set_config('ecoloop.stock_reference',%s,true),set_config('ecoloop.reason',%s,true)",
                (line_id, note),
            )
            if inventory.active(conn):
                if (
                    not line["inventory_received_at"]
                    or not line["inventory_location_id"]
                ):
                    raise HTTPException(409, "INVENTORY_RETURN_INTAKE_REQUIRED")
                qty = line["good_quantity"] or 0
                if qty <= 0:
                    raise HTTPException(409, "RETURN_NOT_RESTOCKABLE")
                inventory.move(
                    conn,
                    actor,
                    line["inventory_location_id"],
                    line["reward_id"],
                    qty,
                    -qty,
                    "return_restock",
                    line_id,
                    note,
                )
            else:
                one(
                    conn,
                    "update rewards set stock=stock+%s where id=%s and stock is not null returning id",
                    (
                        line["good_quantity"]
                        if line["good_quantity"] is not None
                        else line["received_quantity"],
                        line["reward_id"],
                    ),
                    "RETURN_NOT_RESTOCKABLE",
                )
            row = one(
                conn,
                "update reward_return_lines set restocked_at=now(),restocked_by=%s where id=%s returning *",
                (actor["id"], line_id),
            )
        return {"data": camelize(row)}

    return router
