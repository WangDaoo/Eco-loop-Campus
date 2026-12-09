"""Actionable work projected from domain sources; closing work never posts points."""

import json
from datetime import datetime, timezone
from fastapi import APIRouter, Header, HTTPException
from campus_operations import query, one, camelize, text, timestamp
from daily_tools import integer


def reconcile(conn):
    if not one(conn, "select pg_try_advisory_xact_lock(737418299420) as ok")["ok"]:
        return 0
    query(
        conn,
        """insert into work_items(source_type,source_id,step,title,required_permission,location_id,subject_id,excluded_users,href,due_at,priority)
    select s.source_type,s.source_id,s.step,s.title,s.required_permission,s.location_id,s.subject_id,s.excluded_users,s.href,s.created_at+make_interval(hours=>coalesce(p.hours,48)),coalesce(p.priority,2)
    from work_source_rows s left join work_queue_policies p on p.step=s.step
    on conflict(source_type,source_id,step) do update set title=excluded.title,required_permission=excluded.required_permission,location_id=excluded.location_id,excluded_users=excluded.excluded_users,href=excluded.href,
    status=case when work_items.status in ('resolved','cancelled') and work_items.acknowledged_at is null then 'open' else work_items.status end,version=work_items.version+1,updated_at=now()
    where (work_items.title,work_items.required_permission,work_items.location_id,work_items.excluded_users,work_items.href) is distinct from (excluded.title,excluded.required_permission,excluded.location_id,excluded.excluded_users,excluded.href)
      or (work_items.status in ('resolved','cancelled') and work_items.acknowledged_at is null)""",
    )
    closed = query(
        conn,
        "update work_items w set status='resolved',version=version+1,updated_at=now() where status not in ('resolved','cancelled') and not exists(select 1 from work_source_rows s where (s.source_type,s.source_id,s.step)=(w.source_type,w.source_id,w.step)) returning id",
    )
    for item in closed:
        query(
            conn,
            "insert into work_item_events(work_id,action,reason) values(%s,'source_resolved','Hồ sơ nguồn đã chuyển trạng thái')",
            (item["id"],),
        )
    reassigned = query(
        conn,
        "update work_items set assignee_id=null,status='open',version=version+1,updated_at=now() where assignee_id is not null and status not in ('resolved','cancelled') and not work_allowed(assignee_id,id) returning id",
    )
    for item in reassigned:
        query(
            conn,
            "insert into work_item_events(work_id,action,reason) values(%s,'unassigned','Người phụ trách không còn đủ quyền hoặc không còn độc lập')",
            (item["id"],),
        )
    notices = query(
        conn,
        """select w.id,w.title,w.source_id,w.due_at,u.id as recipient,case when w.due_at<=now() then 'overdue' else 'due_soon' end as stage
      from work_items w join users u on u.status='active' and (u.id=w.assignee_id or (u.role='admin' and w.due_at<=now()))
      where w.status not in ('resolved','cancelled') and w.due_at<=now()+interval '1 hour'
        and (u.role='admin' or work_allowed(u.id,w.id))
        and not exists(select 1 from work_item_notices n where n.work_id=w.id and n.recipient_id=u.id and n.due_at=w.due_at and n.stage=case when w.due_at<=now() then 'overdue' else 'due_soon' end)
      order by w.due_at,w.id,u.id limit 100""",
    )
    for n in notices:
        inserted = query(
            conn,
            "insert into work_item_notices(work_id,stage,recipient_id,due_at) values(%s,%s,%s,%s) on conflict do nothing returning work_id",
            (n["id"], n["stage"], n["recipient"], n["due_at"]),
        )
        if inserted:
            query(
                conn,
                "select notify_user(%s,%s,'work',%s,%s,'work',%s)",
                (
                    n["recipient"],
                    f"work:{n['id']}:{n['stage']}:{n['due_at'].isoformat()}",
                    "Công việc quá hạn"
                    if n["stage"] == "overdue"
                    else "Công việc sắp đến hạn",
                    n["title"],
                    n["id"],
                ),
            )
    query(
        conn,
        "update work_queue_events set processed_at=now() where processed_at is null",
    )
    return len(closed) + len(reassigned) + len(notices)


def visible_clause(actor):
    return (
        ("true", [])
        if actor["role"] == "admin"
        else ("(required_permission<>'admin' and work_allowed(%s,id))", [actor["id"]])
    )


def build_router(require_admin, current_user, connect, getdb):
    router = APIRouter()

    @router.get("/api/admin/work-health")
    def health(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        from work_queue_worker import status

        with connect(getdb()) as conn:
            pending = one(
                conn,
                "select count(*) as n from work_queue_events where processed_at is null",
            )["n"]
        return {
            "data": {
                **status,
                "pendingEvents": pending,
                "mode": "background" if status["running"] else "on_demand",
            }
        }

    @router.get("/api/admin/work")
    @router.get("/api/mobile/work")
    def listing(
        status: str = "",
        mine: bool = False,
        unassigned: bool = False,
        overdue: bool = False,
        locationId: str = "",
        sourceType: str = "",
        assigneeId: str = "",
        priority: int = 0,
        search: str = "",
        cursor: str = "",
        limit: int = 25,
        authorization: str | None = Header(default=None),
    ):
        actor = current_user(authorization)
        if limit < 1 or limit > 100 or len(search) > 200:
            raise HTTPException(400, "INVALID_WORK_FILTER")
        where, params = visible_clause(actor)
        conditions = [where]
        if status:
            if status not in (
                "open",
                "in_progress",
                "waiting",
                "blocked",
                "resolved",
                "cancelled",
            ):
                raise HTTPException(400, "INVALID_WORK_FILTER")
            conditions.append("status=%s")
            params.append(status)
        else:
            conditions.append("status not in ('resolved','cancelled')")
        if mine:
            conditions.append("assignee_id=%s")
            params.append(actor["id"])
        if unassigned:
            conditions.append("assignee_id is null")
        if overdue:
            conditions.append("due_at<=now()")
        if locationId:
            conditions.append("location_id=%s")
            params.append(locationId)
        if sourceType:
            conditions.append("source_type=%s")
            params.append(sourceType)
        if assigneeId:
            conditions.append("assignee_id=%s")
            params.append(assigneeId)
        if priority:
            if priority not in (1, 2, 3):
                raise HTTPException(400, "INVALID_WORK_FILTER")
            conditions.append("priority=%s")
            params.append(priority)
        if search:
            conditions.append("(title ilike %s or source_id ilike %s)")
            params.extend(["%" + search + "%"] * 2)
        with connect(getdb()) as conn:
            # Reconcile at entry as well as in the worker: the board is useful before push is configured.
            reconcile(conn)
            stats = one(
                conn,
                "select count(*) as total,count(*) filter(where assignee_id=%s) as mine,count(*) filter(where assignee_id is null) as unassigned,count(*) filter(where due_at<=now()) as overdue from work_items where "
                + " and ".join(conditions),
                [actor["id"], *params],
            )
            if cursor:
                try:
                    c = json.loads(cursor)
                    if len(cursor) > 300 or not isinstance(c, list) or len(c) != 2:
                        raise ValueError()
                    when = datetime.fromisoformat(c[0])
                    identifier = str(c[1])
                    if when.tzinfo is None:
                        raise ValueError()
                except (ValueError, TypeError, IndexError):
                    raise HTTPException(400, "INVALID_WORK_CURSOR")
                conditions.append("(due_at,id)>(%s,%s)")
                params.extend([when, identifier])
            rows = query(
                conn,
                "select * from work_items where "
                + " and ".join(conditions)
                + " order by due_at,id limit %s",
                [*params, limit + 1],
            )
            page = rows[:limit]
            next_cursor = (
                json.dumps([page[-1]["due_at"].isoformat(), page[-1]["id"]])
                if len(rows) > limit
                else None
            )
        return {
            "data": camelize(page),
            "stats": camelize(stats),
            "nextCursor": next_cursor,
        }

    @router.get("/api/admin/work/{work_id}")
    @router.get("/api/mobile/work/{work_id}")
    def detail(work_id: str, authorization: str | None = Header(default=None)):
        actor = current_user(authorization)
        where, params = visible_clause(actor)
        with connect(getdb()) as conn:
            row = one(
                conn,
                "select * from work_items where id=%s and " + where,
                [work_id, *params],
                "WORK_NOT_FOUND",
            )
            row["events"] = query(
                conn,
                "select * from work_item_events where work_id=%s order by id",
                (work_id,),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/work/{work_id}/{action}")
    @router.post("/api/mobile/work/{work_id}/{action}")
    def action(
        work_id: str,
        action: str,
        payload: dict,
        authorization: str | None = Header(default=None),
    ):
        actor = current_user(authorization)
        reason = text(payload, "reason", True)
        version = integer(payload.get("version"), 1, 1000000000)
        if action not in ("assign", "claim", "schedule", "state", "acknowledge"):
            raise HTTPException(404, "OPERATION_NOT_FOUND")
        with connect(getdb()) as conn:
            reconcile(conn)
            row = one(
                conn,
                "select * from work_items where id=%s for update",
                (work_id,),
                "WORK_NOT_FOUND",
            )
            if row["version"] != version:
                raise HTTPException(409, "WORK_VERSION_CONFLICT")
            if row["status"] in ("resolved", "cancelled"):
                raise HTTPException(409, "WORK_ALREADY_CLOSED")
            allowed = one(
                conn, "select work_allowed(%s,%s) as ok", (actor["id"], work_id)
            )["ok"]
            if action == "assign":
                if actor["role"] != "admin":
                    raise HTTPException(403, "WORK_FORBIDDEN")
                assignee = text(payload, "assigneeId", True)
                if not one(
                    conn, "select work_allowed(%s,%s) as ok", (assignee, work_id)
                )["ok"]:
                    raise HTTPException(403, "WORK_INVALID_ASSIGNEE")
                row = one(
                    conn,
                    "update work_items set assignee_id=%s,status='open',version=version+1,updated_at=now() where id=%s returning *",
                    (assignee, work_id),
                )
                query(
                    conn,
                    "select notify_user(%s,%s,'work','Bạn được phân công công việc',%s,'work',%s)",
                    (
                        assignee,
                        "work-assign:" + work_id + ":" + str(row["version"]),
                        row["title"],
                        work_id,
                    ),
                )
            elif action == "claim":
                if not allowed:
                    raise HTTPException(403, "WORK_FORBIDDEN")
                if row["assignee_id"] not in (None, actor["id"]):
                    raise HTTPException(409, "WORK_ALREADY_ASSIGNED")
                row = one(
                    conn,
                    "update work_items set assignee_id=%s,status='in_progress',version=version+1,updated_at=now() where id=%s returning *",
                    (actor["id"], work_id),
                )
            elif action == "schedule":
                if actor["role"] != "admin":
                    raise HTTPException(403, "WORK_FORBIDDEN")
                due = timestamp(payload, "dueAt")
                if due <= datetime.now(timezone.utc):
                    raise HTTPException(400, "INVALID_OPERATION_TIME")
                row = one(
                    conn,
                    "update work_items set due_at=%s,priority=%s,version=version+1,updated_at=now() where id=%s returning *",
                    (
                        due,
                        integer(payload.get("priority", row["priority"]), 1, 3),
                        work_id,
                    ),
                )
            elif action == "state":
                if not allowed or (
                    actor["role"] != "admin" and row["assignee_id"] != actor["id"]
                ):
                    raise HTTPException(403, "WORK_FORBIDDEN")
                state = text(payload, "status", True)
                if state not in ("open", "in_progress", "waiting", "blocked"):
                    raise HTTPException(400, "WORK_DOMAIN_ACTION_REQUIRED")
                row = one(
                    conn,
                    "update work_items set status=%s,version=version+1,updated_at=now() where id=%s returning *",
                    (state, work_id),
                )
            else:
                if (
                    actor["role"] != "admin"
                    or not allowed
                    or row["source_type"] != "permission"
                    or row["step"] == "review_legacy"
                ):
                    raise HTTPException(403, "WORK_DOMAIN_ACTION_REQUIRED")
                row = one(
                    conn,
                    "update work_items set status='resolved',acknowledged_at=now(),version=version+1,updated_at=now() where id=%s returning *",
                    (work_id,),
                )
            query(
                conn,
                "insert into work_item_events(work_id,actor_id,action,reason,data) values(%s,%s,%s,%s,%s::jsonb)",
                (
                    work_id,
                    actor["id"],
                    action,
                    reason,
                    json.dumps(
                        {
                            "version": row["version"],
                            "assigneeId": row["assignee_id"],
                            "status": row["status"],
                            "dueAt": str(row["due_at"]),
                        }
                    ),
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/work-policies")
    def policy(payload: dict, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        reason = text(payload, "reason", True)
        with connect(getdb()) as conn:
            query(conn, "select set_config('ecoloop.reason',%s,true)", (reason,))
            row = one(
                conn,
                "update work_queue_policies set hours=%s,priority=%s where step=%s returning *",
                (
                    integer(payload.get("hours"), 1, 720),
                    integer(payload.get("priority", 2), 1, 3),
                    text(payload, "step", True),
                ),
            )
        return {"data": camelize(row)}

    return router
