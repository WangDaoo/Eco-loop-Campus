"""The app asks for its data every few seconds, so one request must not open a connection per table."""

import psycopg
import pytest

import app

pytestmark = pytest.mark.postgres
TEST_PASSWORD = "TestPass-2026!"


@pytest.fixture()
def opened(monkeypatch):
    connections = []
    connect = psycopg.connect

    def counting_connect(*args, **kwargs):
        connection = connect(*args, **kwargs)
        connections.append(connection)
        return connection

    monkeypatch.setattr(psycopg, "connect", counting_connect)
    return connections


@pytest.mark.parametrize("email", ["student.a@hyute.edu.vn", "volunteer.a@hyute.edu.vn", "admin.test@hyute.edu.vn"])
def test_initial_data_opens_few_connections_and_closes_them(api_client, seed_operating_catalog, opened, email):
    login = api_client.post("/api/auth/login", json={"email": email, "password": TEST_PASSWORD})
    assert login.status_code == 200
    opened.clear()

    response = api_client.get(
        "/api/mobile/initial-data", headers={"Authorization": f"Bearer {login.json()['token']}"}
    )

    assert response.status_code == 200
    assert response.json()["stations"]
    # Account, session, the data itself, and the shifts of a volunteer.
    assert len(opened) <= 4
    assert all(connection.closed for connection in opened)


def test_shared_connection_keeps_the_actor_after_a_commit(api_client, seed_operating_catalog, opened):
    marker = app.request_actor.set("someone")
    try:
        with app.share_connection():
            with app.business_connection(app.require_database_url()) as first:
                first.commit()
            with app.business_connection(app.require_database_url()) as second:
                actor = second.execute("select current_setting('ecoloop.actor_id', true)").fetchone()[0]
    finally:
        app.request_actor.reset(marker)

    assert second is first
    assert actor == "someone"
    assert len(opened) == 1


def test_shared_connection_ends_with_its_block(api_client, seed_operating_catalog, opened):
    with pytest.raises(RuntimeError):
        with app.share_connection():
            raise RuntimeError("stop")

    with app.business_connection(app.require_database_url()) as later:
        assert later.execute("select 1").fetchone() == (1,)
    assert opened[0].closed
    assert later is not opened[0]
