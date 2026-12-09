"""Campus duty assignments, collection snapshots and partner handovers."""

import hashlib
import secrets
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Header, HTTPException, Request
from psycopg.rows import dict_row


def query(connection, sql, params=()):
    with connection.cursor(row_factory=dict_row) as cursor:
        cursor.execute(sql, params)
        return cursor.fetchall() if cursor.description else []


def one(connection, sql, params=(), detail="OPERATION_NOT_FOUND"):
    rows = query(connection, sql, params)
    if not rows:
        raise HTTPException(404, detail)
    return rows[0]


def camelize(value):
    if isinstance(value, list):
        return [camelize(item) for item in value]
    if isinstance(value, dict):
        return {
            key.split("_")[0]
            + "".join(part.title() for part in key.split("_")[1:]): camelize(item)
            for key, item in value.items()
            if key != "partner_token_hash"
        }
    return value


def text(payload, key, required=False):
    value = payload.get(key, "")
    if (
        not isinstance(value, str)
        or len(value) > 2000
        or (required and not value.strip())
    ):
        raise HTTPException(400, "INVALID_OPERATION_INPUT")
    return value.strip()


def amount(value, positive=False):
    try:
        if isinstance(value, bool):
            raise ValueError()
        result = Decimal(str(value))
        if (
            not result.is_finite()
            or result < 0
            or result > 1_000_000_000
            or (positive and result == 0)
        ):
            raise ValueError()
        return result
    except (InvalidOperation, ValueError):
        raise HTTPException(400, "INVALID_OPERATION_QUANTITY")


def timestamp(payload, key):
    try:
        value = datetime.fromisoformat(str(payload.get(key, "")).replace("Z", "+00:00"))
        if value.tzinfo is None:
            raise ValueError()
        return value.astimezone(timezone.utc)
    except ValueError:
        raise HTTPException(400, "INVALID_OPERATION_TIME")


def active_operator(connection, user_id, volunteer_only=False):
    one(connection, "select id from users where id=%s and status='active' and (role='admin' or exists(select 1 from permission_grants where user_id=users.id and permission='contribution.verify' and status='active' and starts_at<=now() and (ends_at is null or ends_at>now())))", (user_id,), 'INVALID_OPERATION_ASSIGNEE')



def volunteer_data(connection, user_id):
    return {
        "dutyShifts": camelize(
            query(
                connection,
                "select s.*, b.name as bin_name from duty_shifts s join bins b on b.id=s.bin_id "
                "where s.volunteer_id=%s order by (s.status='checked_in') desc, s.starts_at desc",
                (user_id,),
            )
        ),
        "collectionTasks": camelize(
            query(
                connection,
                "select t.*, b.name as bin_name from collection_tasks t join bins b on b.id=t.bin_id "
                "where t.assigned_to=%s order by (t.status='in_progress') desc, t.due_at",
                (user_id,),
            )
        ),
    }


def bin_contents(connection, bin_id):
    one(connection, "select id from bins where id=%s", (bin_id,), "BIN_NOT_FOUND")
    collections = query(
        connection,
        "select id, bin_id, collected_by, collected_at, note, task_id "
        "from bin_collections where bin_id=%s order by collected_at desc",
        (bin_id,),
    )
    items = query(
        connection,
        """
        select s.waste_type_id, coalesce(w.name,s.waste_type_id,'Không rõ') as waste_type_name,
               sum(coalesce(s.actual_quantity,s.quantity)) as quantity, s.unit
        from recycling_submissions s left join waste_types w on w.id=s.waste_type_id
        where s.bin_id=%s and s.status='POINT_CONFIRMED'
          and not exists (select 1 from bin_collection_submissions c where c.submission_id=s.id)
          and coalesce(s.verified_at,s.created_at)>coalesce(
            (select max(collected_at) from bin_collections where bin_id=%s and not snapshot_complete),
            '-infinity'::timestamptz)
        group by s.waste_type_id,w.name,s.unit order by waste_type_name
    """,
        (bin_id, bin_id),
    )
    totals = {}
    for item in items:
        totals[item["unit"]] = totals.get(item["unit"], Decimal(0)) + item["quantity"]
    return {
        "binId": bin_id,
        "lastCollectedAt": collections[0]["collected_at"] if collections else None,
        "totalQuantity": next(iter(totals.values()), 0) if len(totals) <= 1 else None,
        "totalsByUnit": [
            {"unit": unit, "quantity": quantity} for unit, quantity in totals.items()
        ],
        "items": camelize(items),
        "collections": camelize(collections),
    }


def collect_bin(connection, actor_id, bin_id, note, task_id=None):
    one(
        connection,
        "select id from bins where id=%s for no key update",
        (bin_id,),
        "BIN_NOT_FOUND",
    )
    submissions = query(
        connection,
        """
        select s.id from recycling_submissions s
        where s.bin_id=%s and s.status='POINT_CONFIRMED'
          and not exists (select 1 from bin_collection_submissions c where c.submission_id=s.id)
          and coalesce(s.verified_at,s.created_at)>coalesce(
            (select max(collected_at) from bin_collections where bin_id=%s and not snapshot_complete),
            '-infinity'::timestamptz)
        order by s.id for update
    """,
        (bin_id, bin_id),
    )
    collection = one(
        connection,
        """
        insert into bin_collections(bin_id,collected_by,note,task_id,snapshot_complete)
        values (%s,%s,%s,%s,true) returning id,bin_id,collected_by,collected_at,note,task_id
    """,
        (bin_id, actor_id, note, task_id),
    )
    for submission in submissions:
        connection.execute(
            "insert into bin_collection_submissions(submission_id,collection_id) values (%s,%s)",
            (submission["id"], collection["id"]),
        )
    connection.execute(
        """
        insert into bin_collection_items(collection_id,waste_type_id,waste_type_name,quantity,unit)
        select %s,s.waste_type_id,coalesce(w.name,s.waste_type_id,'Không rõ'),
               sum(coalesce(s.actual_quantity,s.quantity)),s.unit
        from bin_collection_submissions c join recycling_submissions s on s.id=c.submission_id
        left join waste_types w on w.id=s.waste_type_id where c.collection_id=%s
        group by s.waste_type_id,w.name,s.unit
    """,
        (collection["id"], collection["id"]),
    )
    connection.execute(
        "update bins set capacity=0,status=case when status='full' then 'active' else status end,updated_at=now() where id=%s",
        (bin_id,),
    )
    return camelize(collection)


def batch_data(connection, batch_id):
    batch = one(
        connection,
        "select id,partner_id,partner_name,status,note,created_at,dispatched_at,"
        "token_expires_at,received_at,received_by,receipt_note from recycling_batches where id=%s",
        (batch_id,),
    )
    batch["items"] = query(
        connection,
        "select i.*, c.collection_id, b.name as bin_name from recycling_batch_items i "
        "join bin_collection_items c on c.id=i.collection_item_id "
        "join bin_collections bc on bc.id=c.collection_id join bins b on b.id=bc.bin_id "
        "where i.batch_id=%s order by i.id",
        (batch_id,),
    )
    return camelize(batch)


def build_router(require_admin, require_role, connect, get_database_url):
    router = APIRouter()

    @router.get("/api/admin/operations")
    def overview(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(get_database_url()) as connection:
            shifts = query(
                connection,
                "select s.*,u.name as volunteer_name,b.name as bin_name from duty_shifts s "
                "join users u on u.id=s.volunteer_id join bins b on b.id=s.bin_id order by (s.status='checked_in') desc, starts_at desc",
            )
            tasks = query(
                connection,
                "select t.*,u.name as assignee_name,b.name as bin_name from collection_tasks t "
                "join users u on u.id=t.assigned_to join bins b on b.id=t.bin_id order by (t.status='in_progress') desc, due_at",
            )
            available = query(
                connection,
                "select i.*,b.name as bin_name,c.collected_at from bin_collection_items i "
                "join bin_collections c on c.id=i.collection_id join bins b on b.id=c.bin_id "
                "where not exists (select 1 from recycling_batch_sources s where s.collection_item_id=i.id) "
                "order by c.collected_at desc",
            )
            partners = query(
                connection, "select * from recycling_partners order by name"
            )
            batches = query(
                connection,
                "select id,partner_id,partner_name,status,note,created_at,dispatched_at,"
                "token_expires_at,received_at,received_by,receipt_note from recycling_batches "
                "order by created_at desc",
            )
            by_id = {batch["id"]: batch for batch in batches}
            for batch in batches:
                batch["items"] = []
            for item in query(
                connection,
                "select i.*, c.collection_id,b.name as bin_name from recycling_batch_items i "
                "join bin_collection_items c on c.id=i.collection_item_id "
                "join bin_collections bc on bc.id=c.collection_id join bins b on b.id=bc.bin_id "
                "where i.batch_id=any(%s) order by i.id",
                (list(by_id),),
            ):
                by_id[item["batch_id"]]["items"].append(item)
        return {
            "data": camelize(
                {
                    "duty_shifts": shifts,
                    "collection_tasks": tasks,
                    "collection_items": available,
                    "partners": partners,
                    "batches": batches,
                }
            )
        }

    @router.post("/api/admin/operations/shifts", status_code=201)
    def assign_shift(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        volunteer_id, bin_id = (
            text(payload, "volunteerId", True),
            text(payload, "binId", True),
        )
        start, end = timestamp(payload, "startsAt"), timestamp(payload, "endsAt")
        if start >= end:
            raise HTTPException(400, "INVALID_OPERATION_TIME")
        with connect(get_database_url()) as connection:
            connection.execute(
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                ("duty:" + volunteer_id,),
            )
            one(connection,"select id from users where id=%s and status='active'",(volunteer_id,),'INVALID_OPERATION_ASSIGNEE')
            one(connection, "select id from permission_grants where user_id=%s and permission='contribution.verify' and status='active' and (bin_id is null or bin_id=%s) and starts_at<=%s and (ends_at is null or ends_at>=%s) limit 1 for share",(volunteer_id,bin_id,start,end),'OPERATION_PERMISSION_REQUIRED')
            one(
                connection,
                "select id from bins where id=%s",
                (bin_id,),
                "BIN_NOT_FOUND",
            )
            if query(
                connection,
                "select id from duty_shifts where volunteer_id=%s and status in ('scheduled','checked_in') "
                "and starts_at<%s and ends_at>%s",
                (volunteer_id, end, start),
            ):
                raise HTTPException(409, "SHIFT_OVERLAP")
            shift = one(
                connection,
                "insert into duty_shifts(volunteer_id,bin_id,starts_at,ends_at,note,created_by) "
                "values (%s,%s,%s,%s,%s,%s) returning *",
                (volunteer_id, bin_id, start, end, text(payload, "note"), actor["id"]),
            )
        return {"data": camelize(shift)}

    @router.post("/api/mobile/operations/shifts/{shift_id}/{action}")
    @router.post("/api/admin/operations/shifts/{shift_id}/{action}")
    def transition_shift(
        shift_id: str,
        action: str,
        payload: dict,
        request: Request,
        authorization: str | None = Header(default=None),
    ):
        actor = (
            require_admin(authorization)
            if request.url.path.startswith("/api/admin/")
            else require_role(authorization, {"volunteer", "admin"})
        )
        if action not in {"check-in", "check-out", "cancel"}:
            raise HTTPException(404, "OPERATION_NOT_FOUND")
        with connect(get_database_url()) as connection:
            shift = one(
                connection, "select * from duty_shifts where id=%s", (shift_id,)
            )
            connection.execute(
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                ("duty:" + shift["volunteer_id"],),
            )
            shift = one(
                connection,
                "select * from duty_shifts where id=%s for update",
                (shift_id,),
            )
            if actor["role"] != "admin" and shift["volunteer_id"] != actor["id"]:
                raise HTTPException(403, "OPERATION_FORBIDDEN")
            if action == "cancel" and actor["role"] != "admin":
                raise HTTPException(403, "OPERATION_FORBIDDEN")
            if action == "check-in":
                active_operator(connection, shift["volunteer_id"], True)
                if not one(connection,"select has_campus_permission(%s,'contribution.verify',%s) as allowed",(shift['volunteer_id'],shift['bin_id']))['allowed']: raise HTTPException(403,'OPERATION_PERMISSION_REQUIRED')
                now = datetime.now(timezone.utc)
                if (
                    shift["status"] != "scheduled"
                    or not shift["starts_at"] <= now < shift["ends_at"]
                ):
                    raise HTTPException(409, "SHIFT_OUTSIDE_WINDOW")
                if query(
                    connection,
                    "select id from duty_shifts where volunteer_id=%s and status='checked_in'",
                    (shift["volunteer_id"],),
                ):
                    raise HTTPException(409, "SHIFT_ALREADY_CHECKED_IN")
                one(
                    connection,
                    "select id from bins where id=%s and status in ('active','full')",
                    (shift["bin_id"],),
                    "INVALID_STATION",
                )
                result = one(
                    connection,
                    "update duty_shifts set status='checked_in',checked_in_at=now() where id=%s returning *",
                    (shift_id,),
                )
            else:
                if shift["status"] not in (
                    {"checked_in"}
                    if action == "check-out"
                    else {"scheduled", "checked_in"}
                ):
                    raise HTTPException(409, "INVALID_OPERATION_STATUS")
                if query(
                    connection,
                    "select id from recycling_submissions where verified_by=%s and bin_id=%s and status='QR_SCANNED' limit 1",
                    (shift["volunteer_id"], shift["bin_id"]),
                ):
                    raise HTTPException(409, "SHIFT_PENDING_SUBMISSIONS")
                status = "completed" if action == "check-out" else "cancelled"
                result = one(
                    connection,
                    "update duty_shifts set status=%s,checked_out_at=now(),note=note || %s where id=%s returning *",
                    (status, "\n" + text(payload, "note"), shift_id),
                )
        return {"data": camelize(result)}

    @router.post("/api/admin/operations/tasks", status_code=201)
    def assign_task(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        task_type = text(payload, "taskType", True)
        if task_type not in {"collection", "maintenance"}:
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(get_database_url()) as connection:
            assignee = text(payload, "assignedTo", True)
            active_operator(connection, assignee)
            if not one(connection,"select has_campus_permission(%s,'contribution.verify',%s) as ok",(assignee,text(payload,'binId',True)))['ok']:raise HTTPException(403,'OPERATION_PERMISSION_REQUIRED')
            one(
                connection,
                "select id from bins where id=%s",
                (text(payload, "binId", True),),
                "BIN_NOT_FOUND",
            )
            task = one(
                connection,
                "insert into collection_tasks(bin_id,assigned_to,task_type,due_at,note,created_by) "
                "values (%s,%s,%s,%s,%s,%s) returning *",
                (
                    text(payload, "binId", True),
                    assignee,
                    task_type,
                    timestamp(payload, "dueAt"),
                    text(payload, "note"),
                    actor["id"],
                ),
            )
        return {"data": camelize(task)}

    @router.post("/api/mobile/operations/tasks/{task_id}/{action}")
    @router.post("/api/admin/operations/tasks/{task_id}/{action}")
    def transition_task(
        task_id: str,
        action: str,
        payload: dict,
        request: Request,
        authorization: str | None = Header(default=None),
    ):
        actor = (
            require_admin(authorization)
            if request.url.path.startswith("/api/admin/")
            else require_role(authorization, {"volunteer", "admin"})
        )
        if action not in {"start", "complete", "cancel"}:
            raise HTTPException(404, "OPERATION_NOT_FOUND")
        with connect(get_database_url()) as connection:
            task = one(
                connection, "select * from collection_tasks where id=%s", (task_id,)
            )
            if actor["role"] != "admin" and (
                actor["id"] != task["assigned_to"] or action == "cancel"
            ):
                raise HTTPException(403, "OPERATION_FORBIDDEN")
            one(
                connection,
                "select id from bins where id=%s for no key update",
                (task["bin_id"],),
                "BIN_NOT_FOUND",
            )
            task = one(
                connection,
                "select * from collection_tasks where id=%s for update",
                (task_id,),
            )
            expected = (
                {"scheduled"}
                if action == "start"
                else {"in_progress"}
                if action == "complete"
                else {"scheduled", "in_progress"}
            )
            if task["status"] not in expected:
                raise HTTPException(409, "INVALID_OPERATION_STATUS")
            note = text(payload, "note", action == "complete")
            if not one(connection,"select has_campus_permission(%s,'contribution.verify',%s) as ok",(actor['id'],task['bin_id']))['ok']:raise HTTPException(403,'OPERATION_PERMISSION_REQUIRED')
            if action == "complete" and task["task_type"] == "collection":
                collect_bin(connection, actor["id"], task["bin_id"], note, task_id)
            status = {
                "start": "in_progress",
                "complete": "completed",
                "cancel": "cancelled",
            }[action]
            result = one(
                connection,
                "update collection_tasks set status=%s,completion_note=%s,"
                "started_at=case when %s='in_progress' then now() else started_at end,"
                "completed_at=case when %s='completed' then now() else completed_at end where id=%s returning *",
                (status, note, status, status, task_id),
            )
        return {"data": camelize(result)}

    @router.post("/api/admin/operations/partners", status_code=201)
    def save_partner(payload: dict, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        status = payload.get("status", "active")
        if status not in {"active", "inactive"}:
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(get_database_url()) as connection:
            values = (
                text(payload, "name", True),
                text(payload, "contactName"),
                text(payload, "email"),
                text(payload, "phone"),
                status,
            )
            if payload.get("id"):
                partner = one(
                    connection,
                    "update recycling_partners set name=%s,contact_name=%s,email=%s,phone=%s,status=%s where id=%s returning *",
                    (*values, text(payload, "id", True)),
                )
            else:
                partner = one(
                    connection,
                    "insert into recycling_partners(name,contact_name,email,phone,status) values (%s,%s,%s,%s,%s) returning *",
                    values,
                )
        return {"data": camelize(partner)}

    @router.post("/api/admin/operations/batches", status_code=201)
    def create_batch(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        items = payload.get("items")
        if (
            not isinstance(items, list)
            or not 1 <= len(items) <= 200
            or any(not isinstance(item, dict) for item in items)
        ):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        ids = [text(item, "collectionItemId", True) for item in items]
        if len(set(ids)) != len(ids):
            raise HTTPException(400, "DUPLICATE_COLLECTION_ITEM")
        weights = {
            text(item, "collectionItemId", True): amount(
                item.get("sentWeightKg"), True
            ).quantize(Decimal("0.001"))
            for item in items
        }
        if any(value <= 0 for value in weights.values()):
            raise HTTPException(400, "INVALID_OPERATION_QUANTITY")
        with connect(get_database_url()) as connection:
            partner = one(
                connection,
                "select id,name from recycling_partners where id=%s and status='active' for share",
                (text(payload, "partnerId", True),),
                "INVALID_PARTNER",
            )
            sources = query(
                connection,
                "select * from bin_collection_items where id=any(%s) order by id for update",
                (ids,),
            )
            if len(sources) != len(ids):
                raise HTTPException(404, "OPERATION_NOT_FOUND")
            if query(
                connection,
                "select collection_item_id from recycling_batch_sources where collection_item_id=any(%s)",
                (ids,),
            ):
                raise HTTPException(409, "COLLECTION_ALREADY_ALLOCATED")
            batch = one(
                connection,
                "insert into recycling_batches(partner_id,partner_name,note,created_by) values (%s,%s,%s,%s) returning id",
                (partner["id"], partner["name"], text(payload, "note"), actor["id"]),
            )
            for source in sources:
                connection.execute(
                    "insert into recycling_batch_sources(collection_item_id,batch_id) values (%s,%s)",
                    (source["id"], batch["id"]),
                )
                connection.execute(
                    "insert into recycling_batch_items(batch_id,collection_item_id,waste_type_name,sent_quantity,unit,sent_weight_kg) "
                    "values (%s,%s,%s,%s,%s,%s)",
                    (
                        batch["id"],
                        source["id"],
                        source["waste_type_name"],
                        source["quantity"],
                        source["unit"],
                        weights[source["id"]],
                    ),
                )
            result = batch_data(connection, batch["id"])
        return {"data": result}

    @router.post("/api/admin/operations/batches/{batch_id}/{action}")
    def transition_batch(
        batch_id: str,
        action: str,
        payload: dict,
        authorization: str | None = Header(default=None),
    ):
        require_admin(authorization)
        if action not in {"dispatch", "cancel"}:
            raise HTTPException(404, "OPERATION_NOT_FOUND")
        with connect(get_database_url()) as connection:
            batch = one(
                connection,
                "select * from recycling_batches where id=%s for update",
                (batch_id,),
            )
            if batch["status"] not in {"draft", "dispatched"}:
                raise HTTPException(409, "INVALID_OPERATION_STATUS")
            token = None
            if action == "dispatch":
                one(
                    connection,
                    "select id from recycling_partners where id=%s and status='active' for share",
                    (batch["partner_id"],),
                    "INVALID_PARTNER",
                )
                token = secrets.token_urlsafe(32)
                connection.execute(
                    "update recycling_batches set status='dispatched',dispatched_at=coalesce(dispatched_at,now()),"
                    "partner_token_hash=%s,token_expires_at=now()+interval '7 days' where id=%s",
                    (hashlib.sha256(token.encode()).hexdigest(), batch_id),
                )
            else:
                note = text(payload, "note", True)
                connection.execute(
                    "update recycling_batches set status='cancelled',partner_token_hash=null,note=note || %s where id=%s",
                    ("\n" + note, batch_id),
                )
                connection.execute(
                    "delete from recycling_batch_sources where batch_id=%s", (batch_id,)
                )
            result = batch_data(connection, batch_id)
        return {"data": result, "partnerToken": token}

    def authorized_batch(connection, token, lock=False):
        if not token or len(token) > 200:
            raise HTTPException(404, "HANDOVER_LINK_INVALID")
        batch = one(
            connection,
            "select * from recycling_batches where partner_token_hash=%s and status='dispatched' "
            "and token_expires_at>now()" + (" for update" if lock else ""),
            (hashlib.sha256(token.encode()).hexdigest(),),
            "HANDOVER_LINK_INVALID",
        )
        return batch

    @router.get("/api/partner/handovers")
    def partner_handover(x_handover_token: str | None = Header(default=None)):
        with connect(get_database_url()) as connection:
            batch = authorized_batch(connection, x_handover_token)
            result = batch_data(connection, batch["id"])
        return {"data": result}

    @router.post("/api/partner/handovers")
    def receive_handover(
        payload: dict, x_handover_token: str | None = Header(default=None)
    ):
        received_by, note = text(payload, "receivedBy", True), text(payload, "note")
        items = payload.get("items")
        if (
            not isinstance(items, list)
            or not 1 <= len(items) <= 200
            or any(not isinstance(item, dict) for item in items)
        ):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        ids = [text(item, "id", True) for item in items]
        if len(set(ids)) != len(ids):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(get_database_url()) as connection:
            batch = authorized_batch(connection, x_handover_token, True)
            expected = query(
                connection,
                "select * from recycling_batch_items where batch_id=%s order by id for update",
                (batch["id"],),
            )
            if set(ids) != {item["id"] for item in expected}:
                raise HTTPException(400, "INVALID_RECEIPT_ITEMS")
            incoming = {text(item, "id", True): item for item in items}
            connection.execute(
                "select set_config('ecoloop.actor_id',%s,true)",
                ("partner:" + batch["partner_id"],),
            )
            connection.execute(
                "select set_config('ecoloop.reason',%s,true)",
                (note or "Đối tác xác nhận thực nhận",),
            )
            for item in expected:
                quantity = amount(incoming[item["id"]].get("receivedQuantity"))
                weight = amount(incoming[item["id"]].get("receivedWeightKg")).quantize(
                    Decimal("0.001")
                )
                if (
                    quantity != item["sent_quantity"]
                    or weight != item["sent_weight_kg"]
                ) and not note:
                    raise HTTPException(400, "RECEIPT_DISCREPANCY_NOTE_REQUIRED")
                connection.execute(
                    "update recycling_batch_items set received_quantity=%s,received_weight_kg=%s where id=%s",
                    (quantity, weight, item["id"]),
                )
            connection.execute(
                "update recycling_batches set status='received',received_at=now(),received_by=%s,receipt_note=%s,partner_token_hash=null where id=%s",
                (received_by, note, batch["id"]),
            )
            result = batch_data(connection, batch["id"])
        return {"data": result}

    return router
