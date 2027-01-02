"""Khoảnh khắc: a photo feed shown at once, with reports, mutes and admin review."""

import base64
from datetime import datetime
import io
from pathlib import Path
import re
import threading
import uuid

from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile
from PIL import Image, ImageOps

from backup_service import coordinate_uploads
from campus_operations import camelize, one, query

PAGE_SIZE = 10
ADMIN_PAGE_SIZE = 20
POSTS_PER_DAY = 10
REPORTS_TO_HOLD = 3
CAPTION_LIMIT = 500
MAX_PIXELS = 50_000_000
LONG_SIDE = 1280
REPORT_REASONS = {"inappropriate", "privacy", "spam", "harassment", "other"}
# Một ảnh 50 triệu điểm chiếm khoảng 200 MB khi giải mã, nên chỉ xử lý hai ảnh một lúc.
decoding_slots = threading.BoundedSemaphore(2)

POST_COLUMNS = (
    "m.id,m.caption,m.image_path,m.image_width,m.image_height,m.status,m.moderation_note,m.created_at,"
    'u.id as author_id,u.name as author_name,u."group" as author_group,u.role as author_role,u.avatar_url,'
    "(select count(*) from moment_likes l where l.moment_id=m.id) as like_count"
)
# Báo cáo còn chờ xem là báo cáo gửi sau lần quản trị viên xem gần nhất.
OPEN_REPORT = "r.moment_id=m.id and (m.moderated_at is null or r.created_at>m.moderated_at)"
ADMIN_FILTERS = {
    "reported": f"(m.status='held' or (m.status='published' and exists(select 1 from moment_reports r where {OPEN_REPORT})))",
    "published": "m.status='published'",
    "hidden": "m.status='hidden'",
}


def clean_text(value, limit, error):
    """Trim the text, and refuse what PostgreSQL cannot store (NUL, lone surrogates)."""
    try:
        if not isinstance(value, str) or "\x00" in value:
            raise ValueError()
        value.encode("utf-8")
    except ValueError:
        raise HTTPException(400, "INVALID_MOMENT")
    value = value.strip()
    if len(value) > limit:
        raise HTTPException(400, error)
    return value


def required_reason(payload):
    note = clean_text(payload.get("note", ""), 500, "MOMENT_REASON_REQUIRED")
    if len(note) < 3:
        raise HTTPException(400, "MOMENT_REASON_REQUIRED")
    return note


def encode_cursor(row):
    return base64.urlsafe_b64encode(
        f"{row['created_at'].isoformat()}|{row['id']}".encode()
    ).decode()


def decode_cursor(value):
    try:
        moment, _, identity = (
            base64.urlsafe_b64decode(value.encode()).decode().partition("|")
        )
        created_at = datetime.fromisoformat(moment)
        if created_at.tzinfo is None or not re.fullmatch(r"[\w-]{1,100}", identity):
            raise ValueError()
        return created_at, identity
    except ValueError:
        raise HTTPException(400, "INVALID_MOMENT_CURSOR")


def read_page(connection, columns, where, params, before, size):
    """Newest first. The cursor is a position, so new posts never shift later pages."""
    if before:
        where += " and (m.created_at,m.id)<(%s,%s)"
        params = (*params, *decode_cursor(before))
    rows = query(
        connection,
        f"select {columns} from moments m join users u on u.id=m.user_id "
        f"where {where} order by m.created_at desc,m.id desc limit {size + 1}",
        params,
    )
    page = rows[:size]
    return page, encode_cursor(page[-1]) if len(rows) > size else None


def present(row):
    """The public shape of a post: never an email, a phone number or a student code."""
    return {
        "id": row["id"],
        "caption": row["caption"],
        "imageUrl": f"/uploads/moments/{row['image_path']}",
        "imageWidth": row["image_width"],
        "imageHeight": row["image_height"],
        "status": row["status"],
        "moderationNote": row["moderation_note"],
        "createdAt": row["created_at"].isoformat(),
        "author": {
            "id": row["author_id"],
            "name": row["author_name"],
            "group": row["author_group"],
            "role": row["author_role"],
            "avatarUrl": row["avatar_url"],
        },
        "likeCount": row["like_count"],
    }


def process_image(content):
    """Return (jpeg bytes, width, height): upright, at most 1280 px, without EXIF or GPS."""
    try:
        image = Image.open(io.BytesIO(content))
        if image.format not in {"JPEG", "PNG", "WEBP"}:
            raise HTTPException(400, "INVALID_MOMENT_IMAGE")
        # Kiểm tra kích thước trước khi giải mã để không tốn bộ nhớ.
        if image.width * image.height > MAX_PIXELS:
            raise HTTPException(413, "MOMENT_IMAGE_TOO_LARGE")
        with decoding_slots:
            image.draft(None, (LONG_SIDE, LONG_SIDE))
            image.load()
            image = ImageOps.exif_transpose(image)
            image.thumbnail((LONG_SIDE, LONG_SIDE), Image.LANCZOS)
            if image.mode in {"P", "PA", "LA", "RGBA"}:
                image = image.convert("RGBA")
                flat = Image.new("RGB", image.size, (255, 255, 255))
                flat.paste(image, mask=image.getchannel("A"))
                image = flat
            image = image.convert("RGB")
            output = io.BytesIO()
            # exif rỗng: Pillow không tự chép lại EXIF của ảnh gốc.
            image.save(output, format="JPEG", quality=82, optimize=True, exif=b"")
        return output.getvalue(), image.width, image.height
    except HTTPException:
        raise
    except Image.DecompressionBombError:
        raise HTTPException(413, "MOMENT_IMAGE_TOO_LARGE")
    except Exception:
        raise HTTPException(400, "INVALID_MOMENT_IMAGE")


def delete_posts_of(connection, user_id):
    """Delete the account's posts inside the caller's transaction; return their image names."""
    # Khoá tài khoản để không có bài mới chen vào giữa lúc đọc tên ảnh và lúc xoá.
    query(connection, "select id from users where id=%s for update", (user_id,))
    rows = query(
        connection, "delete from moments where user_id=%s returning image_path", (user_id,)
    )
    return [row["image_path"] for row in rows]


def delete_images(getdb, folder, names):
    """Call after the commit: a disk error is logged, because the post is already gone."""
    if not names:
        return

    @coordinate_uploads(getdb)
    def remove():
        for name in names:
            try:
                (folder / Path(name).name).unlink(missing_ok=True)
            except OSError as error:
                print(f"[ERROR] Could not delete moment image {name}:", error)

    remove()


def notify_author(connection, post, event, title, body):
    query(
        connection,
        "select notify_user(%s,%s,'moments',%s,%s,'moments',%s)",
        (post["user_id"], f"moment:{post['id']}:{event}", title, body, post["id"]),
    )


def notify_admins(connection, post, event, title, body):
    query(
        connection,
        "select notify_admins(%s,'moments',%s,%s,'moments',%s)",
        (f"moment:{post['id']}:{event}", title, body, post["id"]),
    )


def build_router(require_admin, require_role, connect, getdb, folder, max_bytes):
    router = APIRouter()

    def actor(auth):
        return require_role(auth, {"student", "volunteer", "admin"})

    def visible(connection, post_id, statuses=("published",), lock="key share"):
        return one(
            connection,
            "select m.* from moments m join users u on u.id=m.user_id "
            f"where m.id=%s and m.status=any(%s) and u.status='active' for {lock} of m",
            (post_id, list(statuses)),
            "MOMENT_NOT_FOUND",
        )

    def like_state(connection, post_id, liked):
        count = one(
            connection,
            "select count(*) as total from moment_likes where moment_id=%s",
            (post_id,),
        )["total"]
        return {"liked": liked, "likeCount": count}

    # ---- App ----

    @router.get("/api/mobile/moments")
    def feed(
        before: str = "",
        mine: bool = False,
        authorization: str | None = Header(default=None),
    ):
        user = actor(authorization)
        columns = (
            f"{POST_COLUMNS},exists(select 1 from moment_likes l where l.moment_id=m.id and l.user_id=%s) as liked"
        )
        if mine:
            where, params = "m.user_id=%s", (user["id"],)
        else:
            where = (
                "m.status='published' and u.status='active' "
                "and not exists(select 1 from moment_mutes x where x.user_id=%s and x.muted_user_id=m.user_id) "
                "and not exists(select 1 from moment_reports r where r.moment_id=m.id and r.user_id=%s)"
            )
            params = (user["id"], user["id"])
        with connect(getdb()) as connection:
            rows, cursor = read_page(
                connection, columns, where, (user["id"], *params), before, PAGE_SIZE
            )
        return {
            "items": [
                {
                    **present(row),
                    "liked": row["liked"],
                    "mine": row["author_id"] == user["id"],
                }
                for row in rows
            ],
            "nextCursor": cursor,
        }

    @coordinate_uploads(getdb)
    def save_post(user_id, caption, key, image):
        content, width, height = image
        path = None
        try:
            with connect(getdb()) as connection:
                # Một người đăng từng bài một: chặn gửi trùng và vượt giới hạn mỗi ngày.
                query(
                    connection,
                    "select pg_advisory_xact_lock(hashtextextended(%s,0))",
                    (f"moment:{user_id}",),
                )
                found = query(
                    connection,
                    "select id from moments where user_id=%s and client_request_key=%s",
                    (user_id, key),
                )
                if not found:
                    today = one(
                        connection,
                        "select count(*) as total from moments where user_id=%s and created_at>="
                        "date_trunc('day',now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'",
                        (user_id,),
                    )["total"]
                    if today >= POSTS_PER_DAY:
                        raise HTTPException(429, "MOMENT_DAILY_LIMIT")
                    folder.mkdir(parents=True, exist_ok=True)
                    path = folder / f"{uuid.uuid4().hex}.jpg"
                    path.write_bytes(content)
                    found = query(
                        connection,
                        "insert into moments(user_id,caption,image_path,image_width,image_height,client_request_key) "
                        "values(%s,%s,%s,%s,%s,%s) returning id",
                        (user_id, caption, path.name, width, height, key),
                    )
                row = one(
                    connection,
                    f"select {POST_COLUMNS},exists(select 1 from moment_likes l where l.moment_id=m.id and l.user_id=u.id) as liked "
                    "from moments m join users u on u.id=m.user_id where m.id=%s",
                    (found[0]["id"],),
                )
        except Exception:
            if path:
                path.unlink(missing_ok=True)
            raise
        return {**present(row), "liked": row["liked"], "mine": True}

    @router.post("/api/mobile/moments", status_code=201)
    def create(
        file: UploadFile = File(...),
        caption: str = Form(default=""),
        clientRequestId: str | None = Form(default=None),
        authorization: str | None = Header(default=None),
    ):
        user = actor(authorization)
        caption = clean_text(caption, CAPTION_LIMIT, "MOMENT_CAPTION_TOO_LONG")
        if clientRequestId is not None and not re.fullmatch(
            r"[A-Za-z0-9_-]{16,100}", clientRequestId
        ):
            raise HTTPException(400, "INVALID_CLIENT_REQUEST")
        content = file.file.read(max_bytes() + 1)
        if len(content) > max_bytes():
            raise HTTPException(413, "MOMENT_IMAGE_TOO_LARGE")
        image = process_image(content)
        return {"moment": save_post(user["id"], caption, clientRequestId, image)}

    @router.get("/api/mobile/moments/mutes")
    def mutes(authorization: str | None = Header(default=None)):
        user = actor(authorization)
        with connect(getdb()) as connection:
            rows = query(
                connection,
                'select u.id,u.name,u."group",u.role,u.avatar_url from moment_mutes x join users u on u.id=x.muted_user_id '
                "where x.user_id=%s order by x.created_at desc,u.id",
                (user["id"],),
            )
        return {"people": camelize(rows)}

    @router.put("/api/mobile/moments/mutes/{person_id}")
    def mute(person_id: str, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        if person_id == user["id"]:
            raise HTTPException(400, "MOMENT_MUTE_SELF")
        with connect(getdb()) as connection:
            one(
                connection,
                "select id from users where id=%s for key share",
                (person_id,),
                "MOMENT_PERSON_NOT_FOUND",
            )
            query(
                connection,
                "insert into moment_mutes(user_id,muted_user_id) values(%s,%s) on conflict do nothing",
                (user["id"], person_id),
            )
        return {"ok": True}

    @router.delete("/api/mobile/moments/mutes/{person_id}")
    def unmute(person_id: str, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        with connect(getdb()) as connection:
            query(
                connection,
                "delete from moment_mutes where user_id=%s and muted_user_id=%s",
                (user["id"], person_id),
            )
        return {"ok": True}

    @router.delete("/api/mobile/moments/{post_id}")
    def delete_own(post_id: str, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        with connect(getdb()) as connection:
            post = one(
                connection,
                "select user_id,image_path from moments where id=%s for update",
                (post_id,),
                "MOMENT_NOT_FOUND",
            )
            if post["user_id"] != user["id"]:
                raise HTTPException(403, "MOMENT_NOT_YOURS")
            query(connection, "delete from moments where id=%s", (post_id,))
        delete_images(getdb, folder, [post["image_path"]])
        return {"ok": True}

    @router.put("/api/mobile/moments/{post_id}/like")
    def like(post_id: str, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        with connect(getdb()) as connection:
            visible(connection, post_id)
            query(
                connection,
                "insert into moment_likes(moment_id,user_id) values(%s,%s) on conflict do nothing",
                (post_id, user["id"]),
            )
            return like_state(connection, post_id, True)

    @router.delete("/api/mobile/moments/{post_id}/like")
    def unlike(post_id: str, authorization: str | None = Header(default=None)):
        user = actor(authorization)
        with connect(getdb()) as connection:
            visible(connection, post_id)
            query(
                connection,
                "delete from moment_likes where moment_id=%s and user_id=%s",
                (post_id, user["id"]),
            )
            return like_state(connection, post_id, False)

    @router.post("/api/mobile/moments/{post_id}/report")
    def report(
        post_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        user = actor(authorization)
        reason = payload.get("reason")
        if not isinstance(reason, str) or reason not in REPORT_REASONS:
            raise HTTPException(400, "INVALID_MOMENT_REASON")
        note = clean_text(payload.get("note", ""), 500, "INVALID_MOMENT")
        with connect(getdb()) as connection:
            # Khoá bài để hai báo cáo cùng lúc không cùng đếm thiếu.
            post = visible(connection, post_id, ("published", "held"), "update")
            if post["user_id"] == user["id"]:
                raise HTTPException(400, "MOMENT_REPORT_OWN")
            added = query(
                connection,
                "insert into moment_reports(moment_id,user_id,reason,note) values(%s,%s,%s,%s) "
                "on conflict do nothing returning moment_id",
                (post_id, user["id"], reason, note),
            )
            if added:
                waiting = one(
                    connection,
                    f"select count(*) as total from moments m join moment_reports r on {OPEN_REPORT} where m.id=%s",
                    (post_id,),
                )["total"]
                if waiting == 1:
                    notify_admins(
                        connection,
                        post,
                        f"reported:{post['moderated_at'] or ''}",
                        "Có bài Khoảnh khắc bị báo cáo",
                        "Mở mục Khoảnh khắc trên web quản trị để xem bài.",
                    )
                if (
                    waiting >= REPORTS_TO_HOLD
                    and post["status"] == "published"
                    and post["moderated_at"] is None
                ):
                    query(
                        connection,
                        "update moments set status='held' where id=%s",
                        (post_id,),
                    )
                    notify_admins(
                        connection,
                        post,
                        "held",
                        "Một bài Khoảnh khắc đã tạm ẩn",
                        f"Bài có {waiting} người báo cáo và đang chờ bạn xem lại.",
                    )
                    notify_author(
                        connection,
                        post,
                        "held",
                        "Bài của bạn đang tạm ẩn",
                        "Nhiều người đã báo cáo bài này. Quản trị viên sẽ xem lại.",
                    )
        return {"ok": True}

    # ---- Web quản trị ----

    @router.get("/api/admin/moments")
    def admin_list(
        status: str = "reported",
        before: str = "",
        authorization: str | None = Header(default=None),
    ):
        require_admin(authorization)
        if status not in ADMIN_FILTERS:
            raise HTTPException(400, "INVALID_MOMENT_STATUS")
        columns = (
            f"{POST_COLUMNS},m.moderated_at,(select name from users a where a.id=m.moderated_by) as moderated_by_name,"
            "(select coalesce(jsonb_agg(jsonb_build_object('reason',r.reason,'note',r.note,'createdAt',r.created_at,'reporterName',p.name) "
            "order by r.created_at,r.user_id),'[]'::jsonb) from moment_reports r join users p on p.id=r.user_id where r.moment_id=m.id) as reports"
        )
        with connect(getdb()) as connection:
            rows, cursor = read_page(
                connection, columns, ADMIN_FILTERS[status], (), before, ADMIN_PAGE_SIZE
            )
            counts = one(
                connection,
                "select "
                + ",".join(
                    f"count(*) filter(where {condition}) as {name}"
                    for name, condition in ADMIN_FILTERS.items()
                )
                + " from moments m",
            )
        return {
            "items": [
                {
                    **present(row),
                    "moderatedAt": row["moderated_at"] and row["moderated_at"].isoformat(),
                    "moderatedByName": row["moderated_by_name"],
                    "reports": row["reports"],
                }
                for row in rows
            ],
            "nextCursor": cursor,
            "counts": counts,
        }

    def lock_for_admin(connection, post_id, reason):
        query(connection, "select set_config('ecoloop.reason',%s,true)", (reason,))
        return one(
            connection,
            "select * from moments where id=%s for update",
            (post_id,),
            "MOMENT_NOT_FOUND",
        )

    @router.post("/api/admin/moments/{post_id}/moderate")
    def moderate(
        post_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        admin = require_admin(authorization)
        status = payload.get("status")
        if status not in ("published", "hidden"):
            raise HTTPException(400, "INVALID_MOMENT_STATUS")
        note = required_reason(payload) if status == "hidden" else ""
        with connect(getdb()) as connection:
            post = lock_for_admin(connection, post_id, note)
            event = query(
                connection,
                "update moments set status=%s,moderation_note=%s,moderated_by=%s,moderated_at=clock_timestamp() "
                "where id=%s returning moderated_at",
                (status, note, admin["id"], post_id),
            )[0]["moderated_at"]
            if status == "hidden":
                notify_author(
                    connection, post, f"hidden:{event}", "Bài của bạn đã bị ẩn", f"Lý do: {note}"
                )
            elif post["status"] != "published":
                notify_author(
                    connection,
                    post,
                    f"published:{event}",
                    "Bài của bạn đã hiện lại",
                    "Quản trị viên đã xem và cho bài hiện lại trên Khoảnh khắc.",
                )
        return {"ok": True, "status": status}

    @router.post("/api/admin/moments/{post_id}/remove")
    def remove(
        post_id: str, payload: dict, authorization: str | None = Header(default=None)
    ):
        require_admin(authorization)
        note = required_reason(payload)
        with connect(getdb()) as connection:
            post = lock_for_admin(connection, post_id, note)
            query(connection, "delete from moments where id=%s", (post_id,))
            notify_author(
                connection, post, "removed", "Bài của bạn đã bị xoá", f"Lý do: {note}"
            )
        delete_images(getdb, folder, [post["image_path"]])
        return {"ok": True}

    return router
