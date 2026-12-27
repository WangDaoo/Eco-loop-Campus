"""Campus campaigns, sponsor evidence, moderated communities and measured impact."""

from datetime import timedelta
from decimal import Decimal
import hashlib
import hmac
import json
import csv
import io
import secrets
from urllib.parse import urlparse

from fastapi import APIRouter, Header, HTTPException
from fastapi.responses import Response

from campus_operations import camelize, one, query, text, timestamp, amount
from daily_tools import integer


def nullable_text(payload, key):
    return None if payload.get(key) is None else text(payload, key) or None


def impact_report(connection):
    quantities = query(
        connection,
        "select unit,sum(actual_quantity) as quantity,count(*) as submissions from recycling_submissions where status='POINT_CONFIRMED' group by unit order by unit",
    )
    receipts = query(
        connection,
        "select i.id,i.waste_type_name,c.waste_type_id,i.received_weight_kg,b.received_at,f.id as factor_id,f.kg_co2_per_kg,f.source_url,f.methodology "
        "from recycling_batch_items i join recycling_batches b on b.id=i.batch_id join bin_collection_items c on c.id=i.collection_item_id "
        "left join lateral(select * from impact_factors where waste_type_id=c.waste_type_id and effective_from<=b.received_at order by effective_from desc limit 1) f on true "
        "where b.status='received' order by b.received_at desc,i.id",
    )
    measured = sum(
        (r["received_weight_kg"] or Decimal(0) for r in receipts), Decimal(0)
    )
    covered = sum(
        (r["received_weight_kg"] or Decimal(0) for r in receipts if r["factor_id"]),
        Decimal(0),
    )
    estimate = sum(
        (
            (r["received_weight_kg"] or Decimal(0)) * r["kg_co2_per_kg"]
            for r in receipts
            if r["factor_id"]
        ),
        Decimal(0),
    )
    return camelize(
        {
            "confirmedByUnit": quantities,
            "receivedWeightKg": measured,
            "estimatedWeightKg": covered,
            "unestimatedWeightKg": measured - covered,
            "estimatedCo2Kg": estimate
            if any(r["factor_id"] for r in receipts)
            else None,
            "receipts": receipts,
            "methodology": "Khối lượng thực nhận từ lô đối tác đã xác nhận. CO2 là ước tính theo hệ số có hiệu lực tại thời điểm thực nhận.",
        }
    )


def campaign_rows(connection, user_id):
    rows = query(
        connection,
        "select c.*,exists(select 1 from campaign_memberships m where m.campaign_id=c.id and m.user_id=%s and m.left_at is null) as joined, "
        "(select count(distinct user_id) from campaign_memberships where campaign_id=c.id) as participant_count, "
        "(select count(*) from campaign_memberships where campaign_id=c.id and left_at is null) as active_participant_count "
        "from campaigns c order by c.starts_at desc",
        (user_id,),
    )
    progress = query(
        connection,
        "select c.id as campaign_id,s.unit,sum(s.actual_quantity) as quantity,count(*) as submissions from campaigns c "
        "join recycling_submissions s on s.created_at>=c.starts_at and s.created_at<c.ends_at "
        "and (c.waste_type_id is null or c.waste_type_id=s.waste_type_id) and s.status='POINT_CONFIRMED' "
        "where exists(select 1 from campaign_memberships m where m.campaign_id=c.id and m.user_id=s.user_id and m.joined_at<=s.created_at and (m.left_at is null or s.created_at<m.left_at)) "
        "group by c.id,s.unit",
    )
    funding = query(
        connection,
        "select campaign_id,kind,sum(amount_vnd) as amount from campaign_funding where voided_at is null group by campaign_id,kind",
    )
    for row in rows:
        row["progress"] = [p for p in progress if p["campaign_id"] == row["id"]]
        row["funding"] = {
            kind: next(
                (
                    f["amount"]
                    for f in funding
                    if f["campaign_id"] == row["id"] and f["kind"] == kind
                ),
                0,
            )
            for kind in ("pledge", "receipt", "expense")
        }
    return camelize(rows)


def community_data(connection, user):
    admin = user["role"] == "admin"
    groups = query(
        connection,
        "select g.*,exists(select 1 from community_members m where m.group_id=g.id and m.user_id=%s) as joined,(select count(*) from community_members m where m.group_id=g.id) as member_count from community_groups g where (%s or g.status='active') order by g.name",
        (user["id"], admin),
    )
    messages = query(
        connection,
        "select m.*,u.name as author_name from community_messages m join users u on u.id=m.user_id join community_groups g on g.id=m.group_id "
        "where (%s or g.status='active') and (%s or m.status='published' or m.user_id=%s) "
        "and (m.parent_id is null or exists(select 1 from community_messages p where p.id=m.parent_id and (%s or p.status='published' or p.user_id=%s))) "
        "order by (m.status='pending' and %s) desc,m.created_at desc limit 500",
        (admin, admin, user["id"], admin, user["id"], admin),
    )
    if not admin:
        for message in messages:
            if message["user_id"] != user["id"]:
                message["moderation_note"] = ""
                message["moderated_by"] = None
    return {"groups": camelize(groups), "messages": camelize(messages)}


def build_router(require_admin, require_role, connect, getdb):
    router = APIRouter()

    def actor(auth):
        return require_role(auth, {"student", "volunteer", "admin"})

    @router.get("/api/admin/engagement/impact.csv")
    def export_impact(authorization: str | None = Header(default=None)):
        require_admin(authorization)
        with connect(getdb()) as connection:
            report = impact_report(connection)
        stream = io.StringIO()
        writer = csv.writer(stream)
        writer.writerow(
            [
                "Thời điểm thực nhận",
                "Vật liệu",
                "Khối lượng thực nhận (kg)",
                "Hệ số kg CO2e/kg",
                "CO2e ước tính (kg)",
                "Phiên bản hệ số",
                "Nguồn",
                "Phương pháp",
            ]
        )

        def cell(value):
            value = "" if value is None else str(value)
            return (
                "'" + value
                if value.lstrip().startswith(("=", "+", "-", "@"))
                else value
            )

        for row in report["receipts"]:
            values = [
                row["receivedAt"],
                row["wasteTypeName"],
                row["receivedWeightKg"],
                row["kgCo2PerKg"],
                row["receivedWeightKg"] * row["kgCo2PerKg"]
                if row["factorId"] and row["receivedWeightKg"] is not None
                else None,
                row["factorId"],
                row["sourceUrl"],
                row["methodology"],
            ]
            writer.writerow([cell(v) for v in values])
        return Response(
            content=("\ufeff" + stream.getvalue()).encode("utf-8"),
            media_type="text/csv",
            headers={
                "Content-Disposition": 'attachment; filename="ecoloop-impact.csv"'
            },
        )

    @router.get("/api/mobile/engagement")
    def mobile(authorization: str | None = Header(default=None)):
        user = actor(authorization)
        with connect(getdb()) as connection:
            return {
                "data": {
                    "campaigns": campaign_rows(connection, user["id"]),
                    **community_data(connection, user),
                    "impact": impact_report(connection),
                }
            }

    @router.get("/api/admin/engagement")
    def overview(authorization: str | None = Header(default=None)):
        user = require_admin(authorization)
        with connect(getdb()) as connection:
            data = {
                "campaigns": campaign_rows(connection, user["id"]),
                **community_data(connection, user),
                "impact": impact_report(connection),
                "sponsors": camelize(
                    query(connection, "select * from sponsors order by name")
                ),
                "fundingEntries": camelize(
                    query(
                        connection,
                        "select f.*,s.name as sponsor_name from campaign_funding f left join sponsors s on s.id=f.sponsor_id order by f.created_at desc",
                    )
                ),
                "impactFactors": camelize(
                    query(
                        connection,
                        "select f.*,w.name as waste_type_name from impact_factors f join waste_types w on w.id=f.waste_type_id order by f.effective_from desc",
                    )
                ),
                "wasteTypes": camelize(
                    query(
                        connection, "select id,name,unit from waste_types order by name"
                    )
                ),
                "bins": camelize(
                    query(connection, "select id,name from bins order by name")
                ),
                "devices": camelize(
                    query(
                        connection,
                        "select id,name,bin_id,key_version,status,last_sequence,last_recorded_at,last_seen_at,created_at from iot_devices order by name",
                    )
                ),
                "readings": camelize(
                    query(
                        connection,
                        "select r.*,d.name as device_name from iot_readings r join iot_devices d on d.id=r.device_id order by r.id desc limit 100",
                    )
                ),
            }
        return {"data": data}

    @router.post("/api/admin/engagement/sponsors")
    def sponsor(payload: dict, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        status = payload.get("status", "active")
        if status not in ("active", "inactive"):
            raise HTTPException(400, "INVALID_SPONSOR_STATUS")
        with connect(getdb()) as connection:
            row = one(
                connection,
                "insert into sponsors(id,name,contact,status) values(coalesce(%s,gen_random_uuid()::text),%s,%s,%s) on conflict(id) do update set name=excluded.name,contact=excluded.contact,status=excluded.status returning *",
                (
                    text(payload, "id") or None,
                    text(payload, "name", True),
                    text(payload, "contact"),
                    status,
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/engagement/campaigns")
    def campaign(payload: dict, authorization: str | None = Header(default=None)):
        admin = require_admin(authorization)
        start, end = timestamp(payload, "startsAt"), timestamp(payload, "endsAt")
        if end <= start or payload.get("status", "active") not in ("active", "closed"):
            raise HTTPException(400, "INVALID_CAMPAIGN")
        with connect(getdb()) as connection:
            wid = nullable_text(payload, "wasteTypeId")
            if wid:
                one(
                    connection,
                    "select id from waste_types where id=%s",
                    (wid,),
                    "INVALID_WASTE_TYPE",
                )
            cid = text(payload, "id") or None
            if cid:
                old = one(
                    connection, "select * from campaigns where id=%s for update", (cid,)
                )
                if (old["starts_at"], old["ends_at"], old["waste_type_id"]) != (
                    start,
                    end,
                    wid,
                ) and query(
                    connection,
                    "select id from campaign_memberships where campaign_id=%s limit 1",
                    (cid,),
                ):
                    raise HTTPException(409, "CAMPAIGN_HAS_MEMBERS")
            row = one(
                connection,
                "insert into campaigns(id,title,description,starts_at,ends_at,waste_type_id,status,created_by) values(coalesce(%s,gen_random_uuid()::text),%s,%s,%s,%s,%s,%s,%s) on conflict(id) do update set title=excluded.title,description=excluded.description,starts_at=excluded.starts_at,ends_at=excluded.ends_at,waste_type_id=excluded.waste_type_id,status=excluded.status returning *",
                (
                    cid,
                    text(payload, "title", True),
                    text(payload, "description"),
                    start,
                    end,
                    wid,
                    payload.get("status", "active"),
                    admin["id"],
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/mobile/engagement/campaigns/{campaign_id}/{action}")
    def participate(
        campaign_id: str, action: str, authorization: str | None = Header(default=None)
    ):
        user = actor(authorization)
        with connect(getdb()) as connection:
            campaign = one(
                connection,
                "select *,now() as server_now from campaigns where id=%s for update",
                (campaign_id,),
            )
            if action == "join":
                if (
                    campaign["status"] != "active"
                    or campaign["server_now"] >= campaign["ends_at"]
                ):
                    raise HTTPException(409, "CAMPAIGN_CLOSED")
                query(
                    connection,
                    "insert into campaign_memberships(campaign_id,user_id) values(%s,%s) on conflict(campaign_id,user_id) where left_at is null do nothing",
                    (campaign_id, user["id"]),
                )
            elif action == "leave":
                query(
                    connection,
                    "update campaign_memberships set left_at=now() where campaign_id=%s and user_id=%s and left_at is null",
                    (campaign_id, user["id"]),
                )
            else:
                raise HTTPException(404, "ENGAGEMENT_ACTION_NOT_FOUND")
        return {"ok": True}

    @router.post("/api/admin/engagement/funding")
    def funding(payload: dict, authorization: str | None = Header(default=None)):
        admin = require_admin(authorization)
        cid = text(payload, "campaignId", True)
        kind = text(payload, "kind", True)
        value = integer(payload.get("amountVnd"), 1, 1_000_000_000_000)
        reference, note = text(payload, "reference", True), text(payload, "note", True)
        if len(reference) > 120:
            raise HTTPException(400, "INVALID_FUNDING_ENTRY")
        sid = text(payload, "sponsorId") or None
        if kind not in ("pledge", "receipt", "expense") or (
            kind != "expense" and not sid
        ):
            raise HTTPException(400, "INVALID_FUNDING_ENTRY")
        with connect(getdb()) as connection:
            one(connection, "select id from campaigns where id=%s for update", (cid,))
            if sid:
                one(
                    connection,
                    "select id from sponsors where id=%s and status='active'",
                    (sid,),
                    "INVALID_SPONSOR",
                )
            existing = query(
                connection,
                "select * from campaign_funding where campaign_id=%s and kind=%s and reference=%s",
                (cid, kind, reference),
            )
            if existing:
                row = existing[0]
                if (row["amount_vnd"], row["sponsor_id"], row["note"]) != (
                    value,
                    sid,
                    note,
                ):
                    raise HTTPException(409, "FUNDING_REFERENCE_CONFLICT")
                return {"data": camelize(row)}
            if kind == "expense":
                available = one(
                    connection,
                    "select coalesce(sum(case kind when 'receipt' then amount_vnd when 'expense' then -amount_vnd else 0 end),0) as balance from campaign_funding where campaign_id=%s and voided_at is null",
                    (cid,),
                )["balance"]
                if value > available:
                    raise HTTPException(409, "INSUFFICIENT_CAMPAIGN_FUNDS")
            row = one(
                connection,
                "insert into campaign_funding(campaign_id,sponsor_id,kind,amount_vnd,reference,note,recorded_by) values(%s,%s,%s,%s,%s,%s,%s) returning *",
                (cid, sid, kind, value, reference, note, admin["id"]),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/engagement/funding/{entry_id}/void")
    def void_funding(
        entry_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        admin = require_admin(authorization)
        note = text(payload, "note", True)
        with connect(getdb()) as connection:
            initial = one(
                connection,
                "select campaign_id from campaign_funding where id=%s",
                (entry_id,),
            )
            one(
                connection,
                "select id from campaigns where id=%s for update",
                (initial["campaign_id"],),
            )
            entry = one(
                connection,
                "select * from campaign_funding where id=%s for update",
                (entry_id,),
            )
            if entry["voided_at"]:
                raise HTTPException(409, "FUNDING_ALREADY_VOIDED")
            balance = one(
                connection,
                "select coalesce(sum(case kind when 'receipt' then amount_vnd when 'expense' then -amount_vnd else 0 end),0) as balance from campaign_funding where campaign_id=%s and voided_at is null",
                (entry["campaign_id"],),
            )["balance"]
            if entry["kind"] == "receipt" and balance < entry["amount_vnd"]:
                raise HTTPException(409, "INSUFFICIENT_CAMPAIGN_FUNDS")
            row = one(
                connection,
                "update campaign_funding set voided_at=now(),void_note=%s,voided_by=%s where id=%s returning *",
                (note, admin["id"], entry_id),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/engagement/groups")
    def group(payload: dict, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        status = payload.get("status", "active")
        if status not in ("active", "archived"):
            raise HTTPException(400, "INVALID_COMMUNITY_STATUS")
        with connect(getdb()) as connection:
            row = one(
                connection,
                "insert into community_groups(id,name,description,status) values(coalesce(%s,gen_random_uuid()::text),%s,%s,%s) on conflict(id) do update set name=excluded.name,description=excluded.description,status=excluded.status returning *",
                (
                    text(payload, "id") or None,
                    text(payload, "name", True),
                    text(payload, "description"),
                    status,
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/mobile/engagement/groups/{group_id}/{action}")
    def membership(
        group_id: str, action: str, authorization: str | None = Header(default=None)
    ):
        user = actor(authorization)
        with connect(getdb()) as connection:
            one(
                connection,
                "select id from community_groups where id=%s and status='active' for update",
                (group_id,),
            )
            if action == "join":
                query(
                    connection,
                    "insert into community_members(group_id,user_id) values(%s,%s) on conflict do nothing",
                    (group_id, user["id"]),
                )
            elif action == "leave":
                query(
                    connection,
                    "delete from community_members where group_id=%s and user_id=%s",
                    (group_id, user["id"]),
                )
            else:
                raise HTTPException(404, "ENGAGEMENT_ACTION_NOT_FOUND")
        return {"ok": True}

    @router.post("/api/mobile/engagement/messages", status_code=201)
    def post(payload: dict, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        gid = text(payload, "groupId", True)
        message = text(payload, "message", True)
        parent = text(payload, "parentId") or None
        with connect(getdb()) as connection:
            one(
                connection,
                "select id from community_groups where id=%s and status='active' for share",
                (gid,),
            )
            one(
                connection,
                "select group_id from community_members where group_id=%s and user_id=%s for share",
                (gid, user["id"]),
                "JOIN_COMMUNITY_FIRST",
            )
            if parent:
                one(
                    connection,
                    "select id from community_messages where id=%s and group_id=%s and parent_id is null and status='published' for share",
                    (parent, gid),
                    "INVALID_COMMUNITY_PARENT",
                )
            row = one(
                connection,
                "insert into community_messages(group_id,user_id,parent_id,message) values(%s,%s,%s,%s) returning *",
                (gid, user["id"], parent, message),
            )
            query(
                connection,
                "select notify_admins(%s,'community','Nội dung cộng đồng chờ duyệt',%s,'community',%s)",
                ("community:" + row["id"], message[:160], row["id"]),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/engagement/messages/{message_id}/moderate")
    def moderate(
        message_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        admin = require_admin(authorization)
        status = payload.get("status")
        note = text(payload, "note", status == "hidden")
        if status not in ("published", "hidden"):
            raise HTTPException(400, "INVALID_MODERATION_STATUS")
        with connect(getdb()) as connection:
            row = one(
                connection,
                "update community_messages set status=%s,moderation_note=%s,moderated_by=%s,moderated_at=now() where id=%s returning *",
                (status, note, admin["id"], message_id),
            )
            query(
                connection,
                "select notify_user(%s,%s,'community','Kết quả duyệt nội dung',%s,'community',%s)",
                (
                    row["user_id"],
                    f"community:{row['id']}:{status}",
                    note or "Nội dung đã được duyệt.",
                    row["id"],
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/engagement/impact-factors")
    def factor(payload: dict, authorization: str | None = Header(default=None)):
        admin = require_admin(authorization)
        source = text(payload, "sourceUrl", True)
        if (
            urlparse(source).scheme not in ("http", "https")
            or not urlparse(source).netloc
        ):
            raise HTTPException(400, "INVALID_FACTOR_SOURCE")
        value = amount(payload.get("kgCo2PerKg"))
        if value > 100000:
            raise HTTPException(400, "INVALID_IMPACT_FACTOR")
        effective = timestamp(payload, "effectiveFrom")
        with connect(getdb()) as connection:
            one(
                connection,
                "select id from waste_types where id=%s for update",
                (text(payload, "wasteTypeId", True),),
            )
            if query(
                connection,
                "select id from impact_factors where waste_type_id=%s and effective_from=%s",
                (text(payload, "wasteTypeId"), effective),
            ):
                raise HTTPException(409, "IMPACT_FACTOR_EXISTS")
            row = one(
                connection,
                "insert into impact_factors(waste_type_id,kg_co2_per_kg,source_url,methodology,effective_from,created_by) values(%s,%s,%s,%s,%s,%s) returning *",
                (
                    text(payload, "wasteTypeId"),
                    value,
                    source,
                    text(payload, "methodology", True),
                    effective,
                    admin["id"],
                ),
            )
        return {"data": camelize(row)}

    @router.post("/api/admin/engagement/devices")
    def device(payload: dict, authorization: str | None = Header(default=None)):
        require_admin(authorization)
        secret = secrets.token_urlsafe(32)
        with connect(getdb()) as connection:
            one(
                connection,
                "select id from bins where id=%s",
                (text(payload, "binId", True),),
                "BIN_NOT_FOUND",
            )
            row = one(
                connection,
                "insert into iot_devices(name,bin_id,key_hash) values(%s,%s,%s) returning id,name,bin_id,key_version,status",
                (
                    text(payload, "name", True),
                    text(payload, "binId"),
                    hashlib.sha256(secret.encode()).hexdigest(),
                ),
            )
        return {"data": camelize(row), "deviceKey": secret}

    @router.post("/api/admin/engagement/devices/{device_id}/{action}")
    def device_action(
        device_id: str, action: str, authorization: str | None = Header(default=None)
    ):
        require_admin(authorization)
        if action not in ("rotate-key", "revoke"):
            raise HTTPException(404, "ENGAGEMENT_ACTION_NOT_FOUND")
        secret = secrets.token_urlsafe(32)
        with connect(getdb()) as connection:
            one(
                connection,
                "select id from iot_devices where id=%s for update",
                (device_id,),
            )
            if action == "revoke":
                query(
                    connection,
                    "update iot_devices set status='revoked' where id=%s",
                    (device_id,),
                )
            else:
                query(
                    connection,
                    "update iot_devices set status='active',key_hash=%s,key_version=key_version+1,last_sequence=-1,last_recorded_at=null where id=%s",
                    (hashlib.sha256(secret.encode()).hexdigest(), device_id),
                )
        return {"ok": True, **({"deviceKey": secret} if action == "rotate-key" else {})}

    @router.post("/api/iot/readings")
    def ingest(
        payload: dict,
        x_device_id: str | None = Header(default=None),
        x_device_key: str | None = Header(default=None),
    ):
        if not x_device_id or not x_device_key or len(x_device_key) > 200:
            raise HTTPException(401, "INVALID_DEVICE_KEY")
        sequence = integer(payload.get("sequence"), 0, 9_223_372_036_854_775_807)
        fullness = integer(payload.get("fullness"), 0, 100)
        battery = (
            None
            if payload.get("battery") is None
            else integer(payload["battery"], 0, 100)
        )
        weight = (
            None if payload.get("weightKg") is None else amount(payload["weightKg"])
        )
        recorded = timestamp(payload, "recordedAt")
        fingerprint = hashlib.sha256(
            json.dumps(
                [
                    sequence,
                    fullness,
                    battery,
                    str(weight.normalize()) if weight is not None else None,
                    recorded.isoformat(),
                ]
            ).encode()
        ).hexdigest()
        with connect(getdb()) as connection:
            rows = query(
                connection,
                "select * from iot_devices where id=%s for update",
                (x_device_id,),
            )
            if (
                not rows
                or rows[0]["status"] != "active"
                or not hmac.compare_digest(
                    rows[0]["key_hash"],
                    hashlib.sha256(x_device_key.encode()).hexdigest(),
                )
            ):
                raise HTTPException(401, "INVALID_DEVICE_KEY")
            device = rows[0]
            existing = query(
                connection,
                "select id,payload_hash from iot_readings where device_id=%s and key_version=%s and sequence=%s",
                (x_device_id, device["key_version"], sequence),
            )
            if existing:
                if existing[0]["payload_hash"] != fingerprint:
                    raise HTTPException(409, "DEVICE_SEQUENCE_CONFLICT")
                return {"data": {"id": existing[0]["id"], "duplicate": True}}
            now = one(connection, "select now() as value")["value"]
            if recorded > now + timedelta(minutes=5) or recorded < now - timedelta(
                days=1
            ):
                raise HTTPException(400, "DEVICE_TIME_OUTSIDE_WINDOW")
            if sequence <= device["last_sequence"] or (
                device["last_recorded_at"] and recorded < device["last_recorded_at"]
            ):
                raise HTTPException(409, "STALE_DEVICE_READING")
            if (
                one(
                    connection,
                    "select count(*) as total from iot_readings where device_id=%s and received_at>now()-interval '1 minute'",
                    (x_device_id,),
                )["total"]
                >= 120
            ):
                raise HTTPException(429, "DEVICE_RATE_LIMIT")
            reading = one(
                connection,
                "insert into iot_readings(device_id,key_version,sequence,recorded_at,fullness,battery,weight_kg,payload_hash) values(%s,%s,%s,%s,%s,%s,%s,%s) returning id",
                (
                    x_device_id,
                    device["key_version"],
                    sequence,
                    recorded,
                    fullness,
                    battery,
                    weight,
                    fingerprint,
                ),
            )
            query(
                connection,
                "update iot_devices set last_sequence=%s,last_recorded_at=%s,last_seen_at=now() where id=%s",
                (sequence, recorded, x_device_id),
            )
            station = one(
                connection,
                "select id,status,iot_recorded_at from bins where id=%s for no key update",
                (device["bin_id"],),
            )
            cutoff = one(
                connection,
                "select max(collected_at) as value from bin_collections where bin_id=%s",
                (device["bin_id"],),
            )["value"]
            applied = not any(
                t and recorded <= t for t in (cutoff, station["iot_recorded_at"])
            )
            if not applied:
                return {
                    "data": {"id": reading["id"], "duplicate": False, "applied": False}
                }
            status = (
                "full"
                if fullness >= 90 and station["status"] == "active"
                else "active"
                if fullness < 70 and station["status"] == "full"
                else station["status"]
            )
            query(
                connection,
                "update bins set capacity=%s,status=%s,iot_recorded_at=%s,updated_at=now() where id=%s",
                (fullness, status, recorded, device["bin_id"]),
            )
            query(
                connection,
                "update iot_readings set applied=true where id=%s",
                (reading["id"],),
            )
            if station["status"] != "full" and status == "full":
                query(
                    connection,
                    "select notify_admins(%s,'iot','Trạm sắp đầy',%s,'bin',%s)",
                    (
                        f"iot:{x_device_id}:{device['key_version']}:{sequence}",
                        device["name"],
                        device["bin_id"],
                    ),
                )
        return {"data": {"id": reading["id"], "duplicate": False, "applied": True}}

    return router
