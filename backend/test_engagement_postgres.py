from concurrent.futures import ThreadPoolExecutor
import csv
import io
from datetime import datetime, timedelta, timezone

import psycopg
import pytest
from test_support.postgres import SEED_IDS

pytestmark = pytest.mark.postgres


@pytest.fixture
def db(postgres_test_url, seed_operating_catalog):
    return postgres_test_url


def sql(db, statement, params=()):
    with psycopg.connect(db) as connection:
        cursor = connection.execute(statement, params)
        return cursor.fetchall() if cursor.description else []


def login(client, who="admin"):
    response = client.post(
        "/api/auth/login",
        json={
            "email": {"admin": "admin.test", "a": "student.a", "b": "student.b"}[who]
            + "@hyute.edu.vn",
            "password": "TestPass-2026!",
        },
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["token"]}


def campaign(client, admin):
    now = datetime.now(timezone.utc)
    response = client.post(
        "/api/admin/engagement/campaigns",
        headers=admin,
        json={
            "title": "Tuần tái chế",
            "description": "Cùng đóng góp",
            "startsAt": (now - timedelta(days=1)).isoformat(),
            "endsAt": (now + timedelta(days=7)).isoformat(),
        },
    )
    assert response.status_code == 200
    return response.json()["data"]


def confirmed(db, quantity):
    row = sql(
        db,
        "select create_recycling_submission(%s,%s,%s,%s,'/uploads/test.jpg','','')",
        (SEED_IDS["student_a"], SEED_IDS["bin_a"], SEED_IDS["waste_plastic"], quantity),
    )[0][0]
    sql(
        db,
        "select confirm_recycling_submission(%s,%s,%s,'Đã kiểm tra')",
        (row["id"], SEED_IDS["admin"], quantity),
    )


def test_campaign_progress_respects_join_and_leave_without_join_rewards(db, api_client):
    admin, a = login(api_client), login(api_client, "a")
    c = campaign(api_client, admin)
    confirmed(db, 1)
    before = sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[
        0
    ][0]
    path = f"/api/mobile/engagement/campaigns/{c['id']}"
    assert api_client.post(path + "/join", headers=a).status_code == 200
    assert api_client.post(path + "/join", headers=a).status_code == 200
    assert (
        sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[0][0]
        == before
    )
    confirmed(db, 2)
    assert api_client.post(path + "/leave", headers=a).status_code == 200
    confirmed(db, 3)
    row = api_client.get("/api/mobile/engagement", headers=a).json()["data"][
        "campaigns"
    ][0]
    assert row["progress"][0]["quantity"] == 2
    assert row["participantCount"] == 1 and not row["joined"]
    assert (
        api_client.post(
            "/api/admin/engagement/campaigns",
            headers=admin,
            json={
                **c,
                "endsAt": (datetime.now(timezone.utc) + timedelta(days=10)).isoformat(),
            },
        ).status_code
        == 409
    )


def test_funding_is_idempotent_and_concurrent_expense_cannot_overspend(db, api_client):
    admin = login(api_client)
    c = campaign(api_client, admin)
    sponsor = api_client.post(
        "/api/admin/engagement/sponsors", headers=admin, json={"name": "Tài trợ xanh"}
    ).json()["data"]
    base = {
        "campaignId": c["id"],
        "sponsorId": sponsor["id"],
        "kind": "receipt",
        "amountVnd": 1000,
        "reference": "RCPT-1",
        "note": "Chứng từ thực nhận",
    }
    first = api_client.post("/api/admin/engagement/funding", headers=admin, json=base)
    assert first.status_code == 200
    assert (
        api_client.post(
            "/api/admin/engagement/funding", headers=admin, json=base
        ).json()["data"]["id"]
        == first.json()["data"]["id"]
    )
    assert (
        api_client.post(
            "/api/admin/engagement/funding",
            headers=admin,
            json={**base, "amountVnd": 2000},
        ).status_code
        == 409
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda n: api_client.post(
                    "/api/admin/engagement/funding",
                    headers=admin,
                    json={
                        **base,
                        "kind": "expense",
                        "amountVnd": 700,
                        "reference": f"EXP-{n}",
                    },
                ),
                range(2),
            )
        )
    assert sorted(r.status_code for r in results) == [200, 409]
    assert (
        sql(db, "select sum(amount_vnd) from campaign_funding where kind='expense'")[0][
            0
        ]
        == 700
    )

    receipt_id = first.json()["data"]["id"]
    assert (
        api_client.post(
            f"/api/admin/engagement/funding/{receipt_id}/void",
            headers=admin,
            json={"note": "Đính chính chứng từ"},
        ).status_code
        == 409
    )
    expense_id = sql(db, "select id from campaign_funding where kind='expense'")[0][0]
    assert (
        api_client.post(
            f"/api/admin/engagement/funding/{expense_id}/void",
            headers=admin,
            json={"note": "Chứng từ chi bị hủy"},
        ).status_code
        == 200
    )
    assert (
        api_client.post(
            f"/api/admin/engagement/funding/{receipt_id}/void",
            headers=admin,
            json={"note": "Hoàn tất đính chính"},
        ).status_code
        == 200
    )
    assert (
        api_client.post(
            f"/api/admin/engagement/funding/{receipt_id}/void",
            headers=admin,
            json={"note": "Hủy lần nữa"},
        ).status_code
        == 409
    )


def test_community_membership_moderation_and_privacy(db, api_client):
    admin, a, b = login(api_client), login(api_client, "a"), login(api_client, "b")
    group = api_client.post(
        "/api/admin/engagement/groups",
        headers=admin,
        json={"name": "Tái chế xanh", "description": "Nhóm thử"},
    ).json()["data"]
    post = {"groupId": group["id"], "message": "Mẹo phân loại giấy"}
    assert (
        api_client.post(
            "/api/mobile/engagement/messages", headers=a, json=post
        ).status_code
        == 404
    )
    assert (
        api_client.post(
            f"/api/mobile/engagement/groups/{group['id']}/join", headers=a
        ).status_code
        == 200
    )
    created = api_client.post(
        "/api/mobile/engagement/messages", headers=a, json=post
    ).json()["data"]
    assert (
        len(
            api_client.get("/api/mobile/engagement", headers=a).json()["data"][
                "messages"
            ]
        )
        == 1
    )
    assert not api_client.get("/api/mobile/engagement", headers=b).json()["data"][
        "messages"
    ]
    moderate = f"/api/admin/engagement/messages/{created['id']}/moderate"
    assert (
        api_client.post(
            moderate, headers=a, json={"status": "published", "note": "Tự duyệt"}
        ).status_code
        == 403
    )
    assert (
        api_client.post(
            moderate, headers=admin, json={"status": "published", "note": "Hữu ích"}
        ).status_code
        == 200
    )
    public = api_client.get("/api/mobile/engagement", headers=b).json()["data"]
    assert len(public["messages"]) == 1
    assert (
        public["messages"][0]["moderationNote"] == ""
        and public["messages"][0]["moderatedBy"] is None
    )
    assert "email" not in str(public).lower() and "phoneNumber" not in str(public)
    assert (
        api_client.post(
            moderate, headers=admin, json={"status": "hidden", "note": "Cần chỉnh sửa"}
        ).status_code
        == 200
    )
    assert not api_client.get("/api/mobile/engagement", headers=b).json()["data"][
        "messages"
    ]


def test_iot_replay_rotation_and_capacity_never_awards_points(db, api_client):
    admin = login(api_client)
    device = api_client.post(
        "/api/admin/engagement/devices",
        headers=admin,
        json={"name": "Cảm biến A", "binId": SEED_IDS["bin_a"]},
    ).json()
    headers = {"X-Device-Id": device["data"]["id"], "X-Device-Key": device["deviceKey"]}
    reading = {
        "sequence": 0,
        "fullness": 95,
        "battery": 80,
        "recordedAt": datetime.now(timezone.utc).isoformat(),
    }
    first = api_client.post("/api/iot/readings", headers=headers, json=reading)
    assert first.status_code == 200 and first.json()["data"]["applied"]
    assert api_client.post("/api/iot/readings", headers=headers, json=reading).json()[
        "data"
    ]["duplicate"]
    assert (
        api_client.post(
            "/api/iot/readings", headers=headers, json={**reading, "fullness": 90}
        ).status_code
        == 409
    )
    assert sql(
        db, "select capacity,status from bins where id=%s", (SEED_IDS["bin_a"],)
    )[0] == (95, "full")
    assert sql(db, "select count(*) from point_history")[0][0] == 0
    rotated = api_client.post(
        f"/api/admin/engagement/devices/{device['data']['id']}/rotate-key",
        headers=admin,
    ).json()["deviceKey"]
    assert (
        api_client.post("/api/iot/readings", headers=headers, json=reading).status_code
        == 401
    )
    new_headers = {**headers, "X-Device-Key": rotated}
    assert (
        api_client.post(
            "/api/iot/readings",
            headers=new_headers,
            json={
                **reading,
                "recordedAt": datetime.now(timezone.utc).isoformat(),
                "fullness": 20,
            },
        ).status_code
        == 200
    )
    assert sql(
        db, "select capacity,status from bins where id=%s", (SEED_IDS["bin_a"],)
    )[0] == (20, "active")
    sql(db, "update bins set status='maintenance' where id=%s", (SEED_IDS["bin_a"],))
    assert (
        api_client.post(
            "/api/iot/readings",
            headers=new_headers,
            json={
                **reading,
                "sequence": 1,
                "recordedAt": (
                    datetime.now(timezone.utc) + timedelta(seconds=2)
                ).isoformat(),
                "fullness": 99,
            },
        ).status_code
        == 200
    )
    assert (
        sql(db, "select status from bins where id=%s", (SEED_IDS["bin_a"],))[0][0]
        == "maintenance"
    )
    audit = sql(
        db,
        "select before_data::text,after_data::text from audit_logs where resource='iot_devices'",
    )
    assert "key_hash" not in str(audit) and rotated not in str(audit)
    api_client.post(
        f"/api/admin/engagement/devices/{device['data']['id']}/revoke", headers=admin
    )
    assert (
        api_client.post(
            "/api/iot/readings", headers=new_headers, json=reading
        ).status_code
        == 401
    )


def test_delayed_iot_reading_cannot_undo_a_collection(db, api_client):
    admin = login(api_client)
    device = api_client.post(
        "/api/admin/engagement/devices",
        headers=admin,
        json={"name": "Cảm biến", "binId": SEED_IDS["bin_a"]},
    ).json()
    sql(
        db,
        "insert into bin_collections(bin_id,collected_by) values(%s,%s)",
        (SEED_IDS["bin_a"], SEED_IDS["admin"]),
    )
    sql(db, "update bins set capacity=0 where id=%s", (SEED_IDS["bin_a"],))
    result = api_client.post(
        "/api/iot/readings",
        headers={
            "X-Device-Id": device["data"]["id"],
            "X-Device-Key": device["deviceKey"],
        },
        json={
            "sequence": 1,
            "fullness": 98,
            "recordedAt": (
                datetime.now(timezone.utc) - timedelta(minutes=2)
            ).isoformat(),
        },
    )
    assert result.status_code == 200 and result.json()["data"]["applied"] is False
    assert (
        sql(db, "select capacity from bins where id=%s", (SEED_IDS["bin_a"],))[0][0]
        == 0
    )


def test_impact_uses_received_mass_and_explicit_versioned_factors(db, api_client):
    admin = login(api_client)
    sql(
        db,
        "insert into bin_collections(id,bin_id) values('COL',%s)",
        (SEED_IDS["bin_a"],),
    )
    sql(
        db,
        "insert into bin_collection_items(id,collection_id,waste_type_id,waste_type_name,quantity,unit) values('ITEM','COL',%s,'Nhựa',200,'item')",
        (SEED_IDS["waste_plastic"],),
    )
    sql(db, "insert into recycling_partners(id,name) values('PARTNER','Đối tác')")
    sql(
        db,
        "insert into recycling_batches(id,partner_id,partner_name,status,received_at) values('BATCH','PARTNER','Đối tác','received',now())",
    )
    sql(
        db,
        "insert into recycling_batch_items(id,batch_id,collection_item_id,waste_type_name,sent_quantity,unit,sent_weight_kg,received_quantity,received_weight_kg) values('BI','BATCH','ITEM','Nhựa',200,'item',3,190,2.5)",
    )
    report = api_client.get("/api/admin/engagement", headers=admin).json()["data"][
        "impact"
    ]
    assert report["receivedWeightKg"] == 2.5 and report["estimatedCo2Kg"] is None
    factor = {
        "wasteTypeId": SEED_IDS["waste_plastic"],
        "kgCo2PerKg": 3,
        "sourceUrl": "https://example.org/method",
        "methodology": "Hệ số chỉ dùng trong test",
        "effectiveFrom": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat(),
    }
    assert (
        api_client.post(
            "/api/admin/engagement/impact-factors", headers=admin, json=factor
        ).status_code
        == 200
    )
    report = api_client.get("/api/admin/engagement", headers=admin).json()["data"][
        "impact"
    ]
    assert report["estimatedCo2Kg"] == 7.5 and report["unestimatedWeightKg"] == 0
    assert report["receipts"][0]["sourceUrl"] == factor["sourceUrl"]
    exported = api_client.get("/api/admin/engagement/impact.csv", headers=admin)
    assert exported.status_code == 200
    rows = list(csv.reader(io.StringIO(exported.content.decode("utf-8-sig"))))
    assert float(rows[1][2]) == 2.5 and float(rows[1][4]) == 7.5
    assert rows[1][6] == factor["sourceUrl"]
    assert (
        api_client.get(
            "/api/admin/engagement", headers=login(api_client, "a")
        ).status_code
        == 403
    )
