# Trạng thái hoàn thiện chức năng

Cập nhật ngày 27/12/2026. Các mục dưới đây đã được triển khai trong mã nguồn tại workspace. Việc bật trên hệ thống đang chạy cần migration, cấu hình và phát hành ứng dụng tương ứng.

| Nhóm | Đã triển khai | Điều kiện vận hành |
|---|---|---|
| Tính đúng của giao dịch | Đơn giá thống nhất và snapshot, phiên có thể thu hồi, khôi phục tài khoản, phát hiện bất thường, nhật ký quản trị | Cấu hình SMTP; chọn ngưỡng bất thường theo vận hành |
| Vận hành tại trường | Phân ca, check-in/check-out, phiếu thu gom/bảo trì, snapshot vật liệu, đối tác, lô bàn giao và xác nhận thực nhận | Phân công ca trước khi volunteer xác nhận, chuyển liên kết bàn giao cho đối tác |
| Công cụ hằng ngày | Danh mục loại rác/nhiệm vụ, hộp thư, khiếu nại và điều chỉnh điểm một lần, phản hồi hai chiều, cache/bản nháp có ảnh và chống gửi trùng, sổ kho quà, sao lưu và phục hồi | Build mobile mới; push cần EAS/FCM/APNs; sao lưu định kỳ mặc định tắt |
| Tham gia và đo lường | Chiến dịch theo khoảng tham gia, nhà tài trợ và sổ chứng từ, cộng đồng có kiểm duyệt, báo cáo/CSV tác động, IoT có khóa và chống phát lại, registry/kích hoạt/chuyển lại model | Cấu hình cảm biến thật, nhập hệ số có căn cứ, triển khai artifact đã đánh giá tới máy chủ |

Từ 27/12/2026, web quản trị và ứng dụng di động dùng chung một ngôn ngữ thiết kế. Bố cục, nhãn và cách thao tác đổi nhiều so với tài liệu hướng dẫn cũ; các quy tắc nghiệp vụ dưới đây không đổi.

## Các ranh giới đã giữ

- Tham gia chiến dịch, đăng bài và số đo IoT không tự cộng điểm.
- Cam kết tài trợ không làm tăng tiền có thể chi. Hủy chứng từ giữ lịch sử và không được làm số dư âm. Sổ tài trợ không thực hiện thanh toán ngân hàng.
- Khối lượng tái chế lấy từ đối tác thực nhận. Số món và kg được báo cáo riêng. Thiếu hệ số thì chưa ước tính CO2 cho phần đó.
- Nhiệm vụ tính tiến độ theo khối lượng, theo số lượt hoặc theo số ngày, chọn khi tạo. Mỗi nhiệm vụ hoàn thành một lần cho mỗi sinh viên, chưa có cơ chế lặp lại theo ngày hoặc theo tuần.
- Khiếu nại ghi điều chỉnh điểm riêng, không sửa ngược vật liệu đã thu gom hoặc bàn giao.
- QR chỉ được tạo trên backend. Cache không thay thế quyền xác nhận hoặc phiên đăng nhập đã bị server từ chối.
- Model được kiểm tra checksum và chạy thử trước khi kích hoạt. Confidence không được trình bày là accuracy. Accuracy khai báo vẫn cần căn cứ đánh giá độc lập.

## Chưa xác minh trong môi trường thật

- Chưa áp dụng migration lên database sản xuất và chưa phát hành các thay đổi lên dịch vụ thật.
- Đã build APK release đủ module native và chạy trên máy ảo Android (28/12/2026). APK ký bằng khóa debug, chỉ dùng để cài thử. Chưa kiểm tra thiết bị vật lý.
- Chưa gửi email/push thật và chưa kết nối cảm biến thật.
- Chưa cấu hình hệ số CO2 sản xuất hoặc nhận tiền/chứng từ tài trợ thật.
- Dockerfile/Compose đã bổ sung công cụ và volume sao lưu, chưa build image Docker tại máy này vì không có Docker CLI.

## Tài liệu thao tác

- [Giao dịch](superpowers/specs/2026-12-08-transaction-integrity-design.md)
- [Ca trực, thu gom và bàn giao](superpowers/specs/2026-12-08-campus-operations-design.md)
- [Công cụ hằng ngày, sao lưu và phục hồi](daily-tools-operations.md)
- [Chiến dịch, cộng đồng, tác động, IoT và model](engagement-measurement-operations.md)

Các bộ kiểm thử dùng PostgreSQL riêng có hậu tố `_test`. Không có email, push, bài cộng đồng hoặc giao dịch tài trợ gửi tới người dùng thật trong quá trình kiểm thử.
