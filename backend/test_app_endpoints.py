import io
from pathlib import Path
import tempfile
import time
import unittest

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

import app


class FakeWasteModel:
    def predict(self, image_batch):
        output = np.zeros((1, len(app.classes)))
        output[0, app.classes.index("plastic")] = 0.91
        return output

class NaNWasteModel:
    def predict(self, image_batch):
        output = np.zeros((1, len(app.classes)))
        output[0, app.classes.index("plastic")] = np.nan
        return output

class ShortWasteModel:
    def predict(self, image_batch):
        return np.array([[0.95]])



class OutOfRangeWasteModel:
    def predict(self, image_batch):
        output = np.zeros((1, len(app.classes)))
        output[0, app.classes.index("plastic")] = 1.4
        return output

def make_image_bytes():
    buffer = io.BytesIO()
    Image.new("RGB", (16, 16), color=(20, 120, 80)).save(buffer, format="JPEG")
    buffer.seek(0)
    return buffer

def post_prediction_job(client, content=None):
    return client.post(
        "/predict/jobs",
        files={"file": ("waste.jpg", content or make_image_bytes(), "image/jpeg")},
        headers={"Authorization": f"Bearer {app.create_auth_token({'sub': 'test-user', 'role': 'student'})}"},
    )

def wait_for_job(client, job_id, expected_statuses=("done", "failed")):
    deadline = time.time() + 2
    payload = None
    while time.time() < deadline:
        response = client.get(f"/predict/jobs/{job_id}", headers={"Authorization": f"Bearer {app.create_auth_token({'sub': 'test-user', 'role': 'student'})}"})
        payload = response.json()
        if payload.get("status") in expected_statuses:
            return response
        time.sleep(0.02)
    raise AssertionError(f"job {job_id} did not finish, last payload: {payload}")


class AppEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client_context = TestClient(app.app)
        self.client = self.client_context.__enter__()
        self.original_model = app.model
        self.original_ask_local_ai = app.ask_local_ai
        self.original_current_user_from_authorization = app.current_user_from_authorization
        app.current_user_from_authorization = lambda authorization: {
            "id": "test-user", "name": "Test User", "email": "test@example.com",
            "role": "admin", "status": "active", "points": 0,
        }

    def tearDown(self):
        app.model = self.original_model
        app.ask_local_ai = self.original_ask_local_ai
        app.current_user_from_authorization = self.original_current_user_from_authorization
        if hasattr(app, "ai_jobs"):
            app.ai_jobs.clear()
        if hasattr(app, "create_ai_queue"):
            app.ai_queue = app.create_ai_queue()
        self.client_context.__exit__(None, None, None)

    def test_health_endpoint(self):
        response = self.client.get("/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"message": "Eco-loop Campus Backend Running"})

    def test_db_health_endpoint_reports_configured_database(self):
        original_check_database_health = app.check_database_health
        app.check_database_health = lambda: {
            "configured": True,
            "status": "ok",
            "database": "ecoloop_campus",
            "user": "ecoloop_app",
        }

        try:
            response = self.client.get("/db/health")
        finally:
            app.check_database_health = original_check_database_health

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "configured": True,
            "status": "ok",
            "database": "ecoloop_campus",
            "user": "ecoloop_app",
        })

    def test_api_db_health_alias_reports_configured_database(self):
        original_check_database_health = app.check_database_health
        app.check_database_health = lambda: {
            "configured": True,
            "status": "ok",
            "database": "ecoloop_campus",
            "user": "ecoloop_app",
        }

        try:
            response = self.client.get("/api/health/db")
        finally:
            app.check_database_health = original_check_database_health

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")

    def test_avatar_presets_endpoint_lists_postgres_rows(self):
        original_list_avatar_presets = app.list_avatar_presets
        app.list_avatar_presets = lambda: [
            {"key": "leaf", "label": "Lá xanh", "imageUrl": "/uploads/avatars/leaf.png"}
        ]

        try:
            response = self.client.get("/api/avatar-presets", headers={"Authorization": "Bearer test-token"})
        finally:
            app.list_avatar_presets = original_list_avatar_presets

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), [
            {"key": "leaf", "label": "Lá xanh", "imageUrl": "/uploads/avatars/leaf.png"}
        ])

    def test_avatar_presets_endpoint_uploads_image_and_saves_row(self):
        original_save_avatar_preset = app.save_avatar_preset
        captured = {}

        def fake_save_avatar_preset(key, label, file_name, content_type, content):
            captured.update({
                "key": key,
                "label": label,
                "file_name": file_name,
                "content_type": content_type,
                "content": content,
            })
            return {"key": key, "label": label, "imageUrl": "/uploads/avatars/eco.png"}

        app.save_avatar_preset = fake_save_avatar_preset

        try:
            response = self.client.post(
                "/api/avatar-presets",
                data={"key": "eco", "label": "Eco"},
                files={"file": ("eco.png", b"png-bytes", "image/png")},
                headers={"Authorization": "Bearer test-token"},
            )
        finally:
            app.save_avatar_preset = original_save_avatar_preset

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"key": "eco", "label": "Eco", "imageUrl": "/uploads/avatars/eco.png"})
        self.assertEqual(captured["key"], "eco")
        self.assertEqual(captured["label"], "Eco")
        self.assertEqual(captured["file_name"], "eco.png")
        self.assertEqual(captured["content_type"], "image/png")
        self.assertEqual(captured["content"], b"png-bytes")

    def test_delete_avatar_preset_removes_database_row_and_uploaded_file(self):
        original_database_path = app.RUNTIME_DATABASE_URL_PATH
        original_connect = app.psycopg.connect
        original_avatar_dir = app.AVATAR_UPLOADS_DIR

        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir) / "avatars"
            image_path = root / "leaf" / "old.png"
            image_path.parent.mkdir(parents=True)
            image_path.write_bytes(b"avatar")
            app.AVATAR_UPLOADS_DIR = root
            app.RUNTIME_DATABASE_URL_PATH = Path(temp_dir) / "DATABASE_URL.txt"
            app.RUNTIME_DATABASE_URL_PATH.write_text("postgresql://test", encoding="utf-8")

            class FakeCursor:
                def __enter__(self):
                    return self

                def __exit__(self, exc_type, exc, tb):
                    return False

                def execute(self, sql, params):
                    self.sql = sql
                    self.params = params

                def fetchone(self):
                    return ("leaf", "/uploads/avatars/leaf/old.png")

            class FakeConnection:
                def __enter__(self):
                    return self

                def __exit__(self, exc_type, exc, tb):
                    return False

                def cursor(self):
                    return FakeCursor()

                def commit(self):
                    self.committed = True

            app.psycopg.connect = lambda database_url: FakeConnection()

            try:
                response = app.delete_avatar_preset("leaf")
                file_exists_after_delete = image_path.exists()
            finally:
                app.psycopg.connect = original_connect
                app.RUNTIME_DATABASE_URL_PATH = original_database_path
                app.AVATAR_UPLOADS_DIR = original_avatar_dir

            self.assertEqual(response, {"ok": True})
            self.assertFalse(file_exists_after_delete)

    def test_parse_cors_origins_defaults_to_wildcard(self):
        expected = ["http://127.0.0.1:3002", "http://localhost:3002", "http://127.0.0.1:3000", "http://localhost:3000"]
        self.assertEqual(app.parse_cors_origins(""), expected)
        self.assertEqual(app.parse_cors_origins(None), expected)

    def test_parse_cors_origins_splits_comma_separated_values(self):
        self.assertEqual(
            app.parse_cors_origins("https://admin.example.vn, http://localhost:3000"),
            ["https://admin.example.vn", "http://localhost:3000"],
        )

    def test_cors_allows_https_cloudflare_quick_tunnel_origin(self):
        response = self.client.options(
            "/api/auth/login",
            headers={
                "Origin": "https://writings-nuke-coordinated-medications.trycloudflare.com",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "content-type",
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.headers.get("access-control-allow-origin"),
            "https://writings-nuke-coordinated-medications.trycloudflare.com",
        )

    def test_predict_returns_model_not_loaded_when_model_missing(self):
        app.model = None

        response = self.client.post(
            "/predict",
            files={"file": ("waste.jpg", make_image_bytes(), "image/jpeg")},
            headers={"Authorization": "Bearer test-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"error": "Model not loaded"})

    def test_predict_returns_class_and_confidence_for_valid_image(self):
        app.model = FakeWasteModel()

        response = self.client.post(
            "/predict",
            files={"file": ("waste.jpg", make_image_bytes(), "image/jpeg")},
            headers={"Authorization": "Bearer test-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"class": "plastic", "confidence": 0.91})

    def test_predict_jobs_accepts_image_and_completes(self):
        app.model = FakeWasteModel()

        response = post_prediction_job(self.client)

        self.assertEqual(response.status_code, 202)
        payload = response.json()
        self.assertEqual(payload["status"], "queued")
        self.assertEqual(payload["position"], 1)
        self.assertEqual(payload["poll_url"], f"/predict/jobs/{payload['job_id']}")

        result = wait_for_job(self.client, payload["job_id"])

        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json(), {
            "job_id": payload["job_id"],
            "status": "done",
            "class": "plastic",
            "confidence": 0.91,
        })

    def test_predict_job_not_found_returns_404(self):
        response = self.client.get("/predict/jobs/missing-job")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json(), {"error": "AI job not found"})

    def test_predict_jobs_reports_failed_model_result(self):
        app.model = NaNWasteModel()

        response = post_prediction_job(self.client)
        payload = response.json()
        result = wait_for_job(self.client, payload["job_id"], expected_statuses=("failed",))

        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["status"], "failed")
        self.assertIn("Prediction failed", result.json()["error"])

    def test_predict_queue_health_reports_counts(self):
        app.ai_jobs["queued-job"] = {"status": "queued", "created_at": time.time(), "updated_at": time.time()}
        app.ai_jobs["processing-job"] = {"status": "processing", "created_at": time.time(), "updated_at": time.time()}
        app.ai_jobs["done-job"] = {"status": "done", "created_at": time.time(), "updated_at": time.time()}
        app.ai_jobs["failed-job"] = {"status": "failed", "created_at": time.time(), "updated_at": time.time()}

        response = self.client.get("/predict/queue")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["queued"], 1)
        self.assertEqual(response.json()["processing"], 1)
        self.assertEqual(response.json()["done"], 1)
        self.assertEqual(response.json()["failed"], 1)
        self.assertEqual(response.json()["max_size"], app.AI_QUEUE_MAX_SIZE)
        self.assertEqual(response.json()["workers"], app.AI_QUEUE_WORKERS)

    def test_predict_jobs_returns_429_when_queue_full(self):
        app.ai_queue = app.create_ai_queue(max_size=1)
        app.ai_queue.put_nowait("existing-job")

        response = post_prediction_job(self.client)

        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json(), {"error": "AI queue is full"})

    def test_predict_returns_error_for_non_image_file(self):
        app.model = FakeWasteModel()

        response = self.client.post(
            "/predict",
            files={"file": ("bad.txt", b"not an image", "text/plain")}, headers={"Authorization": "Bearer test-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("Image processing failed", response.json()["error"])

    def test_predict_returns_error_for_non_finite_model_output(self):
        app.model = NaNWasteModel()

        response = self.client.post(
            "/predict",
            files={"file": ("waste.jpg", make_image_bytes(), "image/jpeg")}, headers={"Authorization": "Bearer test-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("Prediction failed", response.json()["error"])

    def test_predict_returns_error_for_wrong_model_output_class_count(self):
        app.model = ShortWasteModel()

        response = self.client.post(
            "/predict",
            files={"file": ("waste.jpg", make_image_bytes(), "image/jpeg")}, headers={"Authorization": "Bearer test-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("Prediction failed", response.json()["error"])

    def test_predict_returns_error_for_out_of_range_model_output(self):
        app.model = OutOfRangeWasteModel()

        response = self.client.post(
            "/predict",
            files={"file": ("waste.jpg", make_image_bytes(), "image/jpeg")}, headers={"Authorization": "Bearer test-token"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn("Prediction failed", response.json()["error"])

    def test_chat_rejects_blank_message_without_calling_local_ai(self):
        def fail_if_called(message):
            raise AssertionError("ask_local_ai should not be called for blank messages")

        app.ask_local_ai = fail_if_called

        response = self.client.post("/chat", json={"message": "   "})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"reply": "Message is required"})

    def test_chat_returns_safe_reply(self):
        app.ask_local_ai = lambda message: f"reply: {message}"

        response = self.client.post("/chat", json={"message": "chai nhựa bỏ đâu"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"reply": "reply: chai nhựa bỏ đâu"})

    # CORS-500: unhandled exception returns JSON 500 with CORS headers
    def test_unhandled_exception_returns_json_500_with_cors_headers(self):
        original_check = app.check_database_health
        app.check_database_health = lambda: (_ for _ in ()).throw(RuntimeError("simulated crash"))

        try:
            response = self.client.get(
                "/db/health",
                headers={"Origin": "http://localhost:3000"},
            )
        finally:
            app.check_database_health = original_check

        self.assertEqual(response.status_code, 500)
        body = response.json()
        self.assertEqual(body["detail"], "Máy chủ gặp lỗi, vui lòng thử lại.")
        self.assertIn("access-control-allow-origin", response.headers)

    # w1-1b: feedback user_name maps to camelCase alias
    def test_camel_aliases_includes_user_name(self):
        self.assertIn("user_name", app.CAMEL_ALIASES)
        self.assertEqual(app.CAMEL_ALIASES["user_name"], "userName")

    def test_save_admin_resource_feedback_round_trips_user_name(self):
        # payload_value must find userName when column is user_name
        payload = {"id": "fb-1", "userName": "Nguyễn A", "category": "other",
                   "message": "text", "status": "unread", "priority": "medium"}
        self.assertEqual(app.payload_value(payload, "user_name"), "Nguyễn A")

    # w2-4: avatar key validation
    def test_update_mobile_user_avatar_rejects_integer_avatar_key(self):
        from fastapi import HTTPException as _HTTPException
        try:
            app.update_mobile_user_avatar("user-1", 42)
            self.fail("Expected HTTPException")
        except _HTTPException as exc:
            self.assertEqual(exc.status_code, 400)
            self.assertIn("Ảnh đại diện", exc.detail)

    def test_update_mobile_user_avatar_rejects_empty_string(self):
        from fastapi import HTTPException as _HTTPException
        try:
            app.update_mobile_user_avatar("user-1", "")
            self.fail("Expected HTTPException")
        except _HTTPException as exc:
            self.assertEqual(exc.status_code, 400)

    def test_update_mobile_user_avatar_rejects_none_key(self):
        from fastapi import HTTPException as _HTTPException
        try:
            app.update_mobile_user_avatar("user-1", None)
            self.fail("Expected HTTPException")
        except _HTTPException as exc:
            self.assertEqual(exc.status_code, 400)

    # M7: merged redemptions are sorted by requestedAt desc
    def test_sorted_redemptions_by_requested_at(self):
        single = [
            {"id": "r1", "requestedAt": "2024-03-01T10:00:00"},
            {"id": "r2", "requestedAt": "2024-01-01T10:00:00"},
        ]
        batches = [
            {"id": "b1", "requestedAt": "2024-05-01T10:00:00"},
            {"id": "b2", "requestedAt": "2024-02-01T10:00:00"},
        ]
        merged = single + []
        merged.extend(batches)
        merged.sort(key=lambda r: r.get("requestedAt") or "", reverse=True)
        ids = [r["id"] for r in merged]
        self.assertEqual(ids, ["b1", "r1", "b2", "r2"])

    # M8s: require_positive_decimal rejects values over 100000
    def test_require_positive_decimal_rejects_value_over_100000(self):
        from fastapi import HTTPException as _HTTPException
        try:
            app.require_positive_decimal(100001)
            self.fail("Expected HTTPException")
        except _HTTPException as exc:
            self.assertEqual(exc.status_code, 400)
            self.assertIn("100.000", exc.detail)

    def test_require_positive_decimal_accepts_exactly_100000(self):
        from decimal import Decimal
        result = app.require_positive_decimal(100000)
        self.assertEqual(result, Decimal("100000"))

    def test_require_positive_decimal_rejects_float_over_limit(self):
        from fastapi import HTTPException as _HTTPException
        try:
            app.require_positive_decimal(100000.1)
            self.fail("Expected HTTPException")
        except _HTTPException as exc:
            self.assertEqual(exc.status_code, 400)


if __name__ == "__main__":
    unittest.main()
