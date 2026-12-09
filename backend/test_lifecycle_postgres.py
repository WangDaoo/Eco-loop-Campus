from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import pytest
import psycopg
from test_support.postgres import SEED_IDS
from test_account_controls_postgres import sql, login

pytestmark = pytest.mark.postgres


@pytest.fixture
def db(postgres_test_url, seed_operating_catalog):
    return postgres_test_url


def post(client, path, headers, payload=None, expected=200):
    result = client.post("/api/" + path, headers=headers, json=payload or {})
    assert result.status_code == expected, result.text
    return result.json().get("data", result.json())


def dates(past=False):
    now = datetime.now(timezone.utc)
    return {
        "startsAt": (now - timedelta(days=2)).isoformat(),
        "endsAt": (
            now - timedelta(minutes=1) if past else now + timedelta(days=2)
        ).isoformat(),
    }


def reserve(client, student, qty=1):
    return post(
        client,
        "mobile/reward-redemptions",
        student,
        {
            "items": [{"rewardId": SEED_IDS["reward_voucher"], "quantity": qty}],
            "pickupBinId": SEED_IDS["bin_a"],
        },
        201,
    )


def create_program(client, admin, independent=False):
    return post(
        client,
        "admin/benefits/programs",
        admin,
        {
            "title": "Khen thưởng",
            "rewardId": SEED_IDS["reward_voucher"],
            "pickupBinId": SEED_IDS["bin_a"],
            "quantity": 1,
            "maxPerUser": 1,
            "maxGrants": 2,
            "requiresSecondApproval": independent,
            **dates(),
        },
    )


def recognition_setup(db, client, admin):
    sql(
        db,
        "insert into point_history(user_id,class,bin_group,action,points,source,reference_id,timestamp) values(%s,'mission','test','test',20,'mission_reward','TEST-MISSION',now()-interval '1 hour')",
        (SEED_IDS["student_a"],),
    )
    definition = post(
        client,
        "admin/recognition/definitions",
        admin,
        {
            "code": "green-campus",
            "title": "Sống xanh",
            "metric": "points",
            "threshold": 10,
            "validDays": 365,
        },
    )
    period = post(
        client,
        "admin/recognition/periods",
        admin,
        {"title": "Kỳ kiểm thử", **dates(True)},
    )
    post(client, f"admin/recognition/periods/{period['id']}/close", admin)
    award = post(
        client,
        "admin/recognition/awards",
        admin,
        {
            "userId": SEED_IDS["student_a"],
            "definitionId": definition["id"],
            "periodId": period["id"],
            "reason": "Đạt bằng chứng",
            "reference": "award-1",
        },
    )
    return definition, period, award


def test_scoped_student_permission_and_revocation_invalidate_session(db, api_client):
    admin = login(api_client)
    student = login(api_client, "a")
    grant = post(
        api_client,
        "admin/permissions",
        admin,
        {
            "userId": SEED_IDS["student_a"],
            "permission": "reward.fulfill",
            "binId": SEED_IDS["bin_a"],
            "reason": "Ca trực",
            **dates(),
        },
    )
    assert api_client.get("/api/auth/me", headers=student).status_code == 401
    student = login(api_client, "a")
    profile = api_client.get("/api/auth/me", headers=student).json()["user"]
    assert profile["role"] == "student" and "reward.fulfill" in profile["capabilities"]
    assert sql(
        db,
        "select has_campus_permission(%s,'reward.fulfill',%s),has_campus_permission(%s,'reward.fulfill',%s)",
        (
            SEED_IDS["student_a"],
            SEED_IDS["bin_a"],
            SEED_IDS["student_a"],
            SEED_IDS["bin_b"],
        ),
    )[0] == (True, False)
    post(
        api_client,
        f"admin/permissions/{grant['id']}/revoke",
        admin,
        {"reason": "Hết ca"},
    )
    assert api_client.get("/api/auth/me", headers=student).status_code == 401
    assert sql(
        db,
        "select has_campus_permission(%s,'reward.fulfill',%s)",
        (SEED_IDS["student_a"], SEED_IDS["bin_a"]),
    )[0] == (False,)


def test_expired_grants_cannot_operate_even_with_valid_token(db, api_client):
    admin = login(api_client)
    student = login(api_client, "a")
    post(
        api_client,
        "admin/permissions",
        admin,
        {
            "userId": SEED_IDS["student_b"],
            "permission": "reward.fulfill",
            "binId": SEED_IDS["bin_a"],
            "reason": "Ca cũ",
            **dates(True),
        },
    )
    assert sql(
        db,
        "select has_campus_permission(%s,'reward.fulfill',%s)",
        (SEED_IDS["student_b"], SEED_IDS["bin_a"]),
    )[0] == (False,)
    # A role alone has no fallback when its grants are removed.
    sql(
        db,
        "update permission_grants set status='revoked' where user_id=%s",
        (SEED_IDS["volunteer_a"],),
    )
    volunteer = login(api_client, "v")
    batch = reserve(api_client, student)
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        volunteer,
        {"qrToken": batch["qrToken"]},
        403,
    )


def test_reservation_holds_points_and_stock_without_posting(db, api_client):
    student = login(api_client, "a")
    batch = reserve(api_client, student, 2)
    assert sql(
        db,
        "select points,available_campus_points(id) from users where id=%s",
        (SEED_IDS["student_a"],),
    )[0] == (1000, 800)
    assert sql(
        db,
        "select stock,reserved_reward_quantity(id) from rewards where id=%s",
        (SEED_IDS["reward_voucher"],),
    )[0] == (3, 2)
    with pytest.raises(psycopg.errors.RaiseException, match="POINTS_RESERVED"):
        sql(db, "update users set points=0 where id=%s", (SEED_IDS["student_a"],))
    with pytest.raises(psycopg.errors.RaiseException, match="STOCK_RESERVED"):
        sql(db, "update rewards set stock=0 where id=%s", (SEED_IDS["reward_voucher"],))
    post(
        api_client,
        f"mobile/reward-redemptions/{batch['id']}/cancel",
        student,
        {"status": "expired"},
    )
    assert sql(
        db,
        "select available_campus_points(%s),reserved_reward_quantity(%s)",
        (SEED_IDS["student_a"], SEED_IDS["reward_voucher"]),
    )[0] == (1000, 0)


def test_concurrent_reservations_do_not_oversell(db):
    sql(db, "update rewards set stock=1 where id=%s", (SEED_IDS["reward_voucher"],))

    def reserve_for(uid):
        try:
            return sql(
                db,
                "select create_reward_redemption_batch(%s,%s::jsonb)",
                (uid, '[{"rewardId":"TEST-REWARD-VOUCHER","quantity":1}]'),
            )[0][0]["status"]
        except psycopg.errors.RaiseException as error:
            return str(error).splitlines()[0]

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(reserve_for, [SEED_IDS["student_a"], SEED_IDS["student_b"]])
        )
    assert sorted(results) == ["REWARD_OUT_OF_STOCK", "pending"]


def test_partial_returns_refund_snapshots_and_restock_only_inspected_goods(
    db, api_client
):
    admin, student, volunteer = (
        login(api_client),
        login(api_client, "a"),
        login(api_client, "v"),
    )
    batch = reserve(api_client, student, 2)
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        volunteer,
        {"qrToken": batch["qrToken"]},
    )
    post(
        api_client,
        f"admin/reward-redemption-batches/{batch['id']}/finalize",
        admin,
        {"status": "cancelled", "note": "Old bypass"},
        409,
    )
    item = sql(
        db, "select id from reward_redemption_items where batch_id=%s", (batch["id"],)
    )[0][0]
    ret = post(
        api_client,
        f"mobile/benefits/grants/{batch['id']}/returns",
        student,
        {"reason": "Trả một sản phẩm", "lines": [{"itemId": item, "quantity": 1}]},
    )
    line = sql(
        db, "select id from reward_return_lines where return_id=%s", (ret["id"],)
    )[0][0]
    post(
        api_client,
        f"admin/benefits/returns/{ret['id']}/resolve",
        admin,
        {"status": "approved", "reason": "Chưa nhận"},
        409,
    )
    post(
        api_client,
        f"mobile/benefits/returns/{ret['id']}/receive",
        volunteer,
        {
            "reason": "Kiểm nhận hỏng",
            "lines": [{"id": line, "receivedQuantity": 1, "condition": "damaged"}],
        },
    )
    sql(
        db,
        "update rewards set cost_points=999 where id=%s",
        (SEED_IDS["reward_voucher"],),
    )
    for _ in range(2):
        post(
            api_client,
            f"admin/benefits/returns/{ret['id']}/resolve",
            admin,
            {"status": "approved", "reason": "Đã nhận"},
        )
    assert sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[
        0
    ] == (900,)
    assert sql(
        db, "select stock from rewards where id=%s", (SEED_IDS["reward_voucher"],)
    )[0] == (1,)
    post(
        api_client,
        f"admin/benefits/return-lines/{line}/restock",
        admin,
        {"reason": "Hỏng"},
        409,
    )
    second = post(
        api_client,
        f"mobile/benefits/grants/{batch['id']}/returns",
        student,
        {"reason": "Trả còn lại", "lines": [{"itemId": item, "quantity": 1}]},
    )
    secondline = sql(
        db, "select id from reward_return_lines where return_id=%s", (second["id"],)
    )[0][0]
    post(
        api_client,
        f"mobile/benefits/returns/{second['id']}/receive",
        volunteer,
        {
            "reason": "Còn nguyên",
            "lines": [
                {"id": secondline, "receivedQuantity": 1, "condition": "restockable"}
            ],
        },
    )
    post(
        api_client,
        f"admin/benefits/returns/{second['id']}/resolve",
        admin,
        {"status": "approved", "reason": "Đủ điều kiện"},
    )
    for _ in range(2):
        post(
            api_client,
            f"admin/benefits/return-lines/{secondline}/restock",
            admin,
            {"reason": "Nhập hàng tốt"},
        )
    assert sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[
        0
    ] == (1000,)
    assert sql(
        db, "select stock from rewards where id=%s", (SEED_IDS["reward_voucher"],)
    )[0] == (2,)
    assert sql(
        db, "select status from reward_redemption_batches where id=%s", (batch["id"],)
    )[0] == ("returned",)


def test_award_approval_requires_second_person_and_quota(db, api_client):
    admin = login(api_client)
    program = create_program(api_client, admin, True)
    request = post(
        api_client,
        "admin/benefits/requests",
        admin,
        {
            "programId": program["id"],
            "userId": SEED_IDS["student_a"],
            "reference": "prize-1",
            "reason": "Khen thưởng",
        },
    )
    post(
        api_client,
        f"admin/benefits/requests/{request['id']}/approve",
        admin,
        {"reason": "Tự duyệt"},
        403,
    )
    sql(db, "update users set role='admin' where id=%s", (SEED_IDS["volunteer_a"],))
    reviewer = login(api_client, "v")
    approved = post(
        api_client,
        f"admin/benefits/requests/{request['id']}/approve",
        reviewer,
        {"reason": "Duyệt độc lập"},
    )
    again = post(
        api_client,
        f"admin/benefits/requests/{request['id']}/approve",
        reviewer,
        {"reason": "Thử lại"},
    )
    assert approved["batchId"] == again["batchId"]
    request2 = post(
        api_client,
        "admin/benefits/requests",
        admin,
        {
            "programId": program["id"],
            "userId": SEED_IDS["student_a"],
            "reference": "prize-2",
            "reason": "Lần hai",
        },
    )
    post(
        api_client,
        f"admin/benefits/requests/{request2['id']}/approve",
        reviewer,
        {"reason": "Vượt hạn mức"},
        409,
    )


def test_recognition_uses_evidence_not_wallet_and_requires_explicit_reissue(
    db, api_client
):
    admin = login(api_client)
    definition, period, award = recognition_setup(db, api_client, admin)
    sql(db, "update users set points=0 where id=%s", (SEED_IDS["student_a"],))
    assert sql(
        db,
        "select points from recognition_period_scores where user_id=%s",
        (SEED_IDS["student_a"],),
    )[0] == (20,)
    mobile = api_client.get(
        "/api/mobile/initial-data", headers=login(api_client, "a")
    ).json()
    ranked = next(u for u in mobile["users"] if u["id"] == SEED_IDS["student_a"])
    assert ranked["points"] == 0 and ranked["achievementPoints"] == 20
    assert (
        mobile["currentUser"]["availablePoints"] == 0
        and mobile["currentUser"]["achievementPoints"] == 20
    )
    with pytest.raises(psycopg.errors.RaiseException, match="IMMUTABLE"):
        sql(
            db,
            "update recognition_definitions set threshold=1 where id=%s",
            (definition["id"],),
        )
    post(
        api_client,
        f"admin/recognition/awards/{award['id']}/status",
        admin,
        {"status": "revoked", "reason": "Sai hồ sơ"},
    )
    post(
        api_client,
        "admin/recognition/awards",
        admin,
        {
            "userId": SEED_IDS["student_a"],
            "definitionId": definition["id"],
            "periodId": period["id"],
            "reference": "award-2",
            "reason": "Cấp lại",
        },
        409,
    )
    reissued = post(
        api_client,
        "admin/recognition/awards",
        admin,
        {
            "userId": SEED_IDS["student_a"],
            "definitionId": definition["id"],
            "periodId": period["id"],
            "reference": "award-2",
            "reason": "Đã xác minh",
            "supersedes": award["id"],
        },
    )
    assert (
        reissued["supersedes"] == award["id"]
        and reissued["verificationCode"] != award["verificationCode"]
    )


def test_linked_benefit_is_once_and_recall_opens_case_for_consumed_goods(
    db, api_client
):
    admin = login(api_client)
    definition, period, award = recognition_setup(db, api_client, admin)
    program = create_program(api_client, admin)
    benefit = post(
        api_client,
        "admin/recognition/benefits",
        admin,
        {"definitionId": definition["id"], "programId": program["id"]},
    )
    request = post(
        api_client,
        f"admin/recognition/awards/{award['id']}/benefits",
        admin,
        {"benefitId": benefit["id"], "reason": "Quyền lợi"},
    )
    assert (
        post(
            api_client,
            f"admin/recognition/awards/{award['id']}/benefits",
            admin,
            {"benefitId": benefit["id"], "reason": "Thử lại"},
        )["id"]
        == request["id"]
    )
    approved = post(
        api_client,
        f"admin/benefits/requests/{request['id']}/approve",
        admin,
        {"reason": "Duyệt"},
    )
    token = sql(
        db,
        "select qr_token from reward_redemption_batches where id=%s",
        (approved["batchId"],),
    )[0][0]
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        login(api_client, "v"),
        {"qrToken": token},
    )
    post(
        api_client,
        f"admin/recognition/awards/{award['id']}/status",
        admin,
        {"status": "revoked", "reason": "Thu hồi"},
    )
    assert sql(
        db,
        "select count(*) from benefit_reconciliations where batch_id=%s",
        (approved["batchId"],),
    )[0] == (1,)
    assert sql(
        db, "select stock from rewards where id=%s", (SEED_IDS["reward_voucher"],)
    )[0] == (2,)


def test_bulk_records_partial_failure_and_retry_does_not_duplicate(db, api_client):
    admin = login(api_client)
    definition, period, award = recognition_setup(db, api_client, admin)
    job = post(
        api_client,
        "admin/recognition/bulk",
        admin,
        {
            "kind": "recognition",
            "reference": "bulk-test",
            "definitionId": definition["id"],
            "periodId": period["id"],
            "reason": "Xét kỳ",
            "userIds": [SEED_IDS["student_a"], SEED_IDS["student_b"]],
        },
    )
    # Both fail for different reasons, then retry remains safe and auditable.
    for _ in range(2):
        results = post(api_client, f"admin/recognition/bulk/{job['id']}/run", admin)
    assert {r["result"] for r in results} == {
        "AWARD_ALREADY_ISSUED",
        "RECOGNITION_THRESHOLD_NOT_MET",
    }
    assert all(r["attempts"] == 2 for r in results)
    assert sql(db, "select count(*) from recognition_awards")[0] == (1,)


def test_reservation_retry_preserves_qr_and_rejects_changed_content(db, api_client):
    student = login(api_client, "a")
    body = {
        "clientRequestId": "stable-reward-request-001",
        "pickupBinId": SEED_IDS["bin_a"],
        "items": [{"rewardId": SEED_IDS["reward_voucher"], "quantity": 1}],
    }
    first = post(api_client, "mobile/reward-redemptions", student, body, 201)
    second = post(api_client, "mobile/reward-redemptions", student, body, 201)
    assert first["id"] == second["id"] and first["qrToken"] == second["qrToken"]
    post(
        api_client,
        "mobile/reward-redemptions",
        student,
        {**body, "pickupBinId": SEED_IDS["bin_b"]},
        409,
    )
    assert sql(db, "select count(*) from point_holds")[0] == (1,)


def test_badge_recall_releases_unused_right_and_cannot_silently_restore(db, api_client):
    admin = login(api_client)
    definition, period, award = recognition_setup(db, api_client, admin)
    program = create_program(api_client, admin)
    benefit = post(
        api_client,
        "admin/recognition/benefits",
        admin,
        {"definitionId": definition["id"], "programId": program["id"]},
    )
    request = post(
        api_client,
        f"admin/recognition/awards/{award['id']}/benefits",
        admin,
        {"benefitId": benefit["id"], "reason": "Cấp quyền lợi"},
    )
    approved = post(
        api_client,
        f"admin/benefits/requests/{request['id']}/approve",
        admin,
        {"reason": "Duyệt"},
    )
    token = sql(
        db,
        "select qr_token from reward_redemption_batches where id=%s",
        (approved["batchId"],),
    )[0][0]
    post(
        api_client,
        f"admin/recognition/awards/{award['id']}/status",
        admin,
        {"status": "suspended", "reason": "Cần xác minh"},
    )
    assert sql(
        db, "select reserved_reward_quantity(%s)", (SEED_IDS["reward_voucher"],)
    )[0] == (0,)
    assert sql(
        db,
        "select status from reward_redemption_batches where id=%s",
        (approved["batchId"],),
    )[0] == ("revoked",)
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        login(api_client, "v"),
        {"qrToken": token},
        409,
    )
    post(
        api_client,
        f"admin/recognition/awards/{award['id']}/status",
        admin,
        {"status": "issued", "reason": "Hồ sơ hợp lệ"},
    )
    assert sql(
        db,
        "select status from reward_redemption_batches where id=%s",
        (approved["batchId"],),
    )[0] == ("revoked",)


def test_used_voucher_never_refunds_or_returns_to_usable_stock(db, api_client):
    admin, student, volunteer = (
        login(api_client),
        login(api_client, "a"),
        login(api_client, "v"),
    )
    post(
        api_client,
        f"admin/benefits/inventory/{SEED_IDS['reward_voucher']}/kind",
        admin,
        {"kind": "voucher", "reason": "Xác định loại quà"},
    )
    batch = reserve(api_client, student)
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        volunteer,
        {"qrToken": batch["qrToken"]},
    )
    item = sql(
        db, "select id from reward_redemption_items where batch_id=%s", (batch["id"],)
    )[0][0]
    ret = post(
        api_client,
        f"mobile/benefits/grants/{batch['id']}/returns",
        student,
        {"reason": "Đề nghị trả voucher", "lines": [{"itemId": item, "quantity": 1}]},
    )
    line = sql(
        db, "select id from reward_return_lines where return_id=%s", (ret["id"],)
    )[0][0]
    post(
        api_client,
        f"mobile/benefits/returns/{ret['id']}/receive",
        volunteer,
        {
            "reason": "Chưa đúng loại",
            "lines": [{"id": line, "receivedQuantity": 1, "condition": "restockable"}],
        },
        400,
    )
    post(
        api_client,
        f"mobile/benefits/returns/{ret['id']}/receive",
        volunteer,
        {
            "reason": "Nhà cung cấp xác nhận đã dùng",
            "lines": [
                {"id": line, "receivedQuantity": 1, "condition": "external_consumed"}
            ],
        },
    )
    post(
        api_client,
        f"admin/benefits/returns/{ret['id']}/resolve",
        admin,
        {"status": "approved", "reason": "Không hoàn giá trị đã dùng"},
    )
    assert sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[
        0
    ] == (900,)
    assert sql(
        db, "select stock from rewards where id=%s", (SEED_IDS["reward_voucher"],)
    )[0] == (2,)
    assert sql(
        db, "select status from reward_redemption_batches where id=%s", (batch["id"],)
    )[0] == ("fulfilled",)
    post(
        api_client,
        f"admin/benefits/return-lines/{line}/restock",
        admin,
        {"reason": "Không được nhập"},
        409,
    )


def test_bulk_successes_are_not_reissued_on_retry(db, api_client):
    admin = login(api_client)
    program = create_program(api_client, admin)
    job = post(
        api_client,
        "admin/recognition/bulk",
        admin,
        {
            "kind": "reward",
            "reference": "batch-safe-1",
            "programId": program["id"],
            "reason": "Chiến dịch",
            "userIds": [SEED_IDS["student_a"], SEED_IDS["student_b"]],
        },
    )
    first = post(api_client, f"admin/recognition/bulk/{job['id']}/run", admin)
    second = post(api_client, f"admin/recognition/bulk/{job['id']}/run", admin)
    assert first == second and all(
        r["status"] == "success" and r["attempts"] == 1 for r in second
    )
    assert sql(db, "select count(*) from reward_award_requests")[0] == (2,)


def test_schema_reapply_preserves_revoked_permissions_and_award_history(db, api_client):
    from test_support.postgres import apply_schema

    admin = login(api_client)
    definition, period, award = recognition_setup(db, api_client, admin)
    post(
        api_client,
        f"admin/recognition/awards/{award['id']}/status",
        admin,
        {"status": "revoked", "reason": "Không đủ điều kiện"},
    )
    sql(
        db,
        "update permission_grants set status='revoked' where user_id=%s",
        (SEED_IDS["volunteer_a"],),
    )
    apply_schema(db)
    assert sql(db, "select status from recognition_awards where id=%s", (award["id"],))[
        0
    ] == ("revoked",)
    assert sql(
        db,
        "select has_campus_permission(%s,'reward.fulfill',%s)",
        (SEED_IDS["volunteer_a"], SEED_IDS["bin_a"]),
    )[0] == (False,)


def test_void_evidence_suspends_award_and_public_lookup_omits_identity(db, api_client):
    admin = login(api_client)
    definition, period, award = recognition_setup(db, api_client, admin)
    url = "/api/recognition/verify/" + award["verificationCode"]
    assert api_client.get(url).status_code == 404
    post(
        api_client,
        f"mobile/recognition/{award['id']}/visibility",
        login(api_client, "a"),
        {"visible": True},
    )
    public = api_client.get(url).json()["data"]
    assert set(public) == {
        "id",
        "title",
        "periodTitle",
        "issuedAt",
        "expiresAt",
        "status",
    }
    evidence = award["evidence"]["pointEvidence"][0]
    post(
        api_client,
        f"admin/recognition/evidence/{evidence}/void",
        admin,
        {"reason": "Nhiệm vụ không hợp lệ"},
    )
    assert sql(db, "select status from recognition_awards where id=%s", (award["id"],))[
        0
    ] == ("suspended",)
    post(
        api_client,
        f"admin/recognition/awards/{award['id']}/status",
        admin,
        {"status": "issued", "reason": "Thử khôi phục"},
        409,
    )
