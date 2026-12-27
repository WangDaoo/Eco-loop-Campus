import hashlib
import json
import uuid
import zipfile

import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo
import pytest

import backup_service


def archive(path, files):
    manifest = {
        "format": 1,
        "createdAt": "2026-12-08",
        "files": {
            name: {"sha256": hashlib.sha256(body).hexdigest(), "size": len(body)}
            for name, body in files.items()
        },
    }
    with zipfile.ZipFile(path, "w") as z:
        for name, body in files.items():
            z.writestr(name, body)
        z.writestr("manifest.json", json.dumps(manifest))


def test_verifier_rejects_tampering_and_parent_paths(tmp_path):
    path = tmp_path / "test.zip"
    archive(path, {"database.dump": b"dump", "uploads/image.jpg": b"photo"})
    assert len(backup_service.verify_backup(path)["files"]) == 2
    archive(path, {"database.dump": b"dump", "uploads/../outside": b"photo"})
    with pytest.raises(backup_service.BackupError, match="UNSAFE_BACKUP_PATH"):
        backup_service.verify_backup(path)
    archive(path, {"database.dump": b"dump"})
    with zipfile.ZipFile(path, "a") as z:
        z.writestr("database.dump", b"tampered")
    with pytest.raises(backup_service.BackupError):
        backup_service.verify_backup(path)


@pytest.mark.postgres
def test_backup_api_requires_admin_and_serves_verified_archive(
    postgres_test_url, seed_operating_catalog, api_client, tmp_path
):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    import app

    uploads = tmp_path / "uploads"
    uploads.mkdir()
    (uploads / "test.jpg").write_bytes(b"photo")
    application = FastAPI()
    application.include_router(
        backup_service.build_router(
            app.require_admin_user,
            lambda: postgres_test_url,
            uploads,
            tmp_path / "backups",
        )
    )

    def login(email):
        result = api_client.post(
            "/api/auth/login",
            json={"email": email + "@hyute.edu.vn", "password": "TestPass-2026!"},
        )
        return {"Authorization": "Bearer " + result.json()["token"]}

    student, admin = login("student.a"), login("admin.test")
    with TestClient(application) as client:
        assert client.get("/api/admin/backups").status_code == 401
        assert client.post("/api/admin/backups", headers=student).status_code == 403
        created = client.post("/api/admin/backups", headers=admin)
        assert created.status_code == 200
        name = created.json()["data"]["name"]
        assert (
            client.get(
                f"/api/admin/backups/{name}/download", headers=student
            ).status_code
            == 403
        )
        assert client.post(f"/api/admin/backups/{name}/verify", headers=admin).json()[
            "data"
        ]["valid"]
        downloaded = client.get(f"/api/admin/backups/{name}/download", headers=admin)
        assert downloaded.status_code == 200 and downloaded.content[:2] == b"PK"
        assert (
            client.get(
                "/api/admin/backups/unknown.zip/download", headers=admin
            ).status_code
            == 404
        )


@pytest.mark.postgres
def test_real_database_and_uploads_round_trip(
    postgres_test_url, seed_operating_catalog, tmp_path
):
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    (uploads / "photo.jpg").write_bytes(b"test photo")
    directory = tmp_path / "backups"
    result = backup_service.create_backup(postgres_test_url, uploads, directory)
    path = directory / result["name"]
    assert (
        backup_service.verify_backup(path)["files"]["uploads/photo.jpg"]["size"] == 10
    )
    target_name = "ecoloop_roundtrip_" + uuid.uuid4().hex[:12] + "_test"
    info = conninfo_to_dict(postgres_test_url)
    with psycopg.connect(postgres_test_url, autocommit=True) as connection:
        connection.execute(
            sql.SQL("create database {}").format(sql.Identifier(target_name))
        )
    info["dbname"] = target_name
    target_url = make_conninfo(**info)
    restored = tmp_path / "restored"
    try:
        backup_service.restore_backup(path, target_url, restored)
        assert (restored / "photo.jpg").read_bytes() == b"test photo"
        with psycopg.connect(target_url) as connection:
            assert (
                connection.execute(
                    "select count(*) from users where id='TEST-STUDENT-A'"
                ).fetchone()[0]
                == 1
            )
            assert (
                connection.execute(
                    "select count(*) from reward_stock_movements"
                ).fetchone()[0]
                >= 2
            )
        with pytest.raises(
            backup_service.BackupError, match="RESTORE_DATABASE_MUST_BE_EMPTY"
        ):
            backup_service.restore_backup(
                path, target_url, tmp_path / "other-new-folder"
            )
    finally:
        with psycopg.connect(postgres_test_url, autocommit=True) as connection:
            connection.execute(
                sql.SQL("drop database {} with (force)").format(
                    sql.Identifier(target_name)
                )
            )


@pytest.mark.postgres
def test_backup_does_not_overlap_upload_file_changes(
    postgres_test_url, seed_operating_catalog, tmp_path
):
    with psycopg.connect(postgres_test_url) as connection:
        connection.execute(
            "select pg_advisory_xact_lock_shared(%s)", (backup_service.FILE_LOCK,)
        )
        with pytest.raises(
            backup_service.BackupError, match="BACKUP_ALREADY_RUNNING_OR_UPLOAD_BUSY"
        ):
            backup_service.create_backup(
                postgres_test_url, tmp_path / "uploads", tmp_path / "backups"
            )
    assert not list((tmp_path / "backups").glob("*.zip"))
