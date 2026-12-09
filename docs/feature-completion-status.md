# Trạng thái hoàn thiện chức năng

Cập nhật ngày 09/12/2026. Các mục dưới đây đã được triển khai trong mã nguồn tại workspace. Việc bật trên hệ thống đang chạy cần migration, cấu hình và phát hành ứng dụng tương ứng.

| Nhóm | Đã triển khai | Điều kiện vận hành |
|---|---|---|
| Tính đúng của giao dịch | Đơn giá thống nhất và snapshot, phiên có thể thu hồi, khôi phục tài khoản, phát hiện bất thường, nhật ký quản trị | Cấu hình SMTP; chọn ngưỡng bất thường theo vận hành |
| Vận hành tại trường | Phân ca, check-in/check-out, phiếu thu gom/bảo trì, snapshot vật liệu, đối tác, lô bàn giao và xác nhận thực nhận | Phân công ca trước khi volunteer xác nhận, chuyển liên kết bàn giao cho đối tác |
| Công cụ hằng ngày | Danh mục loại rác/nhiệm vụ, hộp thư, khiếu nại và điều chỉnh điểm một lần, phản hồi hai chiều, cache/bản nháp có ảnh và chống gửi trùng, sổ kho quà, sao lưu và phục hồi | Build mobile mới; push cần EAS/FCM/APNs; sao lưu định kỳ mặc định tắt |
| Tham gia và đo lường | Chiến dịch theo khoảng tham gia, nhà tài trợ và sổ chứng từ, cộng đồng có kiểm duyệt, báo cáo/CSV tác động, IoT có khóa và chống phát lại, registry/kích hoạt/chuyển lại model | Cấu hình cảm biến thật, nhập hệ số có căn cứ, triển khai artifact đã đánh giá tới máy chủ |
| Tài khoản, danh hiệu và quyền lợi (P0–P3) | Bảo vệ admin cuối cùng, quyền theo điểm/thời hạn, sổ cấp thưởng, giữ điểm/tồn, trả từng phần có kiểm nhận, danh hiệu có bằng chứng và kỳ xét, quyền lợi liên kết, cấp hàng loạt và đối soát thu hồi | Rà soát quyền kế thừa và loại bàn giao quà; nâng cấp schema/backend/web/mobile cùng phiên bản; có admin duyệt độc lập khi chính sách yêu cầu |
| Kho theo điểm và bảng công việc (P4) | Tồn usable/quarantine từng kho, số đầu kỳ có đối chiếu/hủy đảo, giữ/phát/đổi nơi nhận/hoàn đúng kho, điều chuyển hai đầu và nhận từng phần, kiểm kê đóng băng theo SKU với duyệt độc lập, bảng việc có nguồn/phân công/hạn/lịch sử và worker nhắc chống trùng | Đếm và ký số đầu kỳ thật; bật WORK_QUEUE_ENABLED; cài mobile mới; nghiệm thu pilot 5 ngày hoạt động, tối đa 30 người |

## Các ranh giới đã giữ

- Tham gia chiến dịch, đăng bài và số đo IoT không tự cộng điểm.
- Cam kết tài trợ không làm tăng tiền có thể chi. Hủy chứng từ giữ lịch sử và không được làm số dư âm. Sổ tài trợ không thực hiện thanh toán ngân hàng.
- Khối lượng tái chế lấy từ đối tác thực nhận. Số món và kg được báo cáo riêng. Thiếu hệ số thì chưa ước tính CO2 cho phần đó.
- Khiếu nại ghi điều chỉnh điểm riêng, không sửa ngược vật liệu đã thu gom hoặc bàn giao.
- QR chỉ được tạo trên backend. Cache không thay thế quyền xác nhận hoặc phiên đăng nhập đã bị server từ chối.
- Model được kiểm tra checksum và chạy thử trước khi kích hoạt. Confidence không được trình bày là accuracy. Accuracy khai báo vẫn cần căn cứ đánh giá độc lập.

## Chưa xác minh trong môi trường thật

- Chưa áp dụng migration lên database sản xuất và chưa phát hành các thay đổi lên dịch vụ thật.
- Chưa build APK mới với các module native vừa thêm, chưa kiểm tra thiết bị vật lý.
- Chưa gửi email/push thật và chưa kết nối cảm biến thật.
- Chưa cấu hình hệ số CO2 sản xuất hoặc nhận tiền/chứng từ tài trợ thật.
- Dockerfile/Compose đã bổ sung công cụ và volume sao lưu, chưa build image Docker tại máy này vì không có Docker CLI.

## Tài liệu thao tác

- [Giao dịch](superpowers/specs/2026-12-08-transaction-integrity-design.md)
- [Ca trực, thu gom và bàn giao](superpowers/specs/2026-12-08-campus-operations-design.md)
- [Công cụ hằng ngày, sao lưu và phục hồi](daily-tools-operations.md)
- [Chiến dịch, cộng đồng, tác động, IoT và model](engagement-measurement-operations.md)
- [Tài khoản, danh hiệu và vòng đời quyền lợi](account-recognition-benefits-implementation-2026-12-09.md)

Các bộ kiểm thử dùng PostgreSQL riêng có hậu tố `_test`. Không có email, push, bài cộng đồng hoặc giao dịch tài trợ gửi tới người dùng thật trong quá trình kiểm thử.
