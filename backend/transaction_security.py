"""Persistent login sessions and one-use email password recovery."""

import hashlib
import hmac
import os
import secrets
import smtplib
import ssl
import uuid
from email.message import EmailMessage

import psycopg
from fastapi import HTTPException


def issue_session(database_url, user, sign_token, password, verify_password):
    session_id = str(uuid.uuid4())
    with psycopg.connect(database_url) as connection:
        account = connection.execute(
            "select password_hash, status, role from users where id = %s for update", (user["id"],),
        ).fetchone()
        if not account or account[1] != "active" or not verify_password(password, account[0]):
            raise HTTPException(401, "INVALID_CREDENTIALS")
        connection.execute(
            "insert into auth_sessions (id, user_id, expires_at) values (%s, %s, now() + interval '7 days')",
            (session_id, user["id"]),
        )
    return sign_token({"sub": user["id"], "role": account[2], "sid": session_id})


def require_session(database_url, payload):
    if not payload.get("sid"):
        raise HTTPException(401, "SESSION_EXPIRED")
    with psycopg.connect(database_url) as connection:
        row = connection.execute(
            "select 1 from auth_sessions where id = %s and user_id = %s "
            "and revoked_at is null and expires_at > now()",
            (payload["sid"], payload["sub"]),
        ).fetchone()
    if not row:
        raise HTTPException(401, "SESSION_EXPIRED")


def revoke_session(database_url, payload):
    with psycopg.connect(database_url) as connection:
        connection.execute(
            "update auth_sessions set revoked_at = now() where id = %s and user_id = %s and revoked_at is null",
            (payload.get("sid"), payload["sub"]),
        )


def smtp_ready():
    return bool(os.getenv("SMTP_HOST", "").strip() and os.getenv("SMTP_FROM", "").strip())


def send_recovery_email(email, code):
    message = EmailMessage()
    message["Subject"] = "Khôi phục mật khẩu Eco-loop Campus"
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = email
    message.set_content(
        f"Mã khôi phục mật khẩu của bạn là {code}.\n"
        "Mã có hiệu lực 15 phút và chỉ dùng một lần.\n"
        "Nếu bạn không yêu cầu khôi phục, hãy bỏ qua email này."
    )
    use_ssl = os.getenv("SMTP_SSL", "false").lower() == "true"
    port = int(os.getenv("SMTP_PORT", "465" if use_ssl else "587"))
    smtp_class = smtplib.SMTP_SSL if use_ssl else smtplib.SMTP
    options = {"timeout": 10}
    if use_ssl:
        options["context"] = ssl.create_default_context()
    with smtp_class(os.environ["SMTP_HOST"], port, **options) as server:
        if not use_ssl:
            server.starttls(context=ssl.create_default_context())
        if os.getenv("SMTP_USERNAME"):
            server.login(os.environ["SMTP_USERNAME"], os.environ.get("SMTP_PASSWORD", ""))
        server.send_message(message)


def email_digest(email):
    return hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()


def code_digest(request_id, code):
    return hashlib.sha256(f"{request_id}:{code}".encode("utf-8")).hexdigest()


def request_recovery(database_url, email):
    if not smtp_ready():
        raise HTTPException(503, "EMAIL_SERVICE_UNAVAILABLE")
    email = email.strip().lower()
    digest = email_digest(email)
    with psycopg.connect(database_url) as connection:
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s, 0))", (digest,))
        count = connection.execute(
            "select count(*) from password_reset_requests where email_digest = %s "
            "and created_at > now() - interval '15 minutes'", (digest,),
        ).fetchone()[0]
        # Same response for unknown accounts and throttled requests.
        if count >= 3:
            return
        user = connection.execute(
            "select id from users where lower(email) = %s and status = 'active' for update", (email,),
        ).fetchone()
        request_id = str(uuid.uuid4())
        code = f"{secrets.randbelow(100_000_000):08d}"
        connection.execute(
            "update password_reset_requests set consumed_at = now() "
            "where email_digest = %s and consumed_at is null", (digest,),
        )
        connection.execute(
            "insert into password_reset_requests (id, email_digest, user_id, code_hash, expires_at) "
            "values (%s, %s, %s, %s, now() + interval '15 minutes')",
            (request_id, digest, user[0] if user else None, code_digest(request_id, code)),
        )
        if user:
            try:
                send_recovery_email(email, code)
            except (OSError, smtplib.SMTPException, ValueError) as error:
                raise HTTPException(503, "EMAIL_SERVICE_UNAVAILABLE") from error


def redeem_recovery(database_url, email, code, new_password, hash_password):
    digest = email_digest(email)
    accepted = False
    with psycopg.connect(database_url) as connection:
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s, 0))", (digest,))
        # Match the users -> sessions/reset-requests lock order of password changes.
        connection.execute("select id from users where lower(email) = %s for update", (email.strip().lower(),))
        row = connection.execute(
            "select id, user_id, code_hash, attempts from password_reset_requests "
            "where email_digest = %s and consumed_at is null and expires_at > now() "
            "order by created_at desc limit 1 for update", (digest,),
        ).fetchone()
        if row and row[3] < 5:
            connection.execute("update password_reset_requests set attempts = attempts + 1 where id = %s", (row[0],))
            if row[1] and hmac.compare_digest(row[2], code_digest(row[0], code.strip())):
                connection.execute("select set_config('ecoloop.actor_id', %s, true)", (row[1],))
                connection.execute("select set_config('ecoloop.reason', 'Khôi phục mật khẩu qua email', true)")
                user = connection.execute(
                    "update users set password_hash = %s, updated_at = now() where id = %s "
                    "and status = 'active' returning id", (hash_password(new_password), row[1]),
                ).fetchone()
                accepted = bool(user)
                connection.execute("update password_reset_requests set consumed_at = now() where id = %s", (row[0],))
        # Failed attempts must commit so repeated invalid codes exhaust the budget.
    if not accepted:
        raise HTTPException(400, "INVALID_RESET_CODE")
