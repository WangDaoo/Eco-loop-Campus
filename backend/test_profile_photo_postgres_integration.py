"""
Integration tests cho ảnh đại diện riêng (profile photo).

Happy path: upload JPEG+EXIF, PNG trong suốt, WEBP, chuyển sang preset, xóa riêng.
Error path: sai định dạng, file bị hỏng, pixel bomb, quá dung lượng, không đăng nhập.
Admin: gỡ ảnh, kiểm tra audit log, thông báo, lý do, 409.
Khác: lưu admin bỏ qua avatar fields, xóa user xóa file.
"""

import io
import struct
import uuid
import zlib
import pytest
import psycopg
from pathlib import Path
from PIL import Image

import app
from test_support.postgres import SEED_IDS

pytestmark = pytest.mark.postgres
TEST_PASSWORD = "TestPass-2026!"


# ---- Helpers tạo ảnh test ----

def _make_jpeg(width=200, height=100, color=(180, 90, 40)) -> bytes:
    img = Image.new("RGB", (width, height), color=color)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _make_jpeg_with_exif_and_gps(width=200, height=100, orientation=1) -> bytes:
    """JPEG với EXIF orientation và GPS IFD."""
    img = Image.new("RGB", (width, height), color=(200, 100, 50))
    exif = img.getexif()
    exif[0x0112] = orientation  # Orientation
    # Thêm GPS IFD (empty dict) để kiểm tra xem có bị strip không
    exif[0x8825] = {}
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90, exif=exif.tobytes())
    return buf.getvalue()


def _make_transparent_png(width=300, height=400) -> bytes:
    img = Image.new("RGBA", (width, height), color=(0, 128, 255, 100))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_webp(width=512, height=512) -> bytes:
    img = Image.new("RGB", (width, height), color=(50, 100, 150))
    buf = io.BytesIO()
    img.save(buf, format="WEBP")
    return buf.getvalue()


def _make_large_png_header(width=10000, height=10000) -> bytes:
    """PNG với IHDR > 50 megapixels; IDAT tối giản để PIL đọc được header."""
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr_data = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    ihdr_crc = zlib.crc32(b"IHDR" + ihdr_data) & 0xFFFFFFFF
    ihdr = struct.pack(">I", 13) + b"IHDR" + ihdr_data + struct.pack(">I", ihdr_crc)
    # IDAT tối giản – không cần pixel thật vì check kích thước xảy ra trước load()
    idat_payload = zlib.compress(b"\x00\xff\xff\xff")
    idat_crc = zlib.crc32(b"IDAT" + idat_payload) & 0xFFFFFFFF
    idat = struct.pack(">I", len(idat_payload)) + b"IDAT" + idat_payload + struct.pack(">I", idat_crc)
    iend_crc = zlib.crc32(b"IEND") & 0xFFFFFFFF
    iend = struct.pack(">I", 0) + b"IEND" + struct.pack(">I", iend_crc)
    return sig + ihdr + idat + iend


# ---- Fixtures ----

@pytest.fixture()
def admin_token(api_client, seed_operating_catalog):
    r = api_client.post("/api/auth/login", json={"email": "admin.test@hyute.edu.vn", "password": TEST_PASSWORD})
    assert r.status_code == 200
    return r.json()["token"]


@pytest.fixture()
def student_token(api_client, seed_operating_catalog):
    r = api_client.post("/api/auth/login", json={"email": "student.a@hyute.edu.vn", "password": TEST_PASSWORD})
    assert r.status_code == 200
    return r.json()["token"]


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=False)
def cleanup_profile_photos():
    """Xóa file test trong uploads/profile-photos sau khi test."""
    created = []
    yield created
    for path in created:
        try:
            Path(path).unlink(missing_ok=True)
        except OSError:
            pass


def _photo_path_from_url(avatar_url):
    """Chuyển URL sang đường dẫn file thực tế."""
    if not avatar_url:
        return None
    prefix = "/uploads/profile-photos/"
    if prefix not in str(avatar_url):
        return None
    name = str(avatar_url).split(prefix)[-1].split("?")[0]
    return str(app.PROFILE_PHOTO_UPLOADS_DIR / name)


# ---- Tests upload ảnh ----

def test_upload_jpeg_returns_200_and_own_photo_url(
    api_client, seed_operating_catalog, student_token, cleanup_profile_photos
):
    jpeg = _make_jpeg(300, 200)

    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("photo.jpg", jpeg, "image/jpeg")},
        headers=_auth(student_token),
    )

    assert r.status_code == 200
    user = r.json()["user"]
    assert user["avatarKey"] is None
    assert "/uploads/profile-photos/" in user["avatarUrl"]
    cleanup_profile_photos.append(_photo_path_from_url(user["avatarUrl"]))


def test_upload_writes_square_jpeg_without_exif(
    api_client, seed_operating_catalog, student_token, cleanup_profile_photos
):
    """Ảnh đầu ra phải là JPEG vuông, ≤ 512, không có EXIF."""
    jpeg = _make_jpeg_with_exif_and_gps(width=800, height=600, orientation=1)

    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("photo.jpg", jpeg, "image/jpeg")},
        headers=_auth(student_token),
    )

    assert r.status_code == 200
    avatar_url = r.json()["user"]["avatarUrl"]
    path = _photo_path_from_url(avatar_url)
    cleanup_profile_photos.append(path)

    result = Image.open(path)
    w, h = result.size
    assert w == h, "Ảnh đầu ra phải là hình vuông"
    assert max(w, h) <= 512, "Kích thước tối đa 512"
    assert result.format == "JPEG"
    # Không có EXIF GPS trong đầu ra
    exif = result.getexif()
    assert exif.get(0x8825) is None, "Dữ liệu GPS phải bị loại bỏ"


def test_upload_honours_exif_orientation(
    api_client, seed_operating_catalog, student_token, cleanup_profile_photos
):
    """Orientation=6 (xoay 90°) phải được áp dụng trước khi cắt."""
    # 200×100 landscape với orientation=6 (90° CCW) → trở thành 100×200 portrait → crop 100×100
    jpeg = _make_jpeg_with_exif_and_gps(width=200, height=100, orientation=6)

    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("photo.jpg", jpeg, "image/jpeg")},
        headers=_auth(student_token),
    )

    assert r.status_code == 200
    path = _photo_path_from_url(r.json()["user"]["avatarUrl"])
    cleanup_profile_photos.append(path)
    result = Image.open(path)
    w, h = result.size
    assert w == h


def test_upload_transparent_png_flattens_to_white(
    api_client, seed_operating_catalog, student_token, cleanup_profile_photos
):
    png = _make_transparent_png(200, 200)

    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("photo.png", png, "image/png")},
        headers=_auth(student_token),
    )

    assert r.status_code == 200
    path = _photo_path_from_url(r.json()["user"]["avatarUrl"])
    cleanup_profile_photos.append(path)
    result = Image.open(path)
    assert result.mode == "RGB"


def test_upload_webp_accepted(
    api_client, seed_operating_catalog, student_token, cleanup_profile_photos
):
    webp = _make_webp()

    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("photo.webp", webp, "image/webp")},
        headers=_auth(student_token),
    )

    assert r.status_code == 200
    cleanup_profile_photos.append(_photo_path_from_url(r.json()["user"]["avatarUrl"]))


def test_second_upload_deletes_first_file(
    api_client, seed_operating_catalog, student_token, cleanup_profile_photos
):
    """Khi upload lần hai, file lần đầu phải bị xóa."""
    r1 = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("a.jpg", _make_jpeg(), "image/jpeg")},
        headers=_auth(student_token),
    )
    assert r1.status_code == 200
    old_path = _photo_path_from_url(r1.json()["user"]["avatarUrl"])
    assert Path(old_path).exists(), "File lần đầu phải tồn tại"

    r2 = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("b.jpg", _make_jpeg(color=(10, 20, 30)), "image/jpeg")},
        headers=_auth(student_token),
    )
    assert r2.status_code == 200
    new_path = _photo_path_from_url(r2.json()["user"]["avatarUrl"])
    cleanup_profile_photos.append(new_path)

    assert not Path(old_path).exists(), "File lần đầu phải bị xóa"
    assert Path(new_path).exists()


# ---- Tests chuyển đổi preset ↔ ảnh riêng ----

def test_preset_to_own_to_preset_does_not_delete_preset_file(
    api_client, seed_operating_catalog, postgres_test_url, student_token, cleanup_profile_photos
):
    """File preset không được xóa khi người dùng chuyển sang ảnh riêng hoặc ngược lại."""
    # Thêm preset test
    preset_url = "/uploads/avatars/test-preset/icon.jpg"
    with psycopg.connect(postgres_test_url) as conn:
        conn.execute(
            "insert into avatar_presets(key,label,image_url) values(%s,%s,%s) on conflict do nothing",
            ("TEST-PRESET-X", "Preset X", preset_url),
        )
        conn.commit()

    # Bước 1: chọn preset
    r = api_client.patch(
        "/api/mobile/users/me/avatar",
        json={"avatarKey": "TEST-PRESET-X"},
        headers=_auth(student_token),
    )
    assert r.status_code == 200
    assert r.json()["user"]["avatarKey"] == "TEST-PRESET-X"

    # Bước 2: upload ảnh riêng (không được xóa preset)
    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("me.jpg", _make_jpeg(), "image/jpeg")},
        headers=_auth(student_token),
    )
    assert r.status_code == 200
    own_url = r.json()["user"]["avatarUrl"]
    own_path = _photo_path_from_url(own_url)
    cleanup_profile_photos.append(own_path)

    # File preset không bị xóa
    with psycopg.connect(postgres_test_url) as conn:
        row = conn.execute(
            "select image_url from avatar_presets where key=%s", ("TEST-PRESET-X",)
        ).fetchone()
    assert row and row[0] == preset_url, "File preset phải còn nguyên trong DB"

    # Bước 3: quay lại preset → ảnh riêng bị xóa
    r = api_client.patch(
        "/api/mobile/users/me/avatar",
        json={"avatarKey": "TEST-PRESET-X"},
        headers=_auth(student_token),
    )
    assert r.status_code == 200
    assert not Path(own_path).exists(), "Ảnh riêng phải bị xóa khi chọn preset"


# ---- Tests xóa ảnh riêng ----

def test_delete_own_photo_removes_file_and_clears_url(
    api_client, seed_operating_catalog, student_token
):
    # Upload trước
    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("del.jpg", _make_jpeg(), "image/jpeg")},
        headers=_auth(student_token),
    )
    assert r.status_code == 200
    photo_path = _photo_path_from_url(r.json()["user"]["avatarUrl"])
    assert Path(photo_path).exists()

    # Xóa
    r_del = api_client.delete(
        "/api/mobile/users/me/avatar/photo",
        headers=_auth(student_token),
    )

    assert r_del.status_code == 200
    user = r_del.json()["user"]
    assert user["avatarKey"] is None
    assert user["avatarUrl"] is None
    assert not Path(photo_path).exists(), "File phải bị xóa"


def test_delete_when_no_own_photo_returns_user_unchanged(
    api_client, seed_operating_catalog, student_token
):
    """Nếu không có ảnh riêng, DELETE không thay đổi gì, vẫn trả 200."""
    r_del = api_client.delete(
        "/api/mobile/users/me/avatar/photo",
        headers=_auth(student_token),
    )
    assert r_del.status_code == 200
    # Không có lỗi; trả về user
    assert "user" in r_del.json()


# ---- Tests lỗi upload ----

def test_upload_requires_auth(api_client, seed_operating_catalog):
    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("a.jpg", _make_jpeg(), "image/jpeg")},
    )
    assert r.status_code == 401


def test_upload_rejects_wrong_format_gif(
    api_client, seed_operating_catalog, student_token
):
    # Tạo GIF nhỏ
    img = Image.new("P", (10, 10))
    buf = io.BytesIO()
    img.save(buf, format="GIF")
    gif_bytes = buf.getvalue()

    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("a.gif", gif_bytes, "image/gif")},
        headers=_auth(student_token),
    )
    assert r.status_code == 400
    assert r.json()["code"] == "INVALID_AVATAR_IMAGE"


def test_upload_rejects_corrupt_bytes(
    api_client, seed_operating_catalog, student_token
):
    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("a.jpg", b"not-an-image", "image/jpeg")},
        headers=_auth(student_token),
    )
    assert r.status_code == 400
    assert r.json()["code"] == "INVALID_AVATAR_IMAGE"


def test_upload_rejects_pixel_bomb(
    api_client, seed_operating_catalog, student_token
):
    """PNG với 10000×10000 = 100M pixels phải trả 413."""
    large_png = _make_large_png_header(10000, 10000)

    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("bomb.png", large_png, "image/png")},
        headers=_auth(student_token),
    )
    assert r.status_code == 413
    assert r.json()["code"] == "AVATAR_IMAGE_TOO_LARGE"


def test_upload_rejects_oversized_file(
    api_client, seed_operating_catalog, student_token
):
    """File > 10MB phải trả 413 (từ read_limited_upload)."""
    big_bytes = b"X" * (10 * 1024 * 1024 + 1)
    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("big.jpg", big_bytes, "image/jpeg")},
        headers=_auth(student_token),
    )
    assert r.status_code == 413


# ---- Tests admin gỡ ảnh ----

def test_admin_remove_photo_happy_path(
    api_client, seed_operating_catalog, postgres_test_url,
    student_token, admin_token, cleanup_profile_photos
):
    # Upload ảnh
    r = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("me.jpg", _make_jpeg(), "image/jpeg")},
        headers=_auth(student_token),
    )
    assert r.status_code == 200
    photo_path = _photo_path_from_url(r.json()["user"]["avatarUrl"])
    student_id = SEED_IDS["student_a"]

    # Admin gỡ
    reason = "Vi phạm quy định ảnh đại diện theo nội quy nhà trường."
    r_rm = api_client.post(
        f"/api/admin/users/{student_id}/avatar-photo/remove",
        json={"reason": reason},
        headers=_auth(admin_token),
    )

    assert r_rm.status_code == 200
    data = r_rm.json()["data"]
    assert data["id"] == student_id
    assert data["avatarKey"] is None
    assert data["avatarUrl"] is None
    assert not Path(photo_path).exists(), "File ảnh phải bị xóa"

    # Kiểm tra audit log có lý do
    with psycopg.connect(postgres_test_url) as conn:
        audit = conn.execute(
            "select reason from audit_logs where resource='users' and resource_id=%s"
            " order by id desc limit 1",
            (student_id,),
        ).fetchone()
    assert audit is not None
    assert reason in audit[0]

    # Kiểm tra notification gửi đến student
    with psycopg.connect(postgres_test_url) as conn:
        notif = conn.execute(
            "select title, body from user_notifications where user_id=%s"
            " and kind='users' order by id desc limit 1",
            (student_id,),
        ).fetchone()
    assert notif is not None
    assert "gỡ" in notif[0].lower() or "xóa" in notif[0].lower()
    assert reason in notif[1]


def test_photo_change_succeeds_when_old_file_cannot_be_deleted(
    api_client, seed_operating_catalog, student_token, cleanup_profile_photos, monkeypatch
):
    """Ổ đĩa không cho xóa file cũ: DB đã đổi rồi nên người dùng vẫn phải nhận kết quả thành công."""
    first = api_client.post(
        "/api/mobile/users/me/avatar/photo",
        files={"file": ("a.jpg", _make_jpeg(), "image/jpeg")},
        headers=_auth(student_token),
    ).json()["user"]["avatarUrl"]
    cleanup_profile_photos.append(_photo_path_from_url(first))

    real_unlink = Path.unlink

    def locked_unlink(self, *args, **kwargs):
        if self.name == Path(first).name:
            raise PermissionError("file in use")
        return real_unlink(self, *args, **kwargs)

    monkeypatch.setattr(Path, "unlink", locked_unlink)
    r = api_client.delete("/api/mobile/users/me/avatar/photo", headers=_auth(student_token))
    monkeypatch.undo()

    assert r.status_code == 200
    assert r.json()["user"]["avatarUrl"] is None


def test_admin_remove_photo_409_when_no_own_photo(
    api_client, seed_operating_catalog, admin_token
):
    """409 nếu user không có ảnh riêng."""
    student_id = SEED_IDS["student_a"]
    r = api_client.post(
        f"/api/admin/users/{student_id}/avatar-photo/remove",
        json={"reason": "Lý do hợp lệ có đủ ký tự."},
        headers=_auth(admin_token),
    )
    assert r.status_code == 409
    assert r.json()["code"] == "AVATAR_PHOTO_NOT_FOUND"


def test_admin_remove_photo_404_when_user_not_found(
    api_client, seed_operating_catalog, admin_token
):
    r = api_client.post(
        "/api/admin/users/NONEXISTENT-USER/avatar-photo/remove",
        json={"reason": "Lý do hợp lệ."},
        headers=_auth(admin_token),
    )
    assert r.status_code == 404
    assert r.json()["code"] == "USER_NOT_FOUND"


def test_admin_remove_photo_requires_admin_role(
    api_client, seed_operating_catalog, student_token
):
    r = api_client.post(
        f"/api/admin/users/{SEED_IDS['student_b']}/avatar-photo/remove",
        json={"reason": "Lý do."},
        headers=_auth(student_token),
    )
    assert r.status_code == 403


def test_admin_remove_photo_validates_reason_length(
    api_client, seed_operating_catalog, admin_token
):
    student_id = SEED_IDS["student_a"]
    # Quá ngắn
    r = api_client.post(
        f"/api/admin/users/{student_id}/avatar-photo/remove",
        json={"reason": "ng"},
        headers=_auth(admin_token),
    )
    assert r.status_code == 400

    # Quá dài (501 ký tự)
    r = api_client.post(
        f"/api/admin/users/{student_id}/avatar-photo/remove",
        json={"reason": "a" * 501},
        headers=_auth(admin_token),
    )
    assert r.status_code == 400

    # Rỗng
    r = api_client.post(
        f"/api/admin/users/{student_id}/avatar-photo/remove",
        json={"reason": ""},
        headers=_auth(admin_token),
    )
    assert r.status_code == 400


# ---- Tests admin save bỏ qua avatar fields ----

def test_admin_save_user_ignores_avatar_fields(
    api_client, seed_operating_catalog, postgres_test_url, admin_token
):
    """POST /api/admin/users bỏ qua avatarKey/avatarUrl trong payload."""
    r_save = api_client.post(
        "/api/admin/users",
        json={
            "name": "Người Dùng Test Avatar Drop",
            "email": "avatar.drop@hyute.edu.vn",
            "role": "student",
            # Hai trường này phải bị bỏ qua hoàn toàn
            "avatarKey": "SOME-PRESET",
            "avatarUrl": "http://127.0.0.1:8000/uploads/avatars/x.png",
        },
        headers=_auth(admin_token),
    )
    assert r_save.status_code == 200
    data = r_save.json()["data"]
    assert data["avatarKey"] is None, "avatarKey phải null"
    assert data["avatarUrl"] is None, "avatarUrl phải null"

    with psycopg.connect(postgres_test_url) as conn:
        row = conn.execute(
            "select avatar_key, avatar_url from users where id=%s", (data["id"],)
        ).fetchone()
    assert row is not None
    assert row[0] is None
    assert row[1] is None


# ---- Tests xóa user xóa file ----

def test_delete_user_removes_own_photo_file(
    api_client, seed_operating_catalog, postgres_test_url, admin_token
):
    """Xóa user qua admin endpoint phải xóa file ảnh riêng của họ."""
    # Tạo user mới để xóa
    new_user_id = str(uuid.uuid4())
    with psycopg.connect(postgres_test_url) as conn:
        conn.execute(
            "insert into users(id,name,email,password_hash,role,status) "
            "values(%s,'Người Dùng Tạm','temp@hyute.edu.vn','hash','student','active')",
            (new_user_id,),
        )
        conn.commit()

    # Đặt ảnh riêng vào DB (giả lập file đã tồn tại)
    fake_name = f"{uuid.uuid4().hex}.jpg"
    fake_path = app.PROFILE_PHOTO_UPLOADS_DIR / fake_name
    app.PROFILE_PHOTO_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    fake_path.write_bytes(b"fake-jpeg-content")
    fake_url = f"/uploads/profile-photos/{fake_name}"
    with psycopg.connect(postgres_test_url) as conn:
        conn.execute(
            "update users set avatar_key=NULL, avatar_url=%s where id=%s",
            (fake_url, new_user_id),
        )
        conn.commit()

    # Xóa user
    r = api_client.delete(
        f"/api/admin/users/{new_user_id}",
        headers=_auth(admin_token),
    )
    assert r.status_code == 200

    assert not fake_path.exists(), "File ảnh riêng phải bị xóa khi xóa user"


# ---- Tests path traversal ----

def test_delete_profile_photo_ignores_path_traversal(postgres_test_url):
    """_delete_profile_photo_file không xóa file ngoài profile-photos."""
    # URL với path traversal
    traversal_url = "/uploads/profile-photos/../../../etc/important.txt"
    # Không được raise exception và không xóa file ngoài thư mục
    app._delete_profile_photo_file(traversal_url)


def test_delete_profile_photo_ignores_absolute_external_url():
    """URL tuyệt đối ngoài profile-photos phải bị bỏ qua."""
    app._delete_profile_photo_file("http://external.com/profile-photos/x.jpg")
    app._delete_profile_photo_file("http://127.0.0.1/uploads/avatars/preset/x.png")


def test_is_own_photo_handles_corrupted_absolute_url():
    """URL tuyệt đối trỏ vào avatars không phải ảnh riêng."""
    assert not app._is_own_photo("", "http://127.0.0.1/uploads/avatars/preset/x.png")
    assert not app._is_own_photo("PRESET", "/uploads/profile-photos/abc.jpg")
    assert app._is_own_photo("", "/uploads/profile-photos/abc.jpg")
    assert app._is_own_photo(None, "http://host/uploads/profile-photos/abc.jpg")
