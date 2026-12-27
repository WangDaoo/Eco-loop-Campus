import io

import numpy as np
from PIL import Image
import pytest
import psycopg

from test_support.postgres import SEED_IDS

pytestmark = pytest.mark.postgres


@pytest.fixture
def db(postgres_test_url, seed_operating_catalog):
    return postgres_test_url


def login(client, who="admin"):
    response = client.post(
        "/api/auth/login",
        json={
            "email": ("admin.test" if who == "admin" else "student.a")
            + "@hyute.edu.vn",
            "password": "TestPass-2026!",
        },
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["token"]}


def sql(db, statement, params=()):
    with psycopg.connect(db) as connection:
        cursor = connection.execute(statement, params)
        return cursor.fetchall() if cursor.description else []


def test_real_model_validation_activation_and_inference_provenance(db, api_client):
    import app

    admin = login(api_client)
    response = api_client.post(
        "/api/admin/models/register",
        headers=admin,
        json={
            "name": "MNV2 kiểm thử",
            "classKeys": app.classes,
            "artifactName": "mobilenetv2_model.h5",
            "evaluationNote": "Artifact hiện có, kiểm tra hình dạng và suy luận mẫu. Không khai báo accuracy.",
        },
    )
    assert response.status_code == 200
    version = response.json()["data"]
    assert len(version["sha256"]) == 64
    assert (
        api_client.post(
            f"/api/admin/models/{version['id']}/activate",
            headers=admin,
            json={"note": "Kiểm tra runtime thật"},
        ).status_code
        == 200
    )
    image = io.BytesIO()
    Image.new("RGB", (32, 32), color=(0, 128, 64)).save(image, format="JPEG")
    result = api_client.post(
        "/predict",
        headers=login(api_client, "a"),
        files={"file": ("sample.jpg", image.getvalue(), "image/jpeg")},
    )
    assert result.status_code == 200
    prediction = result.json()
    assert prediction["modelVersion"] == version["id"] and prediction["inferenceId"]
    assert sql(
        db,
        "select user_id,version_id from model_inference_events where id=%s",
        (prediction["inferenceId"],),
    )[0] == (SEED_IDS["student_a"], version["id"])
    assert sql(db, "select count(*) from point_history")[0][0] == 0
    overview = api_client.get("/api/admin/models", headers=admin).json()["data"]
    assert overview["versions"][0]["inferenceCount"] == 1
    assert overview["serving"]["versionId"] == version["id"]
    assert (
        api_client.get("/api/admin/models", headers=login(api_client, "a")).status_code
        == 403
    )


class Candidate:
    input_shape = (None, 224, 224, 3)
    output_shape = (None, 10)

    def predict(self, image, **kwargs):
        return np.array([[0.1] * 10])


def test_changed_artifact_cannot_replace_active_model_and_rollback_is_audited(
    db, api_client, tmp_path, monkeypatch
):
    import app

    registry = app.registered_models
    monkeypatch.setattr(registry, "directory", tmp_path)
    monkeypatch.setattr(registry, "loader", lambda _: Candidate())
    (tmp_path / "a.h5").write_bytes(b"artifact-a")
    (tmp_path / "b.h5").write_bytes(b"artifact-b")
    admin = login(api_client)

    def register(name):
        response = api_client.post(
            "/api/admin/models/register",
            headers=admin,
            json={
                "name": name,
                "classKeys": app.classes,
                "artifactName": name + ".h5",
                "evaluationNote": "Đánh giá test có kiểm soát",
            },
        )
        assert response.status_code == 200
        return response.json()["data"]["id"]

    a, b = register("a"), register("b")

    def activate(vid):
        return api_client.post(
            f"/api/admin/models/{vid}/activate",
            headers=admin,
            json={"note": "Thử phiên bản"},
        )

    first = activate(a)
    assert first.status_code == 200
    (tmp_path / "b.h5").write_bytes(b"changed-artifact")
    assert activate(b).status_code == 409
    assert (
        sql(db, "select deployment_id from model_runtime_state where id='default'")[0][
            0
        ]
        == first.json()["data"]["id"]
    )
    (tmp_path / "b.h5").write_bytes(b"artifact-b")
    assert activate(b).status_code == 200
    assert activate(a).status_code == 200
    assert [
        r[0] for r in sql(db, "select version_id from model_deployments order by id")
    ] == [a, b, a]
    assert (
        sql(db, "select count(*) from audit_logs where resource='model_deployments'")[
            0
        ][0]
        == 3
    )


def test_wrong_shapes_and_invalid_metrics_never_register(
    db, api_client, tmp_path, monkeypatch
):
    import app

    class Wrong(Candidate):
        output_shape = (None, 9)

    monkeypatch.setattr(app.registered_models, "directory", tmp_path)
    monkeypatch.setattr(app.registered_models, "loader", lambda _: Wrong())
    (tmp_path / "bad.h5").write_bytes(b"not-a-production-artifact")
    admin = login(api_client)
    body = {
        "name": "Sai",
        "artifactName": "bad.h5",
        "evaluationNote": "Test loại bỏ",
        "classKeys": app.classes,
    }
    assert (
        api_client.post(
            "/api/admin/models/register", headers=admin, json=body
        ).status_code
        == 400
    )
    assert (
        api_client.post(
            "/api/admin/models/register",
            headers=admin,
            json={**body, "metrics": {"accuracy": 1.1}},
        ).status_code
        == 400
    )
    assert (
        api_client.post(
            "/api/admin/models/register",
            headers=admin,
            json={**body, "artifactName": "../bad.h5"},
        ).status_code
        == 400
    )
    assert sql(db, "select count(*) from model_versions")[0][0] == 0


def test_activation_keeps_the_threshold_the_admin_saved(
    db, api_client, tmp_path, monkeypatch
):
    """Web đọc một dòng settings duy nhất; kích hoạt model không được tạo thêm dòng che mất nó."""
    import app

    registry = app.registered_models
    monkeypatch.setattr(registry, "directory", tmp_path)
    monkeypatch.setattr(registry, "loader", lambda _: Candidate())
    (tmp_path / "a.h5").write_bytes(b"artifact-a")
    admin = login(api_client)
    sql(db, "delete from settings")
    sql(
        db,
        "insert into settings(id,threshold,model_name,class_count) values('main',0.72,'Bản cũ',7)",
    )
    version = api_client.post(
        "/api/admin/models/register",
        headers=admin,
        json={
            "name": "Bản mới",
            "classKeys": app.classes,
            "artifactName": "a.h5",
            "evaluationNote": "Đánh giá test có kiểm soát",
        },
    ).json()["data"]["id"]

    assert (
        api_client.post(
            f"/api/admin/models/{version}/activate",
            headers=admin,
            json={"note": "Thử phiên bản"},
        ).status_code
        == 200
    )

    rows = api_client.get("/api/admin/settings", headers=admin).json()["data"]
    assert [
        (r["id"], r["threshold"], r["modelName"], r["classCount"]) for r in rows
    ] == [("main", 0.72, "Bản mới", len(app.classes))]


def test_upgrade_folds_the_extra_settings_row_into_the_one_the_web_reads(db):
    """Bản cũ thêm dòng 'default' khi kích hoạt model; nâng cấp phải giữ ngưỡng admin đã lưu."""
    from pathlib import Path

    schema = (Path(__file__).parent / "local_db" / "schema.sql").read_text(
        encoding="utf-8"
    )

    def upgrade(rows):
        sql(db, "delete from settings")
        for row in rows:
            sql(
                db,
                "insert into settings(id,threshold,model_name,class_count) values(%s,%s,%s,10)",
                row,
            )
        with psycopg.connect(db) as connection:
            connection.execute(schema, prepare=False)
        return sql(db, "select id,threshold,model_name from settings order by id")

    hidden = [("default", 0.65, "Model đang chạy"), ("main", 0.8, "Tên cũ")]
    assert upgrade(hidden) == [("default", 0.8, "Model đang chạy")]
    saved_later = [("default", 0.55, "Model đang chạy"), ("main", 0.8, "Tên cũ")]
    assert upgrade(saved_later) == [("default", 0.55, "Model đang chạy")]
    assert upgrade([("main", 0.72, "Một dòng")]) == [("main", 0.72, "Một dòng")]
    assert upgrade([]) == []


def test_admin_renames_an_avatar_without_uploading_the_image_again(
    db, api_client, tmp_path, monkeypatch
):
    import app

    monkeypatch.setattr(app, "AVATAR_UPLOADS_DIR", tmp_path)
    admin = login(api_client)
    created = api_client.post(
        "/api/avatar-presets",
        headers=admin,
        data={"key": "la-moi", "label": "Lá mới"},
        files={"file": ("la.png", b"png-bytes", "image/png")},
    ).json()

    renamed = api_client.post(
        "/api/avatar-presets",
        headers=admin,
        data={"key": "la-moi", "label": "Lá xanh"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["label"] == "Lá xanh"
    assert renamed.json()["imageUrl"] == created["imageUrl"]

    missing = api_client.post(
        "/api/avatar-presets",
        headers=admin,
        data={"key": "chua-co", "label": "Chưa có ảnh"},
    )
    assert missing.status_code == 400
    assert missing.json()["detail"] == "Chọn ảnh cho avatar mới"


def test_editing_an_avatar_whose_key_is_not_a_slug_changes_that_avatar(
    db, api_client, tmp_path, monkeypatch
):
    import app

    monkeypatch.setattr(app, "AVATAR_UPLOADS_DIR", tmp_path)
    with psycopg.connect(db) as connection:
        connection.execute("delete from avatar_presets")
        connection.execute(
            "insert into avatar_presets (key, label, image_url) "
            "values ('UTEHY_AVATAR_TECH', 'Kỹ thuật trẻ', '/uploads/avatars/tech.svg')"
        )
    admin = login(api_client)

    renamed = api_client.post(
        "/api/avatar-presets",
        headers=admin,
        data={"key": "UTEHY_AVATAR_TECH", "label": "Kỹ sư trẻ"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["imageUrl"] == "/uploads/avatars/tech.svg"

    replaced = api_client.post(
        "/api/avatar-presets",
        headers=admin,
        data={"key": "UTEHY_AVATAR_TECH", "label": "Kỹ sư trẻ"},
        files={"file": ("moi.png", b"png-bytes", "image/png")},
    )
    assert replaced.status_code == 200
    assert replaced.json()["key"] == "UTEHY_AVATAR_TECH"
    assert replaced.json()["imageUrl"].startswith("/uploads/avatars/utehy-avatar-tech/")
    with psycopg.connect(db) as connection:
        presets = connection.execute("select key, label from avatar_presets").fetchall()
    assert presets == [("UTEHY_AVATAR_TECH", "Kỹ sư trẻ")]
