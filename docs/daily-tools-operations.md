# Vận hành công cụ hằng ngày

## Nâng cấp

Giữ bản sao database hiện tại, dừng các phiên bản backend cũ rồi chạy migration trong một transaction. Cấu hình `DATABASE_URL` của môi trường cần nâng cấp trước khi chạy.

```powershell
.runtime/backend-venv/Scripts/python.exe backend/local_db/upgrade_transaction_integrity.py
```

Khởi động lại backend và build lại web/mobile. Thay đổi có thêm module native Expo nên bản APK cũ không nhận được tính năng này chỉ bằng cập nhật JavaScript.

## Danh mục và kho quà

- Web có mục **Loại rác / Nhiệm vụ**. Điểm loại rác mới áp dụng cho lượt gửi mới. Lượt cũ giữ snapshot.
- Nhiệm vụ có sự kiện tham gia không thể đổi mục tiêu, điều kiện hoặc thưởng, cũng không thể xóa lịch sử bằng API danh mục cũ. Có thể đổi tên, mô tả và tạm ngừng. Tạo nhiệm vụ mới cho chính sách mới.
- **Công cụ hằng ngày → Kho quà** ghi nhận nhập, xuất và điều chỉnh. Số âm là xuất kho, số dương là nhập kho. Mỗi thao tác cần lý do. Quà không giới hạn cần khai báo tồn đầu trước khi theo dõi kho.
- Nâng cấp chỉ ghi số dư đầu đang có, không tạo lại các lần nhập/xuất không còn chứng từ. Đổi quà và hoàn tác đổi quà tự ghi bút toán tham chiếu lô đổi thưởng trong cùng transaction.
- Quà có sổ kho được giữ để đối soát, chuyển sang tạm ngừng khi không dùng nữa.

## Khiếu nại và phản hồi

Người gửi mở **Lịch sử → Gửi khiếu nại** cho lượt bị từ chối hoặc đã xác nhận. Mỗi lượt chỉ có một khiếu nại đang mở. Quản trị viên nhập phúc đáp, kết quả và số điểm điều chỉnh. Backend khóa và xử lý một lần, ghi bút toán riêng, không sửa số liệu vật liệu đã thu gom/bàn giao. Điều chỉnh không được làm số dư điểm âm.

Người gửi và quản trị viên trao đổi trong cùng một chuỗi phản hồi. Khi người gửi bổ sung thông tin, chuỗi mở lại ở trạng thái đang xử lý. Trả lời xử lý báo trạm đầy vẫn phát sự kiện nhiệm vụ, chống thưởng lặp theo mã phản hồi.

## Mạng yếu

App lưu dữ liệu đọc gần nhất theo tài khoản. Khi lỗi mạng hoặc lỗi máy chủ, app có thể hiển thị bản đã lưu. Khi server trả về phiên hết hạn hoặc tài khoản không còn quyền, app không dùng cache để bỏ qua đăng nhập.

Chụp/chọn ảnh, chọn trạm và loại rác rồi bấm **Lưu bản nháp đóng góp**. Ảnh được sao chép vào vùng lưu trữ của ứng dụng. Phản hồi cũng có nút lưu để gửi sau. Tối đa 100 mục chưa gửi cho mỗi tài khoản. Hàng đợi tự thử lại khi app đang mở và đồng bộ dữ liệu, khi app trở lại foreground hoặc khi bấm gửi lại. Không có tác vụ gửi ngầm khi hệ điều hành đã đóng app.

Trong **Cá nhân → Thông báo và bản nháp**, người dùng xem lỗi, thử lại, xóa bản nháp và xem mã QR thật sau khi gửi. Chỉ máy chủ tạo QR. Mã hết hạn hoặc đã xử lý được kiểm tra lại từ lịch sử. Khóa yêu cầu được giữ qua lần khởi động lại để mất phản hồi sau khi server commit không tạo thêm lượt gửi. Lỗi dữ liệu 4xx cần kiểm tra hoặc tạo bản nháp mới, lỗi mạng/5xx tiếp tục đợi. Bản nháp tài khoản A không gửi bằng phiên của B.

## Thông báo

Hộp thư PostgreSQL hoạt động ngay sau migration, có phân trang và trạng thái đã đọc riêng từng người. Sự kiện được lưu cùng transaction nghiệp vụ.

Push là tùy chọn. Bản mobile cần `EXPO_PUBLIC_EAS_PROJECT_ID` hoặc project ID trong cấu hình EAS, cấu hình FCM/APNs tương ứng và quyền thông báo trên thiết bị. Bật trên backend bằng `EXPO_PUSH_ENABLED=true`, thêm `EXPO_ACCESS_TOKEN` nếu dự án yêu cầu. Người dùng bấm **Bật thông báo trên thiết bị** sau khi đăng nhập. SDK được chọn theo `expo/bundledNativeModules.json` của Expo 51 trong repo. Tham khảo [tài liệu Expo Notifications](https://docs.expo.dev/push-notifications/push-notifications-setup/).

Push chỉ chứa lời nhắc chung và mã thông báo. Chi tiết được đọc trong hộp thư sau xác thực. Worker dùng `FOR UPDATE SKIP LOCKED`, kiểm tra lại tài khoản/phiên trước khi gửi, thử tối đa 5 lần với khoảng chờ tăng dần. `sent` nghĩa là Expo chấp nhận ticket, chưa phải xác nhận người dùng đã nhận hoặc đọc. Trường hợp nhà cung cấp nhận nhưng phản hồi mạng bị mất có thể gửi lặp lời nhắc, không tạo lặp giao dịch. Khi đăng xuất hoặc thu hồi phiên, thông báo còn chờ của phiên đó bị hủy trước khi gửi. Người dùng cần bật lại push sau lần đăng nhập mới. Môi trường kiểm thử dùng nhà cung cấp giả, không gửi push thật.

## Sao lưu và phục hồi

Web **Sao lưu** có tạo bản sao, kiểm tra checksum và tải xuống bằng phiên admin. Bản ZIP gồm PostgreSQL custom dump, toàn bộ uploads và manifest SHA-256. Bản sao chứa thông tin tài khoản và phiên, cần lưu trong nơi chỉ quản trị viên được truy cập. Biến môi trường, mật khẩu SMTP và model không được đóng gói.

Máy chạy native cần `pg_dump` và `pg_restore` cùng phiên bản hoặc mới hơn PostgreSQL server. Có thể đặt `POSTGRES_BIN` tới thư mục bin, ví dụ `C:/Program Files/PostgreSQL/17/bin`. Dockerfile cài PostgreSQL client 17 theo [kho gói chính thức PostgreSQL](https://www.postgresql.org/download/linux/debian/), tương ứng service `postgres:17`. Volume `ecoloop_backups` giữ bản sao khi container được tạo lại.

- `BACKUP_DIR` là thư mục lưu, mặc định native `.runtime/backups`.
- `UPLOADS_DIR` cho phép chỉ định thư mục uploads khi khởi chạy môi trường đã phục hồi.
- `BACKUP_INTERVAL_HOURS=0` mặc định tắt lịch. Đặt số lớn hơn 0 để worker tạo bản sao khi backend khởi động và theo chu kỳ, tối thiểu một giờ. Lịch chạy khi backend còn hoạt động, không tạo lịch hệ điều hành.
- File upload được phối hợp bằng khóa advisory PostgreSQL để không ghi/xóa giữa snapshot database và đóng gói ảnh. Nếu đang có tác vụ ghi ảnh hoặc sao lưu khác, lần sao lưu trả lỗi để thử lại sau.
- Công cụ giữ các bản sao đã tạo, không tự xóa theo thời gian. Quản trị viên quản lý dung lượng và sao chép bản sao sang nơi lưu riêng.

Kiểm tra bản sao mà không kết nối database.

```powershell
.runtime/backend-venv/Scripts/python.exe backend/backup_service.py verify --archive .runtime/backups/ecoloop-TEN-BAN-SAO.zip
```

Phục hồi vào database mới, rỗng, có hậu tố `_restore` hoặc `_test`. Đặt `DATABASE_URL` trỏ tới database đích này trước khi chạy. Thư mục ảnh đích chưa được tồn tại.

```powershell
.runtime/backend-venv/Scripts/python.exe backend/backup_service.py restore --archive .runtime/backups/ecoloop-TEN-BAN-SAO.zip --uploads .runtime/restored-uploads
```

Công cụ kiểm tra manifest, checksum và đường dẫn trước khi giải nén. `pg_restore --single-transaction --exit-on-error` hoàn tác database khi gặp lỗi, dọn đúng thư mục ảnh vừa tạo nếu phục hồi thất bại. Không có nút ghi đè database đang phục vụ người dùng. Sau khi phục hồi, khởi động một backend riêng với `DATABASE_URL` và `UPLOADS_DIR` mới, kiểm tra đăng nhập, ảnh, số dư và các lô bàn giao trước khi chuyển dịch vụ.
