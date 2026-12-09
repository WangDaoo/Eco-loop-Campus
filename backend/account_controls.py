"""Account edits always address an existing identity; privileges stay transactional."""

import re
from fastapi import HTTPException
from campus_operations import one, query


def update_existing_user(connection, payload, columns, to_json):
    user_id = payload.get("id")
    if not isinstance(user_id, str) or not user_id.strip():
        raise HTTPException(400, "USER_ID_REQUIRED")
    one(
        connection,
        "select id from users where id=%s for update",
        (user_id,),
        "USER_NOT_FOUND",
    )
    aliases = {
        "studentCode": "student_code",
        "facultyCode": "faculty_code",
        "phoneNumber": "phone_number",
        "avatarKey": "avatar_key",
        "avatarUrl": "avatar_url",
    }
    allowed = {
        "name",
        "email",
        "role",
        "group",
        "student_code",
        "faculty_code",
        "phone_number",
        "avatar_key",
        "avatar_url",
    }
    fields = {
        aliases.get(key, key): value
        for key, value in payload.items()
        if aliases.get(key, key) in allowed and value is not None
    }
    if not fields:
        raise HTTPException(400, "Không có dữ liệu để lưu")
    if any(not isinstance(value, str) for value in fields.values()):
        raise HTTPException(400, "INVALID_USER_PROFILE")
    if "name" in fields:
        if (
            not isinstance(fields["name"], str)
            or not fields["name"].strip()
            or len(fields["name"]) > 200
        ):
            raise HTTPException(400, "INVALID_USER_NAME")
        fields["name"] = fields["name"].strip()
    if "role" in fields and fields["role"] not in {
        "student",
        "teacher",
        "volunteer",
        "admin",
    }:
        raise HTTPException(400, "INVALID_USER_ROLE")
    if "email" in fields:
        if not isinstance(fields["email"], str) or not re.fullmatch(
            r"[^\s@]+@[^\s@]+\.[^\s@]+", fields["email"].strip()
        ):
            raise HTTPException(400, "INVALID_USER_EMAIL")
        fields["email"] = fields["email"].strip().lower()
        if query(
            connection,
            "select id from users where lower(email)=%s and id<>%s",
            (fields["email"], user_id),
        ):
            raise HTTPException(409, "EMAIL_ALREADY_EXISTS")
    quoted = lambda name: '"' + name.replace('"', '""') + '"'
    assignments = ",".join(quoted(name) + "=%s" for name in fields)
    returning = ",".join(quoted(name) for name in columns)
    with connection.cursor() as cursor:
        cursor.execute(
            f"update users set {assignments},updated_at=now() where id=%s returning {returning}",
            [*fields.values(), user_id],
        )
        return to_json(columns, cursor.fetchone())
