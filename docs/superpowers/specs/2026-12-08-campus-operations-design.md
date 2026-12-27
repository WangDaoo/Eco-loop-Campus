# Vận hành tại trường, giai đoạn 2

Tiếp tục lộ trình đã duyệt. Chủ dự án yêu cầu triển khai liên tục và tự quyết các chi tiết thông thường.

- Admin phân công ca có trạm, tình nguyện viên, giờ bắt đầu/kết thúc và ghi chú. Backend chặn ca trùng của cùng người. Tình nguyện viên check-in trong giờ trực và check-out sau khi xử lý hết QR đang nhận. Quyền quét/xác nhận được kiểm tra tại database theo ca đang check-in. Admin có quyền xử lý ngoại lệ hiện có.
- Phiếu thu gom/bảo trì có trạm, người phụ trách, hạn xử lý và trạng thái được giao, đang làm, hoàn tất hoặc hủy. Khi hoàn tất thu gom, hệ thống chụp danh sách giao dịch và tổng số lượng theo từng vật liệu/đơn vị trong cùng transaction. Thao tác thu gom cũ của admin dùng chung logic này.
- Mỗi vật phẩm được xác nhận chỉ thuộc một lần thu gom. Lịch sử thu gom cũ tiếp tục dùng mốc thời gian cũ để xác định phần đã lấy khỏi trạm. Giao dịch mới được khóa cùng trạm khi xác nhận để tránh bỏ sót giữa xác nhận và thu gom.
- Admin tạo đối tác và lô bàn giao từ các lần thu gom chưa thuộc lô khác. Mỗi dòng giữ nguyên đơn vị gốc và thêm khối lượng cân kg. Lô có trạng thái nháp, đã giao, đã nhận hoặc hủy. Hủy lô chưa nhận giải phóng các lần thu gom cho lô mới.
- Khi giao lô, backend tạo token ngẫu nhiên có thời hạn bảy ngày, database chỉ lưu hash. Admin tự gửi liên kết cho đối tác. Trang đối tác chỉ đọc lô tương ứng và xác nhận số lượng, khối lượng thực nhận, tên người nhận cùng ghi chú chênh lệch. Token được gửi trong header API để tránh xuất hiện trong URL request. Xác nhận chỉ được ghi một lần.
- Những thao tác này dùng audit của giai đoạn 1, cùng transaction với dữ liệu nghiệp vụ. UI web có trang Vận hành, mobile có ca đã phân công và công việc được giao.
- Khi nâng cấp, admin cần tạo ca trước khi tình nguyện viên tiếp tục xác nhận. Giao dịch cũ giữ dữ liệu điểm đã ghi. Đơn vị khác nhau được hiển thị riêng, không cộng số món vào số kg.

Kiểm thử gồm quyền và thời gian ca trực, ca trùng, check-out còn giao dịch, snapshot thu gom đồng thời, chống đưa trùng vật liệu vào lô, token hết hạn/dùng lại, đối chiếu khối lượng, audit và hồi quy các luồng giai đoạn 1.

## Sử dụng sau nâng cấp

1. Chạy `python backend/local_db/upgrade_transaction_integrity.py` bằng runtime backend để nâng cấp PostgreSQL trong một transaction.
2. Mở trang Vận hành tại `#/operations`, phân công ca cho tình nguyện viên đang hoạt động. Điền giờ bắt đầu/kết thúc theo giờ địa phương trên trình duyệt.
3. Tình nguyện viên mở màn hình Ca trực trên app, check-in đúng giờ và đúng trạm. Kết thúc ca yêu cầu đã xử lý hết QR đang nhận. Admin có thể xử lý giao dịch còn tồn qua trang Ecopoint.
4. Giao phiếu thu gom hoặc bảo trì cho người phụ trách. Phiếu thu gom hoàn tất sẽ chụp chi tiết vật liệu và làm trống số lượng đã ghi nhận tại trạm. Nút Đã thu gom tại trang Thùng rác dùng cùng quy trình.
5. Tạo đơn vị tiếp nhận. Trong tab Lô bàn giao, chọn vật liệu đã thu gom, nhập số kg cân thực tế cho từng dòng và tạo lô. Số lượng gốc được giữ riêng theo từng đơn vị.
6. Ghi nhận giao lô để tạo liên kết xác nhận. Admin tự chuyển liên kết cho đầu mối đối tác. Tạo lại liên kết thay thế liên kết cũ.
7. Đối tác mở liên kết, đối chiếu số lượng/khối lượng, nhập họ tên người nhận và ghi chú mọi chênh lệch rồi xác nhận. Web quản trị cập nhật trạng thái và số liệu thực nhận qua polling.

Lịch sử thu gom trước nâng cấp vẫn được hiển thị. Chỉ các lần thu gom có chi tiết vật liệu mới cung cấp nguồn cho lô bàn giao, vì bản ghi cũ không lưu vật liệu thực tế hoặc khối lượng cân. Hủy lô chưa nhận giữ lịch sử và giải phóng vật liệu để lập lô khác.
