"""Time-bound operational permissions without replacing student identity."""

from fastapi import APIRouter, Header, HTTPException
from campus_operations import query, one, camelize, text, timestamp


def capabilities(connection, user_id):
    return [
        r["permission"]
        for r in query(
            connection,
            "select distinct permission from permission_grants where user_id=%s and status='active' and starts_at<=now() and (ends_at is null or ends_at>now()) order by permission",
            (user_id,),
        )
    ]


def build_router(require_admin, current_user, connect, getdb):
    router = APIRouter()

    @router.get("/api/admin/permissions")
    def overview(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as connection:
            rows = query(
                connection,
                "select g.*,u.name as user_name,b.name as bin_name,case when g.status='revoked' then 'revoked' when g.starts_at>now() then 'scheduled' when g.ends_at<=now() then 'expired' else 'active' end as effective_status from permission_grants g join users u on u.id=g.user_id left join bins b on b.id=g.bin_id order by g.created_at desc",
            )
            return {"data": camelize(rows)}

    @router.get("/api/mobile/permissions")
    def mine(authorization: str | None = Header(default=None)):
        user = current_user(authorization)
        with connect(getdb()) as connection:
            return {
                "data": camelize(
                    query(
                        connection,
                        "select g.*,b.name as bin_name from permission_grants g left join bins b on b.id=g.bin_id where g.user_id=%s order by g.created_at desc",
                        (user["id"],),
                    )
                )
            }

    @router.post("/api/admin/permissions")
    def grant(payload: dict, authorization: str | None = Header(default=None)):
        admin = require_admin(authorization)
        permission = text(payload, "permission", True)
        if permission not in ("contribution.verify", "reward.fulfill"):
            raise HTTPException(400, "INVALID_PERMISSION")
        starts, ends = timestamp(payload, "startsAt"), timestamp(payload, "endsAt")
        if ends <= starts or (ends - starts).total_seconds() > 366 * 86400:
            raise HTTPException(400, "INVALID_PERMISSION_PERIOD")
        bin_id = text(payload, "binId", True)
        with connect(getdb()) as connection:
            one(
                connection,
                "select id from users where id=%s and status='active' and role in ('student','volunteer','teacher') for update",
                (text(payload, "userId", True),),
                "INVALID_PERMISSION_RECIPIENT",
            )
            one(
                connection,
                "select id from bins where id=%s",
                (bin_id,),
                "BIN_NOT_FOUND",
            )
            row = one(
                connection,
                "insert into permission_grants(user_id,permission,bin_id,starts_at,ends_at,granted_by,reason) values(%s,%s,%s,%s,%s,%s,%s) returning *",
                (
                    text(payload, "userId"),
                    permission,
                    bin_id,
                    starts,
                    ends,
                    admin["id"],
                    text(payload, "reason", True),
                ),
            )
            query(
                connection,
                "update auth_sessions set revoked_at=now() where user_id=%s and revoked_at is null",
                (row["user_id"],),
            )
            query(
                connection,
                "select notify_user(%s,%s,'permission','Bạn được cấp quyền nghiệp vụ',%s,'permission',%s)",
                (row["user_id"], "permission:" + row["id"], row["reason"], row["id"]),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/permissions/{grant_id}/revoke")
    def revoke(
        grant_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        admin = require_admin(authorization)
        reason = text(payload, "reason", True)
        with connect(getdb()) as connection:
            row = one(
                connection,
                "update permission_grants set status='revoked',revoked_at=now(),revoked_by=%s,revoke_reason=%s where id=%s and status='active' returning *",
                (admin["id"], reason, grant_id),
                "PERMISSION_ALREADY_REVOKED",
            )
            query(
                connection,
                "update auth_sessions set revoked_at=now() where user_id=%s and revoked_at is null",
                (row["user_id"],),
            )
            if row["permission"] == "contribution.verify":
                query(
                    connection,
                    "update duty_shifts s set status='cancelled' where volunteer_id=%s and status in ('scheduled','checked_in') and not exists(select 1 from permission_grants g where g.user_id=s.volunteer_id and g.permission='contribution.verify' and g.status='active' and (g.bin_id is null or g.bin_id=s.bin_id) and g.starts_at<=greatest(s.starts_at,now()) and (g.ends_at is null or g.ends_at>=s.ends_at))",
                    (row["user_id"],),
                )
                query(
                    connection,
                    "update recycling_submissions set status='PENDING_REVIEW',volunteer_note=coalesce(volunteer_note,'')||' — Quyền xác minh đã thu hồi; chuyển quản trị.' where verified_by=%s and status='QR_SCANNED' and not has_campus_permission(%s,'contribution.verify',bin_id)",
                    (row["user_id"], row["user_id"]),
                )
            query(
                connection,
                "select notify_user(%s,%s,'permission','Quyền nghiệp vụ đã thu hồi',%s,'permission',%s)",
                (row["user_id"], "permission-revoke:" + row["id"], reason, row["id"]),
            )
        return {"data": camelize(row)}

    return router
