"""Location inventory, explicit legacy cutover and independently received transfers."""

from fastapi import APIRouter, Header, HTTPException
from campus_operations import query, one, camelize, text
from daily_tools import integer, client_request, remember_request

PERMISSIONS = {
    "inventory.view",
    "inventory.receive",
    "inventory.dispatch",
    "inventory.transfer.request",
    "inventory.transfer.approve",
    "inventory.count",
    "inventory.adjust.approve",
    "reward.fulfill",
}
LOCK = 737418299419


def active(conn):
    return one(conn, "select inventory_active() as active")["active"]


def begin(conn, required=True):
    query(conn, "select pg_advisory_xact_lock_shared(%s)", (LOCK,))
    if required and not active(conn):
        raise HTTPException(409, "INVENTORY_NOT_ACTIVE")


def allow(conn, actor, permission, location):
    if not one(
        conn,
        "select inventory_can(%s,%s,%s) as ok",
        (actor["id"], permission, location),
    )["ok"]:
        raise HTTPException(403, "INVENTORY_FORBIDDEN")


def lock_items(conn, locations, rewards):
    query(
        conn,
        "select id from rewards where id=any(%s) order by id for update",
        (sorted(set(rewards)),),
    )
    for location in sorted(set(locations)):
        one(
            conn,
            "select id from inventory_locations where id=%s",
            (location,),
            "INVENTORY_LOCATION_REQUIRED",
        )
        for reward in sorted(set(rewards)):
            one(
                conn,
                "select id from rewards where id=%s and stock is not null",
                (reward,),
                "INVENTORY_UNTRACKED_STOCK",
            )
            query(
                conn,
                "insert into inventory_balances(location_id,reward_id) values(%s,%s) on conflict do nothing",
                (location, reward),
            )
    query(
        conn,
        "select location_id,reward_id from inventory_balances where location_id=any(%s) and reward_id=any(%s) order by location_id,reward_id for update",
        (sorted(set(locations)), sorted(set(rewards))),
    )


def writable(conn, location, reward):
    query(conn, "select inventory_assert_writable(%s,%s)", (location, reward))


def move(conn, actor, location, reward, usable, quarantine, kind, reference, reason):
    query(
        conn,
        "select inventory_move(%s,%s,%s,%s,%s,%s,%s,%s)",
        (location, reward, usable, quarantine, kind, reference, reason, actor["id"]),
    )


def preflight(conn):
    return {
        "active": active(conn),
        "rewards": query(
            conn,
            "select r.id,r.title,r.stock,r.fulfillment_kind,coalesce((select sum(quantity) from inventory_openings o where o.reward_id=r.id and not o.cancelled),0) as allocated, (select max(declared_total) from inventory_openings o where o.reward_id=r.id and not o.cancelled) as declared_total,reserved_reward_quantity(r.id) as reserved from rewards r order by r.id",
        ),
        "openings": query(
            conn,
            "select * from inventory_openings where not cancelled order by created_at",
        ),
        "pendingLegacy": one(
            conn,
            "select count(*) as n from reward_redemption_batches where status='pending' and inventory_location_id is null",
        )["n"],
        "unmappedBins": query(
            conn,
            "select id,name from bins where status in ('active','full') and inventory_location_id is null order by id",
        ),
    }


def activate(conn, actor, reason):
    query(conn, "select pg_advisory_xact_lock(%s)", (LOCK,))
    if active(conn):
        return preflight(conn)
    query(conn, "select id from rewards order by id for update")
    report = preflight(conn)
    if not query(
        conn,
        "select id from bins where inventory_location_id is not null and status in ('active','full')",
    ):
        raise HTTPException(409, "INVENTORY_MAPPING_REQUIRED")
    for row in report["rewards"]:
        if row["stock"] is None and row["fulfillment_kind"] == "service":
            continue
        expected = row["stock"] if row["stock"] is not None else row["declared_total"]
        if expected is None or expected != row["allocated"]:
            raise HTTPException(409, "INVENTORY_OPENING_MISMATCH")
    query(
        conn,
        "select notify_user(student_id,'inventory-cutover:'||id,'reward','Yêu cầu nhận quà cần tạo lại','Hệ thống chuyển sang giữ quà theo nơi nhận. Điểm chưa bị trừ.','reward',id) from reward_redemption_batches where status='pending' and inventory_location_id is null",
    )
    query(
        conn,
        "update reward_redemption_batches set status='expired',updated_at=now() where status='pending' and inventory_location_id is null",
    )
    query(
        conn,
        "insert into inventory_runtime(id,mode,activated_by,activated_at,reason) values('main','active',%s,now(),%s) on conflict(id) do update set mode='active',activated_by=excluded.activated_by,activated_at=excluded.activated_at,reason=excluded.reason",
        (actor["id"], reason),
    )
    query(conn, "select set_config('ecoloop.inventory_write','on',true)")
    query(
        conn,
        "update rewards r set stock=(select coalesce(sum(usable),0)::integer from inventory_balances b where b.reward_id=r.id) where stock is not null or fulfillment_kind<>'service'",
    )
    query(conn, "select set_config('ecoloop.inventory_write','',true)")
    return preflight(conn)


def visible_locations(conn, actor):
    return query(
        conn,
        "select l.* from inventory_locations l where inventory_can(%s,'inventory.view',l.id) or inventory_can(%s,'inventory.receive',l.id) or inventory_can(%s,'inventory.dispatch',l.id) or inventory_can(%s,'inventory.count',l.id) or inventory_can(%s,'inventory.transfer.request',l.id) or inventory_can(%s,'inventory.transfer.approve',l.id) or inventory_can(%s,'inventory.adjust.approve',l.id) order by l.name",
        tuple([actor["id"]] * 7),
    )


def overview(conn, actor):
    locations = visible_locations(conn, actor)
    ids = [l["id"] for l in locations]
    balances = query(
        conn,
        "select b.*,r.title,inventory_reserved(b.location_id,b.reward_id) as reserved,b.usable-inventory_reserved(b.location_id,b.reward_id) as available from inventory_balances b join rewards r on r.id=b.reward_id where location_id=any(%s) order by b.location_id,r.title",
        (ids,),
    )
    transfers = query(
        conn,
        "select * from inventory_transfers where source_id=any(%s) or destination_id=any(%s) order by created_at desc limit 100",
        (ids, ids),
    )
    lines = query(
        conn,
        "select l.*,r.title from inventory_transfer_lines l join rewards r on r.id=l.reward_id where l.transfer_id=any(%s)",
        ([t["id"] for t in transfers],),
    )
    for t in transfers:
        t["lines"] = [l for l in lines if l["transfer_id"] == t["id"]]
    holds = query(
        conn,
        "select h.batch_id,h.reward_id,h.inventory_location_id,h.quantity,h.expires_at,u.name as recipient_name from reward_reservations h join reward_redemption_batches b on b.id=h.batch_id join users u on u.id=b.student_id where h.inventory_location_id=any(%s) and h.state='active' and h.expires_at>now() order by h.expires_at",
        (ids,),
    )
    return camelize(
        {
            "active": active(conn),
            "mode": one(
                conn,
                "select coalesce((select mode from inventory_runtime where id='main'),'preparing') as mode",
            )["mode"],
            "locations": locations,
            "balances": balances,
            "holds": holds,
            "transfers": transfers,
            "counts": query(
                conn,
                "select s.*,r.title,case when s.status='counting' and s.expires_at<=now() then 'interrupted' else s.status end as effective_status from inventory_stocktakes s join rewards r on r.id=s.reward_id where location_id=any(%s) order by created_at desc limit 100",
                (ids,),
            ),
        }
    )


def transfer_context(conn, transfer_id):
    initial = one(conn, "select * from inventory_transfers where id=%s", (transfer_id,))
    lines = query(
        conn,
        "select * from inventory_transfer_lines where transfer_id=%s order by reward_id",
        (transfer_id,),
    )
    lock_items(
        conn,
        [initial["source_id"], initial["destination_id"]],
        [l["reward_id"] for l in lines],
    )
    row = one(
        conn, "select * from inventory_transfers where id=%s for update", (transfer_id,)
    )
    return row, query(
        conn,
        "select * from inventory_transfer_lines where transfer_id=%s order by reward_id",
        (transfer_id,),
    )


def build_router(require_admin, current_user, connect, getdb):
    router = APIRouter()

    @router.get("/api/admin/inventory/locations")
    @router.get("/api/mobile/inventory/locations")
    def locations(authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        with connect(getdb()) as conn:
            return {"data": camelize(visible_locations(conn, actor))}

    @router.get("/api/admin/inventory/transfers/{transfer_id}")
    @router.get("/api/mobile/inventory/transfers/{transfer_id}")
    def transfer_detail(
        transfer_id: str, authorization: str | None = Header(default=None)
    ):
        actor = current_user(authorization)
        with connect(getdb()) as conn:
            t = one(
                conn, "select * from inventory_transfers where id=%s", (transfer_id,)
            )
            if not {t["source_id"], t["destination_id"]}.intersection(
                l["id"] for l in visible_locations(conn, actor)
            ):
                raise HTTPException(403, "INVENTORY_FORBIDDEN")
            t["lines"] = query(
                conn,
                "select l.*,r.title from inventory_transfer_lines l join rewards r on r.id=l.reward_id where transfer_id=%s order by l.id",
                (transfer_id,),
            )
            t["receipts"] = query(
                conn,
                "select * from inventory_transfer_receipts where transfer_id=%s order by created_at",
                (transfer_id,),
            )
        return {"data": camelize(t)}

    @router.get("/api/admin/inventory/returns/{return_id}")
    @router.get("/api/mobile/inventory/returns/{return_id}")
    def return_detail(return_id: str, authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        with connect(getdb()) as conn:
            r = one(
                conn,
                "select r.*,b.inventory_location_id,b.student_id from reward_returns r join reward_redemption_batches b on b.id=r.batch_id where r.id=%s",
                (return_id,),
            )
            allow(conn, actor, "inventory.receive", r["inventory_location_id"])
            if actor["id"] == r["student_id"]:
                raise HTTPException(403, "SELF_RECEIPT_FORBIDDEN")
            r["lines"] = query(
                conn,
                "select l.*,i.reward_title,i.fulfillment_kind from reward_return_lines l join reward_redemption_items i on i.id=l.item_id where return_id=%s",
                (return_id,),
            )
        return {"data": camelize(r)}

    @router.get("/api/admin/inventory/counts/{count_id}")
    @router.get("/api/mobile/inventory/counts/{count_id}")
    def count_detail(count_id: str, authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        with connect(getdb()) as conn:
            row = one(
                conn,
                "select c.*,r.title,case when c.status='counting' and c.expires_at<=now() then 'interrupted' else c.status end as effective_status from inventory_stocktakes c join rewards r on r.id=c.reward_id where c.id=%s",
                (count_id,),
            )
            if row["location_id"] not in [
                l["id"] for l in visible_locations(conn, actor)
            ]:
                raise HTTPException(403, "INVENTORY_FORBIDDEN")
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/legacy-return-intake/{line_id}")
    def legacy_intake(
        line_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        loc = text(payload, "locationId", True)
        note = text(payload, "reason", True)
        from benefit_workflows import lock_batch

        with connect(getdb()) as conn:
            begin(conn)
            initial = one(
                conn,
                "select r.batch_id from reward_return_lines l join reward_returns r on r.id=l.return_id where l.id=%s",
                (line_id,),
            )
            batch = lock_batch(conn, initial["batch_id"])
            if actor["id"] == batch["student_id"]:
                raise HTTPException(403, "SELF_RECEIPT_FORBIDDEN")
            line = one(
                conn,
                "select l.*,i.reward_id,i.fulfillment_kind from reward_return_lines l join reward_redemption_items i on i.id=l.item_id where l.id=%s for update of l",
                (line_id,),
            )
            if line["inventory_received_at"]:
                return {"data": camelize(line)}
            if (
                line["restocked_at"]
                or line["fulfillment_kind"] != "physical"
                or line["received_quantity"] <= 0
            ):
                raise HTTPException(409, "RETURN_NOT_RESTOCKABLE")
            good = integer(
                payload.get(
                    "goodQuantity",
                    line["received_quantity"]
                    if line["condition"] == "restockable"
                    else 0,
                ),
                0,
            )
            bad = integer(
                payload.get("damagedQuantity", line["received_quantity"] - good), 0
            )
            if good + bad != line["received_quantity"] or (
                line["condition"] == "damaged" and good
            ):
                raise HTTPException(409, "RETURN_QUANTITY_EXCEEDED")
            move(
                conn,
                actor,
                loc,
                line["reward_id"],
                0,
                good + bad,
                "return_received",
                line_id,
                note,
            )
            row = one(
                conn,
                "update reward_return_lines set inventory_location_id=%s,inventory_received_at=now(),good_quantity=%s,damaged_quantity=%s where id=%s returning *",
                (loc, good, bad, line_id),
            )
        return {"data": camelize(row)}

    @router.get("/api/admin/inventory")
    @router.get("/api/mobile/inventory")
    def list_inventory(authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        with connect(getdb()) as conn:
            return {"data": overview(conn, actor)}

    @router.get("/api/mobile/inventory/catalog")
    def catalog(authorization: str | None = Header(default=None)):
        current_user(authorization)
        with connect(getdb()) as conn:
            rows = query(
                conn,
                "select b.id as bin_id,l.id as location_id,l.name,l.address,r.id as reward_id,r.title,case when r.stock is null and r.fulfillment_kind='service' then null else coalesce(s.usable,0)-inventory_reserved(l.id,r.id) end as available,exists(select 1 from inventory_stocktakes c where c.location_id=l.id and c.reward_id=r.id and c.status='counting' and c.expires_at>now()) as counting from bins b join inventory_locations l on l.id=b.inventory_location_id cross join rewards r left join inventory_balances s on s.location_id=l.id and s.reward_id=r.id where b.status in ('active','full') and l.status='active' and r.status='active' order by l.name,r.title",
            )
            return {"data": camelize({"active": active(conn), "items": rows})}

    @router.get("/api/admin/inventory/preflight")
    def report(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as conn:
            return {"data": camelize(preflight(conn))}

    @router.post("/api/admin/inventory/locations")
    def location(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        kind = text(payload, "kind", True)
        if kind not in ("warehouse", "pickup"):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(getdb()) as conn:
            row = one(
                conn,
                "insert into inventory_locations(code,name,address,kind,created_by) values(%s,%s,%s,%s,%s) returning *",
                (
                    text(payload, "code", True),
                    text(payload, "name", True),
                    text(payload, "address"),
                    kind,
                    actor["id"],
                ),
            )
            if payload.get("binId") and kind != "pickup":
                raise HTTPException(400, "INVENTORY_PICKUP_REQUIRED")
            if payload.get("binId"):
                one(
                    conn,
                    "update bins set inventory_location_id=%s where id=%s and inventory_location_id is null returning id",
                    (row["id"], text(payload, "binId", True)),
                    "INVENTORY_MAPPING_IMMUTABLE",
                )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/bind")
    def bind(payload: dict, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as conn:
            one(
                conn,
                "select id from inventory_locations where id=%s and kind='pickup' and status='active'",
                (text(payload, "locationId", True),),
            )
            row = one(
                conn,
                "update bins set inventory_location_id=%s where id=%s and inventory_location_id is null returning id,inventory_location_id",
                (text(payload, "locationId"), text(payload, "binId", True)),
                "INVENTORY_MAPPING_IMMUTABLE",
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/locations/{location_id}/status")
    def location_status(
        location_id: str,
        payload: dict,
        authorization: str | None = Header(default=None),
    ):
        require_admin(authorization)
        status = text(payload, "status", True)
        reason = text(payload, "reason", True)
        if status not in ("active", "paused", "closed"):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(getdb()) as conn:
            query(conn, "select set_config('ecoloop.reason',%s,true)", (reason,))
            one(
                conn,
                "select * from inventory_locations where id=%s for update",
                (location_id,),
            )
            if status == "closed" and (
                query(
                    conn,
                    "select 1 from inventory_balances where location_id=%s and (usable>0 or quarantine>0)",
                    (location_id,),
                )
                or query(
                    conn,
                    "select 1 from inventory_transfers where (source_id=%s or destination_id=%s) and status not in ('closed','cancelled','received')",
                    (location_id, location_id),
                )
            ):
                raise HTTPException(409, "INVENTORY_LOCATION_NOT_EMPTY")
            row = one(
                conn,
                "update inventory_locations set status=%s where id=%s returning *",
                (status, location_id),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/grants")
    def grant(payload: dict, authorization: str | None = Header(default=None)):
        from campus_operations import timestamp

        actor = require_admin(authorization)
        permission = text(payload, "permission", True)
        if permission not in PERMISSIONS:
            raise HTTPException(400, "INVALID_PERMISSION")
        start, end = timestamp(payload, "startsAt"), timestamp(payload, "endsAt")
        if end <= start or (end - start).total_seconds() > 366 * 86400:
            raise HTTPException(400, "INVALID_PERMISSION_PERIOD")
        with connect(getdb()) as conn:
            one(
                conn,
                "select id from users where id=%s and status='active' and role<>'admin'",
                (text(payload, "userId", True),),
            )
            one(
                conn,
                "select id from inventory_locations where id=%s and status='active'",
                (text(payload, "locationId", True),),
            )
            row = one(
                conn,
                "insert into permission_grants(user_id,permission,inventory_location_id,starts_at,ends_at,granted_by,reason) values(%s,%s,%s,%s,%s,%s,%s) returning *",
                (
                    text(payload, "userId"),
                    permission,
                    text(payload, "locationId"),
                    start,
                    end,
                    actor["id"],
                    text(payload, "reason", True),
                ),
            )
            query(
                conn,
                "update auth_sessions set revoked_at=now() where user_id=%s and revoked_at is null",
                (row["user_id"],),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/openings")
    def opening(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        loc = text(payload, "locationId", True)
        reward = text(payload, "rewardId", True)
        reference = text(payload, "reference", True)
        qty = integer(payload.get("quantity"), 0)
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            query(conn, "select pg_advisory_xact_lock(%s)", (LOCK,))
            if active(conn):
                raise HTTPException(409, "INVENTORY_ALREADY_ACTIVE")
            query(
                conn,
                "insert into inventory_runtime(id,mode,reason) values('main','counting',%s) on conflict(id) do update set mode='counting',reason=excluded.reason",
                (note,),
            )
            old = query(
                conn,
                "select * from inventory_openings where reference=%s",
                (reference,),
            )
            if old:
                if old[0]["cancelled"]:
                    raise HTTPException(409, "OPENING_CANCELLED")
                if (old[0]["location_id"], old[0]["reward_id"], old[0]["quantity"]) != (
                    loc,
                    reward,
                    qty,
                ):
                    raise HTTPException(409, "CLIENT_REQUEST_CONFLICT")
                return {"data": camelize(old[0])}
            r = one(conn, "select stock from rewards where id=%s for update", (reward,))
            if r["stock"] is None and payload.get("declaredTotal") is None:
                raise HTTPException(409, "INVENTORY_UNTRACKED_STOCK")
            expected = (
                r["stock"]
                if r["stock"] is not None
                else integer(payload.get("declaredTotal"), 0)
            )
            totals = one(
                conn,
                "select coalesce(sum(quantity),0) as total,min(declared_total) as declared from inventory_openings where reward_id=%s and not cancelled",
                (reward,),
            )
            if totals["total"] + qty > expected or (
                totals["declared"] is not None and totals["declared"] != expected
            ):
                raise HTTPException(409, "INVENTORY_OPENING_MISMATCH")
            row = one(
                conn,
                "insert into inventory_openings(location_id,reward_id,quantity,declared_total,reference,reason,created_by) values(%s,%s,%s,%s,%s,%s,%s) returning *",
                (loc, reward, qty, expected, reference, note, actor["id"]),
            )
            move(conn, actor, loc, reward, qty, 0, "opening", row["id"], note)
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/openings/{opening_id}/cancel")
    def cancel_opening(
        opening_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            query(conn, "select pg_advisory_xact_lock(%s)", (LOCK,))
            if active(conn):
                raise HTTPException(409, "INVENTORY_ALREADY_ACTIVE")
            initial = one(
                conn, "select * from inventory_openings where id=%s", (opening_id,)
            )
            query(
                conn,
                "select id from rewards where id=%s for update",
                (initial["reward_id"],),
            )
            row = one(
                conn,
                "select * from inventory_openings where id=%s for update",
                (opening_id,),
            )
            if not row["cancelled"]:
                move(
                    conn,
                    actor,
                    row["location_id"],
                    row["reward_id"],
                    -row["quantity"],
                    0,
                    "opening_cancel",
                    opening_id,
                    note,
                )
                query(conn, "select set_config('ecoloop.reason',%s,true)", (note,))
                row = one(
                    conn,
                    "update inventory_openings set cancelled=true where id=%s returning *",
                    (opening_id,),
                )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/activate")
    def cutover(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            return {
                "data": camelize(activate(conn, actor, text(payload, "reason", True)))
            }

    @router.post("/api/admin/inventory/abort-preparation")
    def abort(payload: dict, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            query(conn, "select pg_advisory_xact_lock(%s)", (LOCK,))
            if active(conn):
                raise HTTPException(409, "INVENTORY_ALREADY_ACTIVE")
            if query(
                conn, "select 1 from inventory_openings where not cancelled limit 1"
            ) or query(
                conn,
                "select 1 from inventory_balances where usable<>0 or quarantine<>0 limit 1",
            ):
                raise HTTPException(409, "INVENTORY_OPENING_MISMATCH")
            query(
                conn,
                "update inventory_runtime set mode='preparing',reason=%s where id='main'",
                (note,),
            )
        return {"data": {"mode": "preparing"}}

    @router.post("/api/admin/inventory/receipts")
    @router.post("/api/mobile/inventory/receipts")
    def external_receipt(
        payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = current_user(authorization)
        loc = text(payload, "locationId", True)
        reward = text(payload, "rewardId", True)
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            begin(conn)
            allow(conn, actor, "inventory.receive", loc)
            key, digest, old = client_request(
                conn, actor["id"], payload, "inventory-receipt", payload
            )
            if not key:
                raise HTTPException(400, "CLIENT_REQUEST_REQUIRED")
            if old:
                return {"data": {"id": old, "duplicate": True}}
            # New stock-tracked catalog items may start at null; service items are never counted here.
            one(
                conn,
                "select id from rewards where id=%s and fulfillment_kind<>'service' for update",
                (reward,),
            )
            reference = actor["id"] + ":" + key
            move(
                conn,
                actor,
                loc,
                reward,
                integer(payload.get("quantity"), 1),
                0,
                "receipt",
                reference,
                note,
            )
            remember_request(
                conn, actor["id"], "inventory-receipt", key, digest, reference
            )
        return {"data": {"id": reference}}

    @router.post("/api/admin/inventory/relocate")
    @router.post("/api/mobile/inventory/relocate")
    def relocate(payload: dict, authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        reason = text(payload, "reason", True)
        from benefit_workflows import lock_batch

        with connect(getdb()) as conn:
            begin(conn)
            batch = lock_batch(conn, text(payload, "batchId", True))
            if actor["role"] != "admin" and actor["id"] != batch["student_id"]:
                raise HTTPException(403, "INVENTORY_FORBIDDEN")
            key, digest, old = client_request(
                conn, actor["id"], payload, "inventory-relocate", payload
            )
            if not key:
                raise HTTPException(400, "CLIENT_REQUEST_REQUIRED")
            if old:
                return {"data": camelize(batch)}
            if (
                batch["program_id"] is not None
                or batch["source_kind"] != "points_redemption"
            ):
                raise HTTPException(409, "PROGRAM_PICKUP_FIXED")
            if (
                batch["status"] != "pending"
                or not one(
                    conn,
                    "select expires_at>now() as live from reward_redemption_batches where id=%s",
                    (batch["id"],),
                )["live"]
            ):
                raise HTTPException(409, "REWARD_BATCH_ALREADY_PROCESSED")
            if batch["inventory_location_id"] != text(
                payload, "expectedLocationId", True
            ):
                raise HTTPException(409, "INVENTORY_LOCATION_CHANGED")
            target = one(
                conn,
                "select b.id,b.inventory_location_id from bins b join inventory_locations l on l.id=b.inventory_location_id where b.id=%s and b.status in ('active','full') and l.status='active'",
                (text(payload, "pickupBinId", True),),
                "INVENTORY_LOCATION_REQUIRED",
            )
            rewards = query(
                conn,
                "select i.reward_id,i.quantity,r.stock from reward_redemption_items i join rewards r on r.id=i.reward_id where i.batch_id=%s order by i.reward_id",
                (batch["id"],),
            )
            finite = [r["reward_id"] for r in rewards if r["stock"] is not None]
            lock_items(
                conn,
                [batch["inventory_location_id"], target["inventory_location_id"]],
                finite,
            )
            if target["inventory_location_id"] != batch["inventory_location_id"]:
                for r in rewards:
                    writable(conn, target["inventory_location_id"], r["reward_id"])
                    if (
                        r["stock"] is not None
                        and one(
                            conn,
                            "select usable-inventory_reserved(location_id,reward_id) as available from inventory_balances where location_id=%s and reward_id=%s",
                            (target["inventory_location_id"], r["reward_id"]),
                        )["available"]
                        < r["quantity"]
                    ):
                        raise HTTPException(409, "INVENTORY_INSUFFICIENT")
            query(
                conn,
                "update reward_reservations set inventory_location_id=%s where batch_id=%s and state=%s",
                (target["inventory_location_id"], batch["id"], "active"),
            )
            query(conn, "select set_config('ecoloop.reason',%s,true)", (reason,))
            row = one(
                conn,
                "update reward_redemption_batches set pickup_bin_id=%s,inventory_location_id=%s,qr_token='ECL-REWARD-'||replace(gen_random_uuid()::text,'-',''),updated_at=now() where id=%s returning *",
                (target["id"], target["inventory_location_id"], batch["id"]),
            )
            query(
                conn,
                "select notify_user(%s,%s,'reward','Nơi nhận quà đã thay đổi','Mở lại quyền nhận quà để dùng mã mới. Hạn nhận và điểm giữ không đổi.','reward',%s)",
                (
                    batch["student_id"],
                    "relocate:" + actor["id"] + ":" + key,
                    batch["id"],
                ),
            )
            remember_request(
                conn, actor["id"], "inventory-relocate", key, digest, batch["id"]
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/transfers")
    @router.post("/api/mobile/inventory/transfers")
    def transfer(payload: dict, authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        source = text(payload, "sourceId", True)
        destination = text(payload, "destinationId", True)
        note = text(payload, "reason", True)
        reference = text(payload, "reference", True)
        items = payload.get("items", [])
        if (
            source == destination
            or not isinstance(items, list)
            or not 1 <= len(items) <= 100
            or any(not isinstance(item, dict) for item in items)
        ):
            raise HTTPException(400, "INVALID_TRANSFER")
        rewards = [text(i, "rewardId", True) for i in items]
        for item in items:
            integer(item.get("quantity"), 1)
        if len(set(rewards)) != len(rewards):
            raise HTTPException(400, "DUPLICATE_REWARD_ITEM")
        with connect(getdb()) as conn:
            begin(conn)
            allow(conn, actor, "inventory.transfer.request", source)
            lock_items(conn, [source, destination], rewards)
            old = query(
                conn,
                "select * from inventory_transfers where reference=%s",
                (reference,),
            )
            if old:
                rows = query(
                    conn,
                    "select reward_id,quantity from inventory_transfer_lines where transfer_id=%s order by reward_id",
                    (old[0]["id"],),
                )
                if (
                    old[0]["source_id"],
                    old[0]["destination_id"],
                    [(r["reward_id"], r["quantity"]) for r in rows],
                ) != (
                    source,
                    destination,
                    sorted((i["rewardId"], i["quantity"]) for i in items),
                ):
                    raise HTTPException(409, "CLIENT_REQUEST_CONFLICT")
                return {"data": camelize(old[0])}
            for item in items:
                writable(conn, source, item["rewardId"])
                writable(conn, destination, item["rewardId"])
                qty = integer(item.get("quantity"), 1)
                if (
                    one(
                        conn,
                        "select usable-inventory_reserved(location_id,reward_id) as available from inventory_balances where location_id=%s and reward_id=%s",
                        (source, item["rewardId"]),
                    )["available"]
                    < qty
                ):
                    raise HTTPException(409, "INVENTORY_INSUFFICIENT")
            row = one(
                conn,
                "insert into inventory_transfers(source_id,destination_id,reference,expires_at,requested_by,reason) values(%s,%s,%s,now()+interval '24 hours',%s,%s) returning *",
                (source, destination, reference, actor["id"], note),
            )
            for item in items:
                query(
                    conn,
                    "insert into inventory_transfer_lines(transfer_id,reward_id,quantity) values(%s,%s,%s)",
                    (row["id"], item["rewardId"], item["quantity"]),
                )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/transfers/{transfer_id}/{action}")
    @router.post("/api/mobile/inventory/transfers/{transfer_id}/{action}")
    def transfer_action(
        transfer_id: str,
        action: str,
        payload: dict,
        authorization: str | None = Header(default=None),
    ):
        actor = current_user(authorization)
        note = text(payload, "reason", True)
        if action not in ("approve", "dispatch", "receive", "cancel", "close"):
            raise HTTPException(404, "OPERATION_NOT_FOUND")
        with connect(getdb()) as conn:
            begin(conn)
            t, lines = transfer_context(conn, transfer_id)
            permission = {
                "approve": "inventory.transfer.approve",
                "dispatch": "inventory.dispatch",
                "receive": "inventory.receive",
                "cancel": "inventory.transfer.request",
                "close": "inventory.transfer.approve",
            }[action]
            loc = t["destination_id"] if action == "receive" else t["source_id"]
            allow(conn, actor, permission, loc)
            key, digest, old = client_request(
                conn,
                actor["id"],
                payload,
                "transfer-" + transfer_id + "-" + action,
                payload,
            )
            if not key:
                raise HTTPException(400, "CLIENT_REQUEST_REQUIRED")
            if old:
                return {"data": {"id": old, "duplicate": True}}
            if action in ("approve", "dispatch"):
                valid = one(
                    conn,
                    "select expires_at>now() as ok from inventory_transfers where id=%s",
                    (transfer_id,),
                )["ok"]
                if not valid:
                    raise HTTPException(409, "TRANSFER_HOLD_EXPIRED")
                if t["status"] != ("submitted" if action == "approve" else "approved"):
                    raise HTTPException(409, "INVALID_TRANSFER_STATUS")
                for line in lines:
                    writable(conn, t["source_id"], line["reward_id"])
                if action == "approve":
                    if t["requested_by"] == actor["id"]:
                        raise HTTPException(403, "INDEPENDENT_APPROVAL_REQUIRED")
                    query(
                        conn,
                        "update inventory_transfers set status='approved',approved_by=%s where id=%s",
                        (actor["id"], transfer_id),
                    )
                else:
                    query(
                        conn,
                        "update inventory_transfers set status='dispatched',dispatched_by=%s where id=%s",
                        (actor["id"], transfer_id),
                    )
                    for line in lines:
                        move(
                            conn,
                            actor,
                            t["source_id"],
                            line["reward_id"],
                            -line["quantity"],
                            0,
                            "transfer_out",
                            transfer_id,
                            note,
                        )
            elif action == "cancel":
                if t["status"] not in ("submitted", "approved"):
                    raise HTTPException(409, "INVALID_TRANSFER_STATUS")
                query(
                    conn,
                    "update inventory_transfers set status='cancelled',close_reason=%s,closed_by=%s where id=%s",
                    (note, actor["id"], transfer_id),
                )
            elif action == "receive":
                if actor["id"] == t["dispatched_by"]:
                    raise HTTPException(403, "SELF_RECEIPT_FORBIDDEN")
                if t["status"] not in ("dispatched", "partially_received"):
                    raise HTTPException(409, "INVALID_TRANSFER_STATUS")
                incoming = payload.get("lines", [])
                if (
                    not isinstance(incoming, list)
                    or not incoming
                    or len(incoming) > 100
                    or any(not isinstance(item, dict) for item in incoming)
                    or len({text(i, "id", True) for i in incoming}) != len(incoming)
                ):
                    raise HTTPException(400, "INVALID_TRANSFER")
                receipt = one(
                    conn,
                    "insert into inventory_transfer_receipts(transfer_id,received_by,reason) values(%s,%s,%s) returning id",
                    (transfer_id, actor["id"], note),
                )["id"]
                by_id = {l["id"]: l for l in lines}
                for item in incoming:
                    if item["id"] not in by_id:
                        raise HTTPException(400, "INVALID_TRANSFER")
                    line = by_id[item["id"]]
                    good = integer(item.get("good", 0), 0)
                    bad = integer(item.get("damaged", 0), 0)
                    if (
                        good + bad < 1
                        or line["received_good"]
                        + line["received_damaged"]
                        + line["written_off"]
                        + good
                        + bad
                        > line["quantity"]
                    ):
                        raise HTTPException(409, "TRANSFER_RECEIPT_EXCEEDED")
                    move(
                        conn,
                        actor,
                        t["destination_id"],
                        line["reward_id"],
                        good,
                        bad,
                        "transfer_in",
                        receipt,
                        note,
                    )
                    query(
                        conn,
                        "update inventory_transfer_lines set received_good=received_good+%s,received_damaged=received_damaged+%s where id=%s",
                        (good, bad, line["id"]),
                    )
                    query(
                        conn,
                        "insert into inventory_transfer_receipt_lines(receipt_id,line_id,good,damaged) values(%s,%s,%s,%s)",
                        (receipt, line["id"], good, bad),
                    )
                more = one(
                    conn,
                    "select bool_or(received_good+received_damaged<quantity) as more from inventory_transfer_lines where transfer_id=%s",
                    (transfer_id,),
                )["more"]
                query(
                    conn,
                    "update inventory_transfers set status=%s where id=%s",
                    ("partially_received" if more else "received", transfer_id),
                )
            else:
                if (
                    t["status"] not in ("dispatched", "partially_received", "received")
                    or actor["id"] == t["dispatched_by"]
                ):
                    raise HTTPException(403, "INDEPENDENT_APPROVAL_REQUIRED")
                if (
                    t["status"] != "received"
                    and payload.get("acceptShortage") is not True
                ):
                    raise HTTPException(409, "TRANSFER_SHORTAGE_REVIEW_REQUIRED")
                query(
                    conn,
                    "update inventory_transfer_lines set written_off=quantity-received_good-received_damaged where transfer_id=%s",
                    (transfer_id,),
                )
                query(
                    conn,
                    "update inventory_transfers set status='closed',closed_by=%s,close_reason=%s where id=%s",
                    (actor["id"], note, transfer_id),
                )
            remember_request(
                conn,
                actor["id"],
                "transfer-" + transfer_id + "-" + action,
                key,
                digest,
                transfer_id,
            )
            row = one(
                conn, "select * from inventory_transfers where id=%s", (transfer_id,)
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/counts")
    @router.post("/api/mobile/inventory/counts")
    def count(payload: dict, authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        loc = text(payload, "locationId", True)
        reward = text(payload, "rewardId", True)
        note = text(payload, "reason", True)
        with connect(getdb()) as conn:
            begin(conn)
            allow(conn, actor, "inventory.count", loc)
            lock_items(conn, [loc], [reward])
            writable(conn, loc, reward)
            b = one(
                conn,
                "select * from inventory_balances where location_id=%s and reward_id=%s",
                (loc, reward),
            )
            row = one(
                conn,
                "insert into inventory_stocktakes(location_id,reward_id,expected_usable,expected_quarantine,counted_by,reason) values(%s,%s,%s,%s,%s,%s) returning *",
                (loc, reward, b["usable"], b["quarantine"], actor["id"], note),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/inventory/counts/{count_id}/{action}")
    @router.post("/api/mobile/inventory/counts/{count_id}/{action}")
    def count_action(
        count_id: str,
        action: str,
        payload: dict,
        authorization: str | None = Header(default=None),
    ):
        actor = current_user(authorization)
        note = text(payload, "reason", True)
        if action not in ("record", "approve", "cancel"):
            raise HTTPException(404, "OPERATION_NOT_FOUND")
        with connect(getdb()) as conn:
            begin(conn)
            initial = one(
                conn, "select * from inventory_stocktakes where id=%s", (count_id,)
            )
            loc = initial["location_id"]
            reward = initial["reward_id"]
            lock_items(conn, [loc], [reward])
            c = one(
                conn,
                "select *,expires_at>now() as live from inventory_stocktakes where id=%s for update",
                (count_id,),
            )
            allow(
                conn,
                actor,
                "inventory.adjust.approve"
                if action == "approve"
                else "inventory.count",
                loc,
            )
            if c["status"] != "counting":
                raise HTTPException(409, "INVALID_STOCKTAKE_STATUS")
            if action == "cancel":
                row = one(
                    conn,
                    "update inventory_stocktakes set status='cancelled',review_reason=%s,reviewed_by=%s where id=%s returning *",
                    (note, actor["id"], count_id),
                )
            else:
                if not c["live"]:
                    raise HTTPException(409, "STOCKTAKE_EXPIRED")
                if action == "record":
                    if actor["id"] != c["counted_by"]:
                        raise HTTPException(403, "INVENTORY_FORBIDDEN")
                    row = one(
                        conn,
                        "update inventory_stocktakes set counted_usable=%s,counted_quarantine=%s,reason=%s where id=%s returning *",
                        (
                            integer(payload.get("usable"), 0),
                            integer(payload.get("quarantine", 0), 0),
                            note,
                            count_id,
                        ),
                    )
                else:
                    if c["counted_by"] == actor["id"]:
                        raise HTTPException(403, "INDEPENDENT_APPROVAL_REQUIRED")
                    if c["counted_usable"] is None:
                        raise HTTPException(409, "STOCKTAKE_COUNT_REQUIRED")
                    b = one(
                        conn,
                        "select * from inventory_balances where location_id=%s and reward_id=%s",
                        (loc, reward),
                    )
                    if (b["usable"], b["quarantine"]) != (
                        c["expected_usable"],
                        c["expected_quarantine"],
                    ):
                        raise HTTPException(409, "STOCKTAKE_STALE")
                    row = one(
                        conn,
                        "update inventory_stocktakes set status='approved',reviewed_by=%s,review_reason=%s where id=%s returning *",
                        (actor["id"], note, count_id),
                    )
                    move(
                        conn,
                        actor,
                        loc,
                        reward,
                        c["counted_usable"] - b["usable"],
                        c["counted_quarantine"] - b["quarantine"],
                        "stocktake",
                        count_id,
                        note,
                    )
        return {"data": camelize(row)}

    @router.get("/api/admin/inventory/locations/{location_id}/movements")
    @router.get("/api/mobile/inventory/locations/{location_id}/movements")
    def movements(
        location_id: str,
        before: int = 9223372036854775807,
        authorization: str | None = Header(default=None),
    ):
        actor = current_user(authorization)
        with connect(getdb()) as conn:
            allow(conn, actor, "inventory.view", location_id)
            rows = query(
                conn,
                "select m.*,r.title from inventory_movements m join rewards r on r.id=m.reward_id where m.location_id=%s and m.id<%s order by m.id desc limit 51",
                (location_id, before),
            )
        return {
            "data": camelize(rows[:50]),
            "nextCursor": rows[49]["id"] if len(rows) > 50 else None,
        }

    return router
