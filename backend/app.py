import asyncio
import base64
import csv
import hashlib
import hmac
import io
import json
import shutil
import secrets
import time
import uuid
import re
import unicodedata
import zipfile
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from xml.sax.saxutils import escape as xml_escape
from urllib.parse import unquote, urlparse

from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from pydantic import BaseModel
import tensorflow as tf
import numpy as np
from PIL import Image
import os
import requests
import h5py
from pathlib import Path
import transaction_security
import campus_operations
import daily_tools
import push_delivery
import backup_service
import engagement
import moments
import model_registry

try:
    import psycopg
except Exception:
    psycopg = None

app = FastAPI()
request_actor = ContextVar("request_actor", default=None)
shared_connection = ContextVar("shared_connection", default=None)


@app.middleware("http")
async def isolate_request_actor(request, call_next):
    marker = request_actor.set(None)
    try:
        return await call_next(request)
    finally:
        request_actor.reset(marker)


@app.middleware("http")
async def catch_unhandled_errors(request: Request, call_next):
    """Catch unexpected Python exceptions so they return JSON 500 through CORSMiddleware.

    CORSMiddleware is added after this middleware, which means it wraps this one.
    Errors returned here therefore carry the CORS headers that the outer middleware adds.
    HTTPException / StarletteHTTPException are intentionally re-raised so the registered
    exception handlers can still format them correctly.
    """
    import traceback as _traceback
    try:
        return await call_next(request)
    except (HTTPException, StarletteHTTPException):
        raise
    except Exception:
        _traceback.print_exc()
        return JSONResponse(
            status_code=500,
            content={"detail": "Máy chủ gặp lỗi, vui lòng thử lại.", "code": "INTERNAL_ERROR"},
        )


def apply_request_actor(connection):
    actor = request_actor.get()
    if actor:
        with connection.cursor() as cursor:
            cursor.execute("select set_config('ecoloop.actor_id', %s, true)", (actor,))


@contextmanager
def business_connection(database_url):
    shared = shared_connection.get()
    if shared is not None:
        # The actor lasts for one transaction, and an earlier block may have committed.
        apply_request_actor(shared)
        yield shared
        return
    with psycopg.connect(database_url) as connection:
        apply_request_actor(connection)
        yield connection


@contextmanager
def share_connection():
    """Give every business_connection inside this block the same connection.

    Connecting takes far longer than a query, so a request that reads many tables uses this.
    Uncommitted work is committed when the whole block ends, not when an inner block ends.
    """
    with business_connection(require_database_url()) as connection:
        marker = shared_connection.set(connection)
        try:
            yield connection
        finally:
            shared_connection.reset(marker)


def issue_user_token(user, password):
    return transaction_security.issue_session(
        require_database_url(), user, create_auth_token, password, verify_password,
    )


def error_code_for(status_code, detail):
    if isinstance(detail, str) and re.fullmatch(r"[A-Z][A-Z0-9_]*", detail):
        return detail
    if status_code == 422 and detail == "Dữ liệu đầu vào không hợp lệ":
        return "VALIDATION_ERROR"
    return f"HTTP_{status_code}"


@app.exception_handler(StarletteHTTPException)
async def http_error_response(_request: Request, exc: StarletteHTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": error_code_for(exc.status_code, exc.detail)},
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_error_response(_request: Request, _exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": "Dữ liệu đầu vào không hợp lệ", "code": "VALIDATION_ERROR"},
    )

AI_QUEUE_WORKERS = int(os.getenv("AI_QUEUE_WORKERS", "1"))
AI_QUEUE_MAX_SIZE = int(os.getenv("AI_QUEUE_MAX_SIZE", "50"))
AI_JOB_TTL_SECONDS = int(os.getenv("AI_JOB_TTL_SECONDS", "900"))

def create_ai_queue(max_size=AI_QUEUE_MAX_SIZE):
    return asyncio.Queue(maxsize=max_size)

ai_jobs = {}
ai_queue = create_ai_queue()
ai_worker_tasks = []


def parse_cors_origins(raw_origins):
    if not raw_origins or not raw_origins.strip():
        return ["http://127.0.0.1:3002", "http://localhost:3002", "http://127.0.0.1:3000", "http://localhost:3000"]

    origins = [origin.strip() for origin in raw_origins.split(",")]
    return [origin for origin in origins if origin] or ["*"]

# ---------------- CORS ----------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=parse_cors_origins(os.getenv("CORS_ORIGINS")),
    allow_origin_regex=r"https://[A-Za-z0-9-]+\.trycloudflare\.com",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChatRequest(BaseModel):
    message: str

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    role: str = "student"
    studentCode: str
    facultyCode: str
    phoneNumber: str

class ProfileUpdateRequest(BaseModel):
    studentCode: str
    facultyCode: str
    phoneNumber: str

class LoginRequest(BaseModel):
    email: str
    password: str

class ChangePasswordRequest(BaseModel):
    currentPassword: str
    newPassword: str


class RecoveryRequest(BaseModel):
    email: str


class ResetPasswordRequest(RecoveryRequest):
    code: str
    newPassword: str


class RiskSettingsRequest(BaseModel):
    duplicateImageEnabled: bool = True
    maxItemQuantity: int = 0
    maxKgQuantity: float = 0
    maxGQuantity: float = 0
    maxSubmissionsPerHour: int = 0

class UserStatusRequest(BaseModel):
    status: str


# ---------------- ENV CHECK ----------------
IS_RENDER = os.getenv("RENDER") is not None


# ---------------- LOCAL AI FUNCTION ----------------
def ask_local_ai(message):

    # If deployed → disable local AI
    if IS_RENDER:
        return "Chatbot not available in deployed version"

    prompt = f"""
You are an AI Waste Management Assistant.

Help users with:
- recycling
- waste disposal
- environmental impact
- sustainability

Give very short precise helpful answers.

User question: {message}
"""

    try:
        r = requests.post(
            "http://localhost:11434/api/generate",
            json={
                "model": "llama3",
                "prompt": prompt,
                "stream": False
            },
            timeout=30
        )

        data = r.json()
        return data.get("response", "AI could not generate a response.")

    except Exception as e:
        return f"Local AI error: {str(e)}"


# ---------------- MODEL LOADING ----------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH = os.path.join(BASE_DIR, "model", "mobilenetv2_model.h5")
PROJECT_DIR = Path(BASE_DIR).parent
RUNTIME_DATABASE_URL_PATH = PROJECT_DIR / ".runtime" / "DATABASE_URL.txt"
RUNTIME_AUTH_SECRET_PATH = PROJECT_DIR / ".runtime" / "AUTH_SECRET.txt"
UPLOADS_DIR = Path(os.getenv("UPLOADS_DIR",str(Path(BASE_DIR) / "uploads"))).resolve()
BACKUP_DIR = Path(os.getenv("BACKUP_DIR",str(PROJECT_DIR / ".runtime" / "backups"))).resolve()
AVATAR_UPLOADS_DIR = UPLOADS_DIR / "avatars"
PROOF_UPLOADS_DIR = UPLOADS_DIR / "proofs"
PREDICTION_UPLOADS_DIR = UPLOADS_DIR / "predictions"
PROFILE_PHOTO_UPLOADS_DIR = UPLOADS_DIR / "profile-photos"
MOMENT_UPLOADS_DIR = UPLOADS_DIR / "moments"
TRAINING_DATASET_DIR = Path(__file__).resolve().parent / "model_training" / "dataset"

UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))

async def read_limited_upload(file):
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File vượt quá giới hạn kích thước cho phép")
    return content


def get_windows_short_path(path):
    if os.name != "nt":
        return path

    try:
        import ctypes
        from ctypes import wintypes

        buffer = ctypes.create_unicode_buffer(260)
        result = ctypes.windll.kernel32.GetShortPathNameW(path, buffer, 260)
        if result:
            return buffer.value
    except Exception:
        pass

    return path


def load_waste_model(path):
    safe_path = get_windows_short_path(path)

    try:
        return tf.keras.models.load_model(safe_path, compile=False)
    except Exception as primary_error:
        try:
            with h5py.File(safe_path, "r") as model_file:
                model_config = model_file.attrs.get("model_config")

            if model_config is None:
                raise ValueError("model_config missing from H5 file")

            reconstructed_model = tf.keras.models.model_from_json(model_config)
            reconstructed_model.load_weights(safe_path)
            print("[OK] Loaded model from config and weights fallback")
            return reconstructed_model
        except Exception as fallback_error:
            raise RuntimeError(
                f"load_model failed: {primary_error}; fallback failed: {fallback_error}"
            ) from fallback_error


try:
    model = load_waste_model(MODEL_PATH)
    print("[OK] Waste Classification Model Loaded")
except Exception as e:
    print("[ERROR] Model loading failed:", e)
    model = None


# Waste classes
classes = [
    "battery", "biological", "cardboard", "clothes",
    "glass", "metal", "paper", "plastic", "shoes", "trash"
]
registered_models = model_registry.Registry(
    os.getenv('MODEL_ARTIFACT_DIR',str(Path(BASE_DIR)/'model')),
    load_waste_model, classes, business_connection, lambda: get_database_url(),
)

def cleanup_ai_jobs():
    cutoff = time.time() - AI_JOB_TTL_SECONDS
    expired = [job_id for job_id, job in ai_jobs.items() if job.get("updated_at", job.get("created_at", 0)) < cutoff]
    for job_id in expired:
        ai_jobs.pop(job_id, None)

def predict_image_bytes(image_bytes):
    try:
        registered=registered_models.resolve()
        active_model,version=registered if registered else (model,None)
        if active_model is None:
            return {"error":"Model not loaded"}
        started=time.perf_counter()
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        img = img.resize((224, 224))
        img = np.array(img) / 255.0
        img = np.expand_dims(img, axis=0)

        prediction = np.asarray(active_model.predict(img), dtype=float)
        scores = prediction.reshape(-1)
        if scores.size != len(classes):
            raise ValueError("Prediction failed: model output class count mismatch")
        if not np.isfinite(scores).all():
            raise ValueError("Prediction failed: model output contains invalid values")
        if ((scores < 0) | (scores > 1)).any():
            raise ValueError("Prediction failed: model output confidence out of range")

        index = int(np.argmax(scores))
        confidence = float(np.max(scores))

        result = {
            "class": classes[index],
            "confidence": round(confidence, 4)
        }
        if version:
            result['modelVersion']=version['versionId']
            result['inferenceId']=registered_models.log_inference(version,request_actor.get(),image_bytes,result,(time.perf_counter()-started)*1000)
        return result

    except Exception as e:
        return {"error": f"Image processing failed: {str(e)}"}

async def ai_queue_worker(worker_queue=None):
    worker_queue = worker_queue if worker_queue is not None else ai_queue
    while True:
        job_id = await worker_queue.get()
        job = ai_jobs.get(job_id)
        if not job:
            worker_queue.task_done()
            continue
        job["status"] = "processing"
        job["updated_at"] = time.time()
        try:
            actor_marker=request_actor.set(job.get('user_id'))
            try:
                result = await asyncio.to_thread(predict_image_bytes, job["image_bytes"])
            finally:
                request_actor.reset(actor_marker)
            if result.get("error"):
                job.update({"status": "failed", "error": result["error"]})
            else:
                job.update({"status": "done", "class": result["class"], "confidence": result["confidence"]})
                for field in ('modelVersion','inferenceId'):
                    if field in result: job[field]=result[field]
        except Exception as e:
            job.update({"status": "failed", "error": f"Image processing failed: {str(e)}"})
        finally:
            job.pop("image_bytes", None)
            job["updated_at"] = time.time()
            worker_queue.task_done()

def ensure_ai_workers():
    global ai_worker_tasks
    loop = asyncio.get_running_loop()
    running = [task for task in ai_worker_tasks if not task.done() and task.get_loop() is loop]
    ai_worker_tasks = running
    missing = max(0, AI_QUEUE_WORKERS - len(running))
    for _ in range(missing):
        ai_worker_tasks.append(asyncio.create_task(ai_queue_worker(ai_queue)))

@app.on_event("startup")
async def start_ai_workers():
    ensure_ai_workers()
    if os.getenv("EXPO_PUSH_ENABLED","false").lower()=="true":
        app.state.push_worker=asyncio.create_task(push_outbox_worker())
    if float(os.getenv("BACKUP_INTERVAL_HOURS","0"))>0:
        app.state.backup_worker=asyncio.create_task(periodic_backup_worker())

async def periodic_backup_worker():
    interval=max(3600,float(os.getenv("BACKUP_INTERVAL_HOURS","0"))*3600)
    while True:
        try:
            await asyncio.to_thread(backup_service.create_backup,require_database_url(),UPLOADS_DIR,BACKUP_DIR)
            app.state.last_backup_error=''
        except Exception as error:
            app.state.last_backup_error=str(error) if isinstance(error,backup_service.BackupError) else 'BACKUP_FAILED'
        await asyncio.sleep(interval)

async def push_outbox_worker():
    while True:
        try:
            delivered=await asyncio.to_thread(push_delivery.deliver_one,require_database_url())
        except Exception:
            delivered=False
        await asyncio.sleep(0.2 if delivered else 15)

@app.on_event("shutdown")
async def stop_daily_workers():
    for name in ("push_worker","backup_worker"):
        task=getattr(app.state,name,None)
        if task:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


# ---------------- DEFAULT ROUTE ----------------
@app.get("/")
def home():
    return {"message": "Eco-loop Campus Backend Running"}


def get_database_url():
    configured = os.getenv("DATABASE_URL", "").strip()
    if configured:
        return configured
    if RUNTIME_DATABASE_URL_PATH.exists():
        return RUNTIME_DATABASE_URL_PATH.read_text(encoding="utf-8").strip()
    return ""


def check_database_health():
    database_url = get_database_url()
    if not database_url:
        return {"configured": False, "status": "missing"}
    if psycopg is None:
        return {"configured": True, "status": "missing_driver"}

    try:
        with psycopg.connect(database_url, connect_timeout=3) as connection:
            with connection.cursor() as cursor:
                cursor.execute("select current_database(), current_user")
                database, user = cursor.fetchone()
        return {
            "configured": True,
            "status": "ok",
            "database": database,
            "user": user,
        }
    except Exception as error:
        return {
            "configured": True,
            "status": "error",
            "error": str(error),
        }


@app.get("/db/health")
def db_health():
    return check_database_health()


@app.get("/api/health/db")
def api_db_health():
    return check_database_health()


def require_database_url():
    database_url = get_database_url()
    if not database_url:
        raise HTTPException(status_code=503, detail="DATABASE_URL chưa cấu hình")
    if psycopg is None:
        raise HTTPException(status_code=503, detail="PostgreSQL driver chưa được cài")
    return database_url

class AuthError(Exception):
    def __init__(self, status_code, detail):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)

def get_auth_secret():
    configured = os.getenv("AUTH_SECRET", "").strip()
    if configured:
        return configured.encode("utf-8")
    if RUNTIME_AUTH_SECRET_PATH.exists():
        return RUNTIME_AUTH_SECRET_PATH.read_text(encoding="utf-8").strip().encode("utf-8")
    RUNTIME_AUTH_SECRET_PATH.parent.mkdir(parents=True, exist_ok=True)
    secret = secrets.token_urlsafe(48)
    RUNTIME_AUTH_SECRET_PATH.write_text(secret, encoding="utf-8")
    return secret.encode("utf-8")

def b64url_encode(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")

def b64url_decode(value):
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode((value + padding).encode("ascii"))

def hash_password(password):
    cleaned = str(password or "")
    salt = secrets.token_hex(16)
    iterations = 120000
    digest = hashlib.pbkdf2_hmac("sha256", cleaned.encode("utf-8"), salt.encode("ascii"), iterations)
    return f"pbkdf2_sha256${iterations}${salt}${b64url_encode(digest)}"

def verify_password(password, password_hash):
    try:
        algorithm, iterations, salt, digest = str(password_hash or "").split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        expected = hashlib.pbkdf2_hmac(
            "sha256",
            str(password or "").encode("utf-8"),
            salt.encode("ascii"),
            int(iterations),
        )
        return hmac.compare_digest(b64url_encode(expected), digest)
    except Exception:
        return False

def create_auth_token(payload, ttl_seconds=7 * 24 * 60 * 60):
    now = int(time.time())
    token_payload = {**payload, "iat": now, "exp": now + ttl_seconds}
    header = {"alg": "HS256", "typ": "JWT"}
    head = b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    body = b64url_encode(json.dumps(token_payload, separators=(",", ":")).encode("utf-8"))
    signature = hmac.new(get_auth_secret(), f"{head}.{body}".encode("ascii"), hashlib.sha256).digest()
    return f"{head}.{body}.{b64url_encode(signature)}"

def verify_auth_token(token):
    try:
        head, body, signature = str(token or "").split(".", 2)
        expected = hmac.new(get_auth_secret(), f"{head}.{body}".encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(b64url_encode(expected), signature):
            return None
        payload = json.loads(b64url_decode(body).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None

def clean_email(email):
    return str(email or "").strip().lower()

def validate_password(password):
    if len(str(password or "")) < 6:
        raise AuthError(400, "Mật khẩu phải có ít nhất 6 ký tự")

def normalize_student_code(value):
    student_code = str(value or "").strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{6,20}", student_code):
        raise AuthError(400, "INVALID_STUDENT_CODE")
    return student_code

def normalize_phone_number(value):
    phone_number = re.sub(r"[\s.\-]", "", str(value or "").strip())
    if not re.fullmatch(r"0\d{9}", phone_number):
        raise AuthError(400, "INVALID_PHONE_NUMBER")
    return phone_number

def validate_school_email(email):
    if not re.fullmatch(
        r"[A-Z0-9._%+\-]+@(?:(?:school|utehy|hyute)\.edu\.vn|(?:gmail|hotmail)\.com)",
        email,
        re.IGNORECASE,
    ):
        raise AuthError(400, "INVALID_SCHOOL_EMAIL")

def profile_is_complete(role, student_code, faculty_code, phone_number):
    if role != "student":
        return True
    return all((student_code, faculty_code, phone_number))

def normalize_badges(value):
    if value is None:
        return []
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError:
            value = [value]
    if not isinstance(value, (list, tuple, set)):
        return []
    badges = []
    for item in value:
        badge = str(item or "").strip()
        if badge and badge not in badges:
            badges.append(badge)
    return badges

def to_user_profile(row):
    (
        user_id,
        name,
        email,
        role,
        group_name,
        points,
        status,
        avatar_key,
        avatar_url,
        created_at,
        updated_at,
        student_code,
        faculty_code,
        faculty_name,
        phone_number,
        badges_value,
    ) = row
    badges = normalize_badges(badges_value)
    profile_completed = profile_is_complete(role, student_code, faculty_code, phone_number)
    return {
        "id": user_id,
        "name": name,
        "email": email,
        "role": role,
        "group": group_name,
        "points": points or 0,
        "status": status,
        "avatarKey": avatar_key,
        "avatarUrl": avatar_url,
        "createdAt": created_at.isoformat() if created_at else None,
        "updatedAt": updated_at.isoformat() if updated_at else None,
        "studentCode": student_code,
        "facultyCode": faculty_code,
        "facultyName": faculty_name,
        "phoneNumber": phone_number,
        "badges": badges,
        "hasGreenStudentBadge": "green_student" in badges,
        "profileCompleted": profile_completed,
        "requiresProfileCompletion": not profile_completed,
    }

USER_SELECT = """
select u.id, u.name, u.email, u.role, u."group", u.points, u.status,
       u.avatar_key, u.avatar_url, u.created_at, u.updated_at,
       u.student_code, u.faculty_code, f.name, u.phone_number, u.badges
from users u
left join faculties f on f.code = u.faculty_code
"""

def get_user_account(user_id):
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(USER_SELECT + " where u.id = %s", (user_id,))
            row = cursor.fetchone()
    if not row:
        raise AuthError(404, "Không tìm thấy tài khoản")
    return to_user_profile(row)

def register_user_account(payload):
    name = str(payload.get("name") or "").strip()
    email = clean_email(payload.get("email"))
    password = payload.get("password")
    role = str(payload.get("role") or "student").strip().lower()
    if not name or not email:
        raise AuthError(400, "Thiếu tên hoặc email")
    if role not in {"student", "volunteer"}:
        raise AuthError(400, "INVALID_REGISTRATION_ROLE")
    validate_school_email(email)
    student_code = normalize_student_code(payload.get("studentCode"))
    faculty_code = str(payload.get("facultyCode") or "").strip().lower()
    phone_number = normalize_phone_number(payload.get("phoneNumber"))
    validate_password(password)

    status = "pending" if role == "volunteer" else "active"
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("select 1 from users where lower(email) = lower(%s)", (email,))
            if cursor.fetchone():
                raise AuthError(409, "Email đã tồn tại")
            cursor.execute("select name from faculties where code = %s and status = 'active'", (faculty_code,))
            faculty = cursor.fetchone()
            if not faculty:
                raise AuthError(400, "INVALID_FACULTY")
            cursor.execute("select 1 from users where lower(student_code) = lower(%s)", (student_code,))
            if cursor.fetchone():
                raise AuthError(409, "STUDENT_CODE_EXISTS")
            user_id = str(uuid.uuid4())
            cursor.execute(
                """
                insert into users (
                    id, name, email, password_hash, role, "group", status, points,
                    student_code, faculty_code, phone_number, updated_at
                )
                values (%s, %s, %s, %s, %s, %s, %s, 0, %s, %s, %s, now())
                """,
                (
                    user_id, name, email, hash_password(password), role, faculty[0], status,
                    student_code, faculty_code, phone_number,
                ),
            )
        connection.commit()
    return get_user_account(user_id)

def login_user_account(email, password):
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                select id, password_hash, status
                from users
                where lower(email) = lower(%s)
                """,
                (clean_email(email),),
            )
            row = cursor.fetchone()
    if not row or not verify_password(password, row[1]):
        raise AuthError(401, "Email hoặc mật khẩu không đúng")
    status = row[2]
    if status == "pending":
        raise AuthError(403, "Tài khoản tình nguyện viên đang chờ duyệt")
    if status != "active":
        raise AuthError(403, "Tài khoản không được phép đăng nhập")
    return get_user_account(row[0])

def change_user_password(user_id, current_password, new_password):
    validate_password(new_password)
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("select password_hash from users where id = %s for update", (user_id,))
            row = cursor.fetchone()
            if not row:
                raise AuthError(404, "Không tìm thấy tài khoản")
            if not verify_password(current_password, row[0]):
                raise AuthError(400, "Mật khẩu hiện tại không đúng")
            cursor.execute(
                "update users set password_hash = %s, updated_at = now() where id = %s",
                (hash_password(new_password), user_id),
            )
        connection.commit()
    return {"ok": True}

def update_user_account_status(user_id, status):
    cleaned = str(status or "").strip().lower()
    if cleaned not in {"active", "locked", "pending", "rejected"}:
        raise AuthError(400, "Trạng thái tài khoản không hợp lệ")
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                update users set status = %s, updated_at = now()
                where id = %s
                returning id
                """,
                (cleaned, user_id),
            )
            row = cursor.fetchone()
        connection.commit()
    if not row:
        raise AuthError(404, "Không tìm thấy tài khoản")
    return get_user_account(row[0])

def list_active_faculties():
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                select code, name, status, sort_order
                from faculties
                where status = 'active'
                order by sort_order asc
                """
            )
            rows = cursor.fetchall()
    return [
        {"code": row[0], "name": row[1], "status": row[2], "sortOrder": row[3]}
        for row in rows
    ]

def update_user_profile(user_id, payload):
    student_code = normalize_student_code(payload.get("studentCode"))
    faculty_code = str(payload.get("facultyCode") or "").strip().lower()
    phone_number = normalize_phone_number(payload.get("phoneNumber"))
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("select name from faculties where code = %s and status = 'active'", (faculty_code,))
            faculty = cursor.fetchone()
            if not faculty:
                raise AuthError(400, "INVALID_FACULTY")
            cursor.execute(
                "select 1 from users where lower(student_code) = lower(%s) and id <> %s",
                (student_code, user_id),
            )
            if cursor.fetchone():
                raise AuthError(409, "STUDENT_CODE_EXISTS")
            cursor.execute(
                """
                update users
                set student_code = %s, faculty_code = %s, phone_number = %s,
                    "group" = %s, updated_at = now()
                where id = %s and role in ('student', 'volunteer')
                returning id
                """,
                (student_code, faculty_code, phone_number, faculty[0], user_id),
            )
            row = cursor.fetchone()
        connection.commit()
    if not row:
        raise AuthError(404, "Không tìm thấy tài khoản sinh viên")
    return get_user_account(row[0])

def raise_auth_error(error):
    if isinstance(error, AuthError):
        raise HTTPException(status_code=error.status_code, detail=error.detail)
    raise error

def current_user_from_authorization(authorization):
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Thiếu token đăng nhập")
    payload = verify_auth_token(authorization.split(" ", 1)[1])
    if not payload or not payload.get("sub"):
        raise HTTPException(status_code=401, detail="Token đăng nhập không hợp lệ")
    try:
        user = get_user_account(payload["sub"])
    except AuthError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)
    if str(user.get("status") or "").strip().lower() != "active":
        raise HTTPException(status_code=403, detail="Tài khoản không hoạt động")
    transaction_security.require_session(require_database_url(), payload)
    request_actor.set(user["id"])
    return user

def require_admin_user(authorization):
    user = current_user_from_authorization(authorization)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Chỉ admin được thực hiện thao tác này")
    return user

def guard_own_admin_account(admin, target_id, *, status=None, role=None, deleting=False):
    """Quản trị viên không thể tự khóa, tự hạ quyền hoặc tự xóa phiên đang dùng."""
    if not target_id or str(target_id) != str(admin["id"]):
        return
    status = str(status or "active").strip().lower()
    role = str(role or "admin").strip().lower()
    if deleting or status != "active" or role != "admin":
        raise HTTPException(409, "Bạn không thể tự khóa hoặc hạ quyền tài khoản đang đăng nhập")

def require_role_user(authorization, allowed_roles):
    user = current_user_from_authorization(authorization)
    if user.get("role") not in allowed_roles:
        raise HTTPException(status_code=403, detail="Tài khoản không có quyền thực hiện thao tác này")
    if user.get("role") == "student" and user.get("requiresProfileCompletion"):
        raise HTTPException(status_code=403, detail="PROFILE_INCOMPLETE")
    return user

app.include_router(campus_operations.build_router(
    require_admin_user, require_role_user, business_connection, require_database_url,
))
app.include_router(daily_tools.build_router(
    require_admin_user, require_role_user, business_connection, require_database_url,
    lambda authorization: verify_auth_token(authorization.split(" ",1)[1]).get("sid"),
))
app.include_router(backup_service.build_router(
    require_admin_user, require_database_url, UPLOADS_DIR, BACKUP_DIR,
    lambda: getattr(app.state,'last_backup_error',''),
))
app.include_router(engagement.build_router(
    require_admin_user, require_role_user, business_connection, require_database_url,
))
app.include_router(moments.build_router(
    require_admin_user, require_role_user, business_connection, require_database_url,
    MOMENT_UPLOADS_DIR, lambda: MAX_UPLOAD_BYTES,
))
app.include_router(registered_models.router(require_admin_user))


@app.post("/api/auth/register", status_code=201)
def auth_register(request: RegisterRequest):
    try:
        user = register_user_account(request.dict())
    except AuthError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)
    response = {"user": user}
    if user["status"] == "active":
        response.update({
            "token": issue_user_token(user, request.password),
            "tokenType": "Bearer",
        })
    return response

@app.post("/api/auth/login")
def auth_login(request: LoginRequest):
    try:
        user = login_user_account(request.email, request.password)
    except AuthError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)
    token = issue_user_token(user, request.password)
    return {"user": user, "token": token, "tokenType": "Bearer"}

@app.get("/api/auth/me")
def auth_me(authorization: str | None = Header(default=None)):
    return {"user": current_user_from_authorization(authorization)}

@app.get("/api/catalog/faculties")
def catalog_faculties():
    return {"data": list_active_faculties()}

@app.patch("/api/users/me/profile")
def users_update_own_profile(request: ProfileUpdateRequest, authorization: str | None = Header(default=None)):
    user = current_user_from_authorization(authorization)
    try:
        return {"user": update_user_profile(user["id"], request.dict())}
    except AuthError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)

@app.post("/api/auth/change-password")
def auth_change_password(request: ChangePasswordRequest, authorization: str | None = Header(default=None)):
    user = current_user_from_authorization(authorization)
    try:
        return change_user_password(user["id"], request.currentPassword, request.newPassword)
    except AuthError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)

@app.post("/api/auth/logout")
def auth_logout(authorization: str | None = Header(default=None)):
    current_user_from_authorization(authorization)
    payload = verify_auth_token(authorization.split(" ", 1)[1])
    transaction_security.revoke_session(require_database_url(), payload)
    return {"ok": True}


@app.post("/api/auth/forgot-password", status_code=202)
def auth_forgot_password(request: RecoveryRequest):
    if len(request.email) > 254 or "@" not in request.email:
        raise HTTPException(400, "INVALID_EMAIL")
    transaction_security.request_recovery(require_database_url(), request.email)
    return {"message": "Nếu tài khoản hợp lệ, mã khôi phục đã được gửi qua email."}


@app.post("/api/auth/reset-password")
def auth_reset_password(request: ResetPasswordRequest):
    try:
        validate_password(request.newPassword)
    except AuthError as error:
        raise_auth_error(error)
    transaction_security.redeem_recovery(
        require_database_url(), request.email, request.code, request.newPassword, hash_password,
    )
    return {"ok": True}

@app.patch("/api/users/{user_id}/status")
def users_update_status(user_id: str, request: UserStatusRequest, authorization: str | None = Header(default=None)):
    guard_own_admin_account(require_admin_user(authorization), user_id, status=request.status)
    try:
        return {"user": update_user_account_status(user_id, request.status)}
    except AuthError as error:
        raise HTTPException(status_code=error.status_code, detail=error.detail)


CAMEL_ALIASES = {
    "points_enabled": "pointsEnabled",
    "points_per_unit_snapshot": "pointsPerUnitSnapshot",
    "risk_reasons": "riskReasons",
    "risk_reviewed_by": "riskReviewedBy",
    "risk_review_note": "riskReviewNote",
    "avatar_key": "avatarKey",
    "avatar_url": "avatarUrl",
    "student_code": "studentCode",
    "faculty_code": "facultyCode",
    "phone_number": "phoneNumber",
    "sort_order": "sortOrder",
    "bin_group": "binGroup",
    "qr_code": "qrCode",
    "map_x": "mapX",
    "map_y": "mapY",
    "point_per_unit": "pointPerUnit",
    "recycle_method": "recycleMethod",
    "cost_points": "costPoints",
    "category_id": "categoryId",
    "category_name": "categoryName",
    "reward_points": "rewardPoints",
    "action_label": "actionLabel",
    "event_type": "eventType",
    "filter_waste_type_id": "filterWasteTypeId",
    "class_keys": "classKeys",
    "model_name": "modelName",
    "class_count": "classCount",
    "user_id": "userId",
    "user_name": "userName",
    "bin_id": "binId",
    "reward_id": "rewardId",
    "reward_label": "rewardLabel",
    "reward_title": "rewardTitle",
    "student_id": "studentId",
    "batch_id": "batchId",
    "submission_id": "submissionId",
    "uploaded_by": "uploadedBy",
    "mission_id": "missionId",
    "points_each": "pointsEach",
    "points_total": "pointsTotal",
    "total_cost_points": "totalCostPoints",
    "waste_type_id": "wasteTypeId",
    "qr_token": "qrToken",
    "qr_signature": "qrSignature",
    "expired_at": "expiredAt",
    "verified_by": "verifiedBy",
    "verified_at": "verifiedAt",
    "collected_by": "collectedBy",
    "collected_at": "collectedAt",
    "actual_quantity": "actualQuantity",
    "volunteer_note": "volunteerNote",
    "prediction_id": "predictionId",
    "corrected_class": "correctedClass",
    "corrected_waste_type_id": "correctedWasteTypeId",
    "admin_note": "adminNote",
    "image_name": "imageName",
    "image_url": "imageUrl",
    "thumbnail_url": "thumbnailUrl",
    "created_at": "createdAt",
    "updated_at": "updatedAt",
    "requested_at": "requestedAt",
    "reviewed_at": "reviewedAt",
    "reviewed_by": "reviewedBy",
    "resolved_at": "resolvedAt",
    "scanned_by": "scannedBy",
    "station_id": "stationId",
    "scanned_at": "scannedAt",
    "expires_at": "expiresAt",
    "fulfilled_at": "fulfilledAt",
    "confirmed_by": "confirmedBy",
    "confirmed_source": "confirmedSource",
    "image_hash": "imageHash",
    "captured_at": "capturedAt",
    "verification_code": "verificationCode",
    "reference_type": "referenceType",
    "reference_id": "referenceId",
}

ADMIN_RESOURCES = {
    "users": {
        "table": "users",
        "columns": ["id", "name", "email", "role", "group", "points", "status", "student_code", "faculty_code", "phone_number", "avatar_key", "avatar_url", "badges", "created_at", "updated_at"],
        "writable": ["name", "email", "role", "group", "points", "status", "student_code", "faculty_code", "phone_number", "badges"],
        "order": "created_at desc",
    },
    "bins": {
        "table": "bins",
        "columns": ["id", "name", "bin_group", "location", "building", "floor", "qr_code", "status", "capacity", "latitude", "longitude", "map_x", "map_y", "created_at", "updated_at"],
        "writable": ["id", "name", "bin_group", "location", "building", "floor", "qr_code", "status", "capacity", "latitude", "longitude", "map_x", "map_y"],
        "order": "name asc",
    },
    "waste-types": {
        "table": "waste_types",
        "columns": ["id", "name", "unit", "point_per_unit", "points_enabled", "recycle_method", "status", "created_at", "updated_at"],
        "writable": ["id", "name", "unit", "point_per_unit", "recycle_method", "status"],
        "order": "name asc",
    },
    "rewards": {
        "table": "rewards",
        "columns": ["id", "title", "description", "category_id", "category_name", "cost_points", "stock", "reward_type", "badge_key", "status", "color", "created_at", "updated_at"],
        "writable": ["id", "title", "description", "category_id", "category_name", "cost_points", "stock", "reward_type", "badge_key", "status", "color"],
        "order": "cost_points asc",
    },
    "reward-categories": {
        "table": "reward_categories",
        "columns": ["id", "name", "description", "status", "color", "created_at", "updated_at"],
        "writable": ["id", "name", "description", "status", "color"],
        "order": "name asc",
    },
    "missions": {
        "table": "missions",
        "columns": ["id", "title", "description", "target", "reward_points", "action_label", "event_type", "filter_waste_type_id", "progress_by", "status", "created_at", "updated_at"],
        "writable": ["id", "title", "description", "target", "reward_points", "action_label", "event_type", "filter_waste_type_id", "progress_by", "status"],
        "order": "created_at desc",
    },
    "point-rules": {
        "table": "point_rules",
        "columns": ["id", "label", "class_keys", "bin_group", "points", "enabled"],
        "writable": ["id", "label", "class_keys", "bin_group", "points", "enabled"],
        "order": "label asc",
    },
    "settings": {
        "table": "settings",
        "columns": ["id", "threshold", "model_name", "class_count", "updated_at"],
        "writable": ["id", "threshold", "model_name", "class_count"],
        "order": "id asc",
    },
    "feedback": {
        "table": "feedback",
        "columns": ["id", "user_id", "user_name", "category", "message", "status", "priority", "bin_id", "admin_note", "resolved_at", "timestamp", "created_at"],
        "writable": ["id", "user_id", "user_name", "category", "message", "status", "priority", "bin_id", "admin_note", "resolved_at"],
        "order": "timestamp desc",
    },
    "predictions": {
        "table": "predictions",
        "columns": ["id", "class", "confidence", "source", "timestamp", "bin_group", "status", "user_id", "bin_id", "image_name", "image_url", "thumbnail_url", "reviewed_at", "reviewed_by", "corrected_class", "corrected_waste_type_id"],
        "writable": ["id", "class", "confidence", "source", "timestamp", "bin_group", "status", "user_id", "bin_id", "image_name", "image_url", "thumbnail_url", "reviewed_at", "reviewed_by", "corrected_class", "corrected_waste_type_id"],
        "order": "timestamp desc",
    },
    "reward-redemptions": {
        "table": "reward_redemptions",
        "columns": ["id", "user_id", "reward_id", "reward_label", "cost_points", "status", "requested_at", "reviewed_at", "reviewed_by", "admin_note"],
        "writable": ["id", "user_id", "reward_id", "reward_label", "cost_points", "status", "reviewed_at", "reviewed_by", "admin_note"],
        "order": "requested_at desc",
    },
    "reward-redemption-batches": {
        "table": "reward_redemption_batches",
        "columns": ["id", "student_id", "qr_token", "created_at", "expires_at", "total_cost_points", "status", "scanned_by", "confirmed_by", "confirmed_source", "admin_note", "scanned_at", "fulfilled_at", "updated_at"],
        "writable": [],
        "order": "created_at desc",
    },
    "recycling-submissions": {
        "table": "recycling_submissions",
        "columns": ["id", "user_id", "bin_id", "waste_type_id", "prediction_id", "corrected_class", "corrected_waste_type_id", "points_per_unit_snapshot", "risk_reasons", "risk_reviewed_by", "risk_review_note", "quantity", "unit", "qr_token", "qr_signature", "status", "created_at", "expired_at", "verified_by", "verified_at", "actual_quantity", "volunteer_note"],
        "writable": ["id", "user_id", "bin_id", "waste_type_id", "prediction_id", "corrected_class", "corrected_waste_type_id", "quantity", "unit", "qr_token", "qr_signature", "status", "expired_at", "verified_by", "verified_at", "actual_quantity", "volunteer_note"],
        "order": "created_at desc",
    },
    "qr-scan-logs": {
        "table": "qr_scan_logs",
        "columns": ["id", "qr_token", "scanned_by", "station_id", "scanned_at", "result", "note"],
        "writable": ["id", "qr_token", "scanned_by", "station_id", "result", "note"],
        "order": "scanned_at desc",
    },
    "proof-images": {
        "table": "proof_images",
        "columns": ["id", "submission_id", "uploaded_by", "image_url", "image_hash", "captured_at", "verification_code", "status", "note"],
        "writable": ["id", "submission_id", "uploaded_by", "image_url", "image_hash", "verification_code", "status", "note"],
        "order": "captured_at desc",
    },
    "point-history": {
        "table": "point_history",
        "columns": ["id", "prediction_id", "submission_id", "user_id", "bin_id", "class", "bin_group", "action", "points", "timestamp", "created_at", "admin_note", "source", "description", "status", "reference_type", "reference_id"],
        "writable": ["prediction_id", "submission_id", "user_id", "bin_id", "class", "bin_group", "action", "points", "timestamp", "admin_note", "source", "description", "status", "reference_type", "reference_id"],
        "order": "timestamp desc",
    },
}

POINT_HISTORY_CONFIG = ADMIN_RESOURCES["point-history"]

USER_MISSIONS_CONFIG = {
    "table": "user_missions",
    "columns": ["id", "user_id", "mission_id", "current", "completed", "status", "updated_at"],
    "order": "updated_at desc",
}

def admin_resource_config(resource):
    config = ADMIN_RESOURCES.get(resource)
    if not config:
        raise HTTPException(status_code=404, detail="Không tìm thấy nhóm dữ liệu")
    return config

def quote_identifier(identifier):
    return '"' + str(identifier).replace('"', '""') + '"'

def json_value(value):
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value

def to_camel_field(column):
    return CAMEL_ALIASES.get(column, column)

def payload_value(payload, column):
    alias = to_camel_field(column)
    if alias in payload:
        return payload[alias]
    return payload.get(column)

def admin_row_to_json(columns, row):
    result = {to_camel_field(column): json_value(value) for column, value in zip(columns, row)}
    if result.get("pointsEnabled") is False:
        result["pointPerUnit"] = 0
    return result

def select_admin_columns(config):
    return ", ".join(quote_identifier(column) for column in config["columns"])

def list_rows_from_config(config, where_sql="", params=()):
    database_url = require_database_url()
    query = f"select {select_admin_columns(config)} from {quote_identifier(config['table'])}"
    if where_sql:
        query += f" where {where_sql}"
    query += f" order by {config['order']}"
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(query, params)
            return [admin_row_to_json(config["columns"], row) for row in cursor.fetchall()]

def reconcile_confirmed_recycling_submissions():
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                update recycling_submissions as submission
                set status = 'POINT_CONFIRMED',
                    actual_quantity = coalesce(submission.actual_quantity, submission.quantity),
                    verified_at = coalesce(submission.verified_at, history.confirmed_at)
                from (
                    select submission_id, max(coalesce(created_at, timestamp)) as confirmed_at
                    from point_history
                    where submission_id is not null
                      and source = 'qr_submission'
                      and status = 'confirmed'
                    group by submission_id
                ) as history
                where submission.id = history.submission_id
                  and submission.status in ('CREATED', 'QR_SCANNED', 'PENDING_REVIEW', 'POINT_PENDING')
                """,
            )
        connection.commit()

REWARD_BATCH_ITEM_COLUMNS = [
    "id",
    "batch_id",
    "reward_id",
    "reward_title",
    "quantity",
    "points_each",
    "points_total",
]


def attach_reward_batch_items(rows):
    if not rows:
        return rows
    batch_ids = [row["id"] for row in rows]
    placeholders = ", ".join(["%s"] * len(batch_ids))
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                f"select {', '.join(REWARD_BATCH_ITEM_COLUMNS)} "
                f"from reward_redemption_items where batch_id in ({placeholders}) order by id",
                batch_ids,
            )
            item_rows = cursor.fetchall()
    items = [
        admin_row_to_json(REWARD_BATCH_ITEM_COLUMNS, row) for row in item_rows
    ]
    for row in rows:
        row["items"] = [item for item in items if item["batchId"] == row["id"]]
    return rows


def reward_item_label(item):
    title = item.get("rewardTitle") or item.get("rewardId")
    quantity = int(item.get("quantity") or 1)
    return f"{title} x{quantity}" if quantity > 1 else title


def mobile_reward_batch_row(batch):
    items = batch.get("items") or []
    total_points = int(batch.get("totalCostPoints") or 0) or sum(int(item.get("pointsTotal") or 0) for item in items)
    return {
        **batch,
        "userId": batch.get("studentId"),
        "rewardId": items[0].get("rewardId") if items else "",
        "rewardLabel": ", ".join(reward_item_label(item) for item in items),
        "costPoints": total_points,
        "totalPoints": total_points,
        "requestedAt": batch.get("createdAt"),
        "reviewedAt": batch.get("fulfilledAt"),
    }


def list_mobile_reward_batches(user_id=None):
    if user_id:
        rows = list_rows_from_config(
            ADMIN_RESOURCES["reward-redemption-batches"],
            "student_id = %s",
            (user_id,),
        )
    else:
        rows = list_rows_from_config(ADMIN_RESOURCES["reward-redemption-batches"])
    return [mobile_reward_batch_row(row) for row in attach_reward_batch_items(rows)]


def list_admin_resource(resource):
    config = admin_resource_config(resource)
    if resource == "recycling-submissions":
        reconcile_confirmed_recycling_submissions()
    rows = list_rows_from_config(config)
    if resource == "reward-redemption-batches":
        attach_reward_batch_items(rows)
    return rows

def generated_admin_id(payload):
    base = payload.get("id") or payload.get("key") or payload.get("name") or payload.get("title") or payload.get("label") or "item"
    return slugify(base, "item") or f"item-{uuid.uuid4().hex[:8]}"

# Cột khóa ngoại được phép trống: chuỗi rỗng từ biểu mẫu nghĩa là "không chọn".
OPTIONAL_REFERENCE_COLUMNS = {
    "user_id",
    "bin_id",
    "category_id",
    "filter_waste_type_id",
    "corrected_waste_type_id",
    "reviewed_by",
}


def admin_write_value(payload, column):
    value = payload_value(payload, column)
    if column in OPTIONAL_REFERENCE_COLUMNS and isinstance(value, str) and not value.strip():
        return None
    return value


def save_admin_resource(resource, payload):
    config = admin_resource_config(resource)
    writable = config.get("writable", [])
    if "id" in writable and not payload_value(payload, "id"):
        payload = {**payload, "id": generated_admin_id(payload)}
    columns = [column for column in writable if payload_value(payload, column) is not None]
    if not columns:
        raise HTTPException(status_code=400, detail="Không có dữ liệu để lưu")

    placeholders = ", ".join(["%s"] * len(columns))
    column_sql = ", ".join(quote_identifier(column) for column in columns)
    values = [admin_write_value(payload, column) for column in columns]
    update_columns = [column for column in columns if column != "id"]
    update_sql = ", ".join(f"{quote_identifier(column)} = excluded.{quote_identifier(column)}" for column in update_columns)
    if "updated_at" in config["columns"]:
        update_sql = f"{update_sql}, updated_at = now()" if update_sql else "updated_at = now()"
    conflict_sql = f"do update set {update_sql}" if update_sql else "do nothing"
    query = f"""
        insert into {quote_identifier(config['table'])} ({column_sql})
        values ({placeholders})
        on conflict (id) {conflict_sql}
        returning {select_admin_columns(config)}
    """

    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(query, values)
            row = cursor.fetchone()
        connection.commit()
    return admin_row_to_json(config["columns"], row)


TRANSACTION_ONLY_ADMIN_RESOURCES = {
    "point-history",
    "recycling-submissions",
}


def validate_admin_resource_write(resource, payload):
    if resource in TRANSACTION_ONLY_ADMIN_RESOURCES:
        raise HTTPException(
            status_code=405,
            detail="Dữ liệu nghiệp vụ này chỉ được cập nhật qua transaction endpoint",
        )
    if resource == "users" and any(field in payload for field in {"points", "status"}):
        raise HTTPException(
            status_code=400,
            detail="Điểm và trạng thái tài khoản phải cập nhật qua endpoint chuyên dụng",
        )

def delete_admin_resource(resource, item_id):
    config = admin_resource_config(resource)
    database_url = require_database_url()
    # Ảnh riêng cần xóa sau khi commit (chỉ cho users)
    old_photo_url = None
    moment_images = []
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            if resource == "reward-categories":
                cursor.execute("select count(*) from rewards where category_id = %s", (item_id,))
                if int(cursor.fetchone()[0] or 0) > 0:
                    raise HTTPException(status_code=409, detail="Danh mục đang có quà tặng")
            if resource == "users":
                # Đọc avatar trong transaction để xóa file sau commit nếu là ảnh riêng
                cursor.execute("select avatar_key, avatar_url from users where id = %s", (item_id,))
                u = cursor.fetchone()
                if u and _is_own_photo(u[0], u[1]):
                    old_photo_url = u[1]
                moment_images = moments.delete_posts_of(connection, item_id)
            cursor.execute(
                f"delete from {quote_identifier(config['table'])} where id = %s returning id",
                (item_id,),
            )
            deleted = cursor.fetchone()
        connection.commit()
    if not deleted:
        raise HTTPException(status_code=404, detail="Không tìm thấy dữ liệu")
    if old_photo_url:
        _delete_profile_photo_file(old_photo_url)
    moments.delete_images(require_database_url, MOMENT_UPLOADS_DIR, moment_images)
    return {"ok": True}

REPORT_STUDENT_HEADERS = [
    ("fullName", "Họ tên"),
    ("studentCode", "Mã sinh viên"),
    ("faculty", "Khoa"),
    ("group", "Lớp"),
    ("contributionCount", "Số lần đóng góp"),
    ("totalPoints", "Tổng điểm"),
    ("rewardSummary", "Phần thưởng"),
]

def parse_report_date(value):
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10]).isoformat()
    except ValueError:
        raise HTTPException(status_code=400, detail="Ngày lọc không hợp lệ")

def student_code_from_user(student_code, email):
    cleaned = str(student_code or "").strip()
    if cleaned:
        return cleaned
    return str(email or "").split("@", 1)[0].strip()

def increment_day(day_map, day, key, amount=1):
    if not day:
        return
    if day not in day_map:
        day_map[day] = {
            "date": day,
            "contributions": 0,
            "activeStudents": 0,
            "studentIds": set(),
            "points": 0,
            "feedback": 0,
            "rewardRedemptions": 0,
        }
    day_map[day][key] += amount

def finalize_daily_rows(day_map):
    rows = []
    for day in sorted(day_map):
        row = day_map[day]
        rows.append({
            "date": row["date"],
            "contributions": row["contributions"],
            "activeStudents": len(row["studentIds"]),
            "points": row["points"],
            "feedback": row["feedback"],
            "rewardRedemptions": row["rewardRedemptions"],
        })
    return rows

CAMPUS_TIME_ZONE = "Asia/Ho_Chi_Minh"

def build_student_contribution_report(date_from=None, date_to=None):
    start = parse_report_date(date_from)
    end = parse_report_date(date_to)
    database_url = require_database_url()
    date_filter = """
        (%s::date is null or {field} >= %s::date)
        and (%s::date is null or {field} < (%s::date + interval '1 day'))
    """
    with business_connection(database_url) as connection:
        # ``::date`` follows the session time zone, which is UTC in the Docker image.
        # Reports count days on the campus calendar instead.
        with connection.cursor() as cursor:
            cursor.execute("select set_config('TimeZone', %s, true)", (CAMPUS_TIME_ZONE,))
        with connection.cursor() as cursor:
            cursor.execute(
                """
                select u.id, u.name, u.email, u.student_code, u.faculty_code,
                       coalesce(f.name, u."group", '') as faculty_name,
                       coalesce(u."group", '') as class_group,
                       u.points
                from users u
                left join faculties f on f.code = u.faculty_code
                where u.role = 'student'
                order by coalesce(u.student_code, u.email), u.name
                """
            )
            users = cursor.fetchall()
            cursor.execute(
                f"""
                select id, user_id, coalesce(verified_at, created_at)::date::text
                from recycling_submissions
                where status = 'POINT_CONFIRMED'
                  and {date_filter.format(field='coalesce(verified_at, created_at)')}
                """,
                (start, start, end, end),
            )
            submissions = cursor.fetchall()
            cursor.execute(
                f"""
                select id, user_id, points, timestamp::date::text
                from point_history
                where user_id is not null
                  and {date_filter.format(field='timestamp')}
                """,
                (start, start, end, end),
            )
            point_rows = cursor.fetchall()
            cursor.execute(
                f"""
                select id, timestamp::date::text
                from feedback
                where {date_filter.format(field='timestamp')}
                """,
                (start, start, end, end),
            )
            feedback_rows = cursor.fetchall()
            cursor.execute(
                f"""
                select b.id, b.student_id,
                       coalesce(string_agg(i.reward_title || ' x' || i.quantity::text, ', ' order by i.reward_title), '') as reward_summary,
                       coalesce(b.fulfilled_at, b.updated_at, b.created_at)::date::text
                from reward_redemption_batches b
                left join reward_redemption_items i on i.batch_id = b.id
                where b.status = 'fulfilled'
                  and {date_filter.format(field='coalesce(b.fulfilled_at, b.updated_at, b.created_at)')}
                group by b.id, b.student_id, coalesce(b.fulfilled_at, b.updated_at, b.created_at)
                """,
                (start, start, end, end),
            )
            reward_rows = cursor.fetchall()

    contribution_counts = {}
    point_totals = {}
    day_map = {}
    for _id, user_id, day in submissions:
        contribution_counts[user_id] = contribution_counts.get(user_id, 0) + 1
        increment_day(day_map, day, "contributions")
        if day:
            day_map[day]["studentIds"].add(user_id)
    for _id, user_id, points, day in point_rows:
        value = int(points or 0)
        point_totals[user_id] = point_totals.get(user_id, 0) + value
        increment_day(day_map, day, "points", value)
    for _id, day in feedback_rows:
        increment_day(day_map, day, "feedback")
    reward_summaries = {}
    for _id, user_id, reward_summary, day in reward_rows:
        if user_id and reward_summary:
            reward_summaries.setdefault(user_id, []).append(reward_summary)
        increment_day(day_map, day, "rewardRedemptions")

    student_rows = []
    for user_id, name, email, student_code, _faculty_code, faculty, class_group, _points in users:
        student_rows.append({
            "id": user_id,
            "fullName": name,
            "studentCode": student_code_from_user(student_code, email),
            "faculty": faculty or "",
            "group": class_group or "",
            "contributionCount": contribution_counts.get(user_id, 0),
            "totalPoints": point_totals.get(user_id, 0),
            "rewardSummary": ", ".join(reward_summaries.get(user_id, [])),
        })
    daily_rows = finalize_daily_rows(day_map)
    active_students = sum(1 for row in student_rows if row["contributionCount"] > 0)
    total_contributions = sum(row["contributionCount"] for row in student_rows)
    total_points = sum(row["totalPoints"] for row in student_rows)
    return {
        "filters": {"dateFrom": start or "", "dateTo": end or ""},
        "summary": {
            "totalContributions": total_contributions,
            "activeStudents": active_students,
            "totalPoints": total_points,
            "averageContributionsPerDay": round(total_contributions / len(daily_rows), 2) if daily_rows else 0,
        },
        "dailyRows": daily_rows,
        "studentRows": student_rows,
    }

def csv_safe_cell(value):
    """Chặn ô bắt đầu bằng ký tự công thức để bảng tính không tự chạy nội dung người dùng nhập."""
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value

def csv_bytes_from_rows(headers, rows):
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow([label for _key, label in headers])
    for row in rows:
        writer.writerow([csv_safe_cell(row.get(key, "")) for key, _label in headers])
    return ("\ufeff" + stream.getvalue()).encode("utf-8")

def xlsx_bytes_from_rows(headers, rows):
    def cell(value):
        return f'<c t="inlineStr"><is><t>{xml_escape(str(value or ""))}</t></is></c>'
    sheet_rows = [
        "<row>" + "".join(cell(label) for _key, label in headers) + "</row>",
        *["<row>" + "".join(cell(row.get(key, "")) for key, _label in headers) + "</row>" for row in rows],
    ]
    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<sheetData>{''.join(sheet_rows)}</sheetData></worksheet>"
    )
    workbook_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Diem ren luyen" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    workbook_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )
    content_types_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types_xml)
        archive.writestr("_rels/.rels", rels_xml)
        archive.writestr("xl/workbook.xml", workbook_xml)
        archive.writestr("xl/_rels/workbook.xml.rels", workbook_rels_xml)
        archive.writestr("xl/worksheets/sheet1.xml", sheet_xml)
    return buffer.getvalue()

@app.get("/api/admin/reports/student-contributions")
def admin_student_contribution_report(dateFrom: str | None = None, dateTo: str | None = None, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    return {"data": build_student_contribution_report(dateFrom, dateTo)}

@app.get("/api/admin/reports/student-contributions/export")
def admin_student_contribution_export(format: str = "csv", dateFrom: str | None = None, dateTo: str | None = None, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    report = build_student_contribution_report(dateFrom, dateTo)
    filename = f"eco-loop-diem-ren-luyen-{datetime.now().strftime('%Y%m%d-%H%M%S')}"
    if format.lower() == "xlsx":
        return Response(
            content=xlsx_bytes_from_rows(REPORT_STUDENT_HEADERS, report["studentRows"]),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{filename}.xlsx"'},
        )
    if format.lower() != "csv":
        raise HTTPException(status_code=400, detail="Định dạng xuất không hợp lệ")
    return Response(
        content=csv_bytes_from_rows(REPORT_STUDENT_HEADERS, report["studentRows"]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}.csv"'},
    )

def get_admin_bin_contents(bin_id):
    with business_connection(require_database_url()) as connection:
        return campus_operations.bin_contents(connection, bin_id)


def collect_admin_bin(actor_id, bin_id, payload):
    with business_connection(require_database_url()) as connection:
        return campus_operations.collect_bin(connection, actor_id, bin_id, str((payload or {}).get("note") or "").strip())


@app.get("/api/admin/bins/{bin_id}/contents")
def admin_bin_contents(bin_id: str, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    return {"data": get_admin_bin_contents(bin_id)}

@app.post("/api/admin/bins/{bin_id}/collect")
def admin_collect_bin(bin_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_admin_user(authorization)
    return {"data": collect_admin_bin(user["id"], bin_id, payload)}

@app.get("/api/admin/integrity/point-rates")
def admin_point_rates(authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    with business_connection(require_database_url()) as connection:
        rows = connection.execute(
            "select id, name, unit, point_per_unit, points_enabled, ai_training_class_for_waste(id, name) "
            "from waste_types order by name"
        ).fetchall()
        legacy = connection.execute(
            "select r.id, r.label, r.class_keys, r.points, r.enabled, w.id from point_rules r "
            "join waste_types w on legacy_rule_matches_waste(w.id, w.name, r.class_keys) order by r.id"
        ).fetchall()
    return {"data": [
        {"id": row[0], "label": row[1], "unit": row[2], "points": row[3], "enabled": row[4],
         "classKeys": [row[0], row[5]] if row[5] != "trash" or row[0] == "trash" else
                      [row[0], *dict.fromkeys(key for rule in legacy if rule[5] == row[0] for key in rule[2])],
         "binGroup": prediction_bin_group(row[5]),
         "legacyRules": [{"id": rule[0], "points": rule[3], "enabled": rule[4]}
                         for rule in legacy if rule[5] == row[0]]}
        for row in rows
    ]}


@app.post("/api/admin/integrity/point-rates")
def admin_save_point_rates(payload: dict, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    rates = payload.get("rates")
    if not isinstance(rates, list) or not rates or len(rates) > 500:
        raise HTTPException(400, "INVALID_POINT_RATES")
    seen = set()
    for rate in rates:
        if not isinstance(rate, dict) or not isinstance(rate.get("id"), str):
            raise HTTPException(400, "INVALID_POINT_RATES")
        if rate["id"] in seen or type(rate.get("points")) is not int or not 0 <= rate["points"] <= 1_000_000:
            raise HTTPException(400, "INVALID_POINT_RATES")
        if type(rate.get("enabled")) is not bool:
            raise HTTPException(400, "INVALID_POINT_RATES")
        seen.add(rate["id"])
    with business_connection(require_database_url()) as connection:
        for rate in sorted(rates, key=lambda item: item["id"]):
            row = connection.execute(
                "update waste_types set point_per_unit = %s, points_enabled = %s, updated_at = now() "
                "where id = %s returning id", (rate["points"], rate["enabled"], rate["id"]),
            ).fetchone()
            if not row:
                raise HTTPException(404, "INVALID_WASTE_TYPE")
    return admin_point_rates(authorization)


@app.get("/api/admin/integrity/risk-settings")
def admin_risk_settings(authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    with business_connection(require_database_url()) as connection:
        row = connection.execute(
            "select duplicate_image_enabled, max_item_quantity, max_kg_quantity, max_g_quantity, "
            "max_submissions_per_hour from risk_settings where id = 'default'"
        ).fetchone()
    keys = ["duplicateImageEnabled", "maxItemQuantity", "maxKgQuantity", "maxGQuantity", "maxSubmissionsPerHour"]
    return {"data": dict(zip(keys, [json_value(value) for value in row]))}


@app.post("/api/admin/integrity/risk-settings")
def admin_save_risk_settings(payload: RiskSettingsRequest, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    numbers = [payload.maxItemQuantity, payload.maxKgQuantity, payload.maxGQuantity, payload.maxSubmissionsPerHour]
    if any(not Decimal(str(value)).is_finite() or value < 0 or value > 1_000_000 for value in numbers):
        raise HTTPException(400, "INVALID_RISK_SETTINGS")
    with business_connection(require_database_url()) as connection:
        connection.execute(
            "update risk_settings set duplicate_image_enabled = %s, max_item_quantity = %s, "
            "max_kg_quantity = %s, max_g_quantity = %s, max_submissions_per_hour = %s, updated_at = now() where id = 'default'",
            (payload.duplicateImageEnabled, *numbers),
        )
    return admin_risk_settings(authorization)


@app.get("/api/admin/integrity/audit")
def admin_audit(resource: str = "", beforeId: int | None = None, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    with business_connection(require_database_url()) as connection:
        rows = connection.execute(
            "select a.id, a.actor_id, coalesce(u.name, p.name, '') as actor_name, a.action, a.resource, a.resource_id, "
            "a.reason, a.before_data, a.after_data, a.created_at "
            "from audit_logs a left join users u on u.id = a.actor_id "
            "left join recycling_partners p on a.actor_id = 'partner:' || p.id "
            "where (%s = '' or a.resource = %s) and (%s::bigint is null or a.id < %s) "
            "order by a.id desc limit 100", (resource, resource, beforeId, beforeId),
        ).fetchall()
    keys = ["id", "actorId", "actorName", "action", "resource", "resourceId", "reason", "beforeData", "afterData", "createdAt"]
    return {"data": [dict(zip(keys, [json_value(value) for value in row])) for row in rows],
            "nextBeforeId": rows[-1][0] if len(rows) == 100 else None}


@app.post("/api/admin/users/{user_id}/avatar-photo/remove")
def admin_remove_user_avatar_photo(user_id: str, payload: dict, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    return {"data": _do_admin_remove_user_photo(user_id, payload)}


@app.get("/api/admin/{resource}")
def admin_list_resource(resource: str, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    return {"data": list_admin_resource(resource)}

@app.post("/api/admin/point-adjustments")
def admin_adjust_points(payload: dict, authorization: str | None = Header(default=None)):
    user = require_admin_user(authorization)
    return {"data": adjust_manual_points_account(user["id"], payload)}

@app.post("/api/admin/{resource}")
def admin_save_resource(resource: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_admin_user(authorization)
    validate_admin_resource_write(resource, payload)
    if resource == "users":
        guard_own_admin_account(user, payload.get("id"), status=payload_value(payload, "status"), role=payload_value(payload, "role"))
    if resource == "reward-redemptions" and str(payload_value(payload, "status") or "").strip().lower() in {"rejected", "fulfilled", "expired", "cancelled"}:
        payload = {**payload, "reviewed_by": user["id"], "reviewed_at": payload_value(payload, "reviewed_at") or datetime.now(timezone.utc)}
    if resource == "predictions" and str(payload_value(payload, "status") or "").strip().lower() in {"approved", "rejected"}:
        payload = {**payload, "reviewed_by": user["id"], "reviewed_at": payload_value(payload, "reviewed_at") or datetime.now(timezone.utc)}
    try:
        return {"data": save_admin_resource(resource, payload)}
    except psycopg.Error as error:
        if "MISSION_HAS_PROGRESS" in str(error):
            raise HTTPException(409,"MISSION_HAS_PROGRESS") from error
        if isinstance(error,psycopg.errors.ForeignKeyViolation):
            raise HTTPException(400,"Dữ liệu liên quan không còn tồn tại. Hãy tải lại trang và chọn lại.") from error
        raise

@app.delete("/api/admin/{resource}/{item_id}")
def admin_delete_resource(resource: str, item_id: str, authorization: str | None = Header(default=None)):
    user = require_admin_user(authorization)
    if resource == "users":
        guard_own_admin_account(user, item_id, deleting=True)
    try:
        return delete_admin_resource(resource, item_id)
    except psycopg.Error as error:
        if "MISSION_HAS_PROGRESS" in str(error):
            raise HTTPException(409,"MISSION_HAS_PROGRESS") from error
        if isinstance(error,psycopg.errors.ForeignKeyViolation):
            raise HTTPException(409,"Dữ liệu đã có lịch sử sử dụng. Hãy chuyển sang tạm ngừng.") from error
        raise

def mission_with_progress(mission, progress):
    if not progress:
        return mission
    current = int(progress.get("current") or 0)
    target = max(1, int(mission.get("target") or 1))
    completed = bool(progress.get("completed")) or current >= target
    return {
        **mission,
        "current": min(target, current),
        "completed": completed,
        "status": "completed" if completed else mission.get("status", "active"),
        "actionLabel": "Xong" if completed else mission.get("actionLabel", "Tiếp tục"),
    }

def list_mobile_leaderboard_users():
    columns = ["id", "name", "group", "points", "avatar_key", "avatar_url", "badges"]
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                select id, name, "group", points, avatar_key, avatar_url, badges
                from users
                where role = 'student' and status = 'active'
                order by points desc, name asc
                """
            )
            return [admin_row_to_json(columns, row) for row in cursor.fetchall()]


@share_connection()
def load_mobile_initial_data(user):
    reconcile_confirmed_recycling_submissions()
    progress_rows = list_rows_from_config(USER_MISSIONS_CONFIG, "user_id = %s", (user["id"],))
    progress_by_mission = {row["missionId"]: row for row in progress_rows}
    missions = [
        mission_with_progress(mission, progress_by_mission.get(mission["id"]))
        for mission in list_rows_from_config(ADMIN_RESOURCES["missions"])
    ]
    role = str(user.get("role") or "").strip().lower()
    user_id = user["id"]

    if role == "student":
        predictions = list_rows_from_config(ADMIN_RESOURCES["predictions"], "user_id = %s", (user_id,))
        submissions = list_rows_from_config(ADMIN_RESOURCES["recycling-submissions"], "user_id = %s", (user_id,))
        point_transactions = list_rows_from_config(POINT_HISTORY_CONFIG, "user_id = %s", (user_id,))
        feedbacks = list_rows_from_config(ADMIN_RESOURCES["feedback"], "user_id = %s", (user_id,))
        reward_redemptions = list_rows_from_config(ADMIN_RESOURCES["reward-redemptions"], "user_id = %s", (user_id,))
        reward_redemptions.extend(list_mobile_reward_batches(user_id))
        reward_redemptions.sort(key=lambda r: r.get("requestedAt") or "", reverse=True)
        proof_images = list_rows_from_config(
            ADMIN_RESOURCES["proof-images"],
            "submission_id in (select id from recycling_submissions where user_id = %s)",
            (user_id,),
        )
        qr_scan_logs = []
    elif role == "volunteer":
        predictions = []
        submissions = list_rows_from_config(
            ADMIN_RESOURCES["recycling-submissions"],
            "verified_by = %s or (status = 'CREATED' and bin_id in "
            "(select bin_id from duty_shifts where volunteer_id=%s and status in ('scheduled','checked_in') and ends_at>now()))",
            (user_id,user_id),
        )
        point_transactions = []
        feedbacks = []
        reward_redemptions = []
        proof_images = list_rows_from_config(
            ADMIN_RESOURCES["proof-images"],
            "submission_id in (select id from recycling_submissions where verified_by = %s)",
            (user_id,),
        )
        qr_scan_logs = list_rows_from_config(ADMIN_RESOURCES["qr-scan-logs"], "scanned_by = %s", (user_id,))
    else:
        predictions = list_rows_from_config(ADMIN_RESOURCES["predictions"])
        submissions = list_rows_from_config(ADMIN_RESOURCES["recycling-submissions"])
        point_transactions = list_rows_from_config(POINT_HISTORY_CONFIG)
        feedbacks = list_rows_from_config(ADMIN_RESOURCES["feedback"])
        reward_redemptions = list_rows_from_config(ADMIN_RESOURCES["reward-redemptions"])
        reward_redemptions.extend(list_mobile_reward_batches())
        reward_redemptions.sort(key=lambda r: r.get("requestedAt") or "", reverse=True)
        proof_images = list_rows_from_config(ADMIN_RESOURCES["proof-images"])
        qr_scan_logs = list_rows_from_config(ADMIN_RESOURCES["qr-scan-logs"])

    return {
        "users": list_mobile_leaderboard_users() if role in {"student", "volunteer"} else list_rows_from_config(ADMIN_RESOURCES["users"]),
        "stations": list_rows_from_config(ADMIN_RESOURCES["bins"]),
        "wasteTypes": list_rows_from_config(ADMIN_RESOURCES["waste-types"]),
        "predictions": predictions,
        "submissions": submissions,
        "pointTransactions": point_transactions,
        "feedbacks": feedbacks,
        "missions": missions,
        "rewards": list_rows_from_config(ADMIN_RESOURCES["rewards"]),
        "rewardCategories": list_rows_from_config(ADMIN_RESOURCES["reward-categories"]),
        "rewardRedemptions": reward_redemptions,
        "proofImages": proof_images,
        "qrScanLogs": qr_scan_logs,
        "avatarOptions": list_avatar_presets(),
    }

def update_mobile_user_avatar(user_id, avatar_key):
    if not isinstance(avatar_key, str) or not avatar_key.strip():
        raise HTTPException(status_code=400, detail="Ảnh đại diện không hợp lệ")
    database_url = require_database_url()
    # URL ảnh riêng cũ cần xóa sau commit (nếu có)
    old_own_photo_url = None
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("select key, image_url from avatar_presets where key = %s", (avatar_key,))
            avatar = cursor.fetchone()
            if not avatar:
                raise HTTPException(status_code=404, detail="Không tìm thấy avatar")
            # Khóa hàng để đọc avatar hiện tại an toàn
            cursor.execute(
                "select avatar_key, avatar_url from users where id = %s for update",
                (user_id,),
            )
            current = cursor.fetchone()
            if not current:
                raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản")
            if _is_own_photo(current[0], current[1]):
                old_own_photo_url = current[1]
            cursor.execute(
                """
                update users
                set avatar_key = %s, avatar_url = %s, updated_at = now()
                where id = %s
                returning id
                """,
                (avatar[0], avatar[1], user_id),
            )
            row = cursor.fetchone()
        connection.commit()
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản")
    # Xóa ảnh riêng cũ sau khi DB commit thành công
    if old_own_photo_url:
        _delete_profile_photo_file(old_own_photo_url)
    return get_user_account(row[0])

def prediction_bin_group(class_name, fallback="Khác"):
    groups = {
        "battery": "Pin / nguy hại",
        "biological": "Hữu cơ",
        "cardboard": "Tái chế",
        "glass": "Tái chế",
        "metal": "Tái chế",
        "paper": "Tái chế",
        "plastic": "Tái chế",
        "clothes": "Còn lại",
        "shoes": "Còn lại",
        "trash": "Còn lại",
    }
    return groups.get(str(class_name or "").strip().lower(), fallback)

def save_mobile_prediction(user, payload):
    prediction_id = str(payload.get("id") or f"pred-{uuid.uuid4()}")
    class_name = str(payload.get("className") or payload.get("class") or "").strip().lower()
    if not class_name:
        raise HTTPException(status_code=400, detail="Thiếu kết quả phân loại")
    confidence = max(0, min(1, float(payload.get("confidence") or 0)))
    source = str(payload.get("source") or "upload").strip().lower()
    if source not in {"upload", "camera", "mobile"}:
        source = "upload"
    bin_group = str(payload.get("binGroup") or payload.get("bin_group") or prediction_bin_group(class_name)).strip()
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                insert into predictions (id, class, confidence, source, bin_group, status, user_id, bin_id, image_name, image_url, thumbnail_url)
                values (%s, %s, %s, %s, %s, 'pending', %s, %s, %s, %s, %s)
                returning id, class, confidence, source, timestamp, bin_group, status, user_id, bin_id, image_name, image_url, thumbnail_url
                """,
                (
                    prediction_id,
                    class_name,
                    confidence,
                    source,
                    bin_group,
                    user["id"],
                    payload.get("binId") or payload.get("bin_id"),
                    payload.get("imageName") or payload.get("image_name"),
                    payload.get("imageUrl") or payload.get("imageUri") or payload.get("image_url"),
                    payload.get("thumbnailUrl") or payload.get("thumbnail_url"),
                ),
            )
            row = cursor.fetchone()
        connection.commit()
    return admin_row_to_json(ADMIN_RESOURCES["predictions"]["columns"], row)

def save_mobile_feedback(user, payload):
    category = str(payload.get("type") or payload.get("category") or "other").strip()
    message = str(payload.get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="Thiếu nội dung phản hồi")
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        key, digest, existing = daily_tools.client_request(connection, user["id"], payload, "feedback", {
            "category": category, "message": message, "binId": payload.get("stationId") or payload.get("binId"),
        })
        if existing:
            with connection.cursor() as cursor:
                cursor.execute("select " + select_admin_columns(ADMIN_RESOURCES["feedback"]) + " from feedback where id=%s", (existing,))
                row = cursor.fetchone()
            if not row:
                raise HTTPException(409, "CLIENT_RESOURCE_REMOVED")
            return admin_row_to_json(ADMIN_RESOURCES["feedback"]["columns"], row)
        with connection.cursor() as cursor:
            cursor.execute(
                """
                insert into feedback (id, user_id, user_name, category, message, status, priority, bin_id)
                values (%s, %s, %s, %s, %s, 'unread', 'medium', %s)
                returning id, user_id, user_name, category, message, status, priority, bin_id, admin_note, resolved_at, timestamp, created_at
                """,
                (str(uuid.uuid4()), user["id"], user.get("name") or "Eco-loop user", category, message, payload.get("stationId") or payload.get("binId")),
            )
            row = cursor.fetchone()
            cursor.execute(
                "select apply_mission_event(%s, 'feedback_created', %s, null, 1)",
                (user["id"], row[0]),
            )
        daily_tools.remember_request(connection,user["id"],"feedback",key,digest,row[0])
        connection.commit()
    return admin_row_to_json(ADMIN_RESOURCES["feedback"]["columns"], row)

def correct_prediction(prediction_id, admin_id, payload):
    corrected_class = str(payload.get("correctedClass") or payload.get("corrected_class") or "").strip()
    if not corrected_class or not re.fullmatch(r"[A-Za-z0-9_-]+", corrected_class):
        raise HTTPException(status_code=400, detail="Nhãn AI không hợp lệ")
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("select id, image_url, class, user_id, bin_id from predictions where id=%s", (prediction_id,))
            prediction = cursor.fetchone()
            if not prediction:
                raise HTTPException(status_code=404, detail="Không tìm thấy prediction")
            sample_id = str(uuid.uuid4())
            image_url = str(prediction[1] or "")
            source = (UPLOADS_DIR / image_url.removeprefix("/uploads/")).resolve() if image_url.startswith("/uploads/") else None
            if not source or not source.is_file() or source.is_relative_to(TRAINING_DATASET_DIR):
                raise HTTPException(status_code=400, detail="Prediction chưa có ảnh server hợp lệ để export")
            destination_dir = (TRAINING_DATASET_DIR / corrected_class).resolve()
            if not destination_dir.is_relative_to(TRAINING_DATASET_DIR.resolve()):
                raise HTTPException(status_code=400, detail="Đường dẫn dataset không hợp lệ")
            digest = hashlib.sha256(source.read_bytes()).hexdigest()[:16]
            destination = destination_dir / f"reviewed-{digest}{source.suffix.lower()}"
            cursor.execute("insert into ai_training_samples (id, prediction_id, original_class, corrected_class, corrected_by, note, annotation_status, image_path, export_class) values (%s,%s,%s,%s,%s,%s,'reviewed',%s,%s) returning id", (sample_id, prediction[0], prediction[2] or "", corrected_class, admin_id, str(payload.get("note") or "").strip(), str(source), corrected_class))
            if not destination.exists():
                destination_dir.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, destination)
                cursor.execute("update ai_training_samples set annotation_status='exported', exported_at=now(), image_path=%s where id=%s", (str(destination), sample_id))
            connection.commit()
    return {"id": sample_id, "predictionId": prediction_id, "originalClass": prediction[2], "correctedClass": corrected_class, "exportedPath": str(destination)}

def update_feedback_status(feedback_id, payload, admin_id):
    status = str(payload.get("status") or "").strip().lower()
    if status not in {"unread", "in_progress", "resolved", "rejected"}:
        raise HTTPException(status_code=400, detail="Trạng thái phản hồi không hợp lệ")
    note = payload_value(payload, "admin_note")
    # Chỉ ghi đè ghi chú khi yêu cầu có gửi ghi chú, để đổi trạng thái không làm mất ghi chú cũ.
    note = None if note is None else str(note).strip()
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("update feedback set status=%s, admin_note=coalesce(%s::text, admin_note), resolved_at=case when %s='resolved' then now() else resolved_at end where id=%s returning id, user_id, user_name, category, message, status, priority, bin_id, admin_note, resolved_at, timestamp, created_at", (status, note, status, feedback_id))
            row = cursor.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Không tìm thấy phản hồi")
            if status == "resolved":
                cursor.execute(
                    """
                    select apply_mission_event(user_id, 'feedback_bin_full_resolved', id, null, 1)
                    from feedback
                    where id = %s and category = 'bin_full' and user_id is not null
                    """,
                    (feedback_id,),
                )
            connection.commit()
    return admin_row_to_json(ADMIN_RESOURCES["feedback"]["columns"], row)

def advance_mobile_mission(user_id, mission_id):
    raise HTTPException(
        status_code=405,
        detail="Tiến độ nhiệm vụ chỉ được cập nhật từ sự kiện nghiệp vụ backend",
    )

def request_mobile_reward(user_id, reward_id):
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute("select title, cost_points, stock from rewards where id = %s and status = 'active'", (reward_id,))
            reward = cursor.fetchone()
            if not reward:
                raise HTTPException(status_code=404, detail="Không tìm thấy phần thưởng")
            cursor.execute("select points from users where id = %s for update", (user_id,))
            user_points = cursor.fetchone()
            if not user_points:
                raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản")
            if reward[2] is not None and int(reward[2]) < 1:
                raise HTTPException(status_code=409, detail="Phần thưởng đã hết hàng")
            if int(user_points[0] or 0) < int(reward[1] or 0):
                raise HTTPException(status_code=400, detail="Không đủ Ecopoint để đổi phần thưởng")
            cursor.execute(
                """
                insert into reward_redemptions (id, user_id, reward_id, reward_label, cost_points, status)
                values (%s, %s, %s, %s, %s, 'pending')
                returning id, user_id, reward_id, reward_label, cost_points, status, requested_at, reviewed_at, admin_note
                """,
                (str(uuid.uuid4()), user_id, reward_id, reward[0], reward[1]),
            )
            row = cursor.fetchone()
        connection.commit()
    return admin_row_to_json(ADMIN_RESOURCES["reward-redemptions"]["columns"], row)

@app.get("/api/mobile/initial-data")
def mobile_initial_data(authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    data = load_mobile_initial_data(user)
    if user["role"] == "volunteer":
        with business_connection(require_database_url()) as connection:
            data.update(campus_operations.volunteer_data(connection, user["id"]))
    return {**data, "currentUser": user}

@app.patch("/api/mobile/users/me/avatar")
def mobile_update_avatar(payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    return {"user": update_mobile_user_avatar(user["id"], payload.get("avatarKey") or payload.get("avatar_key"))}

@app.post("/api/mobile/users/me/avatar/photo")
async def mobile_upload_avatar_photo(
    file: UploadFile = File(...),
    authorization: str | None = Header(default=None),
):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    content = await read_limited_upload(file)
    return {"user": await upload_profile_photo(user["id"], content)}

@app.delete("/api/mobile/users/me/avatar/photo")
def mobile_delete_avatar_photo(authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    return {"user": delete_own_profile_photo(user["id"])}

@app.post("/api/mobile/predictions", status_code=201)
def mobile_save_prediction(payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    return {"data": save_mobile_prediction(user, payload)}

@app.post("/api/mobile/feedback", status_code=201)
def mobile_save_feedback(payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    return {"data": save_mobile_feedback(user, payload)}

@app.patch("/api/admin/feedback/{feedback_id}")
def admin_update_feedback(feedback_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_admin_user(authorization)
    return {"data": update_feedback_status(feedback_id, payload, user["id"])}

@app.post("/api/admin/predictions/{prediction_id}/correct")
def admin_correct_prediction(prediction_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_admin_user(authorization)
    return {"data": correct_prediction(prediction_id, user["id"], payload)}

@app.post("/api/mobile/missions/{mission_id}/advance")
def mobile_advance_mission(mission_id: str, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student"})
    return {"data": advance_mobile_mission(user["id"], mission_id)}

@app.post("/api/mobile/reward-redemptions", status_code=201)
def mobile_request_reward(payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student"})
    return {"data": create_reward_redemption_batch_account(user["id"], payload)}

@app.post("/api/mobile/reward-redemptions/scan")
def mobile_scan_reward_redemption(payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"volunteer", "admin"})
    return {"data": scan_reward_redemption_batch_account(user["id"], payload)}

@app.post("/api/mobile/reward-redemptions/{batch_id}/cancel")
def mobile_cancel_reward_redemption(batch_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student"})
    return {"data": cancel_reward_redemption_batch_account(user["id"], batch_id, payload)}

@app.post("/api/admin/reward-redemption-batches/{batch_id}/finalize")
def admin_finalize_reward_redemption(batch_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_admin_user(authorization)
    return {"data": finalize_reward_redemption_batch_account(user["id"], batch_id, payload)}

def normalize_json_result(value):
    if isinstance(value, str):
        return json.loads(value)
    return value

POSTGRES_BUSINESS_ERROR_STATUS = {
    "SUBMISSION_NOT_FOUND": 404,
    "BIN_NOT_FOUND": 404,
    "WASTE_TYPE_NOT_FOUND": 404,
    "INVALID_STUDENT": 400,
    "INVALID_VOLUNTEER": 400,
    "VOLUNTEER_DUTY_REQUIRED": 403,
    "INVALID_QUANTITY": 400,
    "INVALID_STATION": 400,
    "INVALID_WASTE_TYPE": 400,
    "INVALID_SUBMISSION_STATUS": 400,
    "SUBMISSION_ACTOR_MISMATCH": 403,
    "PROOF_IMAGE_REQUIRED": 400,
    "REWARD_ITEMS_REQUIRED": 400,
    "ACTIVE_REWARD_BATCH_EXISTS": 409,
    "REWARD_NOT_FOUND": 404,
    "REWARD_OUT_OF_STOCK": 409,
    "DUPLICATE_REWARD_ITEM": 400,
    "REWARD_TOTAL_INVALID": 400,
    "INVALID_REWARD_QUANTITY": 400,
    "INVALID_REDEMPTION_ACTOR": 403,
    "REWARD_BATCH_NOT_FOUND": 404,
    "REWARD_BATCH_ALREADY_PROCESSED": 409,
    "REWARD_BATCH_EXPIRED": 409,
    "INSUFFICIENT_POINTS": 400,
    "INVALID_REDEMPTION_STATUS": 400,
    "INVALID_MANUAL_POINT_ACTOR": 403,
    "INVALID_MANUAL_POINT": 400,
    "RISK_REVIEW_REQUIRED": 409,
    "REVIEW_REASON_REQUIRED": 400,
    "USER_NOT_FOUND": 404,
    "POINT_BALANCE_WOULD_BE_NEGATIVE": 400,
}

def postgres_business_error_code(error):
    message = str(error or "").strip().splitlines()[0] if str(error or "").strip() else ""
    return message.strip()

def call_postgres_json_function(function_name, args):
    database_url = require_database_url()
    placeholders = ", ".join(["%s"] * len(args))
    try:
        with business_connection(database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute(f"select {function_name}({placeholders})", args)
                row = cursor.fetchone()
            connection.commit()
    except Exception as error:
        error_code = postgres_business_error_code(error)
        if error_code in POSTGRES_BUSINESS_ERROR_STATUS:
            raise HTTPException(status_code=POSTGRES_BUSINESS_ERROR_STATUS[error_code], detail=error_code) from error
        raise
    return normalize_json_result(row[0])

def qr_payload_value(payload, camel_name, snake_name=None, default=None):
    if camel_name in payload:
        return payload[camel_name]
    if snake_name and snake_name in payload:
        return payload[snake_name]
    return default


def require_positive_decimal(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise HTTPException(status_code=400, detail="INVALID_QUANTITY")
    try:
        quantity = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise HTTPException(status_code=400, detail="INVALID_QUANTITY")
    if not quantity.is_finite() or quantity <= 0:
        raise HTTPException(status_code=400, detail="INVALID_QUANTITY")
    if quantity > 100000:
        raise HTTPException(status_code=400, detail="Số lượng không được vượt quá 100.000")
    return quantity

def create_recycling_submission_account(user_id, payload):
    quantity = require_positive_decimal(qr_payload_value(payload, "quantity"))
    proof_image_url = qr_payload_value(payload, "proofImageUrl", "proof_image_url", default="")
    if not str(proof_image_url or "").strip():
        raise HTTPException(status_code=400, detail="PROOF_IMAGE_REQUIRED")
    proof_hash = ""
    image_path = unquote(urlparse(str(proof_image_url)).path)
    if image_path.startswith("/uploads/"):
        source = (UPLOADS_DIR / image_path.removeprefix("/uploads/")).resolve()
        if source.is_relative_to(UPLOADS_DIR.resolve()) and source.is_file():
            proof_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    arguments = [
        user_id, qr_payload_value(payload,"binId","bin_id"),
        qr_payload_value(payload,"wasteTypeId","waste_type_id"), quantity,
        proof_image_url, proof_hash, qr_payload_value(payload,"predictionId","prediction_id",default=""),
    ]
    if payload.get("clientOwnerId", user_id) != user_id:
        raise HTTPException(409,"CLIENT_ACCOUNT_CHANGED")
    if payload.get("clientRequestId") is not None:
        try:
            with business_connection(require_database_url()) as connection:
                key,digest,existing = daily_tools.client_request(connection,user_id,payload,"submission",{
                    "binId":arguments[1],"wasteTypeId":arguments[2],"quantity":str(quantity.normalize()),
                    "proof":proof_hash or proof_image_url,"predictionId":arguments[6],
                })
                if existing:
                    with connection.cursor() as cursor:
                        cursor.execute("select " + select_admin_columns(ADMIN_RESOURCES["recycling-submissions"]) + " from recycling_submissions where id=%s",(existing,))
                        row=cursor.fetchone()
                    if not row:
                        raise HTTPException(409,"CLIENT_RESOURCE_REMOVED")
                    return admin_row_to_json(ADMIN_RESOURCES["recycling-submissions"]["columns"],row)
                result=daily_tools.one(connection,"select create_recycling_submission(%s,%s,%s,%s,%s,%s,%s) as result",arguments)["result"]
                daily_tools.remember_request(connection,user_id,"submission",key,digest,result["id"])
                return result
        except psycopg.Error as error:
            code=postgres_business_error_code(error)
            if code in POSTGRES_BUSINESS_ERROR_STATUS:
                raise HTTPException(POSTGRES_BUSINESS_ERROR_STATUS[code],code) from error
            raise
    return call_postgres_json_function(
        "create_recycling_submission",
        [
            user_id,
            qr_payload_value(payload, "binId", "bin_id"),
            qr_payload_value(payload, "wasteTypeId", "waste_type_id"),
            quantity,
            proof_image_url,
            proof_hash,
            qr_payload_value(payload, "predictionId", "prediction_id", default=""),
        ],
    )

def create_reward_redemption_batch_account(user_id, payload):
    items = payload.get("items") or [{"rewardId": payload.get("rewardId"), "quantity": payload.get("quantity", 1)}]
    database_url = require_database_url()
    try:
        with business_connection(database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute("select create_reward_redemption_batch(%s, %s::jsonb, %s)", [user_id, json.dumps(items), 15])
                row = cursor.fetchone()
            connection.commit()
    except Exception as error:
        error_code = postgres_business_error_code(error)
        if error_code in POSTGRES_BUSINESS_ERROR_STATUS:
            raise HTTPException(status_code=POSTGRES_BUSINESS_ERROR_STATUS[error_code], detail=error_code) from error
        raise
    return normalize_json_result(row[0])

def scan_reward_redemption_batch_account(actor_id, payload):
    result = call_postgres_json_function("scan_reward_redemption_batch", [qr_payload_value(payload, "qrToken", "qr_token"), actor_id])
    error_code = result.get("error") if isinstance(result, dict) else None
    if error_code in POSTGRES_BUSINESS_ERROR_STATUS:
        raise HTTPException(status_code=POSTGRES_BUSINESS_ERROR_STATUS[error_code], detail=error_code)
    return result

def finalize_reward_redemption_batch_account(actor_id, batch_id, payload):
    result = call_postgres_json_function("finalize_reward_redemption_batch", [batch_id, actor_id, payload.get("status"), payload.get("note", "")])
    rows = list_mobile_reward_batches()
    batch = next((row for row in rows if row.get("id") == batch_id), None)
    return {**(batch or {}), **result}

def cancel_reward_redemption_batch_account(student_id, batch_id, payload):
    database_url = require_database_url()
    try:
        with business_connection(database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    select student_id, status
                    from reward_redemption_batches
                    where id = %s
                    for update
                    """,
                    (batch_id,),
                )
                row = cursor.fetchone()
                if not row or row[0] != student_id:
                    raise HTTPException(status_code=404, detail="REWARD_BATCH_NOT_FOUND")
                if row[1] != "pending":
                    raise HTTPException(status_code=400, detail="INVALID_REDEMPTION_STATUS")
                cursor.execute(
                    """
                    update reward_redemption_batches
                    set status = 'cancelled', updated_at = now()
                    where id = %s
                    """,
                    (batch_id,),
                )
            connection.commit()
    except HTTPException:
        raise
    rows = list_mobile_reward_batches(student_id)
    batch = next((row for row in rows if row.get("id") == batch_id), None)
    return batch or {"id": batch_id, "status": "cancelled", "studentId": student_id}

def adjust_manual_points_account(admin_id, payload):
    return call_postgres_json_function("adjust_manual_points", [payload.get("userId") or payload.get("user_id"), admin_id, payload.get("points"), payload.get("reason"), payload.get("referenceType", "manual_point"), payload.get("referenceId", "")])

def scan_recycling_submission_account(volunteer_id, payload):
    result = call_postgres_json_function(
        "scan_recycling_qr",
        [
            qr_payload_value(payload, "qrToken", "qr_token"),
            volunteer_id,
            qr_payload_value(payload, "stationId", "station_id"),
        ],
    )
    submission_id = result.get("submissionId")
    if submission_id and not result.get("submission"):
        rows = list_rows_from_config(
            ADMIN_RESOURCES["recycling-submissions"],
            "id = %s",
            (submission_id,),
        )
        if rows:
            result["submission"] = rows[0]
    submission = result.get("submission") or {}
    if submission.get("verifiedBy") == volunteer_id:
        # Sent with the scan so the review form opens complete instead of growing at the next refresh.
        photos = list_rows_from_config(ADMIN_RESOURCES["proof-images"], "submission_id = %s", (submission["id"],))
        if photos:
            result["proofImage"] = photos[0]
    return result

def archive_ai_correction_for_submission(submission_id, actor_id):
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                select s.prediction_id, s.corrected_class, s.corrected_waste_type_id,
                       p.class, pi.id, pi.image_url, pi.note
                from recycling_submissions s
                join predictions p on p.id = s.prediction_id
                join lateral (
                  select id, image_url, note
                  from proof_images
                  where submission_id = s.id and status <> 'rejected'
                  order by captured_at desc
                  limit 1
                ) pi on true
                where s.id = %s and nullif(s.corrected_class, '') is not null
                """,
                (submission_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None

            prediction_id, corrected_class, corrected_waste_type_id, original_class, proof_id, image_url, proof_note = row
            raw_url = str(image_url or "")
            if not raw_url.startswith("/uploads/"):
                return None
            if raw_url.startswith("/uploads/proofs/"):
                uploads_root = PROOF_UPLOADS_DIR.resolve()
                source = (uploads_root / raw_url.removeprefix("/uploads/proofs/")).resolve()
            elif raw_url.startswith("/uploads/predictions/"):
                uploads_root = PREDICTION_UPLOADS_DIR.resolve()
                source = (uploads_root / raw_url.removeprefix("/uploads/predictions/")).resolve()
            else:
                uploads_root = UPLOADS_DIR.resolve()
                source = (uploads_root / raw_url.removeprefix("/uploads/")).resolve()
            try:
                source.relative_to(uploads_root)
            except ValueError:
                return None
            if not source.is_file():
                return None

            normalized_class = str(corrected_class or "").strip().lower()
            if not re.fullmatch(r"[a-z0-9_-]+", normalized_class):
                return None
            destination_root = TRAINING_DATASET_DIR.resolve()
            destination_dir = (destination_root / normalized_class).resolve()
            try:
                destination_dir.relative_to(destination_root)
            except ValueError:
                return None

            digest = hashlib.sha256(source.read_bytes()).hexdigest()[:16]
            suffix = source.suffix.lower()
            if suffix not in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}:
                suffix = ".jpg"
            destination = destination_dir / f"submission-{digest}{suffix}"
            destination_dir.mkdir(parents=True, exist_ok=True)
            if not destination.exists():
                shutil.copy2(source, destination)

            cursor.execute(
                """
                select id from ai_training_samples
                where submission_id = %s and proof_id = %s and corrected_class = %s
                limit 1
                """,
                (submission_id, proof_id, normalized_class),
            )
            existing = cursor.fetchone()
            if existing:
                return {"id": existing[0], "exportedPath": str(destination)}

            sample_id = str(uuid.uuid4())
            cursor.execute(
                """
                insert into ai_training_samples
                  (id, prediction_id, submission_id, proof_id, original_class, corrected_class,
                   corrected_waste_type_id, corrected_by, note, annotation_status, image_path,
                   exported_at, export_class)
                values (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'exported', %s, now(), %s)
                """,
                (
                    sample_id,
                    prediction_id,
                    submission_id,
                    proof_id,
                    original_class or "",
                    normalized_class,
                    corrected_waste_type_id,
                    actor_id,
                    proof_note or "AI correction sau khi xác nhận minh chứng",
                    str(destination),
                    normalized_class,
                ),
            )
        connection.commit()
    return {"id": sample_id, "exportedPath": str(destination)}

def confirm_recycling_submission_account(volunteer_id, submission_id, payload):
    actual_quantity = require_positive_decimal(
        qr_payload_value(payload, "actualQuantity", "actual_quantity")
    )
    result = call_postgres_json_function(
        "confirm_recycling_submission",
        [
            submission_id,
            volunteer_id,
            actual_quantity,
            qr_payload_value(payload, "note", default=""),
        ],
    )
    archive_ai_correction_for_submission(submission_id, volunteer_id)
    submission = next(
        (row for row in list_rows_from_config(ADMIN_RESOURCES["recycling-submissions"], "id = %s", (submission_id,)) if row.get("id") == submission_id),
        None,
    )
    point = next(
        (row for row in list_rows_from_config(POINT_HISTORY_CONFIG, "submission_id = %s", (submission_id,)) if row.get("submissionId") == submission_id),
        None,
    )
    return {**result, "submission": submission, "point": point}

def reject_recycling_submission_account(volunteer_id, submission_id, payload):
    return call_postgres_json_function(
        "reject_recycling_submission",
        [submission_id, volunteer_id, qr_payload_value(payload, "note", default="")],
    )

def review_recycling_submission_account(volunteer_id, submission_id, payload):
    return call_postgres_json_function(
        "request_recycling_review",
        [submission_id, volunteer_id, qr_payload_value(payload, "note", default="")],
    )

def to_proof_image(row):
    proof_id, submission_id, uploaded_by, image_url, image_hash, captured_at, verification_code, status, note = row
    return {
        "id": proof_id,
        "submissionId": submission_id,
        "uploadedBy": uploaded_by,
        "imageUrl": image_url,
        "imageHash": image_hash,
        "capturedAt": captured_at.isoformat() if captured_at else None,
        "verificationCode": verification_code,
        "status": status,
        "note": note,
    }

def require_submission_actor(submission_id, actor):
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "select status, verified_by from recycling_submissions where id = %s",
                (submission_id,),
            )
            submission = cursor.fetchone()
    if not submission:
        raise HTTPException(status_code=404, detail="Không tìm thấy giao dịch rác")
    if actor.get("role") != "admin" and submission[1] != actor.get("id"):
        raise HTTPException(status_code=403, detail="SUBMISSION_ACTOR_MISMATCH")
    if submission[0] not in {"QR_SCANNED", "PENDING_REVIEW"}:
        raise HTTPException(status_code=400, detail="INVALID_SUBMISSION_STATUS")


@backup_service.coordinate_uploads(get_database_url)
def save_submission_proof_image(submission_id, file_name, content_type, content, note="", actor=None):
    if not str(content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="File minh chứng phải là ảnh")
    if not content:
        raise HTTPException(status_code=400, detail="File minh chứng trống")
    require_submission_actor(submission_id, actor or {})

    PROOF_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    proof_dir = PROOF_UPLOADS_DIR / slugify(submission_id, "submission")
    proof_dir.mkdir(parents=True, exist_ok=True)
    storage_name = f"{int(time.time() * 1000)}-{safe_upload_file_name(file_name)}"
    storage_path = proof_dir / storage_name
    storage_path.write_bytes(content)
    image_url = f"/uploads/proofs/{proof_dir.name}/{storage_name}"
    image_hash = hashlib.sha256(content).hexdigest()

    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                insert into proof_images (id, submission_id, uploaded_by, image_url, image_hash, verification_code, status, note)
                values (%s, %s, %s, %s, %s, %s, 'pending', %s)
                returning id, submission_id, uploaded_by, image_url, image_hash, captured_at, verification_code, status, note
                """,
                (str(uuid.uuid4()), submission_id, actor.get("id") if actor else None, image_url, image_hash, image_hash[:12], str(note or "")),
            )
            row = cursor.fetchone()
        connection.commit()
    archive_ai_correction_for_submission(submission_id, actor.get("id") if actor else None)
    return to_proof_image(row)

@backup_service.coordinate_uploads(get_database_url)
def save_prediction_upload(file_name, content_type, content):
    if not str(content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="File phân loại phải là ảnh")
    if not content:
        raise HTTPException(status_code=400, detail="File phân loại trống")

    PREDICTION_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    date_dir = PREDICTION_UPLOADS_DIR / time.strftime("%Y-%m-%d")
    date_dir.mkdir(parents=True, exist_ok=True)
    storage_name = f"{uuid.uuid4().hex}-{safe_upload_file_name(file_name)}"
    storage_path = date_dir / storage_name
    storage_path.write_bytes(content)
    return {
        "imageName": file_name or storage_name,
        "imageUrl": f"/uploads/predictions/{date_dir.name}/{storage_name}",
        "thumbnailUrl": "",
    }

@app.post("/api/mobile/recycling-submissions", status_code=201)
def mobile_create_recycling_submission(payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student"})
    return {"data": create_recycling_submission_account(user["id"], payload)}

@app.post("/api/mobile/recycling-submissions/scan")
def mobile_scan_recycling_submission(payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"volunteer", "admin"})
    return {"data": scan_recycling_submission_account(user["id"], payload)}

@app.post("/api/mobile/recycling-submissions/{submission_id}/proof")
async def mobile_upload_recycling_proof(
    submission_id: str,
    note: str = Form(""),
    file: UploadFile = File(...),
    authorization: str | None = Header(default=None),
):
    user = require_role_user(authorization, {"volunteer", "admin"})
    content = await read_limited_upload(file)
    return {"data": save_submission_proof_image(submission_id, file.filename, file.content_type, content, note, user)}

@app.post("/api/uploads/predictions", status_code=201)
async def upload_prediction_image(file: UploadFile = File(...), authorization: str | None = Header(default=None), x_client_owner_id: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    if x_client_owner_id is not None and x_client_owner_id != user["id"]:
        raise HTTPException(409,"CLIENT_ACCOUNT_CHANGED")
    content = await read_limited_upload(file)
    return {"data": save_prediction_upload(file.filename, file.content_type, content)}

@app.post("/api/mobile/recycling-submissions/{submission_id}/confirm")
def mobile_confirm_recycling_submission(submission_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"volunteer", "admin"})
    return {"data": confirm_recycling_submission_account(user["id"], submission_id, payload)}

@app.post("/api/mobile/recycling-submissions/{submission_id}/reject")
def mobile_reject_recycling_submission(submission_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"volunteer", "admin"})
    return {"data": reject_recycling_submission_account(user["id"], submission_id, payload)}

@app.post("/api/mobile/recycling-submissions/{submission_id}/review")
def mobile_review_recycling_submission(submission_id: str, payload: dict, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"volunteer", "admin"})
    return {"data": review_recycling_submission_account(user["id"], submission_id, payload)}


def slugify(value, fallback="avatar"):
    text = unicodedata.normalize("NFD", str(value or fallback))
    text = "".join(char for char in text if unicodedata.category(char) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D").lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text[:64] or fallback


def safe_upload_file_name(file_name):
    raw_name = str(file_name or "avatar.png").strip() or "avatar.png"
    suffix = Path(raw_name).suffix.lower()
    if suffix not in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}:
        suffix = ".png"
    stem = slugify(Path(raw_name).stem, "avatar")
    return f"{stem}{suffix}"


def to_avatar_preset(row):
    key, label, image_url, created_at, updated_at = row
    return {
        "key": key,
        "label": label,
        "imageUrl": image_url,
        "createdAt": created_at.isoformat() if created_at else None,
        "updatedAt": updated_at.isoformat() if updated_at else None,
    }


def list_avatar_presets():
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                select key, label, image_url, created_at, updated_at
                from avatar_presets
                order by label asc, key asc
                """
            )
            return [to_avatar_preset(row) for row in cursor.fetchall()]


def resolve_avatar_key(key, label):
    # Seeded avatars have keys such as UTEHY_AVATAR_TECH; only a new avatar gets a slug.
    sent_key = str(key or "").strip()
    if sent_key:
        with business_connection(require_database_url()) as connection:
            with connection.cursor() as cursor:
                cursor.execute("select key from avatar_presets where key = %s", (sent_key,))
                if cursor.fetchone():
                    return sent_key
    return slugify(key or label, "avatar")


def rename_avatar_preset(key, label):
    with business_connection(require_database_url()) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                """
                update avatar_presets set label = %s, updated_at = now()
                where key = %s
                returning key, label, image_url, created_at, updated_at
                """,
                (label, key),
            )
            row = cursor.fetchone()
        connection.commit()
    if not row:
        raise HTTPException(status_code=400, detail="Chọn ảnh cho avatar mới")
    return to_avatar_preset(row)


@backup_service.coordinate_uploads(get_database_url)
def save_avatar_preset(key, label, file_name, content_type, content):
    preset_label = str(label or "").strip()
    if not preset_label:
        raise HTTPException(status_code=400, detail="Thiếu mã avatar hoặc tên avatar")
    preset_key = resolve_avatar_key(key, preset_label)
    if content is None:
        return rename_avatar_preset(preset_key, preset_label)
    if not str(content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="File avatar phải là ảnh")
    if not content:
        raise HTTPException(status_code=400, detail="File avatar trống")

    AVATAR_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    folder = slugify(preset_key, "avatar")
    preset_dir = AVATAR_UPLOADS_DIR / folder
    preset_dir.mkdir(parents=True, exist_ok=True)
    storage_name = f"{int(time.time() * 1000)}-{safe_upload_file_name(file_name)}"
    storage_path = preset_dir / storage_name
    storage_path.write_bytes(content)
    image_url = f"/uploads/avatars/{folder}/{storage_name}"

    database_url = require_database_url()
    old_image_url = None
    try:
        with business_connection(database_url) as connection:
            with connection.cursor() as cursor:
                # Read the old image_url before update so we can clean up the file (w2-2)
                cursor.execute(
                    "select image_url from avatar_presets where key = %s for update",
                    (preset_key,),
                )
                old_row = cursor.fetchone()
                old_image_url = old_row[0] if old_row else None
                cursor.execute(
                    """
                    insert into avatar_presets (key, label, image_url, updated_at)
                    values (%s, %s, %s, now())
                    on conflict (key) do update
                    set label = excluded.label,
                        image_url = excluded.image_url,
                        updated_at = now()
                    returning key, label, image_url, created_at, updated_at
                    """,
                    (preset_key, preset_label, image_url),
                )
                row = cursor.fetchone()
                # Update the snapshot URL in every user that uses this preset (w2-1)
                cursor.execute(
                    "update users set avatar_url = %s where avatar_key = %s",
                    (image_url, preset_key),
                )
            connection.commit()
    except Exception:
        # DB write failed: remove the newly written file so it does not leak (w2-2).
        # A failed cleanup must not hide the database error that caused it.
        try:
            delete_avatar_upload(image_url)
        except OSError:
            pass
        raise
    # After a successful commit delete the previous upload if the image changed (w2-2)
    if old_image_url and old_image_url != image_url:
        delete_avatar_upload(old_image_url)
    return to_avatar_preset(row)


@backup_service.coordinate_uploads(get_database_url)
def delete_avatar_upload(image_url):
    raw_path = unquote(urlparse(str(image_url or "")).path)
    prefix = "/uploads/avatars/"
    if not raw_path.startswith(prefix):
        return

    relative_path = raw_path[len(prefix):].replace("\\", "/")
    parts = [part for part in relative_path.split("/") if part not in ("", ".", "..")]
    if len(parts) < 2:
        return

    root = AVATAR_UPLOADS_DIR.resolve()
    target = (root / Path(*parts)).resolve()
    try:
        target.relative_to(root)
    except ValueError:
        return

    if target.is_file():
        target.unlink()
        try:
            target.parent.rmdir()
        except OSError:
            pass


@backup_service.coordinate_uploads(get_database_url)
def delete_avatar_preset(key):
    database_url = require_database_url()
    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            # Remove dangling references in users before deleting the preset (w2-3)
            cursor.execute(
                "update users set avatar_key = null, avatar_url = null where avatar_key = %s",
                (key,),
            )
            cursor.execute(
                "delete from avatar_presets where key = %s returning key, image_url",
                (key,),
            )
            deleted = cursor.fetchone()
        connection.commit()
    if not deleted:
        raise HTTPException(status_code=404, detail="Không tìm thấy avatar")
    delete_avatar_upload(deleted[1])
    return {"ok": True}


# ---------------- ẢNH ĐẠI DIỆN RIÊNG ----------------

PROFILE_PHOTO_PREFIX = "/uploads/profile-photos/"


def _is_own_photo(avatar_key, avatar_url):
    """Kiểm tra ảnh hiện tại có phải ảnh riêng của người dùng không."""
    if avatar_key:
        return False
    path = urlparse(str(avatar_url or "")).path
    return PROFILE_PHOTO_PREFIX in path


@backup_service.coordinate_uploads(get_database_url)
def _delete_profile_photo_file(avatar_url):
    """Xóa file ảnh riêng, an toàn với path traversal và URL tuyệt đối.

    Luôn được gọi sau khi cơ sở dữ liệu đã commit, nên lỗi ổ đĩa chỉ được ghi lại:
    báo lỗi 500 lúc này sẽ khiến người dùng tưởng thao tác chưa thành công.
    """
    raw_path = unquote(urlparse(str(avatar_url or "")).path)
    if PROFILE_PHOTO_PREFIX not in raw_path:
        return
    idx = raw_path.find(PROFILE_PHOTO_PREFIX)
    relative = raw_path[idx + len(PROFILE_PHOTO_PREFIX):].replace("\\", "/")
    parts = [p for p in relative.split("/") if p not in ("", ".", "..")]
    if not parts:
        return
    root = PROFILE_PHOTO_UPLOADS_DIR.resolve()
    target = (root / Path(*parts)).resolve()
    try:
        target.relative_to(root)
    except ValueError:
        return
    try:
        target.unlink(missing_ok=True)
    except OSError as error:
        print(f"[ERROR] Could not delete profile photo {target.name}:", error)


def _process_profile_photo_bytes(content):
    """Xử lý ảnh bằng PIL – CPU-heavy, chạy trong thread pool."""
    from PIL import ImageOps as _ImageOps
    buf = io.BytesIO(content)
    try:
        img = Image.open(buf)
        fmt = (img.format or "").upper()
        if fmt not in {"JPEG", "PNG", "WEBP"}:
            raise HTTPException(400, "INVALID_AVATAR_IMAGE")
        w, h = img.size
        # Từ chối trước khi giải mã toàn bộ pixel để tránh tốn bộ nhớ
        if w * h > 50_000_000:
            raise HTTPException(413, "AVATAR_IMAGE_TOO_LARGE")
        img.load()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(400, "INVALID_AVATAR_IMAGE")

    # Xoay theo EXIF rồi loại bỏ EXIF
    try:
        img = _ImageOps.exif_transpose(img)
    except Exception:
        pass

    # Dẹt kênh alpha lên nền trắng
    if img.mode == "P":
        img = img.convert("RGBA")
    if img.mode in ("RGBA", "LA"):
        bg = Image.new("RGB", img.size, (255, 255, 255))
        bg.paste(img, mask=img.split()[-1])
        img = bg
    elif img.mode != "RGB":
        img = img.convert("RGB")

    # Cắt giữa thành hình vuông
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    img = img.crop((left, top, left + side, top + side))

    # Thay đổi kích thước tối đa 512×512
    if side > 512:
        img = img.resize((512, 512), Image.LANCZOS)

    # Mã hoá lại thành JPEG, không có metadata
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=85)
    return out.getvalue()


@backup_service.coordinate_uploads(get_database_url)
def _save_profile_photo_to_disk_and_db(user_id, processed_bytes):
    """Ghi file → cập nhật DB → commit → xóa file cũ."""
    PROFILE_PHOTO_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    file_name = f"{uuid.uuid4().hex}.jpg"
    new_path = PROFILE_PHOTO_UPLOADS_DIR / file_name
    new_url = f"/uploads/profile-photos/{file_name}"
    new_path.write_bytes(processed_bytes)

    old_own_url = None
    try:
        with business_connection(require_database_url()) as connection:
            with connection.cursor() as cursor:
                # Khóa hàng để tránh hai lượt upload song song để lại file mồ côi
                cursor.execute(
                    "select avatar_key, avatar_url from users where id = %s for update",
                    (user_id,),
                )
                current = cursor.fetchone()
                if not current:
                    raise HTTPException(404, "Không tìm thấy tài khoản")
                if _is_own_photo(current[0], current[1]):
                    old_own_url = current[1]
                cursor.execute(
                    """
                    update users set avatar_key = NULL, avatar_url = %s, updated_at = now()
                    where id = %s
                    returning id
                    """,
                    (new_url, user_id),
                )
                if not cursor.fetchone():
                    raise HTTPException(404, "Không tìm thấy tài khoản")
            connection.commit()
    except Exception:
        # DB thất bại: xóa file mới vừa ghi để không rò rỉ
        try:
            new_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise

    # Commit thành công: xóa file ảnh riêng cũ
    if old_own_url:
        _delete_profile_photo_file(old_own_url)
    return get_user_account(user_id)


async def upload_profile_photo(user_id, content):
    """Xử lý và lưu ảnh đại diện riêng; cả hai bước chạy ngoài vòng lặp sự kiện."""
    processed = await asyncio.to_thread(_process_profile_photo_bytes, content)
    return await asyncio.to_thread(_save_profile_photo_to_disk_and_db, user_id, processed)


@backup_service.coordinate_uploads(get_database_url)
def delete_own_profile_photo(user_id):
    """Xóa ảnh đại diện riêng của người dùng (nếu có)."""
    with business_connection(require_database_url()) as connection:
        with connection.cursor() as cursor:
            cursor.execute(
                "select avatar_key, avatar_url from users where id = %s for update",
                (user_id,),
            )
            current = cursor.fetchone()
            if not current:
                raise HTTPException(404, "Không tìm thấy tài khoản")
            if not _is_own_photo(current[0], current[1]):
                # Không phải ảnh riêng: không thay đổi gì, vẫn trả về user
                connection.rollback()
                return get_user_account(user_id)
            old_url = current[1]
            cursor.execute(
                """
                update users set avatar_key = NULL, avatar_url = NULL, updated_at = now()
                where id = %s returning id
                """,
                (user_id,),
            )
        connection.commit()
    _delete_profile_photo_file(old_url)
    return get_user_account(user_id)


@backup_service.coordinate_uploads(get_database_url)
def _do_admin_remove_user_photo(user_id, payload):
    """Admin gỡ ảnh riêng của người dùng, ghi audit log và gửi thông báo."""
    reason = str(payload.get("reason") or "").strip()
    if len(reason) < 3 or len(reason) > 500:
        raise HTTPException(400, "Lý do phải từ 3 đến 500 ký tự")

    database_url = require_database_url()
    old_url = None

    with business_connection(database_url) as connection:
        with connection.cursor() as cursor:
            # Đặt lý do vào session để trigger audit ghi lại
            cursor.execute("select set_config('ecoloop.reason', %s, true)", (reason,))
            cursor.execute(
                "select avatar_key, avatar_url from users where id = %s for update",
                (user_id,),
            )
            user_row = cursor.fetchone()
            if not user_row:
                raise HTTPException(404, "USER_NOT_FOUND")
            avatar_key, avatar_url = user_row
            if not _is_own_photo(avatar_key, avatar_url):
                raise HTTPException(409, "AVATAR_PHOTO_NOT_FOUND")
            old_url = avatar_url
            cursor.execute(
                """
                update users set avatar_key = NULL, avatar_url = NULL, updated_at = now()
                where id = %s
                returning id, name, email, role, "group", points, status, student_code,
                          faculty_code, phone_number, avatar_key, avatar_url, badges,
                          created_at, updated_at
                """,
                (user_id,),
            )
            updated = cursor.fetchone()
            # Gửi thông báo cho người dùng (event_key duy nhất cho mỗi lần gỡ)
            event_key = f"users:photo_removed:{user_id}:{uuid.uuid4().hex}"
            cursor.execute(
                "select notify_user(%s, %s, %s, %s, %s, %s, %s)",
                (
                    user_id,
                    event_key,
                    "users",
                    "Ảnh đại diện đã bị gỡ",
                    f"Ảnh đại diện của bạn đã bị quản trị viên gỡ. Lý do: {reason}",
                    "users",
                    user_id,
                ),
            )
        connection.commit()

    # Xóa file sau khi DB commit thành công
    if old_url:
        _delete_profile_photo_file(old_url)

    return admin_row_to_json(ADMIN_RESOURCES["users"]["columns"], updated)


@app.get("/api/avatar-presets")
def avatar_presets_index(authorization: str | None = Header(default=None)):
    require_role_user(authorization, {"student", "volunteer", "admin"})
    return list_avatar_presets()


@app.post("/api/avatar-presets")
async def avatar_presets_create(
    key: str = Form(...),
    label: str = Form(...),
    file: UploadFile | None = File(default=None),
    authorization: str | None = Header(default=None),
):
    require_admin_user(authorization)
    if file is None:
        return save_avatar_preset(key, label, None, None, None)
    content = await read_limited_upload(file)
    return save_avatar_preset(key, label, file.filename, file.content_type, content)


@app.delete("/api/avatar-presets/{key}")
def avatar_presets_delete(key: str, authorization: str | None = Header(default=None)):
    require_admin_user(authorization)
    return delete_avatar_preset(key)


# ---------------- PREDICTION ROUTE ----------------
@app.post("/predict")
async def predict(file: UploadFile = File(...), authorization: str | None = Header(default=None)):
    require_role_user(authorization, {"student", "volunteer", "admin"})
    image_bytes = await read_limited_upload(file)
    return predict_image_bytes(image_bytes)

@app.post("/predict/jobs")
async def create_prediction_job(file: UploadFile = File(...), authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    cleanup_ai_jobs()
    ensure_ai_workers()
    if ai_queue.full():
        return JSONResponse(status_code=429, content={"error": "AI queue is full"})

    job_id = str(uuid.uuid4())
    now = time.time()
    ai_jobs[job_id] = {
        "job_id": job_id,
        "status": "queued",
        "image_bytes": await read_limited_upload(file),
        "created_at": now,
        "updated_at": now,
        "user_id": user["id"],
    }
    position = ai_queue.qsize() + 1
    await ai_queue.put(job_id)
    return JSONResponse(status_code=202, content={
        "job_id": job_id,
        "status": "queued",
        "position": position,
        "poll_url": f"/predict/jobs/{job_id}",
    })

@app.get("/predict/jobs/{job_id}")
async def get_prediction_job(job_id: str, authorization: str | None = Header(default=None)):
    user = require_role_user(authorization, {"student", "volunteer", "admin"})
    cleanup_ai_jobs()
    job = ai_jobs.get(job_id)
    if not job:
        return JSONResponse(status_code=404, content={"error": "AI job not found"})
    if job.get("user_id") != user["id"] and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Không có quyền xem AI job này")

    payload = {"job_id": job_id, "status": job["status"]}
    if job["status"] == "done":
        payload.update({"class": job["class"], "confidence": job["confidence"]})
        for field in ('modelVersion','inferenceId'):
            if field in job: payload[field]=job[field]
    elif job["status"] == "failed":
        payload.update({"error": job.get("error", "AI processing failed")})
    return payload

@app.get("/predict/queue")
async def get_prediction_queue():
    cleanup_ai_jobs()
    counts = {"queued": 0, "processing": 0, "done": 0, "failed": 0}
    for job in ai_jobs.values():
        status = job.get("status")
        if status in counts:
            counts[status] += 1
    return {**counts, "max_size": AI_QUEUE_MAX_SIZE, "workers": AI_QUEUE_WORKERS}


# ---------------- AI CHATBOT ROUTE ----------------
@app.post("/chat")
async def chat(request: ChatRequest):

    message = request.message.strip()
    if not message:
        return {"reply": "Message is required"}

    try:
        reply = ask_local_ai(message)
        return {"reply": reply}

    except Exception as e:
        return {"reply": f"AI error: {str(e)}"}


# ---------------- LOCAL RUN ONLY ----------------
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
