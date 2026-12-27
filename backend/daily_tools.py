"""Personal inbox, appeal review, feedback threads and the reward stock ledger."""

from fastapi import APIRouter, Header, HTTPException, Query, Request
import psycopg
import hashlib
import json
import re

from campus_operations import camelize, one, query, text


def client_request(connection, user_id, payload, kind, content):
    if payload.get("clientOwnerId", user_id) != user_id:
        raise HTTPException(409, "CLIENT_ACCOUNT_CHANGED")
    key = payload.get("clientRequestId")
    if key is None:
        return None, None, None
    if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{16,100}", key):
        raise HTTPException(400, "INVALID_CLIENT_REQUEST")
    digest = hashlib.sha256(
        json.dumps(content, sort_keys=True, ensure_ascii=False, default=str).encode()
    ).hexdigest()
    query(
        connection,
        "select pg_advisory_xact_lock(hashtextextended(%s,0))",
        (f"{kind}:{user_id}:{key}",),
    )
    rows = query(
        connection,
        "select * from client_requests where user_id=%s and kind=%s and request_key=%s",
        (user_id, kind, key),
    )
    if rows and rows[0]["payload_hash"] != digest:
        raise HTTPException(409, "CLIENT_REQUEST_CONFLICT")
    return key, digest, rows[0]["resource_id"] if rows else None


def remember_request(connection, user_id, kind, key, digest, resource_id):
    if key:
        query(
            connection,
            "insert into client_requests(user_id,kind,request_key,payload_hash,resource_id) values(%s,%s,%s,%s,%s)",
            (user_id, kind, key, digest, resource_id),
        )


def integer(value, minimum=-1_000_000, maximum=1_000_000):
    if (
        isinstance(value, bool)
        or not isinstance(value, int)
        or not minimum <= value <= maximum
    ):
        raise HTTPException(400, "INVALID_DAILY_NUMBER")
    return value


def mobile_data(connection, user_id, before=None):
    return {
        "notifications": camelize(
            query(
                connection,
                "select * from user_notifications where user_id=%s and (%s::bigint is null or id<%s) order by id desc limit 100",
                (user_id, before, before),
            )
        ),
        "unreadCount": one(
            connection,
            "select count(*) as total from user_notifications where user_id=%s and read_at is null",
            (user_id,),
        )["total"],
        "appeals": camelize(
            query(
                connection,
                "select * from submission_appeals where user_id=%s order by created_at desc",
                (user_id,),
            )
        ),
        "feedbackMessages": camelize(
            query(
                connection,
                "select m.* from feedback_messages m join feedback f on f.id=m.feedback_id where f.user_id=%s order by m.id",
                (user_id,),
            )
        ),
    }


def build_router(require_admin, require_role, connect, getdb, session_id=None):
    router = APIRouter()

    def actor(authorization):
        return require_role(authorization, {"student", "volunteer", "admin"})

    @router.post("/api/mobile/daily/push-devices")
    def device(payload: dict, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        token = text(payload, "token", True)
        if not re.fullmatch(
            r"(?:ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]", token
        ):
            raise HTTPException(400, "INVALID_PUSH_TOKEN")
        with connect(getdb()) as connection:
            sid = session_id(authorization) if session_id else None
            one(
                connection,
                "select id from auth_sessions where id=%s and user_id=%s and revoked_at is null and expires_at>now() for share",
                (sid, user["id"]),
                "SESSION_EXPIRED",
            )
            query(
                connection,
                "insert into push_devices(token,user_id,session_id) values(%s,%s,%s) on conflict(token) do update set user_id=excluded.user_id,session_id=excluded.session_id,updated_at=now(),enabled=true",
                (token, user["id"], sid),
            )
        return {"ok": True}

    @router.get("/api/mobile/daily")
    def inbox(
        before: int | None = Query(default=None, ge=1),
        authorization: str | None = Header(default=None),
    ):
        user = actor(authorization)
        with connect(getdb()) as connection:
            return {"data": mobile_data(connection, user["id"], before)}

    @router.post("/api/mobile/daily/notifications/{notification_id}/read")
    def read(notification_id: int, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        with connect(getdb()) as connection:
            row = one(
                connection,
                "update user_notifications set read_at=coalesce(read_at,now()) where id=%s and user_id=%s returning *",
                (notification_id, user["id"]),
            )
        return {"data": camelize(row)}

    @router.get("/api/admin/daily")
    def overview(authorization: str | None = Header(default=None)):
        user = require_admin(authorization)
        with connect(getdb()) as connection:
            data = mobile_data(connection, user["id"])
            data.update(
                {
                    "appeals": camelize(
                        query(
                            connection,
                            "select a.*,u.name as user_name,s.status as submission_status from submission_appeals a join users u on u.id=a.user_id join recycling_submissions s on s.id=a.submission_id order by (a.status='open') desc,a.created_at desc",
                        )
                    ),
                    "feedbacks": camelize(
                        query(
                            connection,
                            "select * from feedback order by created_at desc",
                        )
                    ),
                    "feedbackMessages": camelize(
                        query(connection, "select * from feedback_messages order by id")
                    ),
                    "rewards": camelize(
                        query(
                            connection,
                            "select id,title,stock,minimum_stock from rewards order by title",
                        )
                    ),
                    "stockMovements": camelize(
                        query(
                            connection,
                            "select m.*,r.title as reward_title from reward_stock_movements m join rewards r on r.id=m.reward_id order by m.id desc limit 500",
                        )
                    ),
                }
            )
        return {"data": data}

    @router.post("/api/mobile/daily/appeals", status_code=201)
    def appeal(payload: dict, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        message = text(payload, "message", True)
        submission_id = text(payload, "submissionId", True)
        with connect(getdb()) as connection:
            # Serialize opening/review with submission verification and other appeals.
            submission = one(
                connection,
                "select * from recycling_submissions where id=%s and user_id=%s for update",
                (submission_id, user["id"]),
            )
            if submission["status"] not in {"REJECTED", "POINT_CONFIRMED"}:
                raise HTTPException(409, "APPEAL_REQUIRES_FINAL_SUBMISSION")
            if query(
                connection,
                "select id from submission_appeals where submission_id=%s and status='open'",
                (submission_id,),
            ):
                raise HTTPException(409, "APPEAL_ALREADY_OPEN")
            row = one(
                connection,
                "insert into submission_appeals(user_id,submission_id,message) values(%s,%s,%s) returning *",
                (user["id"], submission_id, message),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/daily/appeals/{appeal_id}/resolve")
    def resolve(
        appeal_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        admin = require_admin(authorization)
        response = text(payload, "response", True)
        status = text(payload, "status", True)
        delta = integer(payload.get("pointAdjustment", 0))
        if status not in {"accepted", "rejected"} or (
            status == "rejected" and delta != 0
        ):
            raise HTTPException(400, "INVALID_APPEAL_DECISION")
        with connect(getdb()) as connection:
            initial = one(
                connection,
                "select a.submission_id,s.bin_id from submission_appeals a join recycling_submissions s on s.id=a.submission_id where a.id=%s",
                (appeal_id,),
            )
            # Same order as confirmation/collection, then appeal, then account.
            one(
                connection,
                "select id from bins where id=%s for no key update",
                (initial["bin_id"],),
            )
            one(
                connection,
                "select id from recycling_submissions where id=%s for update",
                (initial["submission_id"],),
            )
            row = one(
                connection,
                "select * from submission_appeals where id=%s for update",
                (appeal_id,),
            )
            if row["status"] != "open":
                raise HTTPException(409, "APPEAL_ALREADY_REVIEWED")
            if delta:
                account = one(
                    connection,
                    "select points from users where id=%s for update",
                    (row["user_id"],),
                )
                if account["points"] + delta < 0:
                    raise HTTPException(409, "POINT_BALANCE_WOULD_BE_NEGATIVE")
                query(
                    connection,
                    "update users set points=points+%s,updated_at=now() where id=%s",
                    (delta, row["user_id"]),
                )
                query(
                    connection,
                    "insert into point_history(user_id,submission_id,class,bin_group,action,points,source,description,admin_note,reference_type,reference_id) "
                    "values(%s,%s,'appeal','Khiếu nại','Điều chỉnh sau khiếu nại',%s,'appeal_adjustment',%s,%s,'submission_appeal',%s)",
                    (
                        row["user_id"],
                        row["submission_id"],
                        delta,
                        response,
                        response,
                        appeal_id,
                    ),
                )
            result = one(
                connection,
                "update submission_appeals set status=%s,admin_response=%s,point_adjustment=%s,reviewed_by=%s,reviewed_at=now() where id=%s returning *",
                (status, response, delta, admin["id"], appeal_id),
            )
        return {"data": camelize(result)}

    @router.post("/api/mobile/daily/feedback/{feedback_id}/messages", status_code=201)
    @router.post("/api/admin/daily/feedback/{feedback_id}/messages", status_code=201)
    def reply(
        feedback_id: str,
        payload: dict,
        request: Request,
        authorization: str | None = Header(default=None),
    ):
        user = (
            require_admin(authorization)
            if request.url.path.startswith("/api/admin/")
            else actor(authorization)
        )
        message = text(payload, "message", True)
        with connect(getdb()) as connection:
            thread = one(
                connection,
                "select * from feedback where id=%s for update",
                (feedback_id,),
            )
            if user["role"] != "admin" and thread["user_id"] != user["id"]:
                raise HTTPException(404, "FEEDBACK_NOT_FOUND")
            row = one(
                connection,
                "insert into feedback_messages(feedback_id,author_id,author_role,message) values(%s,%s,%s,%s) returning *",
                (feedback_id, user["id"], user["role"], message),
            )
            if user["role"] == "admin":
                status = payload.get("status", "in_progress")
                if status not in {"in_progress", "resolved", "rejected"}:
                    raise HTTPException(400, "INVALID_FEEDBACK_STATUS")
                query(
                    connection,
                    "update feedback set status=%s,admin_note=%s,resolved_at=case when %s='resolved' then now() else null end where id=%s",
                    (status, message, status, feedback_id),
                )
                # Every reply is delivered even if two consecutive replies contain the same text.
                if (thread["status"], thread["admin_note"]) == (status, message):
                    query(
                        connection,
                        "select notify_user(%s,%s,'feedback','Phản hồi từ quản trị viên',%s,'feedback',%s)",
                        (
                            thread["user_id"],
                            f"feedback-message:{row['id']}",
                            message,
                            feedback_id,
                        ),
                    )
                if (
                    status == "resolved"
                    and thread["category"] == "bin_full"
                    and thread["user_id"]
                ):
                    query(
                        connection,
                        "select apply_mission_event(%s,'feedback_bin_full_resolved',%s,null,1)",
                        (thread["user_id"], feedback_id),
                    )
            else:
                query(
                    connection,
                    "update feedback set status='in_progress',resolved_at=null where id=%s",
                    (feedback_id,),
                )
                query(
                    connection,
                    "select notify_admins(%s,'feedback','Tin nhắn phản hồi mới',%s,'feedback',%s)",
                    (f"feedback-message:{row['id']}", message, feedback_id),
                )
        return {"data": camelize(row)}

    @router.post("/api/admin/daily/stock/{reward_id}")
    def stock(
        reward_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        require_admin(authorization)
        reason = text(payload, "reason", True)
        with connect(getdb()) as connection:
            reward = one(
                connection, "select * from rewards where id=%s for update", (reward_id,)
            )
            if "openingStock" in payload:
                if reward["stock"] is not None:
                    raise HTTPException(409, "STOCK_ALREADY_TRACKED")
                next_stock = integer(payload["openingStock"], 0)
                kind = "opening"
            else:
                delta = integer(payload.get("delta"))
                if delta == 0 or reward["stock"] is None:
                    raise HTTPException(400, "INVALID_STOCK_MOVEMENT")
                next_stock = reward["stock"] + delta
                if next_stock < 0 or next_stock > 1_000_000:
                    raise HTTPException(409, "STOCK_WOULD_BE_INVALID")
                kind = "receipt" if delta > 0 else "issue"
            minimum = integer(payload.get("minimumStock", reward["minimum_stock"]), 0)
            query(
                connection,
                "select set_config('ecoloop.stock_kind',%s,true),set_config('ecoloop.stock_reason',%s,true)",
                (kind, reason),
            )
            row = one(
                connection,
                "update rewards set stock=%s,minimum_stock=%s,updated_at=now() where id=%s returning id,title,stock,minimum_stock",
                (next_stock, minimum, reward_id),
            )
        return {"data": camelize(row)}

    @router.get("/api/admin/daily/catalog")
    def catalog(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as connection:
            return {
                "data": {
                    "wasteTypes": camelize(
                        query(connection, "select * from waste_types order by name")
                    ),
                    "missions": camelize(
                        query(
                            connection,
                            "select m.*,exists(select 1 from mission_events e where e.mission_id=m.id) as has_progress from missions m order by created_at desc",
                        )
                    ),
                }
            }

    @router.post("/api/admin/daily/catalog/{resource}")
    def save_catalog(
        resource: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        require_admin(authorization)
        status = text(payload, "status", True)
        if status not in {"active", "inactive"}:
            raise HTTPException(400, "INVALID_CATALOG_STATUS")
        item_id = text(payload, "id") or None
        try:
            with connect(getdb()) as connection:
                if resource == "waste-types":
                    name = text(payload, "name", True)
                    unit = text(payload, "unit", True)
                    points = integer(payload.get("pointPerUnit"), 0)
                    if len(unit) > 32 or not isinstance(
                        payload.get("pointsEnabled", True), bool
                    ):
                        raise HTTPException(400, "INVALID_CATALOG_INPUT")
                    row = one(
                        connection,
                        "insert into waste_types(id,name,unit,point_per_unit,points_enabled,recycle_method,status) values(coalesce(%s,gen_random_uuid()::text),%s,%s,%s,%s,%s,%s) "
                        "on conflict(id) do update set name=excluded.name,unit=excluded.unit,point_per_unit=excluded.point_per_unit,points_enabled=excluded.points_enabled,recycle_method=excluded.recycle_method,status=excluded.status,updated_at=now() returning *",
                        (
                            item_id,
                            name,
                            unit,
                            points,
                            payload.get("pointsEnabled", True),
                            text(payload, "recycleMethod"),
                            status,
                        ),
                    )
                elif resource == "missions":
                    event = text(payload, "eventType", True)
                    if event not in {
                        "submission_confirmed",
                        "feedback_created",
                        "feedback_bin_full_resolved",
                    }:
                        raise HTTPException(400, "INVALID_MISSION_EVENT")
                    if event != "submission_confirmed" and text(
                        payload, "filterWasteTypeId"
                    ):
                        raise HTTPException(400, "INVALID_MISSION_FILTER")
                    progress_by = text(payload, "progressBy") or None
                    if progress_by not in {None, "quantity", "times", "days"}:
                        raise HTTPException(400, "INVALID_MISSION_PROGRESS")
                    row = one(
                        connection,
                        "insert into missions(id,title,description,target,reward_points,action_label,event_type,filter_waste_type_id,progress_by,status) values(coalesce(%s,gen_random_uuid()::text),%s,%s,%s,%s,%s,%s,%s,coalesce(%s,'quantity'),%s) "
                        "on conflict(id) do update set title=excluded.title,description=excluded.description,target=excluded.target,reward_points=excluded.reward_points,action_label=excluded.action_label,event_type=excluded.event_type,filter_waste_type_id=excluded.filter_waste_type_id,progress_by=coalesce(%s,missions.progress_by),status=excluded.status,updated_at=now() returning *",
                        (
                            item_id,
                            text(payload, "title", True),
                            text(payload, "description"),
                            integer(payload.get("target"), 1),
                            integer(payload.get("rewardPoints"), 0),
                            text(payload, "actionLabel") or "Tiếp tục",
                            event,
                            text(payload, "filterWasteTypeId") or None,
                            progress_by,
                            status,
                            progress_by,
                        ),
                    )
                else:
                    raise HTTPException(404, "CATALOG_NOT_FOUND")
        except psycopg.Error as error:
            if "MISSION_HAS_PROGRESS" in str(error):
                raise HTTPException(409, "MISSION_HAS_PROGRESS") from error
            if isinstance(
                error,
                (psycopg.errors.ForeignKeyViolation, psycopg.errors.CheckViolation),
            ):
                raise HTTPException(400, "INVALID_CATALOG_INPUT") from error
            raise
        return {"data": camelize(row)}

    return router
