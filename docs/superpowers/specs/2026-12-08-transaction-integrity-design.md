# Hoàn thiện tính đúng của giao dịch

Thiết kế được chủ dự án duyệt ngày 08/12/2026. Phạm vi lần triển khai này là giai đoạn 1 của lộ trình bốn giai đoạn.

- Mức điểm theo loại rác là nguồn cấu hình dùng chung. Giao dịch lưu đơn giá tại thời điểm tạo, số lượng thực tế được xác nhận nhân đơn giá và làm tròn lên như hiện tại. Các giao dịch cũ đang mở chưa có đơn giá lấy cấu hình hiện có khi nâng cấp. Giao dịch đã xác nhận mà chưa lưu đơn giá giữ trường này trống để tránh suy đoán giá lịch sử. Lịch sử đã cộng điểm giữ nguyên. Quy tắc cũ được trình bày để admin đối chiếu, không tự ghi đè cấu hình.
- Phiên đăng nhập được lưu trong PostgreSQL. Logout thu hồi phiên hiện tại, đổi/khôi phục mật khẩu thu hồi tất cả phiên. Token cũ yêu cầu đăng nhập lại.
- Khôi phục mật khẩu dùng mã ngẫu nhiên qua SMTP, hết hạn sau 15 phút, dùng một lần, tối đa 5 lần thử. Giới hạn yêu cầu gửi mã theo địa chỉ email. API không tiết lộ tài khoản tồn tại. SMTP phải được cấu hình để gửi email thực tế.
- Kiểm tra trùng hash ảnh giữa các giao dịch, ngưỡng số lượng theo đơn vị và tần suất theo người dùng. Ngưỡng do admin cấu hình, mặc định chỉ bật kiểm tra ảnh trùng. Mọi quyết định chặn cộng điểm đều lưu lý do và có luồng admin xem xét.
- Nhật ký tập trung ghi actor, thời gian, đối tượng, lý do và trước/sau cho thay đổi điểm, tài khoản, cấu hình và quyết định giao dịch. Nhật ký lưu cùng transaction nghiệp vụ, dữ liệu mật khẩu/token không xuất hiện trong audit.
- Giao diện web bổ sung cấu hình mức điểm, ngưỡng, danh sách nghi vấn và nhật ký. Web/mobile bổ sung quên mật khẩu và xử lý phiên hết hiệu lực.

Kiểm thử hồi quy bao gồm tính điểm và snapshot, cạnh tranh xác nhận, mã khôi phục, thu hồi phiên, quyền audit, đồng bộ API và client. PostgreSQL kiểm thử dùng database riêng có hậu tố `_test`.

## Vận hành bản nâng cấp

Chạy `python backend/local_db/upgrade_transaction_integrity.py` bằng runtime backend trước khi khởi chạy backend mới. Script đọc DATABASE_URL từ môi trường hoặc .runtime/DATABASE_URL.txt và áp dụng schema trong một transaction. Migration được thiết kế chạy lặp trong một transaction. Sau nâng cấp, các token cũ yêu cầu đăng nhập lại.

Cấu hình môi trường của tiến trình backend cho SMTP gồm `SMTP_HOST`, `SMTP_FROM`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`. Kết nối mặc định dùng STARTTLS cổng 587. Máy chủ dùng TLS trực tiếp đặt `SMTP_SSL=true` và cổng 465. Mật khẩu SMTP được giữ trong môi trường máy chủ.

Admin chỉnh mức điểm tại tab Quy tắc điểm của Ecopoint. Quy tắc cũ vẫn hiển thị để đối chiếu. Trang Kiểm soát giao dịch có ngưỡng theo đơn vị và nhật ký có phân trang. Mặc định kiểm tra ảnh trùng được bật, các ngưỡng số lượng và tần suất bằng 0 cho tới khi admin cấu hình theo hoạt động thực tế.

Hash cho ảnh trong thư mục uploads được backend tính từ nội dung file. Với đường dẫn ảnh từ hệ thống bên ngoài được giữ tương thích, hệ thống không sử dụng hash tự khai báo của client để quyết định ảnh trùng. Tình nguyện viên upload ảnh xác minh qua backend sẽ được tính hash trên máy chủ.
