"""Khoảnh khắc: quyền đăng, xoá, ẩn bài; ảnh không hợp lệ; phân trang và báo cáo."""

from concurrent.futures import ThreadPoolExecutor
import io
from pathlib import Path

import psycopg
import pytest
from PIL import Image

import app
from test_support.postgres import SEED_IDS

pytestmark = pytest.mark.postgres
FEED = "/api/mobile/moments"
ADMIN = "/api/admin/moments"
EMAILS = {
    "admin": "admin.test",
    "a": "student.a",
    "b": "student.b",
    "va": "volunteer.a",
    "vb": "volunteer.b",
}


@pytest.fixture
def db(postgres_test_url, seed_operating_catalog):
    folder = app.UPLOADS_DIR / "moments"
    before = set(folder.glob("*")) if folder.exists() else set()
    yield postgres_test_url
    for path in set(folder.glob("*")) - before if folder.exists() else ():
        path.unlink(missing_ok=True)


def sql(db, statement, params=()):
    with psycopg.connect(db) as connection:
        cursor = connection.execute(statement, params)
        return cursor.fetchall() if cursor.description else []


def login(client, who):
    response = client.post(
        "/api/auth/login",
        json={"email": f"{EMAILS[who]}@hyute.edu.vn", "password": "TestPass-2026!"},
    )
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["token"]}


def picture(width=400, height=300, kind="JPEG", mode="RGB", **options):
    color = (40, 120, 90, 120)[: len(mode)]
    stream = io.BytesIO()
    Image.new(mode, (width, height), color).save(stream, format=kind, **options)
    return stream.getvalue()


def post(client, headers, caption="Nhặt rác sau giờ học", content=None, **fields):
    return client.post(
        FEED,
        headers=headers,
        data={"caption": caption, **fields},
        files={"file": ("moment.jpg", content or picture(), "image/jpeg")},
    )


def created(client, headers, caption="Nhặt rác sau giờ học", **fields):
    response = post(client, headers, caption, **fields)
    assert response.status_code == 201, response.text
    return response.json()["moment"]


def feed(client, headers, **params):
    response = client.get(FEED, headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def captions(client, headers, **params):
    return [item["caption"] for item in feed(client, headers, **params)["items"]]


def image_file(moment):
    return app.UPLOADS_DIR / "moments" / Path(moment["imageUrl"]).name


def report(client, headers, moment, reason="inappropriate", note=""):
    return client.post(
        f"{FEED}/{moment['id']}/report",
        headers=headers,
        json={"reason": reason, "note": note},
    )


def notices(db, who, title=None):
    rows = sql(
        db,
        "select title,body,resource_type,resource_id from user_notifications where user_id=%s and kind='moments' order by id",
        (SEED_IDS[who],),
    )
    return [row for row in rows if title is None or row[0] == title]


# ---- Đăng bài ----


def test_every_role_can_post_and_everyone_sees_it(db, api_client):
    for who in ("a", "va", "admin"):
        created(api_client, login(api_client, who), f"Bài của {who}")

    student_b = login(api_client, "b")
    page = feed(api_client, student_b)
    assert [item["caption"] for item in page["items"]] == [
        "Bài của admin",
        "Bài của va",
        "Bài của a",
    ]
    assert page["nextCursor"] is None
    post_a = page["items"][-1]
    assert post_a["author"] == {
        "id": SEED_IDS["student_a"],
        "name": "Test Student A",
        "group": "Khoa Công nghệ thông tin",
        "role": "student",
        "avatarUrl": None,
    }
    assert post_a["mine"] is False and post_a["liked"] is False
    assert post_a["likeCount"] == 0
    assert (post_a["imageWidth"], post_a["imageHeight"]) == (400, 300)
    picture_response = api_client.get(post_a["imageUrl"])
    assert picture_response.status_code == 200
    assert picture_response.headers["content-type"] == "image/jpeg"


def test_feed_never_exposes_contact_details_or_moderation_data(db, api_client):
    created(api_client, login(api_client, "a"))
    item = feed(api_client, login(api_client, "b"))["items"][0]
    assert set(item) == {
        "id", "caption", "imageUrl", "imageWidth", "imageHeight", "status",
        "moderationNote", "createdAt", "author", "likeCount", "liked", "mine",
    }
    assert "@" not in str(item) and "0900000001" not in str(item)


def test_posting_needs_an_active_signed_in_account_with_a_full_profile(db, api_client):
    assert post(api_client, {}).status_code == 401
    assert api_client.get(FEED).status_code == 401

    headers = login(api_client, "a")
    sql(db, "update users set student_code=null where id=%s", (SEED_IDS["student_a"],))
    response = post(api_client, headers)
    assert (response.status_code, response.json()["code"]) == (403, "PROFILE_INCOMPLETE")
    assert sql(db, "select count(*) from moments") == [(0,)]


def test_caption_is_trimmed_optional_and_limited(db, api_client):
    headers = login(api_client, "a")
    assert created(api_client, headers, "  Xin chào \n")["caption"] == "Xin chào"
    assert created(api_client, headers, "")["caption"] == ""
    assert created(api_client, headers, "ă" * 500)["caption"] == "ă" * 500
    response = post(api_client, headers, "a" * 501)
    assert (response.status_code, response.json()["code"]) == (400, "MOMENT_CAPTION_TOO_LONG")
    response = post(api_client, headers, "xin\x00chào")
    assert (response.status_code, response.json()["code"]) == (400, "INVALID_MOMENT")


# ---- Ảnh ----


@pytest.mark.parametrize("content", [
    b"khong phai anh",
    b"<svg xmlns='http://www.w3.org/2000/svg'/>",
    picture(kind="GIF", mode="RGB"),
    picture()[:200],
])
def test_invalid_images_are_rejected_without_leaving_anything_behind(db, api_client, content):
    folder = app.UPLOADS_DIR / "moments"
    before = set(folder.glob("*"))
    response = post(api_client, login(api_client, "a"), content=content)
    assert (response.status_code, response.json()["code"]) == (400, "INVALID_MOMENT_IMAGE")
    assert sql(db, "select count(*) from moments") == [(0,)]
    assert set(folder.glob("*")) == before


def test_missing_image_is_rejected(db, api_client):
    response = api_client.post(FEED, headers=login(api_client, "a"), data={"caption": "Chỉ có chữ"})
    assert response.status_code == 422


def test_images_with_too_many_pixels_or_bytes_are_rejected(db, api_client, monkeypatch):
    headers = login(api_client, "a")
    huge = picture(9000, 6000, "PNG", "L")
    response = post(api_client, headers, content=huge)
    assert (response.status_code, response.json()["code"]) == (413, "MOMENT_IMAGE_TOO_LARGE")

    monkeypatch.setattr(app, "MAX_UPLOAD_BYTES", 500)
    response = post(api_client, headers)
    assert (response.status_code, response.json()["code"]) == (413, "MOMENT_IMAGE_TOO_LARGE")
    assert sql(db, "select count(*) from moments") == [(0,)]


def test_saved_image_is_upright_small_and_has_no_location(db, api_client):
    exif = Image.Exif()
    exif[0x0112] = 6
    exif[0x010F] = "Điện thoại của A"
    exif[0x8825] = {1: "N", 2: (20.0, 56.0, 30.0)}
    content = picture(3000, 1500, exif=exif)
    assert Image.open(io.BytesIO(content)).getexif().get_ifd(0x8825)

    moment = created(api_client, login(api_client, "a"), content=content)
    with Image.open(image_file(moment)) as saved:
        assert saved.format == "JPEG"
        assert saved.size == (640, 1280) == (moment["imageWidth"], moment["imageHeight"])
        assert not saved.getexif()


@pytest.mark.parametrize("kind,mode", [("PNG", "RGBA"), ("PNG", "LA"), ("WEBP", "RGB"), ("JPEG", "CMYK")])
def test_other_photo_formats_become_plain_jpeg(db, api_client, kind, mode):
    color = (0,) * len(mode)
    stream = io.BytesIO()
    Image.new(mode, (60, 40), color).save(stream, format=kind)
    moment = created(api_client, login(api_client, "a"), content=stream.getvalue())
    with Image.open(image_file(moment)) as saved:
        assert (saved.format, saved.mode, saved.size) == ("JPEG", "RGB", (60, 40))
        if "A" in mode:
            assert min(saved.getpixel((30, 20))) > 250


# ---- Gửi trùng và giới hạn ----


def test_retrying_the_same_request_returns_the_first_post(db, api_client):
    headers = login(api_client, "a")
    key = "moment-1234567890abcdef"
    first = created(api_client, headers, clientRequestId=key)
    again = created(api_client, headers, clientRequestId=key)
    assert again["id"] == first["id"]
    assert sql(db, "select count(*) from moments") == [(1,)]
    other = created(api_client, login(api_client, "b"), clientRequestId=key)
    assert other["id"] != first["id"]
    response = post(api_client, headers, clientRequestId="ngắn")
    assert (response.status_code, response.json()["code"]) == (400, "INVALID_CLIENT_REQUEST")


def test_ten_posts_a_day_even_when_sent_together(db, api_client):
    headers = login(api_client, "a")
    with ThreadPoolExecutor(6) as pool:
        codes = list(pool.map(lambda n: post(api_client, headers, f"Bài {n}").status_code, range(12)))
    assert sorted(codes) == [201] * 10 + [429] * 2
    assert post(api_client, headers).json()["code"] == "MOMENT_DAILY_LIMIT"
    created(api_client, login(api_client, "b"))

    sql(db, "update moments set created_at=created_at-interval '1 day' where user_id=%s", (SEED_IDS["student_a"],))
    created(api_client, headers, "Hôm sau")


# ---- Phân trang ----


def test_pages_do_not_repeat_or_skip_when_new_posts_arrive(db, api_client):
    headers = login(api_client, "a")
    sql(
        db,
        "insert into moments(id,user_id,caption,image_path,image_width,image_height,created_at) "
        "select 'seed-'||lpad(n::text,2,'0'),%s,'Bài '||n,'x.jpg',10,10,timestamptz '2026-12-01'+(n/3)*interval '1 minute' from generate_series(1,23) n",
        (SEED_IDS["student_b"],),
    )
    expected = [row[0] for row in sql(db, "select id from moments order by created_at desc,id desc")]

    first = feed(api_client, headers)
    created(api_client, headers, "Bài mới chen vào")
    second = feed(api_client, headers, before=first["nextCursor"])
    third = feed(api_client, headers, before=second["nextCursor"])
    pages = [[item["id"] for item in page["items"]] for page in (first, second, third)]
    assert [len(page) for page in pages] == [10, 10, 3]
    assert sum(pages, []) == expected
    assert third["nextCursor"] is None

    response = api_client.get(FEED, headers=headers, params={"before": "linh tinh"})
    assert (response.status_code, response.json()["code"]) == (400, "INVALID_MOMENT_CURSOR")


# ---- Tim ----


def test_hearts_count_each_person_once(db, api_client):
    moment = created(api_client, login(api_client, "a"))
    url = f"{FEED}/{moment['id']}/like"
    student_b, volunteer = login(api_client, "b"), login(api_client, "va")
    assert api_client.put(url, headers=student_b).json() == {"liked": True, "likeCount": 1}
    assert api_client.put(url, headers=student_b).json() == {"liked": True, "likeCount": 1}
    assert api_client.put(url, headers=volunteer).json() == {"liked": True, "likeCount": 2}
    item = feed(api_client, student_b)["items"][0]
    assert (item["liked"], item["likeCount"]) == (True, 2)
    assert api_client.delete(url, headers=student_b).json() == {"liked": False, "likeCount": 1}
    assert api_client.delete(url, headers=student_b).json() == {"liked": False, "likeCount": 1}
    assert api_client.put(f"{FEED}/khong-co/like", headers=student_b).status_code == 404
    assert sql(db, "select points from users where id=%s", (SEED_IDS["student_a"],)) == [(1000,)]


# ---- Xoá ----


def test_only_the_author_can_delete_and_the_image_goes_too(db, api_client):
    student_a, student_b = login(api_client, "a"), login(api_client, "b")
    moment = created(api_client, student_a)
    path = image_file(moment)
    assert path.is_file()

    url = f"{FEED}/{moment['id']}"
    for headers, status in (({}, 401), (student_b, 403), (login(api_client, "va"), 403), (login(api_client, "admin"), 403)):
        assert api_client.delete(url, headers=headers).status_code == status
    assert path.is_file()

    assert api_client.delete(url, headers=student_a).status_code == 200
    assert not path.exists()
    assert api_client.delete(url, headers=student_a).status_code == 404
    assert captions(api_client, student_b) == []


def test_deleting_an_account_removes_its_posts_and_images(db, api_client):
    student_a, student_b, admin = (login(api_client, who) for who in ("a", "b", "admin"))
    mine, other = created(api_client, student_a, "Của A"), created(api_client, student_b, "Của B")
    api_client.put(f"{FEED}/{other['id']}/like", headers=student_a)
    response = api_client.delete(f"/api/admin/users/{SEED_IDS['student_a']}", headers=admin)
    assert response.status_code == 200, response.text
    assert not image_file(mine).exists() and image_file(other).is_file()
    items = feed(api_client, student_b)["items"]
    assert [(item["caption"], item["likeCount"]) for item in items] == [("Của B", 0)]


# ---- Báo cáo và ẩn người ----


def test_three_people_reporting_hides_the_post_until_an_admin_looks(db, api_client):
    author, admin = login(api_client, "a"), login(api_client, "admin")
    moment = created(api_client, author, "Bài bị báo cáo")
    people = [login(api_client, who) for who in ("b", "va", "vb")]

    assert report(api_client, author, moment).json()["code"] == "MOMENT_REPORT_OWN"
    assert report(api_client, people[0], moment, "ly-do-la").status_code == 400
    assert report(api_client, people[0], moment).status_code == 200
    assert report(api_client, people[0], moment).status_code == 200
    assert captions(api_client, people[0]) == [], "người đã báo cáo không phải thấy lại bài"
    assert captions(api_client, people[1]) == ["Bài bị báo cáo"]
    assert len(notices(db, "admin")) == 1

    report(api_client, people[1], moment, "privacy", "Có mặt tôi trong ảnh")
    assert sql(db, "select status from moments") == [("published",)]
    report(api_client, people[2], moment, "spam")
    assert sql(db, "select status from moments") == [("held",)]
    assert captions(api_client, login(api_client, "admin")) == []
    assert api_client.put(f"{FEED}/{moment['id']}/like", headers=people[1]).status_code == 404

    own = feed(api_client, author, mine="true")["items"]
    assert [(item["caption"], item["status"]) for item in own] == [("Bài bị báo cáo", "held")]
    assert len(notices(db, "student_a", "Bài của bạn đang tạm ẩn")) == 1
    assert len(notices(db, "admin")) == 2

    queue = api_client.get(ADMIN, headers=admin, params={"status": "reported"}).json()
    assert queue["counts"] == {"reported": 1, "published": 0, "hidden": 0}
    assert [entry["reason"] for entry in queue["items"][0]["reports"]] == ["inappropriate", "privacy", "spam"]
    assert queue["items"][0]["reports"][1]["note"] == "Có mặt tôi trong ảnh"

    response = api_client.post(f"{ADMIN}/{moment['id']}/moderate", headers=admin, json={"status": "published"})
    assert response.status_code == 200, response.text
    assert captions(api_client, login(api_client, "admin")) == ["Bài bị báo cáo"]
    assert api_client.get(ADMIN, headers=admin).json()["counts"] == {"reported": 0, "published": 1, "hidden": 0}


def test_a_post_an_admin_has_kept_is_not_hidden_automatically_again(db, api_client):
    admin = login(api_client, "admin")
    moment = created(api_client, login(api_client, "a"))
    report(api_client, login(api_client, "b"), moment)
    api_client.post(f"{ADMIN}/{moment['id']}/moderate", headers=admin, json={"status": "published"})
    for number in range(3):
        sql(
            db,
            "insert into users(id,name,email,password_hash,role,points,status) values(%s,'Người mới',%s,'x','volunteer',0,'active')",
            (f"EXTRA-{number}", f"extra{number}@hyute.edu.vn"),
        )
        sql(db, "insert into moment_reports(moment_id,user_id,reason) values(%s,%s,'spam')", (moment["id"], f"EXTRA-{number}"))
    report(api_client, login(api_client, "va"), moment)
    assert sql(db, "select status from moments") == [("published",)]
    assert api_client.get(ADMIN, headers=admin).json()["counts"]["reported"] == 1


def test_muting_a_person_hides_only_their_posts_for_me(db, api_client):
    student_a, student_b, volunteer = (login(api_client, who) for who in ("a", "b", "va"))
    created(api_client, student_a, "Của A")
    created(api_client, volunteer, "Của tình nguyện viên")
    url = f"{FEED}/mutes/{SEED_IDS['student_a']}"
    assert api_client.put(url, headers=student_b).status_code == 200
    assert api_client.put(url, headers=student_b).status_code == 200
    assert captions(api_client, student_b) == ["Của tình nguyện viên"]
    assert captions(api_client, volunteer) == ["Của tình nguyện viên", "Của A"]
    muted = api_client.get(f"{FEED}/mutes", headers=student_b).json()["people"]
    assert [(person["id"], person["name"]) for person in muted] == [(SEED_IDS["student_a"], "Test Student A")]
    assert "email" not in muted[0]
    assert api_client.delete(url, headers=student_b).status_code == 200
    assert len(captions(api_client, student_b)) == 2
    assert api_client.put(f"{FEED}/mutes/{SEED_IDS['student_b']}", headers=student_b).status_code == 400
    assert api_client.put(f"{FEED}/mutes/khong-co", headers=student_b).status_code == 404


def test_posts_of_a_locked_account_leave_the_feed(db, api_client):
    created(api_client, login(api_client, "a"))
    student_b = login(api_client, "b")
    sql(db, "update users set status='locked' where id=%s", (SEED_IDS["student_a"],))
    assert captions(api_client, student_b) == []


# ---- Quản trị ----


def test_only_admins_can_use_moderation(db, api_client):
    moment = created(api_client, login(api_client, "a"))
    for headers, status in (({}, 401), (login(api_client, "b"), 403), (login(api_client, "va"), 403), (login(api_client, "a"), 403)):
        assert api_client.get(ADMIN, headers=headers).status_code == status
        body = {"status": "hidden", "note": "Không phù hợp"}
        assert api_client.post(f"{ADMIN}/{moment['id']}/moderate", headers=headers, json=body).status_code == status
        assert api_client.post(f"{ADMIN}/{moment['id']}/remove", headers=headers, json={"note": "Không phù hợp"}).status_code == status
    assert sql(db, "select status from moments") == [("published",)]


def test_admin_hides_restores_and_removes_with_a_reason(db, api_client):
    author, student_b, admin = (login(api_client, who) for who in ("a", "b", "admin"))
    moment = created(api_client, author, "Ảnh chụp lén")
    moderate, remove = f"{ADMIN}/{moment['id']}/moderate", f"{ADMIN}/{moment['id']}/remove"

    for note in ("", "  a ", "a" * 501):
        response = api_client.post(moderate, headers=admin, json={"status": "hidden", "note": note})
        assert (response.status_code, response.json()["code"]) == (400, "MOMENT_REASON_REQUIRED")
        assert api_client.post(remove, headers=admin, json={"note": note}).status_code == 400
    assert api_client.post(moderate, headers=admin, json={"status": "held"}).status_code == 400

    response = api_client.post(moderate, headers=admin, json={"status": "hidden", "note": "Ảnh có người chưa đồng ý"})
    assert response.status_code == 200, response.text
    assert captions(api_client, student_b) == []
    own = feed(api_client, author, mine="true")["items"][0]
    assert (own["status"], own["moderationNote"]) == ("hidden", "Ảnh có người chưa đồng ý")
    title, body, kind, resource = notices(db, "student_a")[-1]
    assert title == "Bài của bạn đã bị ẩn" and "Ảnh có người chưa đồng ý" in body
    assert (kind, resource) == ("moments", moment["id"])
    listed = api_client.get(ADMIN, headers=admin, params={"status": "hidden"}).json()["items"]
    assert [item["id"] for item in listed] == [moment["id"]]
    assert listed[0]["moderatedByName"] == "Test Admin"

    assert api_client.post(moderate, headers=admin, json={"status": "published"}).status_code == 200
    assert captions(api_client, student_b) == ["Ảnh chụp lén"]
    assert feed(api_client, author, mine="true")["items"][0]["moderationNote"] == ""

    path = image_file(moment)
    assert api_client.post(remove, headers=admin, json={"note": "Vi phạm nhiều lần"}).status_code == 200
    assert not path.exists()
    assert sql(db, "select count(*) from moments") == [(0,)]
    assert "Vi phạm nhiều lần" in notices(db, "student_a")[-1][1]
    audit = sql(
        db,
        "select actor_id,action,reason from audit_logs where resource='moments' and resource_id=%s order by id",
        (moment["id"],),
    )
    assert audit[-1] == (SEED_IDS["admin"], "DELETE", "Vi phạm nhiều lần")
    assert api_client.post(remove, headers=admin, json={"note": "Vi phạm nhiều lần"}).status_code == 404


def test_admin_list_pages_and_rejects_unknown_status(db, api_client):
    admin = login(api_client, "admin")
    sql(
        db,
        "insert into moments(id,user_id,image_path,image_width,image_height,created_at) "
        "select 'seed-'||lpad(n::text,2,'0'),%s,'x.jpg',10,10,timestamptz '2026-12-01'+n*interval '1 minute' from generate_series(1,25) n",
        (SEED_IDS["student_b"],),
    )
    first = api_client.get(ADMIN, headers=admin, params={"status": "published"}).json()
    second = api_client.get(ADMIN, headers=admin, params={"status": "published", "before": first["nextCursor"]}).json()
    assert [len(first["items"]), len(second["items"])] == [20, 5]
    assert second["nextCursor"] is None
    assert first["counts"]["published"] == 25
    assert api_client.get(ADMIN, headers=admin, params={"status": "all"}).status_code == 400


def test_first_load_of_the_app_does_not_carry_the_feed(db, api_client):
    headers = login(api_client, "a")
    created(api_client, headers, "Không nằm trong lần tải đầu")
    response = api_client.get("/api/mobile/initial-data", headers=headers)
    assert response.status_code == 200
    assert "Không nằm trong lần tải đầu" not in response.text
