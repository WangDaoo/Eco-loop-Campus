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
    response = client.post(
        "/api/auth/login",
        json={
            "email": {"admin": "admin.test", "a": "student.a", "v": "volunteer.a"}[who]
            + "@hyute.edu.vn",
            "password": "TestPass-2026!",
        },
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["token"]}


def test_user_edit_updates_existing_identity_and_never_upserts(db, api_client):
    admin = login(api_client)
    payload = {
        "id": SEED_IDS["student_a"],
        "name": "Tên mới",
        "email": "student.a@hyute.edu.vn",
        "role": "student",
    }
    response = api_client.post("/api/admin/users", headers=admin, json=payload)
    assert (
        response.status_code == 200
        and response.json()["data"]["id"] == SEED_IDS["student_a"]
    )
    assert sql(
        db, "select name,points from users where id=%s", (SEED_IDS["student_a"],)
    )[0] == ("Tên mới", 1000)
    assert (
        api_client.post(
            "/api/admin/users", headers=admin, json={**payload, "id": "MISSING"}
        ).status_code
        == 404
    )
    assert (
        api_client.post(
            "/api/admin/users",
            headers=admin,
            json={"name": "No id", "email": "new@hyute.edu.vn"},
        ).status_code
        == 400
    )
    assert (
        api_client.post(
            "/api/admin/users",
            headers=admin,
            json={**payload, "email": "student.b@hyute.edu.vn"},
        ).status_code
        == 409
    )


def test_last_admin_cannot_be_locked_demoted_or_deleted(db, api_client):
    admin = login(api_client)
    assert (
        api_client.patch(
            f"/api/users/{SEED_IDS['admin']}/status",
            headers=admin,
            json={"status": "locked"},
        ).status_code
        == 409
    )
    assert (
        api_client.post(
            "/api/admin/users",
            headers=admin,
            json={"id": SEED_IDS["admin"], "role": "student"},
        ).status_code
        == 409
    )
    assert (
        api_client.delete(
            f"/api/admin/users/{SEED_IDS['admin']}", headers=admin
        ).status_code
        == 409
    )
    assert api_client.get("/api/auth/me", headers=admin).status_code == 200


def test_concurrent_admin_demotions_leave_one_active_admin(db):
    sql(db, "update users set role='admin' where id=%s", (SEED_IDS["volunteer_a"],))

    def demote(uid):
        try:
            sql(db, "update users set role='student' where id=%s", (uid,))
            return "ok"
        except psycopg.errors.RaiseException as error:
            return str(error).splitlines()[0]

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(demote, [SEED_IDS["admin"], SEED_IDS["volunteer_a"]]))
    assert sorted(results) == ["LAST_ACTIVE_ADMIN", "ok"]
    assert (
        sql(db, "select count(*) from users where role='admin' and status='active'")[0][
            0
        ]
        == 1
    )


def test_role_change_revokes_old_sessions(db, api_client):
    admin, student = login(api_client), login(api_client, "a")
    response = api_client.post(
        "/api/admin/users",
        headers=admin,
        json={"id": SEED_IDS["student_a"], "role": "volunteer"},
    )
    assert response.status_code == 200
    assert api_client.get("/api/auth/me", headers=student).status_code == 401


@pytest.mark.parametrize(
    "change",
    [
        {"status": "locked"},
        {"role": "admin"},
        {"role": "teacher"},
        {"role": "volunteer"},
    ],
)
def test_ineligible_recipient_cannot_redeem_preexisting_qr(db, api_client, change):
    admin, student, volunteer = (
        login(api_client),
        login(api_client, "a"),
        login(api_client, "v"),
    )
    batch = api_client.post(
        "/api/mobile/reward-redemptions",
        headers=student,
        json={"items": [{"rewardId": SEED_IDS["reward_voucher"], "quantity": 1}]},
    ).json()["data"]
    if "status" in change:
        result = api_client.patch(
            f"/api/users/{SEED_IDS['student_a']}/status", headers=admin, json=change
        )
    else:
        result = api_client.post(
            "/api/admin/users",
            headers=admin,
            json={"id": SEED_IDS["student_a"], **change},
        )
    assert result.status_code == 200
    response = api_client.post(
        "/api/mobile/reward-redemptions/scan",
        headers=volunteer,
        json={"qrToken": batch["qrToken"]},
    )
    assert response.status_code == 403
    assert (
        sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],))[0][0]
        == 1000
    )
    assert (
        sql(db, "select stock from rewards where id=%s", (SEED_IDS["reward_voucher"],))[
            0
        ][0]
        == 3
    )
