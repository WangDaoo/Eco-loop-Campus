"""Evidence-based recognition periods and linked benefit reconciliation."""

import json
import re
from datetime import datetime, timezone, timedelta
import psycopg
from fastapi import APIRouter, Header, HTTPException, Request
from campus_operations import query, one, text, timestamp, camelize
from daily_tools import integer
from benefit_workflows import request_award, revoke_batch, notify


def score_user(connection, user_id, period):
    rows = query(
        connection,
        "select id,source_kind,source_id,points from recognition_evidence where user_id=%s and status='valid' and occurred_at>=%s and occurred_at<%s order by id for share",
        (user_id, period["starts_at"], period["ends_at"]),
    )
    shifts = query(
        connection,
        "select id from duty_shifts where volunteer_id=%s and status='completed' and checked_in_at is not null and checked_out_at is not null and checked_out_at>=starts_at and checked_out_at>= %s and checked_out_at<%s order by id for share",
        (user_id, period["starts_at"], period["ends_at"]),
    )
    return {
        "points": sum(r["points"] for r in rows),
        "submissions": len(
            {r["source_id"] for r in rows if r["source_kind"] == "qr_submission"}
        ),
        "shifts": len(shifts),
        "evidence": {
            "pointEvidence": [r["id"] for r in rows],
            "dutyShifts": [r["id"] for r in shifts],
        },
    }


def issue(
    connection,
    user_id,
    definition_id,
    period_id,
    actor_id,
    reference,
    reason,
    supersedes=None,
):
    query(
        connection,
        "select pg_advisory_xact_lock(hashtextextended(%s,0))",
        ("recognition-user:" + user_id,),
    )
    definition = one(
        connection,
        "select * from recognition_definitions where id=%s for share",
        (definition_id,),
    )
    period = one(
        connection,
        "select * from recognition_periods where id=%s for share",
        (period_id,),
    )
    one(
        connection,
        "select id from users where id=%s and status='active' and role<>'admin' for update",
        (user_id,),
        "INVALID_AWARD_RECIPIENT",
    )
    if user_id == actor_id:
        raise HTTPException(403, "SELF_AWARD_FORBIDDEN")
    existing = query(
        connection, "select * from recognition_awards where reference=%s", (reference,)
    )
    if existing:
        if (
            existing[0]["user_id"],
            existing[0]["definition_id"],
            existing[0]["period_id"],
        ) != (user_id, definition_id, period_id):
            raise HTTPException(409, "CLIENT_REQUEST_CONFLICT")
        return existing[0]
    if definition["status"] != "published" or period["status"] != "closed":
        raise HTTPException(409, "RECOGNITION_NOT_READY")
    query(
        connection,
        "update recognition_awards set status='expired' where user_id=%s and definition_id=%s and period_id=%s and status in ('issued','suspended') and expires_at<=now()",
        (user_id, definition_id, period_id),
    )
    previous = query(
        connection,
        "select * from recognition_awards where user_id=%s and definition_id=%s and period_id=%s order by issued_at desc,id desc",
        (user_id, definition_id, period_id),
    )
    if previous:
        prior = previous[0]
        if prior["status"] in ("issued", "suspended"):
            raise HTTPException(409, "AWARD_ALREADY_ISSUED")
        if supersedes != prior["id"]:
            raise HTTPException(409, "EXPLICIT_REISSUE_REQUIRED")
    elif supersedes:
        raise HTTPException(400, "INVALID_REISSUE_SOURCE")
    score = one(
        connection,
        "select * from recognition_period_scores where period_id=%s and user_id=%s",
        (period_id, user_id),
        "NO_RECOGNITION_EVIDENCE",
    )
    if score[definition["metric"]] < definition["threshold"]:
        raise HTTPException(409, "RECOGNITION_THRESHOLD_NOT_MET")
    evidence_ids = score["evidence"]["pointEvidence"]
    if query(
        connection,
        "select id from recognition_evidence where id=any(%s) and status='void'",
        (evidence_ids,),
    ):
        raise HTTPException(409, "RECOGNITION_EVIDENCE_VOID")
    row = one(
        connection,
        "insert into recognition_awards(user_id,definition_id,period_id,evidence,score,criteria_snapshot,issued_by,expires_at,reason,reference,supersedes) values(%s,%s,%s,%s::jsonb,%s,%s::jsonb,%s,%s,%s,%s,%s) returning *",
        (
            user_id,
            definition_id,
            period_id,
            json.dumps(score["evidence"]),
            score[definition["metric"]],
            json.dumps(definition, default=str),
            actor_id,
            datetime.now(timezone.utc) + timedelta(days=definition["valid_days"]),
            reason,
            reference,
            supersedes,
        ),
    )
    notify(
        connection,
        user_id,
        "recognition:" + row["id"],
        "Bạn được cấp danh hiệu",
        definition["title"],
        row["id"],
    )
    return row


def recall_linked(connection, award_id, actor_id, reason):
    # Program-first lock order matches award approval to avoid deadlocks.
    requests = query(
        connection,
        "select id,program_id from reward_award_requests where source_kind='badge_award' and split_part(source_reference,':',1)=%s order by program_id,id",
        (award_id,),
    )
    for item in requests:
        one(
            connection,
            "select id from reward_programs where id=%s for update",
            (item["program_id"],),
        )
        row = one(
            connection,
            "select * from reward_award_requests where id=%s for update",
            (item["id"],),
        )
        if row["status"] == "pending":
            query(
                connection,
                "update reward_award_requests set status='rejected',reviewed_by=%s,review_note=%s,reviewed_at=now() where id=%s",
                (actor_id, reason, row["id"]),
            )
        elif row["status"] == "approved":
            revoke_batch(connection, row["batch_id"], actor_id, reason)


def build_router(require_admin, current_user, connect, getdb):
    router = APIRouter()

    @router.get("/api/admin/recognition")
    def overview(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as conn:
            data = {
                key: query(conn, statement)
                for key, statement in {
                    "definitions": "select * from recognition_definitions order by code,version desc",
                    "periods": "select * from recognition_periods order by ends_at desc",
                    "scores": "select * from recognition_period_scores order by period_id,rank,user_id limit 1000",
                    "awards": "select a.*,u.name as user_name,case when a.status in ('issued','suspended') and a.expires_at<=now() then 'expired' else a.status end as effective_status from recognition_awards a join users u on u.id=a.user_id order by a.issued_at desc limit 500",
                    "benefits": "select * from recognition_benefits order by created_at desc",
                    "evidence": "select * from recognition_evidence order by id desc limit 1000",
                    "reconciliations": "select * from benefit_reconciliations order by created_at desc limit 500",
                    "jobs": "select j.*,coalesce((select jsonb_agg(to_jsonb(r) order by user_id) from lifecycle_bulk_results r where r.job_id=j.id),'[]'::jsonb) as results from lifecycle_bulk_jobs j order by created_at desc limit 100",
                }.items()
            }
        return {"data": camelize(data)}

    @router.get("/api/mobile/recognition")
    def mine(request: Request, authorization: str | None = Header(default=None)):
        user = current_user(authorization)
        with connect(getdb()) as conn:
            awards = query(
                conn,
                "select a.*,d.title,p.title as period_title,case when a.status in ('issued','suspended') and a.expires_at<=now() then 'expired' else a.status end as effective_status from recognition_awards a join recognition_definitions d on d.id=a.definition_id join recognition_periods p on p.id=a.period_id where user_id=%s order by issued_at desc",
                (user["id"],),
            )
            for award in awards:
                award["verification_url"] = (
                    str(request.base_url)
                    + "api/recognition/verify/"
                    + award["verification_code"]
                )
            points = one(
                conn,
                "select coalesce(sum(points),0)::integer as points from recognition_evidence where user_id=%s and status='valid'",
                (user["id"],),
            )["points"]
            scores = query(
                conn,
                "select s.*,p.title as period_title from recognition_period_scores s join recognition_periods p on p.id=s.period_id where s.user_id=%s order by p.ends_at desc",
                (user["id"],),
            )
        return {
            "data": camelize(
                {"awards": awards, "achievementPoints": points, "scores": scores}
            )
        }

    @router.get("/api/recognition/verify/{code}")
    def verify(code: str):
        if not re.fullmatch("[a-f0-9]{32}", code):
            raise HTTPException(404, "AWARD_NOT_PUBLIC")
        with connect(getdb()) as conn:
            row = one(
                conn,
                "select a.id,d.title,p.title as period_title,a.issued_at,a.expires_at,case when a.status in ('issued','suspended') and a.expires_at<=now() then 'expired' else a.status end as status from recognition_awards a join recognition_definitions d on d.id=a.definition_id join recognition_periods p on p.id=a.period_id where a.verification_code=%s and a.public_visible",
                (code,),
                "AWARD_NOT_PUBLIC",
            )
        return {"data": camelize(row)}

    @router.post("/api/mobile/recognition/{award_id}/visibility")
    def visibility(
        award_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        user = current_user(authorization)
        visible = payload.get("visible")
        if not isinstance(visible, bool):
            raise HTTPException(400, "INVALID_OPERATION_INPUT")
        with connect(getdb()) as conn:
            row = one(
                conn,
                "update recognition_awards set public_visible=%s where id=%s and user_id=%s returning id,public_visible,verification_code",
                (visible, award_id, user["id"]),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/definitions")
    def definition(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        code = text(payload, "code", True)
        metric = text(payload, "metric", True)
        if not re.fullmatch("[a-z0-9_-]{2,80}", code) or metric not in (
            "points",
            "submissions",
            "shifts",
        ):
            raise HTTPException(400, "INVALID_RECOGNITION_CRITERIA")
        with connect(getdb()) as conn:
            query(
                conn,
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                ("recognition:" + code,),
            )
            version = one(
                conn,
                "select coalesce(max(version),0)+1 as n from recognition_definitions where code=%s",
                (code,),
            )["n"]
            row = one(
                conn,
                "insert into recognition_definitions(code,version,title,metric,threshold,valid_days,created_by) values(%s,%s,%s,%s,%s,%s,%s) returning *",
                (
                    code,
                    version,
                    text(payload, "title", True),
                    metric,
                    integer(payload.get("threshold"), 1, 1000000000),
                    integer(payload.get("validDays", 365), 1, 3650),
                    actor["id"],
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/definitions/{definition_id}/retire")
    def retire(definition_id: str, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as conn:
            row = one(
                conn,
                "update recognition_definitions set status='retired' where id=%s returning *",
                (definition_id,),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/periods")
    def period(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        start, end = timestamp(payload, "startsAt"), timestamp(payload, "endsAt")
        if start >= end:
            raise HTTPException(400, "INVALID_OPERATION_TIME")
        with connect(getdb()) as conn:
            row = one(
                conn,
                "insert into recognition_periods(title,starts_at,ends_at,created_by) values(%s,%s,%s,%s) returning *",
                (text(payload, "title", True), start, end, actor["id"]),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/periods/{period_id}/close")
    def close(period_id: str, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            period = one(
                conn,
                "select * from recognition_periods where id=%s for update",
                (period_id,),
            )
            if period["status"] == "closed":
                return {"data": camelize(period)}
            if period["ends_at"] > datetime.now(timezone.utc):
                raise HTTPException(409, "PERIOD_NOT_ENDED")
            # Half-open time window and stable ties: equal points share rank.
            users = query(
                conn,
                "select id from users where status='active' and role<>'admin' order by id",
            )
            scores = [(u["id"], score_user(conn, u["id"], period)) for u in users]
            ranking = {
                value: rank + 1
                for rank, value in enumerate(
                    sorted({s["points"] for _, s in scores}, reverse=True)
                )
            }
            for uid, score in scores:
                query(
                    conn,
                    "insert into recognition_period_scores(period_id,user_id,points,submissions,shifts,rank,evidence) values(%s,%s,%s,%s,%s,%s,%s::jsonb)",
                    (
                        period_id,
                        uid,
                        score["points"],
                        score["submissions"],
                        score["shifts"],
                        ranking[score["points"]],
                        json.dumps(score["evidence"]),
                    ),
                )
            period = one(
                conn,
                "update recognition_periods set status='closed',closed_by=%s,closed_at=now() where id=%s returning *",
                (actor["id"], period_id),
            )
        return {"data": camelize(period)}

    @router.post("/api/admin/recognition/awards")
    def award(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            row = issue(
                conn,
                text(payload, "userId", True),
                text(payload, "definitionId", True),
                text(payload, "periodId", True),
                actor["id"],
                text(payload, "reference", True),
                text(payload, "reason", True),
                payload.get("supersedes") or None,
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/awards/{award_id}/status")
    def status(
        award_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        target = text(payload, "status", True)
        reason = text(payload, "reason", True)
        if target not in ("suspended", "revoked", "issued"):
            raise HTTPException(400, "INVALID_AWARD_STATUS")
        with connect(getdb()) as conn:
            # Same advisory lock used by benefit creation; program locks before award locks.
            query(
                conn,
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                ("award:" + award_id,),
            )
            if target in ("suspended", "revoked"):
                recall_linked(conn, award_id, actor["id"], reason)
            row = one(
                conn,
                "select * from recognition_awards where id=%s for update",
                (award_id,),
            )
            if row["user_id"] == actor["id"]:
                raise HTTPException(403, "SELF_AWARD_FORBIDDEN")
            if row["status"] in ("revoked", "expired") or row[
                "expires_at"
            ] <= datetime.now(timezone.utc):
                raise HTTPException(409, "EXPLICIT_REISSUE_REQUIRED")
            if target == "issued" and row["status"] != "suspended":
                raise HTTPException(409, "INVALID_AWARD_STATUS")
            if target == "issued" and query(
                conn,
                "select id from recognition_evidence where id=any(%s) and status='void'",
                (row["evidence"]["pointEvidence"],),
            ):
                raise HTTPException(409, "RECOGNITION_EVIDENCE_VOID")
            row = one(
                conn,
                "update recognition_awards set status=%s,changed_by=%s,changed_at=now(),reason=%s where id=%s returning *",
                (target, actor["id"], reason, award_id),
            )
            notify(
                conn,
                row["user_id"],
                "recognition-change:" + award_id + ":" + target,
                "Danh hiệu thay đổi hiệu lực",
                reason,
                award_id,
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/evidence/{evidence_id}/void")
    def void(
        evidence_id: int,
        payload: dict,
        authorization: str | None = Header(default=None),
    ):
        actor = require_admin(authorization)
        reason = text(payload, "reason", True)
        with connect(getdb()) as conn:
            # Serialize against issuance before invalidating immutable snapshots.
            evidence = one(
                conn,
                "select user_id from recognition_evidence where id=%s",
                (evidence_id,),
            )
            query(
                conn,
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                ("recognition-user:" + evidence["user_id"],),
            )
            awards = query(
                conn,
                "select id from recognition_awards where user_id=%s and evidence->'pointEvidence' @> %s::jsonb and status in ('issued','suspended') order by id",
                (evidence["user_id"], json.dumps([evidence_id])),
            )
            for row in awards:
                query(
                    conn,
                    "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                    ("award:" + row["id"],),
                )
                recall_linked(conn, row["id"], actor["id"], reason)
                query(
                    conn,
                    "update recognition_awards set status='suspended',reason=%s,changed_by=%s,changed_at=now() where id=%s",
                    (reason, actor["id"], row["id"]),
                )
            one(
                conn,
                "update recognition_evidence set status='void',review_reason=%s,reviewed_by=%s where id=%s returning id",
                (reason, actor["id"], evidence_id),
            )
        return {"data": {"id": evidence_id, "status": "void"}}

    @router.post("/api/admin/recognition/benefits")
    def benefit(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            definition_id = text(payload, "definitionId", True)
            program_id = text(payload, "programId", True)
            one(
                conn,
                "select id from recognition_definitions where id=%s and status='published'",
                (definition_id,),
            )
            one(
                conn,
                "select id from reward_programs where id=%s and status='active'",
                (program_id,),
            )
            existing = query(
                conn,
                "select * from recognition_benefits where definition_id=%s and program_id=%s",
                (definition_id, program_id),
            )
            row = (
                existing[0]
                if existing
                else one(
                    conn,
                    "insert into recognition_benefits(definition_id,program_id,created_by) values(%s,%s,%s) returning *",
                    (definition_id, program_id, actor["id"]),
                )
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/awards/{award_id}/benefits")
    def claim(
        award_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            query(
                conn,
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                ("award:" + award_id,),
            )
            row = one(
                conn,
                "select * from recognition_awards where id=%s and status='issued' and expires_at>now()",
                (award_id,),
                "BADGE_BENEFIT_INELIGIBLE",
            )
            benefit = one(
                conn,
                "select * from recognition_benefits where id=%s and definition_id=%s",
                (text(payload, "benefitId", True), row["definition_id"]),
                "BADGE_BENEFIT_INELIGIBLE",
            )
            result = request_award(
                conn,
                benefit["program_id"],
                row["user_id"],
                actor["id"],
                award_id + ":" + benefit["id"],
                text(payload, "reason", True),
                "badge_award",
            )
        return {"data": camelize(result)}

    @router.post("/api/admin/recognition/bulk")
    def bulk(payload: dict, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        reference = text(payload, "reference", True)
        kind = text(payload, "kind", True)
        users = payload.get("userIds", [])
        if (
            kind not in ("recognition", "reward")
            or not isinstance(users, list)
            or not 1 <= len(users) <= 200
            or any(not isinstance(u, str) or not u for u in users)
        ):
            raise HTTPException(400, "INVALID_BULK_INPUT")
        content = {
            k: payload[k]
            for k in ("definitionId", "periodId", "programId", "reason")
            if k in payload
        }
        text(content, "reason", True)
        with connect(getdb()) as conn:
            query(
                conn,
                "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                ("bulk:" + reference,),
            )
            existing = query(
                conn,
                "select * from lifecycle_bulk_jobs where reference=%s",
                (reference,),
            )
            if existing:
                row = existing[0]
                old = [
                    r["user_id"]
                    for r in query(
                        conn,
                        "select user_id from lifecycle_bulk_results where job_id=%s order by user_id",
                        (row["id"],),
                    )
                ]
                if (
                    row["payload"] != content
                    or row["kind"] != kind
                    or old != sorted(set(users))
                ):
                    raise HTTPException(409, "CLIENT_REQUEST_CONFLICT")
            else:
                row = one(
                    conn,
                    "insert into lifecycle_bulk_jobs(reference,kind,payload,created_by) values(%s,%s,%s::jsonb,%s) returning *",
                    (reference, kind, json.dumps(content), actor["id"]),
                )
                for uid in sorted(set(users)):
                    one(
                        conn,
                        "select id from users where id=%s",
                        (uid,),
                        "USER_NOT_FOUND",
                    )
                    query(
                        conn,
                        "insert into lifecycle_bulk_results(job_id,user_id) values(%s,%s)",
                        (row["id"], uid),
                    )
        return {"data": camelize(row)}

    @router.post("/api/admin/recognition/bulk/{job_id}/run")
    def run(job_id: str, authorization: str | None = Header(default=None)):
        actor = require_admin(authorization)
        with connect(getdb()) as conn:
            job = one(
                conn,
                "select * from lifecycle_bulk_jobs where id=%s for update",
                (job_id,),
            )
            payload = job["payload"]
            for row in query(
                conn,
                "select * from lifecycle_bulk_results where job_id=%s and status<>'success' order by user_id",
                (job_id,),
            ):
                try:
                    with conn.transaction():
                        if job["kind"] == "recognition":
                            resource = issue(
                                conn,
                                row["user_id"],
                                text(payload, "definitionId", True),
                                text(payload, "periodId", True),
                                actor["id"],
                                "bulk:" + job_id + ":" + row["user_id"],
                                text(payload, "reason", True),
                            )
                        else:
                            resource = request_award(
                                conn,
                                text(payload, "programId", True),
                                row["user_id"],
                                actor["id"],
                                "bulk:" + job_id + ":" + row["user_id"],
                                text(payload, "reason", True),
                            )
                    query(
                        conn,
                        "update lifecycle_bulk_results set status='success',resource_id=%s,result='',attempts=attempts+1 where job_id=%s and user_id=%s",
                        (resource["id"], job_id, row["user_id"]),
                    )
                except (HTTPException, psycopg.errors.RaiseException) as error:
                    detail = (
                        str(error.detail)
                        if isinstance(error, HTTPException)
                        else str(error).splitlines()[0]
                    )
                    query(
                        conn,
                        "update lifecycle_bulk_results set status='failed',result=%s,attempts=attempts+1 where job_id=%s and user_id=%s",
                        (detail, job_id, row["user_id"]),
                    )
            results = query(
                conn,
                "select * from lifecycle_bulk_results where job_id=%s order by user_id",
                (job_id,),
            )
        return {"data": camelize(results)}

    @router.post("/api/admin/recognition/reconciliations/{case_id}/resolve")
    def reconcile(
        case_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        actor = require_admin(authorization)
        status = text(payload, "status", True)
        reason = text(payload, "reason", True)
        if status not in ("returned", "waived"):
            raise HTTPException(400, "INVALID_RECONCILIATION_STATUS")
        with connect(getdb()) as conn:
            row = one(
                conn,
                "select * from benefit_reconciliations where id=%s for update",
                (case_id,),
            )
            if row["user_id"] == actor["id"] or row["created_by"] == actor["id"]:
                raise HTTPException(403, "INDEPENDENT_APPROVAL_REQUIRED")
            if row["status"] != "open":
                return {"data": camelize(row)}
            if status == "returned":
                one(
                    conn,
                    "select id from reward_redemption_batches where id=%s and status='returned'",
                    (row["batch_id"],),
                    "RETURN_PROCESS_REQUIRED",
                )
            row = one(
                conn,
                "update benefit_reconciliations set status=%s,resolution=%s,reviewed_by=%s,reviewed_at=now() where id=%s returning *",
                (status, reason, actor["id"], case_id),
            )
        return {"data": camelize(row)}

    return router
