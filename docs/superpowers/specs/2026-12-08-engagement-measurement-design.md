# Tham gia và đo lường, giai đoạn 4

Tiếp tục triển khai theo ủy quyền của chủ dự án, giữ các transaction điểm và thu gom đã hoàn thiện.

- Chiến dịch có thời gian, loại rác, người tham gia và tiến độ lấy từ đóng góp đã xác nhận trong thời gian người đó tham gia. Không tự tạo bút toán thưởng từ thao tác tham gia. Điều kiện chiến dịch được khóa sau khi có người tham gia.
- Nhà tài trợ và sổ tài trợ lưu cam kết, khoản thực nhận, khoản chi cùng tham chiếu chứng từ. Sổ chi không được vượt thực nhận. Đây là ghi nhận đối soát, không thực hiện thanh toán ngân hàng.
- Cộng đồng gồm nhóm, thành viên, bài viết và trao đổi. Bài/trao đổi phải qua kiểm duyệt, người gửi thấy nội dung đang chờ của mình. Chỉ trả tên hiển thị của tác giả, không công khai email, điện thoại hoặc thông tin học vụ.
- Báo cáo phân biệt đóng góp được xác minh theo đơn vị và khối lượng thực nhận của đối tác tái chế. Hệ số tác động có phiên bản, nguồn tham khảo và ngày hiệu lực. Chỉ ước tính CO2 khi có hệ số được quản trị viên khai báo, nêu rõ phần chưa có hệ số. Không cộng số món và kg vào một tổng số lượng.
- IoT dùng khóa ngẫu nhiên riêng cho thiết bị, chỉ lưu hash, có thu hồi và xoay khóa. Mỗi bản tin có sequence và thời gian đo, chống phát lại hoặc sửa nội dung của sequence đã nhận. Số đo hợp lệ cập nhật độ đầy, báo trạm đầy cho quản trị viên. IoT không xác nhận đóng góp hoặc cộng điểm.
- Sổ model lưu artifact, SHA-256, thứ tự lớp, ghi chú đánh giá và lịch sử kích hoạt. Chỉ đăng ký artifact trong thư mục model riêng, kiểm tra khả năng tải và hình dạng đầu vào/đầu ra trước khi kích hoạt. Runtime ghi phiên bản thực sự dùng vào kết quả máy chủ, hỗ trợ chuyển lại phiên bản trước. Model cục bộ trên mobile vẫn có vòng phát hành APK riêng.
- Có giao diện quản trị cho các luồng trên, màn hình mobile để tham gia chiến dịch/cộng đồng và xem tác động. Kiểm thử quyền, chống trùng, cạnh tranh sổ tài trợ, không tự thưởng điểm từ IoT/đăng bài và các thao tác model thất bại.
