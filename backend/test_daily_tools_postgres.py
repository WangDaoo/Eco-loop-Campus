from concurrent.futures import ThreadPoolExecutor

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
    result = client.post(
        "/api/auth/login",
        json={
            "email": {"admin": "admin.test", "a": "student.a", "b": "student.b"}[who]
            + "@hyute.edu.vn",
            "password": "TestPass-2026!",
        },
    )
    assert result.status_code == 200
    return {"Authorization": "Bearer " + result.json()["token"]}


def final_submission(db):
    item = sql(
        db,
        "select create_recycling_submission(%s,%s,%s,2,'/uploads/test.jpg','','')",
        (SEED_IDS["student_a"], SEED_IDS["bin_a"], SEED_IDS["waste_plastic"]),
    )[0][0]
    sql(
        db,
        "select confirm_recycling_submission(%s,%s,2,'test')",
        (item["id"], SEED_IDS["admin"]),
    )
    return item


def test_inbox_private_owned_and_idempotent_read(db, api_client):
    final_submission(db)
    a, b = login(api_client, "a"), login(api_client, "b")
    data = api_client.get("/api/mobile/daily", headers=a).json()["data"]
    notice = next(
        n for n in data["notifications"] if n["kind"] == "recycling_submissions"
    )
    path = f"/api/mobile/daily/notifications/{notice['id']}/read"
    assert api_client.post(path, headers=b).status_code == 404
    first = api_client.post(path, headers=a)
    second = api_client.post(path, headers=a)
    assert first.json()["data"]["readAt"] == second.json()["data"]["readAt"]
    assert not any(
        n["id"] == notice["id"]
        for n in api_client.get("/api/mobile/daily", headers=b).json()["data"][
            "notifications"
        ]
    )
    assert api_client.get("/api/admin/daily", headers=a).status_code == 403


def test_appeal_adjusts_once_and_preserves_verified_material(db, api_client):
    item = final_submission(db)
    a, b, admin = login(api_client, "a"), login(api_client, "b"), login(api_client)
    body = {"submissionId": item["id"], "message": "Xin kiểm tra điểm"}
    assert (
        api_client.post("/api/mobile/daily/appeals", headers=b, json=body).status_code
        == 404
    )
    created = api_client.post("/api/mobile/daily/appeals", headers=a, json=body)
    assert created.status_code == 201
    assert (
        api_client.post("/api/mobile/daily/appeals", headers=a, json=body).status_code
        == 409
    )
    aid = created.json()["data"]["id"]
    before = sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[
        0
    ][0]
    path = f"/api/admin/daily/appeals/{aid}/resolve"
    decision = {
        "status": "accepted",
        "response": "Đã đối soát thêm 5 điểm",
        "pointAdjustment": 5,
    }
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda _: api_client.post(path, headers=admin, json=decision), range(2)
            )
        )
    assert sorted(r.status_code for r in results) == [200, 409]
    assert (
        sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[0][0]
        == before + 5
    )
    assert (
        sql(
            db,
            "select count(*) from point_history where source='appeal_adjustment' and reference_id=%s",
            (aid,),
        )[0][0]
        == 1
    )
    assert sql(
        db,
        "select actual_quantity,status from recycling_submissions where id=%s",
        (item["id"],),
    )[0] == (2, "POINT_CONFIRMED")


def test_invalid_appeal_rolls_back_and_feedback_threads_are_private(db, api_client):
    item = final_submission(db)
    a, b, admin = login(api_client, "a"), login(api_client, "b"), login(api_client)
    appeal = api_client.post(
        "/api/mobile/daily/appeals",
        headers=a,
        json={"submissionId": item["id"], "message": "Sai điểm"},
    ).json()["data"]
    result = api_client.post(
        f"/api/admin/daily/appeals/{appeal['id']}/resolve",
        headers=admin,
        json={"status": "accepted", "response": "Kiểm tra", "pointAdjustment": -999999},
    )
    assert result.status_code == 409
    assert (
        sql(db, "select status from submission_appeals where id=%s", (appeal["id"],))[
            0
        ][0]
        == "open"
    )
    feedback = api_client.post(
        "/api/mobile/feedback", headers=a, json={"message": "Trạm đầy", "type": "other"}
    ).json()["data"]
    path = f"/api/mobile/daily/feedback/{feedback['id']}/messages"
    assert (
        api_client.post(
            f"/api/admin/daily/feedback/{feedback['id']}/messages",
            headers=a,
            json={"message": "Sai đường dẫn"},
        ).status_code
        == 403
    )
    assert (
        api_client.post(path, headers=b, json={"message": "Đọc trộm"}).status_code
        == 404
    )
    assert (
        api_client.post(
            path, headers=admin, json={"message": "Đã xử lý", "status": "resolved"}
        ).status_code
        == 201
    )
    assert (
        api_client.post(path, headers=a, json={"message": "Vẫn chưa xong"}).status_code
        == 201
    )
    assert (
        sql(db, "select status from feedback where id=%s", (feedback["id"],))[0][0]
        == "in_progress"
    )
    assert (
        len(
            api_client.get("/api/mobile/daily", headers=a).json()["data"][
                "feedbackMessages"
            ]
        )
        == 2
    )
    assert not api_client.get("/api/mobile/daily", headers=b).json()["data"][
        "feedbackMessages"
    ]


def test_inventory_ledger_and_validation(db, api_client):
    admin = login(api_client)
    reward = SEED_IDS["reward_voucher"]
    path = f"/api/admin/daily/stock/{reward}"
    assert (
        api_client.post(
            path, headers=admin, json={"delta": -4, "reason": "Xuất"}
        ).status_code
        == 409
    )
    result = api_client.post(
        path,
        headers=admin,
        json={"delta": 4, "reason": "Nhập đợt mới", "minimumStock": 2},
    )
    assert result.status_code == 200
    assert result.json()["data"]["stock"] == 7
    row = sql(
        db,
        "select stock_before,stock_after,delta,kind,actor_id from reward_stock_movements where reward_id=%s order by id desc limit 1",
        (reward,),
    )[0]
    assert row == (3, 7, 4, "receipt", SEED_IDS["admin"])
    assert (
        api_client.post(
            path, headers=admin, json={"delta": True, "reason": "Sai"}
        ).status_code
        == 400
    )


def test_catalog_freezes_used_mission_and_preserves_progress(db, api_client):
    admin = login(api_client)
    payload = {
        "title": "Phản hồi hữu ích",
        "target": 1,
        "rewardPoints": 5,
        "eventType": "feedback_created",
        "status": "active",
    }
    created = api_client.post(
        "/api/admin/daily/catalog/missions", headers=admin, json=payload
    )
    assert created.status_code == 200
    mission = created.json()["data"]
    assert mission["progressBy"] == "quantity"
    path = "/api/admin/daily/catalog/missions"
    payload["id"] = mission["id"]
    counted = api_client.post(path, headers=admin, json={**payload, "progressBy": "days"})
    assert counted.json()["data"]["progressBy"] == "days"
    # A client that does not know the field must not reset it.
    kept = api_client.post(path, headers=admin, json=payload)
    assert kept.json()["data"]["progressBy"] == "days"
    refused = api_client.post(path, headers=admin, json={**payload, "progressBy": "weeks"})
    assert refused.status_code == 400
    sql(
        db,
        "select apply_mission_event(%s,'feedback_created','daily-test',null,1)",
        (SEED_IDS["student_a"],),
    )
    payload.update({"id": mission["id"], "rewardPoints": 50})
    listed = api_client.get("/api/admin/daily/catalog", headers=admin).json()["data"][
        "missions"
    ]
    assert next(m for m in listed if m["id"] == mission["id"])["hasProgress"] is True
    assert (
        api_client.delete(
            f"/api/admin/missions/{mission['id']}", headers=admin
        ).status_code
        == 409
    )
    assert (
        api_client.post(
            "/api/admin/daily/catalog/missions", headers=admin, json=payload
        ).status_code
        == 409
    )
    payload.update({"rewardPoints": 5, "progressBy": "times"})
    assert api_client.post(path, headers=admin, json=payload).status_code == 409
    payload.pop("progressBy")
    payload.update({"rewardPoints": 5, "status": "inactive", "title": "Đổi tên"})
    assert (
        api_client.post(
            "/api/admin/daily/catalog/missions", headers=admin, json=payload
        ).status_code
        == 200
    )
    assert sql(
        db,
        "select current,completed from user_missions where mission_id=%s",
        (mission["id"],),
    )[0] == (1, True)


def test_submission_and_feedback_retry_are_idempotent_and_bound_to_owner(
    db, api_client
):
    a, b = login(api_client, "a"), login(api_client, "b")
    payload = {
        "binId": SEED_IDS["bin_a"],
        "wasteTypeId": SEED_IDS["waste_plastic"],
        "quantity": 2,
        "proofImageUrl": "/uploads/test.jpg",
        "clientRequestId": "daily-client-request-0001",
        "clientOwnerId": SEED_IDS["student_a"],
    }
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda _: api_client.post(
                    "/api/mobile/recycling-submissions", headers=a, json=payload
                ),
                range(2),
            )
        )
    assert [r.status_code for r in results] == [201, 201]
    assert results[0].json()["data"]["id"] == results[1].json()["data"]["id"]
    assert sql(db, "select count(*) from recycling_submissions")[0][0] == 1
    assert (
        api_client.post(
            "/api/mobile/recycling-submissions",
            headers=a,
            json={**payload, "quantity": 3},
        ).status_code
        == 409
    )
    assert (
        api_client.post(
            "/api/mobile/recycling-submissions", headers=b, json=payload
        ).status_code
        == 409
    )
    feedback = {
        "type": "other",
        "message": "Mạng yếu",
        "clientRequestId": "daily-client-feedback-0001",
        "clientOwnerId": SEED_IDS["student_a"],
    }
    first = api_client.post("/api/mobile/feedback", headers=a, json=feedback).json()[
        "data"
    ]
    sql(
        db,
        "update feedback set status='resolved',admin_note='Đã xử lý' where id=%s",
        (first["id"],),
    )
    again = api_client.post("/api/mobile/feedback", headers=a, json=feedback).json()[
        "data"
    ]
    assert again["id"] == first["id"] and again["status"] == "resolved"
    assert (
        api_client.post("/api/mobile/feedback", headers=b, json=feedback).status_code
        == 409
    )


def test_redemption_and_refund_have_referenced_stock_movements(db, api_client):
    reward = SEED_IDS["reward_voucher"]
    batch = sql(
        db,
        "select create_reward_redemption_batch(%s,%s::jsonb,15)",
        (SEED_IDS["student_a"], '[{"rewardId":"' + reward + '","quantity":1}]'),
    )[0][0]
    sql(
        db,
        "select scan_reward_redemption_batch(%s,%s)",
        (batch["qrToken"], SEED_IDS["admin"]),
    )
    sql(
        db,
        "select finalize_reward_redemption_batch(%s,%s,'cancelled','Hoàn tác')",
        (batch["id"], SEED_IDS["admin"]),
    )
    rows = sql(
        db,
        "select stock_before,stock_after,delta,kind,reference_id from reward_stock_movements where reference_id=%s order by id",
        (batch["id"],),
    )
    assert rows == [
        (3, 2, -1, "redemption", batch["id"]),
        (2, 3, 1, "refund", batch["id"]),
    ]


def test_push_checks_session_and_retries_without_private_payload(db, api_client):
    import push_delivery

    a = login(api_client, "a")
    token = "ExponentPushToken[daily_test_device_12345]"
    assert (
        api_client.post(
            "/api/mobile/daily/push-devices", headers=a, json={"token": token}
        ).status_code
        == 200
    )
    sql(
        db,
        "select notify_user(%s,'push-test','test','Private title','Private message','test','id')",
        (SEED_IDS["student_a"],),
    )
    calls = []

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"data": {"status": "ok", "id": "ticket-1"}}

    def post(url, **kwargs):
        calls.append(kwargs)
        return Reply()

    assert push_delivery.deliver_one(db, post=post)
    assert "Private" not in str(calls)
    assert sql(db, "select status,provider_ticket from notification_deliveries")[0] == (
        "sent",
        "ticket-1",
    )
    sql(
        db,
        "select notify_user(%s,'push-test-2','test','Secret','Secret','test','id')",
        (SEED_IDS["student_a"],),
    )
    api_client.post("/api/auth/logout", headers=a)
    assert push_delivery.deliver_one(db, post=post)
    assert len(calls) == 1
    assert (
        sql(db, "select status from notification_deliveries order by id desc limit 1")[
            0
        ][0]
        == "cancelled"
    )
