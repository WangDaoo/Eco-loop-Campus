# Khoảnh khắc: trang chia sẻ ảnh trong trường

Ngày: 2027-01-02. Người dùng đã chốt: bài đăng hiện ngay. Bản đầu chưa có bình luận là đề xuất khi thiết kế, người dùng chưa trả lời riêng về điểm này.

## Mục tiêu

Sinh viên, tình nguyện viên và quản trị viên đăng một ảnh kèm vài dòng chữ, xem bài của người khác và thả tim. Quản trị viên ẩn hoặc xoá bài xấu trên web. Mục "Cộng đồng" trong Chiến dịch (chỉ có chữ, theo nhóm, duyệt trước) giữ nguyên.

## Phạm vi bản đầu

- Có: bảng tin mới nhất trước và tải theo trang, đăng bài, xoá bài của mình, thả tim, báo cáo, ẩn bài của một người, trang kiểm duyệt trên web.
- Không có: bình luận, nhiều ảnh trong một bài, video, sửa bài, cộng Ecopoint cho đăng bài hay thả tim (tránh cày điểm).

## Dữ liệu (thêm vào `backend/local_db/schema.sql`)

Chỉ thêm bảng mới bằng `create table if not exists`, không sửa bảng cũ.

- `moments`: người đăng, chữ (tối đa 500), tên file ảnh, kích thước ảnh, trạng thái, ghi chú và người kiểm duyệt, mã yêu cầu chống đăng trùng, thời điểm tạo.
- `moment_likes`, `moment_reports`: mỗi người một dòng cho mỗi bài.
- `moment_mutes`: ai đã ẩn bài của ai.

Trạng thái: `published` (đang hiện), `held` (tự ẩn vì bị báo cáo, chờ xem), `hidden` (quản trị viên ẩn). Xoá bài là xoá hẳn dòng và file ảnh. Xoá tài khoản kéo theo bài, tim, báo cáo và file ảnh của tài khoản đó. Bảng `moments` có trigger ghi nhật ký như các bảng khác.

## Máy chủ (`backend/moments.py`, gắn vào `app.py` cạnh `engagement`)

Dành cho app, mọi vai trò đã đăng nhập:

| Lệnh | Việc |
| --- | --- |
| `GET /api/mobile/moments?before=&mine=` | 10 bài một trang, trả `nextCursor`. `mine=true` trả bài của mình, kể cả bài bị ẩn và lý do |
| `POST /api/mobile/moments` | Gửi ảnh, chữ, `clientRequestId` |
| `DELETE /api/mobile/moments/{id}` | Xoá bài của mình; bài của người khác trả 403 |
| `PUT`, `DELETE /api/mobile/moments/{id}/like` | Thả tim, bỏ tim; gọi lại không đổi kết quả |
| `POST /api/mobile/moments/{id}/report` | Báo cáo kèm lý do |
| `GET /api/mobile/moments/mutes`, `PUT`, `DELETE .../mutes/{userId}` | Xem, thêm, bỏ người đã ẩn |

Dành cho quản trị viên: `GET /api/admin/moments?status=reported|published|hidden`, `POST /api/admin/moments/{id}/moderate`, `POST /api/admin/moments/{id}/remove`. Ẩn và xoá bắt buộc có lý do 3–500 ký tự.

Quy tắc:

- Phân trang theo `(created_at, id)` nên bài mới đăng không làm lặp hay sót bài khi cuộn.
- Bảng tin chung bỏ bài bị ẩn, bài của tài khoản bị khoá, bài của người mà mình đã ẩn và bài mình đã báo cáo.
- Đủ 3 người báo cáo thì bài chuyển sang `held`, quản trị viên và người đăng được báo. Khi quản trị viên đã xem và cho hiện thì bài không tự ẩn nữa; báo cáo mới vẫn vào danh sách chờ xem.
- Mỗi người tối đa 10 bài một ngày theo giờ Việt Nam.
- Gửi lại cùng `clientRequestId` trả về bài đã đăng, không tạo bài thứ hai.
- Ảnh: chỉ nhận JPEG, PNG, WEBP; từ chối file quá 10 MB hoặc quá 50 triệu điểm ảnh; xoay theo EXIF, thu cạnh dài về 1280, mã hoá lại thành JPEG không có EXIF và GPS; lưu ở `uploads/moments` dưới tên ngẫu nhiên.
- `/uploads` là thư mục công khai như ảnh đại diện: ai có đường dẫn đều mở được ảnh, kể cả khi bài đã ẩn.
- Không thêm gì vào `load_mobile_initial_data`.

## App

- Màn `Moments` trong ngăn xếp, mở từ Trang chủ và từ mục Hoạt động ở Cá nhân. Hai mục: Mọi người, Của tôi.
- Danh sách dùng `FlatList`, cuộn gần cuối thì tải trang tiếp.
- Đăng bài trong một bảng trượt: chụp hoặc chọn ảnh, xem trước, viết chữ. Ảnh được thu nhỏ trên máy trước khi gửi.
- Tim đổi ngay khi chạm, trả lại như cũ nếu máy chủ báo lỗi.
- Máy chủ cũ trả 404 thì màn hình nói tính năng chưa có trên máy chủ này.

## Web quản trị

Trang `/moments` trong nhóm "Điểm & cộng đồng": ba mục Bị báo cáo, Đang hiện, Đã ẩn; xem ảnh đầy đủ, lý do báo cáo, cho hiện lại, ẩn, xoá.

## Kiểm thử

- Máy chủ trên PostgreSQL thật: quyền đăng, xoá, ẩn; ảnh hỏng, sai loại, quá lớn; GPS bị xoá; phân trang; tự ẩn sau 3 báo cáo; giới hạn mỗi ngày; gửi trùng; xoá tài khoản; nâng cấp từ bản cơ sở dữ liệu cũ vẫn giữ dữ liệu.
- App: lớp gọi máy chủ, quy tắc danh sách và lỗi 404. Web: danh sách, ẩn, xoá, lý do bắt buộc.
