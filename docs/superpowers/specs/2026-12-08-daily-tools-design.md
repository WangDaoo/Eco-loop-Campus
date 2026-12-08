# Công cụ sử dụng hằng ngày, giai đoạn 3

Tiếp tục lộ trình đã duyệt theo yêu cầu triển khai tự động của chủ dự án.

- Web quản trị có giao diện danh mục loại rác và nhiệm vụ, tái sử dụng API hiện có. Khi nhiệm vụ đã có tiến độ, các điều kiện và mức thưởng được bảo vệ để giữ lịch sử thưởng nhất quán.
- Thông báo cá nhân lưu trong PostgreSQL, có trạng thái đã đọc và khóa sự kiện chống trùng. Thông báo phát sinh từ giao dịch, đổi thưởng, nhiệm vụ, phản hồi, ca trực và công việc. Push dùng Expo khi cấu hình project/credentials, có outbox thử lại trên backend. Nội dung push nhắc mở ứng dụng để xem chi tiết.
- Sinh viên gửi khiếu nại từ lịch sử giao dịch. Admin trả lời, chấp nhận hoặc từ chối. Điều chỉnh điểm được ghi thành bút toán tham chiếu khiếu nại trong cùng transaction. Số liệu vật liệu tiếp tục theo các bản ghi xác minh và bàn giao.
- Phản hồi có trao đổi hai chiều, hiển thị trạng thái và nội dung xử lý cho người gửi.
- App lưu dữ liệu đọc gần nhất theo tài khoản. Bản nháp gửi rác và phản hồi được lưu bền vững kèm ảnh trong vùng dữ liệu app. Hàng đợi tự thử lại khi có kết nối hoặc người dùng bấm đồng bộ. QR thật được lấy từ backend sau khi gửi thành công. Mỗi yêu cầu có khóa chống tạo trùng và kiểm tra tài khoản sở hữu.
- Kho quà có số dư đầu, nhập/xuất/điều chỉnh kèm lý do, lịch sử đổi thưởng/hoàn kho và ngưỡng tồn thấp. Trigger lưu mọi thay đổi tồn kho trong cùng transaction.
- Sao lưu gồm PostgreSQL custom dump, uploads và manifest checksum. Các thao tác ghi/xóa file upload phối hợp bằng advisory lock trong lúc sao lưu. Có CLI kiểm tra và phục hồi vào database/thư mục ảnh riêng. Backend hỗ trợ lịch sao lưu khi cấu hình khoảng thời gian và pg_dump tương thích máy chủ.

Các kiểm thử tập trung vào quyền sở hữu, chống tạo trùng, hoàn tất khiếu nại một lần, số dư kho, hàng đợi sau lỗi mạng/đổi tài khoản và vòng sao lưu–kiểm tra–phục hồi. Không gửi push hoặc email đến người dùng thật trong kiểm thử.
