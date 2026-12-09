# Triển khai quản trị tài khoản danh hiệu và quyền lợi

Chủ dự án đã duyệt thứ tự P0 → P1 → P2 → P3 và cho phép tự triển khai các chi tiết thông thường.

- P0 sửa cập nhật user bằng UPDATE theo id, chốt admin cuối cùng ở PostgreSQL có khóa cho thao tác đồng thời, thu hồi phiên khi role thay đổi và kiểm tra lại người nhận ở điểm phát quà.
- P1 bổ sung quyền xác minh/phát thưởng theo phạm vi và thời hạn. Sinh viên nhận quyền bổ sung vẫn giữ tài khoản student. Quyền volunteer cũ được nhập một lần thành quyền kế thừa có dấu vết để admin rà soát, không có cơ chế fallback theo role sau khi thu hồi.
- Quyền nhận thưởng dùng lô có snapshot và nguồn cấp. Chương trình thưởng quy định nơi nhận, thời gian, hạn mức và nhu cầu duyệt độc lập. Số dư thực không bị trừ ở bước giữ chỗ; khả dụng trừ giữ điểm/kho đang hiệu lực, bàn giao chuyển giữ chỗ thành chi/xuất đúng một lần.
- Hoàn trả theo dòng và số lượng. Tiếp nhận/kiểm tra và quyết định hoàn điểm được ghi riêng, hàng chỉ vào tồn sử dụng được sau quyết định kiểm nhận. Hủy lô fulfilled qua endpoint cũ bị chặn. Đối với quyền lợi đã sử dụng cần đối soát, không tự tạo lại kho.
- P2 có phiên bản tiêu chí, kỳ xét, hồ sơ bằng chứng, sổ cấp, trạng thái đình chỉ/thu hồi/hết hạn và mã tra cứu. Thành tích lấy từ nguồn đã xác minh, tách khỏi số dư ví. Kỳ đã chốt giữ snapshot; đổi tiêu chí không sửa hồ sơ đã cấp.
- P3 liên kết quyền lợi của từng phiên bản danh hiệu với chương trình thưởng, cấp theo danh sách có kết quả từng người và chống trùng. Thu hồi tạo hồ sơ tác động, vô hiệu phần chưa sử dụng, mở đối soát cho phần đã phát; không truy thu hoặc hoàn lặp.
- Bổ sung giao diện quản trị và mobile, hợp đồng API tương thích ở các trường cũ. Kiểm thử PostgreSQL thật cho cạnh tranh dữ liệu, hiệu lực quyền, giữ/chi/hoàn, cấp/thu hồi và chạy lại tác vụ.
