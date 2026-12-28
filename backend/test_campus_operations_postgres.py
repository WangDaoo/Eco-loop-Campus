from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import psycopg
import pytest

from test_support.postgres import SEED_IDS


pytestmark = pytest.mark.postgres


@pytest.fixture
def db(postgres_test_url, seed_operating_catalog):
    with psycopg.connect(postgres_test_url) as connection:
        connection.execute("update duty_shifts set status='cancelled'")
    return postgres_test_url


def sql(db, statement, params=()):
    with psycopg.connect(db) as connection:
        cursor = connection.execute(statement, params)
        return cursor.fetchall() if cursor.description else []


def login(client, role="admin"):
    email = {
        "admin": "admin.test",
        "volunteer_a": "volunteer.a",
        "volunteer_b": "volunteer.b",
        "student_a": "student.a",
    }[role]
    result = client.post(
        "/api/auth/login",
        json={"email": email + "@hyute.edu.vn", "password": "TestPass-2026!"},
    )
    assert result.status_code == 200
    return {"Authorization": "Bearer " + result.json()["token"]}


def shift(client, admin, volunteer="volunteer_a", station="bin_a", offset=-10):
    now = datetime.now(timezone.utc)
    result = client.post(
        "/api/admin/operations/shifts",
        headers=admin,
        json={
            "volunteerId": SEED_IDS[volunteer],
            "binId": SEED_IDS[station],
            "startsAt": (now + timedelta(minutes=offset)).isoformat(),
            "endsAt": (now + timedelta(hours=1)).isoformat(),
            "note": "Ca thử nghiệm",
        },
    )
    return result


def submission(db):
    return sql(
        db,
        "select create_recycling_submission(%s,%s,%s,2,'/uploads/proof.jpg','','')",
        (SEED_IDS["student_a"], SEED_IDS["bin_a"], SEED_IDS["waste_plastic"]),
    )[0][0]


def confirmed(db):
    item = submission(db)
    sql(
        db,
        "select confirm_recycling_submission(%s,%s,2,'Đã xác minh')",
        (item["id"], SEED_IDS["admin"]),
    )
    return item


def collection(client, admin):
    result = client.post(
        f"/api/admin/bins/{SEED_IDS['bin_a']}/collect",
        headers=admin,
        json={"note": "Đã thu gom"},
    )
    assert result.status_code == 200
    return result.json()["data"]


def prepared_batch(db, client):
    admin = login(client)
    confirmed(db)
    collection(client, admin)
    overview = client.get("/api/admin/operations", headers=admin).json()["data"]
    partner = client.post(
        "/api/admin/operations/partners",
        headers=admin,
        json={"name": "Đơn vị tái chế", "contactName": "Đầu mối"},
    )
    assert partner.status_code == 201
    payload = {
        "partnerId": partner.json()["data"]["id"],
        "items": [
            {"collectionItemId": item["id"], "sentWeightKg": 1.25}
            for item in overview["collectionItems"]
        ],
    }
    result = client.post("/api/admin/operations/batches", headers=admin, json=payload)
    assert result.status_code == 201
    return admin, result.json()["data"], payload


def test_shift_assignment_checkin_and_station_authority(db, api_client):
    admin, volunteer = login(api_client), login(api_client, "volunteer_a")
    item = submission(db)
    path = "/api/mobile/recycling-submissions/scan"
    body = {"qrToken": item["qrToken"], "stationId": SEED_IDS["bin_a"]}
    assert (
        api_client.post(path, headers=volunteer, json=body).json()["code"]
        == "VOLUNTEER_DUTY_REQUIRED"
    )
    result = shift(api_client, admin)
    assert result.status_code == 201
    shift_id = result.json()["data"]["id"]
    assert api_client.post(path, headers=volunteer, json=body).status_code == 403
    assert (
        api_client.post(
            f"/api/mobile/operations/shifts/{shift_id}/check-in",
            headers=volunteer,
            json={},
        ).status_code
        == 200
    )
    assert api_client.post(path, headers=volunteer, json=body).status_code == 200
    assert (
        api_client.post(
            f"/api/mobile/operations/shifts/{shift_id}/check-out",
            headers=volunteer,
            json={},
        ).json()["code"]
        == "SHIFT_PENDING_SUBMISSIONS"
    )
    sql(
        db,
        "insert into proof_images(submission_id,uploaded_by,image_url) values(%s,%s,'/station-proof.jpg')",
        (item["id"], SEED_IDS["volunteer_a"]),
    )
    confirmed_response = api_client.post(
        f"/api/mobile/recycling-submissions/{item['id']}/confirm",
        headers=volunteer,
        json={"actualQuantity": 2},
    )
    assert confirmed_response.status_code == 200
    assert (
        api_client.post(
            f"/api/mobile/operations/shifts/{shift_id}/check-out",
            headers=volunteer,
            json={},
        ).status_code
        == 200
    )
    next_item = submission(db)
    assert (
        api_client.post(
            path, headers=volunteer, json={**body, "qrToken": next_item["qrToken"]}
        ).status_code
        == 403
    )


def test_shift_overlap_window_and_ownership(db, api_client):
    admin, volunteer = login(api_client), login(api_client, "volunteer_a")
    result = shift(api_client, admin, offset=10)
    shift_id = result.json()["data"]["id"]
    assert shift(api_client, admin).status_code == 409
    assert (
        api_client.post(
            f"/api/mobile/operations/shifts/{shift_id}/check-in",
            headers=volunteer,
            json={},
        ).json()["code"]
        == "SHIFT_OUTSIDE_WINDOW"
    )
    other = login(api_client, "volunteer_b")
    assert (
        api_client.post(
            f"/api/mobile/operations/shifts/{shift_id}/check-in", headers=other, json={}
        ).status_code
        == 403
    )
    assert (
        api_client.post(
            f"/api/admin/operations/shifts/{shift_id}/cancel",
            headers=volunteer,
            json={},
        ).status_code
        == 403
    )
    assert (
        api_client.post(
            f"/api/admin/operations/shifts/{shift_id}/cancel", headers=admin, json={}
        ).status_code
        == 200
    )


def test_shift_overlap_race_accepts_one_assignment(db, api_client):
    admin = login(api_client)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(lambda _: shift(api_client, admin).status_code, range(2))
        )
    assert sorted(results) == [201, 409]


def test_mobile_operation_data_is_scoped_to_assignee(db, api_client):
    admin = login(api_client)
    assigned = shift(api_client, admin)
    shift(api_client, admin, "volunteer_b", "bin_b")
    result = api_client.get(
        "/api/mobile/initial-data", headers=login(api_client, "volunteer_a")
    )
    assert result.status_code == 200
    shifts = result.json()["dutyShifts"]
    assert assigned.json()["data"]["id"] in {item["id"] for item in shifts}
    assert all(item["volunteerId"] == SEED_IDS["volunteer_a"] for item in shifts)
    assert (
        api_client.get(
            "/api/admin/operations", headers=login(api_client, "student_a")
        ).status_code
        == 403
    )


def test_collection_snapshot_is_once_and_units_remain_separate(db, api_client):
    admin = login(api_client)
    first = confirmed(db)
    other = sql(
        db,
        "select create_recycling_submission(%s,%s,%s,1,'/uploads/paper.jpg','','')",
        (SEED_IDS["student_a"], SEED_IDS["bin_a"], SEED_IDS["waste_paper"]),
    )[0][0]
    sql(
        db,
        "select confirm_recycling_submission(%s,%s,1,'Đã cân')",
        (other["id"], SEED_IDS["admin"]),
    )
    contents = api_client.get(
        f"/api/admin/bins/{SEED_IDS['bin_a']}/contents", headers=admin
    ).json()["data"]
    assert contents["totalQuantity"] is None
    assert {row["unit"] for row in contents["totalsByUnit"]} == {"item", "kg"}
    collection(api_client, admin)
    collection(api_client, admin)
    assert sql(db, "select count(*) from bin_collection_submissions")[0][0] == 2
    assert sql(db, "select count(*) from bin_collection_items")[0][0] == 2
    assert (
        api_client.get(
            f"/api/admin/bins/{SEED_IDS['bin_a']}/contents", headers=admin
        ).json()["data"]["items"]
        == []
    )
    assert (
        sql(
            db,
            "select count(*) from point_history where submission_id=%s",
            (first["id"],),
        )[0][0]
        == 1
    )


def test_task_ownership_and_atomic_collection_completion(db, api_client):
    admin, volunteer = login(api_client), login(api_client, "volunteer_a")
    confirmed(db)
    result = api_client.post(
        "/api/admin/operations/tasks",
        headers=admin,
        json={
            "binId": SEED_IDS["bin_a"],
            "assignedTo": SEED_IDS["volunteer_a"],
            "taskType": "collection",
            "dueAt": datetime.now(timezone.utc).isoformat(),
            "note": "Thu gom tại trạm",
        },
    )
    assert result.status_code == 201
    task_id = result.json()["data"]["id"]
    path = f"/api/mobile/operations/tasks/{task_id}"
    assert (
        api_client.post(
            path + "/start", headers=login(api_client, "volunteer_b"), json={}
        ).status_code
        == 403
    )
    assert (
        api_client.post(
            path + "/complete", headers=volunteer, json={"note": "Xong"}
        ).status_code
        == 409
    )
    assert (
        api_client.post(path + "/start", headers=volunteer, json={}).status_code == 200
    )
    assert (
        api_client.post(
            path + "/complete", headers=volunteer, json={"note": "Đã thu gom"}
        ).status_code
        == 200
    )
    assert (
        api_client.post(
            path + "/complete", headers=volunteer, json={"note": "Lặp"}
        ).status_code
        == 409
    )
    assert (
        sql(db, "select count(*) from bin_collections where task_id=%s", (task_id,))[0][
            0
        ]
        == 1
    )


def test_batch_allocation_cancel_preserves_history_and_releases_source(db, api_client):
    admin, batch, payload = prepared_batch(db, api_client)
    assert (
        api_client.post(
            "/api/admin/operations/batches", headers=admin, json=payload
        ).status_code
        == 409
    )
    assert (
        api_client.post(
            f"/api/admin/operations/batches/{batch['id']}/cancel",
            headers=admin,
            json={"note": "Đổi lịch giao"},
        ).status_code
        == 200
    )
    assert (
        sql(
            db,
            "select count(*) from recycling_batch_items where batch_id=%s",
            (batch["id"],),
        )[0][0]
        == 1
    )
    assert (
        api_client.post(
            "/api/admin/operations/batches", headers=admin, json=payload
        ).status_code
        == 201
    )


def test_partner_receipt_requires_complete_items_and_difference_reason(db, api_client):
    admin, batch, _ = prepared_batch(db, api_client)
    dispatched = api_client.post(
        f"/api/admin/operations/batches/{batch['id']}/dispatch", headers=admin, json={}
    )
    token = dispatched.json()["partnerToken"]
    assert token
    headers = {"X-Handover-Token": token}
    preview = api_client.get("/api/partner/handovers", headers=headers)
    assert preview.status_code == 200
    assert "partnerTokenHash" not in str(preview.json())
    payload = {
        "receivedBy": "Đại diện đối tác",
        "items": [
            {
                "id": batch["items"][0]["id"],
                "receivedQuantity": 1,
                "receivedWeightKg": 1.1,
            }
        ],
    }
    assert (
        api_client.post("/api/partner/handovers", headers=headers, json=payload).json()[
            "code"
        ]
        == "RECEIPT_DISCREPANCY_NOTE_REQUIRED"
    )
    result = api_client.post(
        "/api/partner/handovers",
        headers=headers,
        json={**payload, "note": "Loại bỏ một chai lẫn tạp chất"},
    )
    assert result.status_code == 200
    assert result.json()["data"]["status"] == "received"
    assert (
        api_client.post(
            "/api/partner/handovers", headers=headers, json=payload
        ).status_code
        == 404
    )
    assert (
        api_client.post(
            f"/api/admin/operations/batches/{batch['id']}/cancel",
            headers=admin,
            json={"note": "Hủy"},
        ).status_code
        == 409
    )
    audit = sql(
        db,
        "select actor_id,after_data from audit_logs where resource='recycling_batches' and after_data->>'status'='received'",
    )
    assert audit[0][0].startswith("partner:")
    assert "partner_token_hash" not in audit[0][1]
    listed = api_client.get("/api/admin/integrity/audit", headers=admin).json()["data"]
    partner_name = sql(
        db, "select name from recycling_partners where 'partner:' || id = %s", (audit[0][0],)
    )[0][0]
    assert {row["actorName"] for row in listed if row["actorId"] == audit[0][0]} == {
        partner_name
    }


def test_expired_and_rotated_partner_tokens_are_rejected(db, api_client):
    admin, batch, _ = prepared_batch(db, api_client)
    path = f"/api/admin/operations/batches/{batch['id']}/dispatch"
    old = api_client.post(path, headers=admin, json={}).json()["partnerToken"]
    new = api_client.post(path, headers=admin, json={}).json()["partnerToken"]
    assert (
        api_client.get(
            "/api/partner/handovers", headers={"X-Handover-Token": old}
        ).status_code
        == 404
    )
    sql(
        db,
        "update recycling_batches set token_expires_at=now()-interval '1 minute' where id=%s",
        (batch["id"],),
    )
    assert (
        api_client.get(
            "/api/partner/handovers", headers={"X-Handover-Token": new}
        ).status_code
        == 404
    )


def test_concurrent_partner_receipts_have_one_winner(db, api_client):
    admin, batch, _ = prepared_batch(db, api_client)
    token = api_client.post(
        f"/api/admin/operations/batches/{batch['id']}/dispatch", headers=admin, json={}
    ).json()["partnerToken"]
    payload = {
        "receivedBy": "Đối tác",
        "items": [
            {
                "id": item["id"],
                "receivedQuantity": item["sentQuantity"],
                "receivedWeightKg": item["sentWeightKg"],
            }
            for item in batch["items"]
        ],
    }
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda _: (
                    api_client.post(
                        "/api/partner/handovers",
                        headers={"X-Handover-Token": token},
                        json=payload,
                    ).status_code
                ),
                range(2),
            )
        )
    assert sorted(results) == [200, 404]


def test_confirmation_racing_collection_does_not_lose_material(db, api_client):
    admin = login(api_client)
    item = submission(db)
    with ThreadPoolExecutor(max_workers=2) as pool:
        confirmation = pool.submit(
            api_client.post,
            f"/api/mobile/recycling-submissions/{item['id']}/confirm",
            headers=admin,
            json={"actualQuantity": 2, "note": "Xác nhận tại trạm"},
        )
        collected = pool.submit(collection, api_client, admin)
        assert confirmation.result().status_code == 200
        collected.result()
    linked = sql(
        db,
        "select count(*) from bin_collection_submissions where submission_id=%s",
        (item["id"],),
    )[0][0]
    remaining = api_client.get(
        f"/api/admin/bins/{SEED_IDS['bin_a']}/contents", headers=admin
    ).json()["data"]["items"]
    assert linked + len(remaining) == 1


def test_concurrent_batch_creation_allocates_material_once(db, api_client):
    admin, batch, payload = prepared_batch(db, api_client)
    api_client.post(
        f"/api/admin/operations/batches/{batch['id']}/cancel",
        headers=admin,
        json={"note": "Tạo lại lô"},
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda _: (
                    api_client.post(
                        "/api/admin/operations/batches", headers=admin, json=payload
                    ).status_code
                ),
                range(2),
            )
        )
    assert sorted(results) == [201, 409]


def test_open_work_is_listed_before_finished_work(db, api_client):
    admin, volunteer = login(api_client), login(api_client, "volunteer_a")
    now = datetime.now(timezone.utc)
    ids = {}
    for name, hours in (("done", -3), ("later", 5), ("soon", 1)):
        result = api_client.post(
            "/api/admin/operations/tasks",
            headers=admin,
            json={
                "binId": SEED_IDS["bin_a"],
                "assignedTo": SEED_IDS["volunteer_a"],
                "taskType": "maintenance",
                "dueAt": (now + timedelta(hours=hours)).isoformat(),
                "note": name,
            },
        )
        assert result.status_code == 201, result.text
        ids[result.json()["data"]["id"]] = name
    sql(
        db,
        "update collection_tasks set status='completed', completed_at=now() where note='done'",
    )

    admin_rows = api_client.get("/api/admin/operations", headers=admin).json()["data"]["collectionTasks"]
    mobile_rows = api_client.get("/api/mobile/initial-data", headers=volunteer).json()["collectionTasks"]
    for rows in (admin_rows, mobile_rows):
        assert [ids[row["id"]] for row in rows if row["id"] in ids] == ["soon", "later", "done"]


def test_shift_already_ended_is_rejected(db, api_client):
    # w4-2: a shift whose end time is already in the past must be rejected with 400 SHIFT_ALREADY_ENDED
    admin = login(api_client)
    now = datetime.now(timezone.utc)
    result = api_client.post(
        "/api/admin/operations/shifts",
        headers=admin,
        json={
            "volunteerId": SEED_IDS["volunteer_a"],
            "binId": SEED_IDS["bin_a"],
            "startsAt": (now - timedelta(hours=2)).isoformat(),
            "endsAt": (now - timedelta(minutes=1)).isoformat(),
            "note": "Ca đã kết thúc",
        },
    )
    assert result.status_code == 400
    assert result.json()["code"] == "SHIFT_ALREADY_ENDED"


def test_shift_with_past_start_but_future_end_is_allowed(db, api_client):
    # w4-2: start in past with future end (running shift) must still be accepted
    admin = login(api_client)
    now = datetime.now(timezone.utc)
    result = api_client.post(
        "/api/admin/operations/shifts",
        headers=admin,
        json={
            "volunteerId": SEED_IDS["volunteer_a"],
            "binId": SEED_IDS["bin_a"],
            "startsAt": (now - timedelta(minutes=30)).isoformat(),
            "endsAt": (now + timedelta(hours=1)).isoformat(),
            "note": "Ca đang chạy",
        },
    )
    assert result.status_code == 201


def test_volunteer_is_not_notified_about_their_own_shift_actions(db, api_client):
    admin, volunteer = login(api_client), login(api_client, "volunteer_a")
    shift_id = shift(api_client, admin).json()["data"]["id"]

    def notices():
        return sql(
            db,
            "select count(*) from user_notifications where user_id=%s and resource_id=%s",
            (SEED_IDS["volunteer_a"], shift_id),
        )[0][0]

    assert notices() == 1  # quản trị viên phân ca
    check_in = api_client.post(
        f"/api/mobile/operations/shifts/{shift_id}/check-in", headers=volunteer, json={}
    )
    assert check_in.status_code == 200
    assert notices() == 1
    # Quản trị viên kết thúc ca thay thì tình nguyện viên vẫn phải được báo.
    check_out = api_client.post(
        f"/api/admin/operations/shifts/{shift_id}/check-out", headers=admin, json={}
    )
    assert check_out.status_code == 200
    assert notices() == 2
