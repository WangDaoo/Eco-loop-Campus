from concurrent.futures import ThreadPoolExecutor
import uuid
import psycopg
import pytest
from test_support.postgres import SEED_IDS, apply_schema
from test_account_controls_postgres import sql, login
from test_lifecycle_postgres import post, dates

pytestmark = pytest.mark.postgres


@pytest.fixture
def db(postgres_test_url, seed_operating_catalog):
    return postgres_test_url


def mutation(client, path, who, body=None, status=200):
    return post(
        client, path, who, {"clientRequestId": uuid.uuid4().hex, **(body or {})}, status
    )


def setup_inventory(db, client, qty_a=1, activate=True):
    admin = login(client)
    sql(db, "update users set role='admin' where id=%s", (SEED_IDS["volunteer_a"],))
    reviewer = login(client, "v")
    a = post(
        client,
        "admin/inventory/locations",
        admin,
        {"code": "A", "name": "Điểm A", "kind": "pickup", "binId": SEED_IDS["bin_a"]},
    )["id"]
    b = post(
        client,
        "admin/inventory/locations",
        admin,
        {"code": "B", "name": "Điểm B", "kind": "pickup", "binId": SEED_IDS["bin_b"]},
    )["id"]
    for loc, reward, qty in [
        (a, SEED_IDS["reward_voucher"], qty_a),
        (b, SEED_IDS["reward_voucher"], 3 - qty_a),
        (a, SEED_IDS["reward_bottle"], 2),
    ]:
        post(
            client,
            "admin/inventory/openings",
            admin,
            {
                "locationId": loc,
                "rewardId": reward,
                "quantity": qty,
                "reference": loc + reward,
                "reason": "Đã kiểm đếm số đầu kỳ",
            },
        )
    if activate:
        post(
            client,
            "admin/inventory/activate",
            admin,
            {"reason": "Đối chiếu đủ số đầu kỳ"},
        )
    return admin, reviewer, a, b


def reserve(client, who, qty=1, bin_id=None, status=201):
    return post(
        client,
        "mobile/reward-redemptions",
        who,
        {
            "items": [{"rewardId": SEED_IDS["reward_voucher"], "quantity": qty}],
            "pickupBinId": bin_id or SEED_IDS["bin_a"],
        },
        status,
    )


def test_cutover_expires_legacy_holds_and_cannot_duplicate_openings(db, api_client):
    student = login(api_client, "a")
    legacy = post(
        api_client,
        "mobile/reward-redemptions",
        student,
        {"rewardId": SEED_IDS["reward_voucher"]},
        201,
    )
    admin, reviewer, a, b = setup_inventory(db, api_client, activate=False)
    reserve(api_client, student, status=409)
    assert sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[
        0
    ] == (1000,)
    post(api_client, "admin/inventory/activate", admin, {"reason": "Chốt đợt chuyển"})
    post(api_client, "admin/inventory/activate", admin, {"reason": "Thử lại"})
    assert sql(
        db, "select status from reward_redemption_batches where id=%s", (legacy["id"],)
    )[0] == ("expired",)
    assert sql(
        db,
        "select sum(usable) from inventory_balances where reward_id=%s",
        (SEED_IDS["reward_voucher"],),
    )[0] == (3,)
    assert sql(
        db, "select count(*) from inventory_movements where kind=%s", ("opening",)
    )[0] == (3,)
    apply_schema(db)
    assert sql(db, "select inventory_active()")[0] == (True,)


def test_scope_local_stock_and_legacy_stock_edit_guard(db, api_client):
    admin, reviewer, a, b = setup_inventory(db, api_client)
    sql(
        db,
        "update permission_grants set status='revoked' where user_id=%s",
        (SEED_IDS["volunteer_b"],),
    )
    post(
        api_client,
        "admin/inventory/grants",
        admin,
        {
            "userId": SEED_IDS["volunteer_b"],
            "permission": "reward.fulfill",
            "locationId": a,
            "reason": "Chỉ điểm A",
            **dates(),
        },
    )
    assert sql(
        db,
        "select has_campus_permission(%s,'reward.fulfill',%s),has_campus_permission(%s,'reward.fulfill',%s)",
        (
            SEED_IDS["volunteer_b"],
            SEED_IDS["bin_a"],
            SEED_IDS["volunteer_b"],
            SEED_IDS["bin_b"],
        ),
    )[0] == (True, False)
    student = login(api_client, "a")
    reserve(api_client, student, 2, status=409)
    assert sql(db, "select count(*) from reward_redemption_batches")[0] == (0,)
    result = api_client.post(
        "/api/admin/daily/stock/" + SEED_IDS["reward_voucher"],
        headers=admin,
        json={"delta": 1, "reason": "Không ghi toàn cục"},
    )
    assert result.status_code == 409
    assert sql(
        db, "select stock from rewards where id=%s", (SEED_IDS["reward_voucher"],)
    )[0] == (3,)


def test_two_users_compete_for_last_local_unit(db, api_client):
    admin, reviewer, a, b = setup_inventory(db, api_client)

    def attempt(uid):
        try:
            return sql(
                db,
                "select reserve_campus_reward(%s,%s::jsonb,15,'points_redemption','',null,null,%s)",
                (
                    uid,
                    '[{"rewardId":"TEST-REWARD-VOUCHER","quantity":1}]',
                    SEED_IDS["bin_a"],
                ),
            )[0][0]["status"]
        except psycopg.errors.RaiseException as e:
            return str(e).splitlines()[0]

    with ThreadPoolExecutor(max_workers=2) as pool:
        result = list(pool.map(attempt, [SEED_IDS["student_a"], SEED_IDS["student_b"]]))
    assert sorted(result) == ["INVENTORY_INSUFFICIENT", "pending"]
    assert sql(
        db,
        "select usable-inventory_reserved(location_id,reward_id) from inventory_balances where location_id=%s and reward_id=%s",
        (b, SEED_IDS["reward_voucher"]),
    )[0] == (2,)


def test_transfer_independent_approval_partial_receipts_and_retry(db, api_client):
    admin, reviewer, a, b = setup_inventory(db, api_client, qty_a=3)
    t = post(
        api_client,
        "admin/inventory/transfers",
        admin,
        {
            "sourceId": a,
            "destinationId": b,
            "reference": "move-1",
            "reason": "Bổ sung điểm B",
            "items": [{"rewardId": SEED_IDS["reward_voucher"], "quantity": 2}],
        },
    )
    mutation(
        api_client,
        f"admin/inventory/transfers/{t['id']}/approve",
        admin,
        {"reason": "Tự duyệt"},
        403,
    )
    mutation(
        api_client,
        f"admin/inventory/transfers/{t['id']}/approve",
        reviewer,
        {"reason": "Duyệt độc lập"},
    )
    mutation(
        api_client,
        f"admin/inventory/transfers/{t['id']}/dispatch",
        admin,
        {"reason": "Giao hai món"},
    )
    line = sql(
        db, "select id from inventory_transfer_lines where transfer_id=%s", (t["id"],)
    )[0][0]
    mutation(
        api_client,
        f"admin/inventory/transfers/{t['id']}/receive",
        admin,
        {"reason": "Tự nhận", "lines": [{"id": line, "good": 1}]},
        403,
    )
    payload = {
        "reason": "Nhận một món tốt",
        "clientRequestId": "receive-stable-key-001",
        "lines": [{"id": line, "good": 1, "damaged": 0}],
    }
    for _ in range(2):
        post(
            api_client,
            f"admin/inventory/transfers/{t['id']}/receive",
            reviewer,
            payload,
        )
    mutation(
        api_client,
        f"admin/inventory/transfers/{t['id']}/receive",
        reviewer,
        {"reason": "Một món hỏng", "lines": [{"id": line, "good": 0, "damaged": 1}]},
    )
    assert sql(
        db,
        "select usable,quarantine from inventory_balances where location_id=%s and reward_id=%s",
        (b, SEED_IDS["reward_voucher"]),
    )[0] == (1, 1)
    assert sql(
        db,
        "select received_good,received_damaged from inventory_transfer_lines where id=%s",
        (line,),
    )[0] == (1, 1)
    assert sql(
        db, "select stock from rewards where id=%s", (SEED_IDS["reward_voucher"],)
    )[0] == (2,)


def test_stocktake_freezes_only_one_scope_and_requires_independent_review(
    db, api_client
):
    admin, reviewer, a, b = setup_inventory(db, api_client)
    c = post(
        api_client,
        "admin/inventory/counts",
        admin,
        {"locationId": a, "rewardId": SEED_IDS["reward_voucher"], "reason": "Kiểm kê"},
    )
    reserve(api_client, login(api_client, "a"), status=409)
    mutation(
        api_client,
        "admin/inventory/receipts",
        admin,
        {
            "locationId": b,
            "rewardId": SEED_IDS["reward_voucher"],
            "quantity": 1,
            "reason": "Kho khác vẫn hoạt động",
        },
    )
    mutation(
        api_client,
        f"admin/inventory/counts/{c['id']}/record",
        admin,
        {"usable": 0, "quarantine": 1, "reason": "Chuyển một món hỏng"},
    )
    mutation(
        api_client,
        f"admin/inventory/counts/{c['id']}/approve",
        admin,
        {"reason": "Tự duyệt"},
        403,
    )
    mutation(
        api_client,
        f"admin/inventory/counts/{c['id']}/approve",
        reviewer,
        {"reason": "Xác nhận độc lập"},
    )
    assert sql(
        db,
        "select usable,quarantine from inventory_balances where location_id=%s and reward_id=%s",
        (a, SEED_IDS["reward_voucher"]),
    )[0] == (0, 1)
    mutation(
        api_client,
        f"admin/inventory/counts/{c['id']}/approve",
        reviewer,
        {"reason": "Lặp lại"},
        409,
    )


def test_returns_go_to_actual_intake_location_and_only_good_stock_is_reused(
    db, api_client
):
    admin, reviewer, a, b = setup_inventory(db, api_client, qty_a=3)
    student = login(api_client, "a")
    batch = reserve(api_client, student, 2)
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        reviewer,
        {"qrToken": batch["qrToken"]},
    )
    item = sql(
        db, "select id from reward_redemption_items where batch_id=%s", (batch["id"],)
    )[0][0]
    ret = post(
        api_client,
        f"mobile/benefits/grants/{batch['id']}/returns",
        student,
        {"reason": "Trả hai món", "lines": [{"itemId": item, "quantity": 2}]},
    )
    line = sql(
        db, "select id from reward_return_lines where return_id=%s", (ret["id"],)
    )[0][0]
    post(
        api_client,
        f"admin/benefits/returns/{ret['id']}/receive",
        reviewer,
        {
            "reason": "Kiểm nhận tại B",
            "locationId": b,
            "lines": [
                {
                    "id": line,
                    "condition": "restockable",
                    "goodQuantity": 1,
                    "damagedQuantity": 1,
                }
            ],
        },
    )
    post(
        api_client,
        f"admin/benefits/returns/{ret['id']}/resolve",
        admin,
        {"status": "approved", "reason": "Hoàn giá gốc"},
    )
    for _ in range(2):
        post(
            api_client,
            f"admin/benefits/return-lines/{line}/restock",
            admin,
            {"reason": "Chỉ nhập món tốt"},
        )
    assert sql(
        db,
        "select usable,quarantine from inventory_balances where location_id=%s and reward_id=%s",
        (b, SEED_IDS["reward_voucher"]),
    )[0] == (1, 1)
    assert sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[
        0
    ] == (1000,)


def test_work_items_follow_domain_and_assignment_never_bypasses_approval(
    db, api_client
):
    admin, reviewer, a, b = setup_inventory(db, api_client)
    p = post(
        api_client,
        "admin/benefits/programs",
        admin,
        {
            "title": "Thưởng P4",
            "rewardId": SEED_IDS["reward_voucher"],
            "pickupBinId": SEED_IDS["bin_a"],
            "quantity": 1,
            "maxPerUser": 1,
            "maxGrants": 5,
            "requiresSecondApproval": True,
            **dates(),
        },
    )
    r = post(
        api_client,
        "admin/benefits/requests",
        admin,
        {
            "programId": p["id"],
            "userId": SEED_IDS["student_a"],
            "reference": "work-prize",
            "reason": "Đề nghị",
        },
    )
    tasks = api_client.get("/api/admin/work?sourceType=award", headers=admin).json()[
        "data"
    ]
    w = next(w for w in tasks if w["sourceId"] == r["id"])
    post(
        api_client,
        f"admin/work/{w['id']}/claim",
        admin,
        {"reason": "Tự duyệt", "version": w["version"]},
        403,
    )
    assigned = post(
        api_client,
        f"admin/work/{w['id']}/assign",
        admin,
        {
            "assigneeId": SEED_IDS["volunteer_a"],
            "reason": "Duyệt độc lập",
            "version": w["version"],
        },
    )
    claimed = post(
        api_client,
        f"admin/work/{w['id']}/claim",
        reviewer,
        {"reason": "Nhận việc", "version": assigned["version"]},
    )
    post(
        api_client,
        f"admin/work/{w['id']}/state",
        reviewer,
        {
            "reason": "Không bỏ qua nguồn",
            "version": claimed["version"],
            "status": "resolved",
        },
        400,
    )
    post(
        api_client,
        f"admin/benefits/requests/{r['id']}/approve",
        reviewer,
        {"reason": "Duyệt nguồn"},
    )
    api_client.get("/api/admin/work", headers=admin)
    assert sql(db, "select status from work_items where id=%s", (w["id"],))[0] == (
        "resolved",
    )


def test_work_pagination_and_reminders_are_idempotent(db, api_client):
    admin, reviewer, a, b = setup_inventory(db, api_client)
    first = api_client.get("/api/admin/work?limit=2", headers=admin).json()
    assert len(first["data"]) == 2 and first["nextCursor"]
    second = api_client.get(
        "/api/admin/work",
        params={"limit": 2, "cursor": first["nextCursor"]},
        headers=admin,
    ).json()
    assert not ({w["id"] for w in first["data"]} & {w["id"] for w in second["data"]})
    sql(db, "update work_items set due_at=now()-interval '1 day'")
    api_client.get("/api/admin/work?overdue=true", headers=admin)
    n = sql(db, "select count(*) from user_notifications where kind='work'")[0][0]
    api_client.get("/api/admin/work?overdue=true", headers=admin)
    assert (
        sql(db, "select count(*) from user_notifications where kind='work'")[0][0] == n
    )
    student = login(api_client, "a")
    assert api_client.get("/api/mobile/work", headers=student).json()["data"] == []


def test_relocation_is_atomic_rotates_qr_and_keeps_expiry_and_point_hold(
    db, api_client
):
    admin, reviewer, a, b = setup_inventory(db, api_client, qty_a=3)
    student = login(api_client, "a")
    batch = reserve(api_client, student, 2)
    body = {
        "batchId": batch["id"],
        "expectedLocationId": a,
        "pickupBinId": SEED_IDS["bin_b"],
        "reason": "Đổi nơi thuận tiện",
        "clientRequestId": "relocation-stable-key-001",
    }
    post(api_client, "mobile/inventory/relocate", student, body, 409)
    assert sql(
        db,
        "select inventory_location_id,qr_token from reward_redemption_batches where id=%s",
        (batch["id"],),
    )[0] == (a, batch["qrToken"])
    mutation(
        api_client,
        "admin/inventory/receipts",
        admin,
        {
            "locationId": b,
            "rewardId": SEED_IDS["reward_voucher"],
            "quantity": 2,
            "reason": "Bổ sung kho đích",
        },
    )
    moved = post(api_client, "mobile/inventory/relocate", student, body)
    assert moved["qrToken"] != batch["qrToken"] and moved["inventoryLocationId"] == b
    again = post(api_client, "mobile/inventory/relocate", student, body)
    assert again["qrToken"] == moved["qrToken"]
    assert sql(db, "select available_campus_points(%s)", (SEED_IDS["student_a"],))[
        0
    ] == (800,)
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        reviewer,
        {"qrToken": batch["qrToken"]},
        404,
    )
    post(
        api_client,
        "mobile/reward-redemptions/scan",
        reviewer,
        {"qrToken": moved["qrToken"]},
    )
    assert sql(
        db,
        "select usable from inventory_balances where location_id=%s and reward_id=%s",
        (a, SEED_IDS["reward_voucher"]),
    )[0] == (3,)


def test_opening_cancellation_preserves_history_and_unblocks_legacy_preparation(
    db, api_client
):
    admin = login(api_client)
    loc = post(
        api_client,
        "admin/inventory/locations",
        admin,
        {"code": "X", "name": "Kiểm đếm", "kind": "pickup", "binId": SEED_IDS["bin_a"]},
    )["id"]
    o = post(
        api_client,
        "admin/inventory/openings",
        admin,
        {
            "locationId": loc,
            "rewardId": SEED_IDS["reward_voucher"],
            "quantity": 2,
            "reference": "mistaken-count",
            "reason": "Đếm lần đầu",
        },
    )
    post(
        api_client,
        "admin/inventory/abort-preparation",
        admin,
        {"reason": "Cần đếm lại"},
        409,
    )
    for _ in range(2):
        post(
            api_client,
            f"admin/inventory/openings/{o['id']}/cancel",
            admin,
            {"reason": "Biên bản đếm sai"},
        )
    post(
        api_client,
        "admin/inventory/abort-preparation",
        admin,
        {"reason": "Đã hủy toàn bộ số đầu kỳ"},
    )
    assert sql(db, "select mode from inventory_runtime")[0] == ("preparing",)
    assert sql(
        db, "select usable from inventory_balances where location_id=%s", (loc,)
    )[0] == (0,)
    assert sql(db, "select count(*) from inventory_movements")[0] == (2,)
    reserve(api_client, login(api_client, "a"))


def test_count_cannot_reduce_reserved_stock_and_expired_counts_cannot_apply(
    db, api_client
):
    admin, reviewer, a, b = setup_inventory(db, api_client)
    student = login(api_client, "a")
    batch = reserve(api_client, student)
    c = post(
        api_client,
        "admin/inventory/counts",
        admin,
        {
            "locationId": a,
            "rewardId": SEED_IDS["reward_voucher"],
            "reason": "Kiểm đếm hàng giữ",
        },
    )
    mutation(
        api_client,
        f"admin/inventory/counts/{c['id']}/record",
        admin,
        {"usable": 0, "quarantine": 0, "reason": "Thiếu hàng thực tế"},
    )
    mutation(
        api_client,
        f"admin/inventory/counts/{c['id']}/approve",
        reviewer,
        {"reason": "Chưa xử lý giữ"},
        409,
    )
    assert sql(db, "select status from inventory_stocktakes where id=%s", (c["id"],))[
        0
    ] == ("counting",)
    post(
        api_client,
        "mobile/inventory/relocate",
        student,
        {
            "batchId": batch["id"],
            "expectedLocationId": a,
            "pickupBinId": SEED_IDS["bin_b"],
            "reason": "Chuyển sang nơi có hàng",
            "clientRequestId": "count-hold-relocation-001",
        },
    )
    mutation(
        api_client,
        f"admin/inventory/counts/{c['id']}/approve",
        reviewer,
        {"reason": "Đã chuyển giữ và xác minh thiếu"},
    )
    c2 = post(
        api_client,
        "admin/inventory/counts",
        admin,
        {
            "locationId": b,
            "rewardId": SEED_IDS["reward_voucher"],
            "reason": "Phiên hết hạn",
        },
    )
    sql(
        db,
        "update inventory_stocktakes set expires_at=now()-interval '1 minute' where id=%s",
        (c2["id"],),
    )
    mutation(
        api_client,
        f"admin/inventory/counts/{c2['id']}/approve",
        reviewer,
        {"reason": "Không dùng số đếm cũ"},
        409,
    )


def test_two_claims_with_same_version_have_one_winner(db, api_client):
    admin, reviewer, a, b = setup_inventory(db, api_client)
    task = next(
        w
        for w in api_client.get(
            "/api/admin/work?sourceType=permission", headers=admin
        ).json()["data"]
        if w["subjectId"] == SEED_IDS["volunteer_b"]
    )

    def claim(headers):
        return api_client.post(
            "/api/admin/work/" + task["id"] + "/claim",
            headers=headers,
            json={"version": task["version"], "reason": "Nhận xử lý"},
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        result = list(pool.map(claim, [admin, reviewer]))
    assert sorted(result) == [200, 409]


def test_concurrent_receipt_retry_is_once_and_scoped_work_cannot_leak(db, api_client):
    admin, reviewer, a, b = setup_inventory(db, api_client, qty_a=3)
    post(
        api_client,
        "admin/inventory/transfers",
        admin,
        {
            "sourceId": a,
            "destinationId": b,
            "reference": "invalid-lines",
            "reason": "Từ chối dữ liệu sai dạng",
            "items": [None],
        },
        400,
    )
    t = post(
        api_client,
        "admin/inventory/transfers",
        admin,
        {
            "sourceId": a,
            "destinationId": b,
            "reference": "parallel-receipt",
            "reason": "Giao hai món",
            "items": [{"rewardId": SEED_IDS["reward_voucher"], "quantity": 2}],
        },
    )
    mutation(
        api_client,
        f"admin/inventory/transfers/{t['id']}/approve",
        reviewer,
        {"reason": "Duyệt độc lập"},
    )
    mutation(
        api_client,
        f"admin/inventory/transfers/{t['id']}/dispatch",
        admin,
        {"reason": "Giao đủ"},
    )
    post(
        api_client,
        "admin/inventory/grants",
        admin,
        {
            "userId": SEED_IDS["volunteer_b"],
            "permission": "inventory.receive",
            "locationId": b,
            "reason": "Chỉ nhận tại B",
            **dates(),
        },
    )
    logged = api_client.post(
        "/api/auth/login",
        json={"email": "volunteer.b@hyute.edu.vn", "password": "TestPass-2026!"},
    )
    assert logged.status_code == 200
    receiver = {"Authorization": "Bearer " + logged.json()["token"]}
    mutation(
        api_client,
        f"mobile/inventory/transfers/{t['id']}/receive",
        receiver,
        {"reason": "Từ chối dòng sai dạng", "lines": [None]},
        400,
    )
    line = sql(
        db, "select id from inventory_transfer_lines where transfer_id=%s", (t["id"],)
    )[0][0]
    body = {
        "clientRequestId": "parallel-receipt-stable-001",
        "reason": "Nhận thực tế",
        "lines": [{"id": line, "good": 2}],
    }

    def receive(_):
        return api_client.post(
            f"/api/mobile/inventory/transfers/{t['id']}/receive",
            headers=receiver,
            json=body,
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(receive, range(2))) == [200, 200]
    assert sql(db, "select count(*) from inventory_movements where kind='transfer_in'")[
        0
    ] == (1,)
    assert sql(
        db,
        "select usable from inventory_balances where location_id=%s and reward_id=%s",
        (b, SEED_IDS["reward_voucher"]),
    )[0] == (2,)
    mutation(
        api_client,
        f"mobile/inventory/transfers/{t['id']}/receive",
        receiver,
        {"reason": "Không nhận thêm", "lines": [{"id": line, "good": 1}]},
        409,
    )
    scoped = api_client.get("/api/mobile/work", headers=receiver).json()["data"]
    assert all(
        w["locationId"] == b and w["requiredPermission"] != "admin" for w in scoped
    )
    private = next(
        w
        for w in api_client.get(
            "/api/admin/work?sourceType=permission", headers=admin
        ).json()["data"]
    )
    assert (
        api_client.get(
            "/api/mobile/work/" + private["id"], headers=receiver
        ).status_code
        == 404
    )
    assert (
        api_client.get(
            f"/api/mobile/inventory/locations/{a}/movements", headers=receiver
        ).status_code
        == 403
    )


def test_worker_rolls_back_projection_and_recovers_without_duplicate_notice(
    db, api_client
):
    from work_queue import reconcile
    from work_queue_worker import run_once

    sql(
        db,
        "update permission_grants set ends_at=now()-interval '2 hours' where user_id=%s",
        (SEED_IDS["volunteer_b"],),
    )
    with pytest.raises(RuntimeError):
        with psycopg.connect(db) as conn:
            reconcile(conn)
            assert conn.execute("select count(*) from work_items").fetchone()[0] > 0
            raise RuntimeError("Synthetic worker interruption before commit")
    assert sql(db, "select count(*) from work_items")[0] == (0,)
    assert (
        sql(db, "select count(*) from work_queue_events where processed_at is null")[0][
            0
        ]
        > 0
    )
    run_once(db)
    sql(db, "update work_items set due_at=now()-interval '1 hour'")
    run_once(db)
    notices = sql(db, "select count(*) from work_item_notices")[0][0]
    assert notices > 0
    run_once(db)
    assert sql(db, "select count(*) from work_item_notices")[0] == (notices,)
    assert sql(db, "select count(*) from work_queue_events where processed_at is null")[
        0
    ] == (0,)
