import concurrent.futures
from decimal import Decimal

import psycopg
import pytest
from fastapi import HTTPException

import transaction_security as security
from test_support.postgres import SEED_IDS, _test_password_hash


pytestmark = pytest.mark.postgres


@pytest.fixture
def db(postgres_test_url, seed_operating_catalog):
    with psycopg.connect(postgres_test_url, autocommit=True) as connection:
        connection.execute("update risk_settings set duplicate_image_enabled = true, max_item_quantity = 0, max_kg_quantity = 0, max_g_quantity = 0, max_submissions_per_hour = 0")
        connection.execute("truncate notification_deliveries, push_devices, password_reset_requests, auth_sessions, audit_logs restart identity")
    return postgres_test_url


def execute(db, query, params=()):
    with psycopg.connect(db) as connection:
        cursor = connection.execute(query, params)
        return cursor.fetchall() if cursor.description else []


def submission(db, image_hash="", quantity=1):
    return execute(db, "select create_recycling_submission(%s,%s,%s,%s,%s,%s,%s)", (
        SEED_IDS["student_a"], SEED_IDS["bin_a"], SEED_IDS["waste_plastic"], Decimal(str(quantity)),
        "/uploads/test.jpg", image_hash, "",
    ))[0][0]


def scan(db, item):
    result = execute(db, "select scan_recycling_qr(%s,%s,%s)", (
        item["qrToken"], SEED_IDS["volunteer_a"], SEED_IDS["bin_a"],
    ))[0][0]
    # A volunteer can only confirm with a proof photo they took at the station.
    execute(db, "insert into proof_images (submission_id, uploaded_by, image_url) values (%s, %s, '/station-proof.jpg')", (
        item["id"], SEED_IDS["volunteer_a"],
    ))
    return result


def confirm(db, item, quantity=1, actor="volunteer_a", note=""):
    return execute(db, "select confirm_recycling_submission(%s,%s,%s,%s)", (
        item["id"], SEED_IDS[actor], Decimal(str(quantity)), note,
    ))[0][0]


def test_snapshot_and_rounding_survive_rate_change(db):
    item = submission(db, quantity=0.15)
    assert item["pointsPerUnitSnapshot"] == 10
    execute(db, "update waste_types set point_per_unit = 100 where id = %s", (SEED_IDS["waste_plastic"],))
    scan(db, item)
    assert confirm(db, item, quantity=0.15)["points"] == 2
    assert submission(db)["pointsPerUnitSnapshot"] == 100


def test_disabled_rate_and_legacy_api_update(db):
    execute(db, "update waste_types set points_enabled = false where id = %s", (SEED_IDS["waste_plastic"],))
    assert submission(db)["pointsPerUnitSnapshot"] == 0
    execute(db, "insert into point_rules(id,label,class_keys,bin_group,points,enabled) values ('TEST-RULE','Test',%s,'Tái chế',27,true)", ([SEED_IDS["waste_plastic"]],))
    assert submission(db)["pointsPerUnitSnapshot"] == 27


def test_legacy_catalog_ids_match_ai_rules_and_show_conflicts(db, api_client):
    execute(db, "insert into waste_types(id,name,unit,point_per_unit,status) values ('legacy-bottle','Chai nhựa PET','chai',8,'active')")
    execute(db, "insert into point_rules(id,label,class_keys,bin_group,points,enabled) values ('TEST-LEGACY','Nhựa',%s,'Tái chế',19,true)", (["plastic", "PET"],))
    assert execute(db, "select point_per_unit from waste_types where id='legacy-bottle'")[0][0] == 19
    execute(db, "update waste_types set point_per_unit=21 where id='legacy-bottle'")
    headers = api_login(api_client)
    response = api_client.get("/api/admin/integrity/point-rates", headers=headers)
    assert response.status_code == 200
    row = next(item for item in response.json()["data"] if item["id"] == "legacy-bottle")
    assert row["points"] == 21
    assert "plastic" in row["classKeys"]
    assert row["legacyRules"] == [{"id": "TEST-LEGACY", "points": 19, "enabled": True}]


@pytest.mark.parametrize(("waste_id", "name", "expected"), [
    ("UTEHY_WASTE_CAN", "Lon nhôm", "metal"),
    ("waste-can", "Lon kim loại", "metal"),
    ("waste-aluminium", "Aluminium can", "metal"),
    ("giay_dep", "Giày dép cũ", "shoes"),
    ("waste-paper", "Giấy văn phòng", "paper"),
    ("waste-other", "Nhóm rác khác", "trash"),
])
def test_waste_names_map_to_the_matching_ai_class(db, waste_id, name, expected):
    assert execute(db, "select ai_training_class_for_waste(%s, %s)", (waste_id, name))[0][0] == expected


def test_aluminium_cans_are_reported_as_recyclable(db, api_client):
    execute(db, "insert into waste_types(id,name,unit,point_per_unit,status) values ('TEST_WASTE_CAN','Lon nhôm','lon',10,'active')")
    response = api_client.get("/api/admin/integrity/point-rates", headers=api_login(api_client))
    row = next(item for item in response.json()["data"] if item["id"] == "TEST_WASTE_CAN")
    assert row["binGroup"] == "Tái chế"
    assert row["classKeys"] == ["TEST_WASTE_CAN", "metal"]


def test_duplicate_image_moves_new_submission_to_review(db):
    submission(db, "same-image")
    duplicate = submission(db, "same-image")
    assert duplicate["status"] == "PENDING_REVIEW"
    assert "DUPLICATE_IMAGE" in duplicate["riskReasons"]
    with pytest.raises(psycopg.Error):
        confirm(db, duplicate)
    with pytest.raises(psycopg.Error, match="REVIEW_REASON_REQUIRED"):
        confirm(db, duplicate, actor="admin")
    assert confirm(db, duplicate, actor="admin", note="Đã kiểm tra vật liệu tại trạm")["points"] == 10
    assert execute(db, "select risk_reviewed_by, risk_review_note from recycling_submissions where id=%s", (duplicate["id"],))[0] == (SEED_IDS["admin"], "Đã kiểm tra vật liệu tại trạm")


def test_quantity_and_frequency_thresholds(db):
    execute(db, "update risk_settings set max_item_quantity = 5, max_submissions_per_hour = 1")
    assert submission(db)["status"] == "CREATED"
    item = submission(db, quantity=10)
    assert item["status"] == "PENDING_REVIEW"
    assert set(item["riskReasons"]) == {"QUANTITY_LIMIT", "FREQUENCY_LIMIT"}


def test_actual_quantity_is_checked_before_points_are_awarded(db):
    execute(db, "update risk_settings set max_item_quantity = 5")
    item = submission(db)
    scan(db, item)
    result = confirm(db, item, quantity=6)
    assert result["status"] == "PENDING_REVIEW"
    assert result["points"] == 0
    assert execute(db, "select count(*) from point_history where submission_id=%s", (item["id"],))[0][0] == 0


def test_confirmation_race_awards_once(db):
    item = submission(db)
    scan(db, item)
    def attempt():
        try:
            return confirm(db, item)["points"]
        except psycopg.Error:
            return 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda _: attempt(), range(2))) == [0, 10]
    assert execute(db, "select count(*) from point_history where submission_id=%s", (item["id"],))[0][0] == 1


def test_audit_rollback_and_secret_redaction(db):
    with psycopg.connect(db) as connection:
        connection.execute("select set_config('ecoloop.actor_id', %s, true)", (SEED_IDS["admin"],))
        connection.execute("update users set password_hash='private-password-hash' where id=%s", (SEED_IDS["student_a"],))
    row = execute(db, "select actor_id, before_data, after_data from audit_logs where resource='users' order by id desc limit 1")[0]
    assert row[0] == SEED_IDS["admin"]
    assert "password_hash" not in row[1] and "password_hash" not in row[2]
    assert row[2]["passwordChanged"] is True
    with psycopg.connect(db) as connection:
        connection.execute("update waste_types set point_per_unit=99 where id=%s", (SEED_IDS["waste_plastic"],))
        connection.rollback()
    assert execute(db, "select count(*) from audit_logs where resource='waste_types'")[0][0] == 0


def login_session(db):
    user = {"id": SEED_IDS["student_a"], "role": "student"}
    return security.issue_session(db, user, lambda payload: payload, "TestPass-2026!", lambda password, stored: stored == _test_password_hash(password))


def test_logout_revokes_only_current_session_and_old_tokens_fail(db):
    first, second = login_session(db), login_session(db)
    security.revoke_session(db, first)
    with pytest.raises(HTTPException) as error:
        security.require_session(db, first)
    assert error.value.status_code == 401
    security.require_session(db, second)
    with pytest.raises(HTTPException):
        security.require_session(db, {"sub": SEED_IDS["student_a"]})


def test_password_change_revokes_all_sessions(db):
    first, second = login_session(db), login_session(db)
    execute(db, "update users set password_hash=%s where id=%s", (_test_password_hash("NewPass-2026!"), SEED_IDS["student_a"]))
    for payload in (first, second):
        with pytest.raises(HTTPException):
            security.require_session(db, payload)


@pytest.fixture
def mail(monkeypatch):
    messages = []
    monkeypatch.setenv("SMTP_HOST", "smtp.example.test")
    monkeypatch.setenv("SMTP_FROM", "ecoloop@example.test")
    monkeypatch.setattr(security, "send_recovery_email", lambda email, code: messages.append((email, code)))
    return messages


def test_recovery_is_one_use_and_revokes_sessions(db, mail):
    payload = login_session(db)
    security.request_recovery(db, "student.a@hyute.edu.vn")
    code = mail[0][1]
    assert len(code) == 8
    security.redeem_recovery(db, mail[0][0], code, "NewPass-2026!", _test_password_hash)
    with pytest.raises(HTTPException):
        security.require_session(db, payload)
    with pytest.raises(HTTPException, match="INVALID_RESET_CODE"):
        security.redeem_recovery(db, mail[0][0], code, "OtherPass", _test_password_hash)


def test_recovery_code_can_only_win_once_under_concurrency(db, mail):
    email = "student.a@hyute.edu.vn"
    security.request_recovery(db, email)
    code = mail[0][1]
    def attempt():
        try:
            security.redeem_recovery(db, email, code, "NewPass-2026!", _test_password_hash)
            return True
        except HTTPException:
            return False
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda _: attempt(), range(2))) == [False, True]


def test_schema_upgrade_backfills_only_open_submission_rates(db):
    from pathlib import Path
    open_item = submission(db)
    confirmed_item = submission(db)
    scan(db, confirmed_item)
    confirm(db, confirmed_item)
    execute(db, "update recycling_submissions set points_per_unit_snapshot=null")
    execute(db, "update waste_types set point_per_unit=25 where id=%s", (SEED_IDS["waste_plastic"],))
    with psycopg.connect(db) as connection:
        connection.execute((Path(__file__).parent / "local_db" / "schema.sql").read_text(encoding="utf-8"), prepare=False)
    rows = dict(execute(db, "select id,points_per_unit_snapshot from recycling_submissions"))
    assert rows[open_item["id"]] == 25
    assert rows[confirmed_item["id"]] is None


def test_recovery_wrong_attempts_persist(db, mail):
    security.request_recovery(db, "student.a@hyute.edu.vn")
    wrong_code = "00000000" if mail[0][1] != "00000000" else "11111111"
    for _ in range(5):
        with pytest.raises(HTTPException):
            security.redeem_recovery(db, mail[0][0], wrong_code, "NewPass", _test_password_hash)
    assert execute(db, "select attempts from password_reset_requests")[0][0] == 5
    with pytest.raises(HTTPException):
        security.redeem_recovery(db, mail[0][0], mail[0][1], "NewPass", _test_password_hash)


def test_recovery_expiry_new_code_and_throttle(db, mail):
    email = "student.a@hyute.edu.vn"
    security.request_recovery(db, email)
    security.request_recovery(db, email)
    with pytest.raises(HTTPException):
        security.redeem_recovery(db, email, mail[0][1], "NewPass", _test_password_hash)
    execute(db, "update password_reset_requests set expires_at=now()-interval '1 minute'")
    with pytest.raises(HTTPException):
        security.redeem_recovery(db, email, mail[1][1], "NewPass", _test_password_hash)
    security.request_recovery(db, email)
    security.request_recovery(db, email)
    assert len(mail) == 3
    assert security.request_recovery(db, "unknown@hyute.edu.vn") is None
    assert len(mail) == 3


def test_smtp_failure_rolls_back_request(db, monkeypatch, mail):
    def fail(*args):
        raise OSError("SMTP offline")
    monkeypatch.setattr(security, "send_recovery_email", fail)
    with pytest.raises(HTTPException) as error:
        security.request_recovery(db, "student.a@hyute.edu.vn")
    assert error.value.status_code == 503
    assert execute(db, "select count(*) from password_reset_requests")[0][0] == 0


def api_login(client, email="admin.test@hyute.edu.vn"):
    response = client.post("/api/auth/login", json={"email": email, "password": "TestPass-2026!"})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_integrity_api_permissions_rates_and_audit_actor(db, api_client):
    headers = api_login(api_client)
    student = api_login(api_client, "student.a@hyute.edu.vn")
    for path in ("point-rates", "risk-settings", "audit"):
        assert api_client.get(f"/api/admin/integrity/{path}").status_code == 401
        assert api_client.get(f"/api/admin/integrity/{path}", headers=student).status_code == 403
    response = api_client.post("/api/admin/integrity/point-rates", headers=headers, json={"rates": [
        {"id": SEED_IDS["waste_plastic"], "points": 31, "enabled": False},
    ]})
    assert response.status_code == 200
    rate = next(row for row in response.json()["data"] if row["id"] == SEED_IDS["waste_plastic"])
    assert (rate["points"], rate["enabled"]) == (31, False)
    initial = api_client.get("/api/mobile/initial-data", headers=student).json()
    waste = next(row for row in initial["wasteTypes"] if row["id"] == SEED_IDS["waste_plastic"])
    assert waste["pointPerUnit"] == 0
    audit = api_client.get("/api/admin/integrity/audit?resource=waste_types", headers=headers)
    assert audit.status_code == 200
    assert audit.json()["data"][0]["actorId"] == SEED_IDS["admin"]
    assert audit.json()["data"][0]["actorName"] == "Test Admin"
    assert audit.json()["data"][0]["afterData"]["point_per_unit"] == 31


def test_point_rate_batch_is_atomic_on_unknown_id(db, api_client):
    headers = api_login(api_client)
    response = api_client.post("/api/admin/integrity/point-rates", headers=headers, json={"rates": [
        {"id": SEED_IDS["waste_plastic"], "points": 31, "enabled": True},
        {"id": "ZZZ-UNKNOWN", "points": 1, "enabled": True},
    ]})
    assert response.status_code == 404
    assert execute(db, "select point_per_unit from waste_types where id=%s", (SEED_IDS["waste_plastic"],))[0][0] == 10
    assert execute(db, "select count(*) from audit_logs where resource='waste_types'")[0][0] == 0


def test_api_password_change_and_logout_invalidate_tokens(db, api_client):
    first = api_login(api_client, "student.a@hyute.edu.vn")
    second = api_login(api_client, "student.a@hyute.edu.vn")
    assert api_client.post("/api/auth/logout", headers=first).status_code == 200
    assert api_client.get("/api/auth/me", headers=first).status_code == 401
    assert api_client.get("/api/auth/me", headers=second).status_code == 200
    changed = api_client.post("/api/auth/change-password", headers=second, json={"currentPassword": "TestPass-2026!", "newPassword": "NewPass-2026!"})
    assert changed.status_code == 200
    assert api_client.get("/api/auth/me", headers=second).status_code == 401
    assert api_client.post("/api/auth/login", json={"email": "student.a@hyute.edu.vn", "password": "NewPass-2026!"}).status_code == 200


def test_api_recovery_and_risk_settings(db, api_client, mail):
    headers = api_login(api_client)
    settings = {"duplicateImageEnabled": True, "maxItemQuantity": 4, "maxKgQuantity": 2.5, "maxGQuantity": 100, "maxSubmissionsPerHour": 3}
    response = api_client.post("/api/admin/integrity/risk-settings", headers=headers, json=settings)
    assert response.status_code == 200
    assert response.json()["data"] == settings
    assert api_client.post("/api/admin/integrity/risk-settings", headers=headers, json={**settings, "maxKgQuantity": -1}).status_code == 400
    email = "student.a@hyute.edu.vn"
    assert api_client.post("/api/auth/forgot-password", json={"email": email}).status_code == 202
    assert api_client.post("/api/auth/reset-password", json={"email": email, "code": mail[0][1], "newPassword": "NewPass-2026!"}).status_code == 200
    assert api_client.post("/api/auth/reset-password", json={"email": email, "code": mail[0][1], "newPassword": "OtherPass"}).status_code == 400


def test_reports_count_days_on_the_campus_calendar(db, api_client, monkeypatch):
    # 03:50 ngày 27/12 ở Việt Nam vẫn là 20:50 ngày 26/12 theo giờ UTC của máy chủ.
    monkeypatch.setenv("PGTZ", "UTC")
    execute(
        db,
        "insert into point_history(user_id, class, bin_group, action, points, timestamp) "
        "values (%s, 'plastic', 'Tái chế', 'Quét rác', 12, '2026-12-27T03:50:00+07:00')",
        (SEED_IDS["student_a"],),
    )
    headers = api_login(api_client)

    def daily(query):
        response = api_client.get(f"/api/admin/reports/student-contributions?{query}", headers=headers)
        assert response.status_code == 200
        return [(row["date"], row["points"]) for row in response.json()["data"]["dailyRows"]]

    assert daily("dateFrom=2026-12-27&dateTo=2026-12-27") == [("2026-12-27", 12)]
    assert daily("dateFrom=2026-12-26&dateTo=2026-12-26") == []
