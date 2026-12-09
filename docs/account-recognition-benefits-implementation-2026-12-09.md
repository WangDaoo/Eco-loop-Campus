# Tài khoản, danh hiệu và quyền lợi — triển khai 09/12/2026

## Phạm vi đã thực hiện

| Mức | Hành vi |
| --- | --- |
| P0 | Cập nhật đúng tài khoản theo `id`, không tạo mới khi sửa. PostgreSQL bảo vệ admin hoạt động cuối cùng kể cả hai thao tác hạ quyền đồng thời. Đổi vai trò/mật khẩu/trạng thái thu hồi phiên. Quét nhận quà kiểm tra lại tài khoản người nhận, quyền người phát và chặn tự xuất cho bản thân. |
| P1 | Quyền xác minh và phát quà có điểm áp dụng, ngày bắt đầu/kết thúc, sổ cấp/thu hồi, thông báo và thu hồi phiên. Chương trình thưởng có hạn mức, nơi nhận, thời gian và tùy chọn người duyệt độc lập. Giữ điểm/tồn, bàn giao một lần, trả theo dòng/số lượng, kiểm nhận, hoàn theo giá gốc và nhập kho riêng. |
| P2 | Danh hiệu có phiên bản tiêu chí bất biến, kỳ xét, snapshot nguồn bằng chứng, cấp/đình chỉ/thu hồi/cấp lại có liên kết. Điểm thành tích chỉ lấy từ đóng góp và nhiệm vụ đã xác minh; không bị giảm khi đổi quà. Kỳ đã kết thúc chốt bảng điểm/xếp hạng, đồng điểm cùng hạng. Tra cứu danh hiệu cần người nhận cho phép, không công bố danh tính. |
| P3 | Quyền lợi gắn với phiên bản danh hiệu và chương trình thưởng, mỗi liên kết chỉ sinh một đề nghị cho mỗi lần cấp. Đợt cấp tối đa 200 người lưu kết quả từng người; chạy lại bỏ qua dòng thành công. Thu hồi/đình chỉ danh hiệu hủy quyền nhận chưa dùng, còn quà đã phát mở đối soát; không tự nhập kho hoặc trừ ví. |

## Cách vận hành

Web Admin có mục **Danh hiệu / Quyền lợi** tại `#/lifecycle`, gồm năm nhóm: quyền nghiệp vụ, cấp thưởng, hoàn trả, danh hiệu/kỳ xét, liên thông/hàng loạt. Nhập lý do trước quyết định trên sổ. Các biểu mẫu tạo mới có căn cứ và dữ liệu riêng.

Sinh viên được cấp quyền vẫn có vai trò `student`, tiếp tục dùng chức năng sinh viên, và có thêm lối vào ca trực/quét nghiệp vụ từ Cá nhân. Mobile có **Danh hiệu và quyền nhận quà** để xem mã nhận, hạn nhận, yêu cầu trả từng phần, lịch sử hoàn, kỳ thành tích và hiệu lực quyền. Khi đổi quà, người nhận chọn địa điểm.

Quyền `contribution.verify` cần thêm ca đã check-in tại đúng điểm mới xác minh được đóng góp. Phân ca phải nằm trọn trong thời hạn quyền. Quyền `reward.fulfill` được kiểm tra theo nơi nhận ghi trong lô; không được tự phát hoặc tự nhận trả quà của mình.

Chương trình cần duyệt độc lập mặc định yêu cầu hai admin khác nhau. Hạn mức là số đề nghị đã được duyệt trong chương trình, gồm cả lịch sử đã thu hồi; không tự phục hồi hạn mức sau thu hồi. Cấp lại trong chính sách khác dùng chương trình mới có hạn mức riêng. Chương trình đã đóng hoặc thu hồi không mở lại.

## Giữ chỗ và hoàn trả

- Số dư thực chưa giảm khi giữ chỗ. Điểm khả dụng bằng số dư trừ giữ đang hiệu lực. Tồn khả dụng bằng tồn thực trừ số giữ đang hiệu lực; hạn giữ hết thì không còn chiếm khả dụng.
- Bàn giao khóa người nhận/lô và các mặt hàng, chuyển giữ sang tiêu thụ rồi mới trừ điểm/tồn trong cùng transaction. Không thể giảm ví hoặc tồn xuống dưới giữ còn hiệu lực.
- Mã yêu cầu ổn định trả lại đúng QR cũ; dùng cùng mã với nội dung khác bị từ chối.
- Lô đã bàn giao không còn hủy qua endpoint cũ. Yêu cầu trả ghi dòng gốc và số lượng; các yêu cầu còn mở cùng giữ giới hạn số còn được trả.
- Người tiếp nhận ghi thực nhận và tình trạng. Quản trị duyệt hoàn theo thực nhận và giá điểm lúc xuất. Gửi lại quyết định không hoàn thêm lần nữa.
- Hàng hỏng ở ngoài tồn dùng được. Hàng vật lý đạt yêu cầu chỉ nhập lại sau nút quyết định riêng; nhập lại lặp không tăng tồn thêm.
- Voucher/dịch vụ đã dùng không được hoàn điểm hoặc nhập tồn. Voucher chưa dùng cần bằng chứng đối tác, hoàn điểm theo quyết định; không tự tái phát hành voucher. Loại bàn giao được snapshot trong dòng nhận, sửa danh mục sau này không đổi hàng lịch sử.

## Danh hiệu và đối soát

Chốt kỳ lấy nguồn đã ghi nhận tại thời điểm chốt, với khoảng thời gian `[bắt đầu, kết thúc)`. Nguồn điểm gồm `qr_submission` và `mission_reward`; điểm điều chỉnh thủ công, đổi quà, hoàn điểm và IoT không tạo thành tích. Tiêu chí hiện có: điểm thành tích, số đóng góp hoặc số ca hoàn tất. Bảng điểm đã chốt không tự sửa khi phát hiện nguồn sai; nguồn bị vô hiệu làm đình chỉ danh hiệu liên quan và xử lý quyền lợi để giữ dấu vết quyết định.

Ngừng cấp một phiên bản không thu hồi danh hiệu đã cấp. Danh hiệu thu hồi/hết hạn chỉ cấp lại bằng bản ghi mới chỉ rõ bản cũ. Khôi phục danh hiệu bị đình chỉ không tự hồi sinh quyền nhận quà đã thu hồi. Quyền lợi vẫn qua hạn mức và duyệt của chương trình.

Hồ sơ đối soát có thể chốt đã nhận trả khi lô đã trả đầy đủ, hoặc miễn thu hồi có lý do. Người chốt phải khác người mở hồ sơ và người nhận. Hoàn trả dùng cùng sổ ở P1, nên không có hai đường cùng hoàn điểm/tồn. Không phát sinh truy thu tự động làm ví âm.

## Nâng cấp và dữ liệu cũ

Schema chuẩn nằm ở `backend/local_db/schema.sql`; áp dụng nguyên bộ trong một transaction bằng `backend/local_db/upgrade_transaction_integrity.py` với `DATABASE_URL` của môi trường đích. Script không chọn database kiểm thử thay môi trường đang vận hành. Bản triển khai này chỉ áp dụng trên PostgreSQL kiểm thử riêng.

Trước khi áp dụng môi trường vận hành, dùng quy trình sao lưu hiện có và triển khai backend/web/mobile cùng phiên bản. Migration giữ lịch sử giao dịch đã bàn giao. QR cũ còn chờ nhưng chưa có giữ chỗ được hết hạn để người dùng tạo lại, tránh phát quá tồn.

Quyền tình nguyện viên hiện hữu được nhập **một lần** thành quyền kế thừa có dấu vết, phạm vi toàn hệ thống và chưa có hạn kết thúc để giữ tương thích vận hành. Admin cần rà soát, cấp quyền hữu hạn theo điểm rồi thu hồi quyền kế thừa. Sau đó không có fallback theo role và chạy lại migration không cấp lại quyền đã thu hồi. Tài khoản tình nguyện viên mới không tự có quyền nghiệp vụ.

Quà cũ mặc định là hàng vật lý. Admin rà soát phân loại voucher/dịch vụ trong nhóm Cấp thưởng trước khi cấp lô mới. Giới hạn hiện tại: API sổ quản trị trả tối đa 500 lô/hồ sơ gần nhất, sổ nguồn 1.000 dòng; đợt hàng loạt tối đa 200 người. Chưa có phát hành chứng chỉ Open Badges ký số hoặc tích hợp hệ thống voucher ngoài; mã tra cứu là xác minh bản ghi nội bộ.

## Kiểm chứng

Các kiểm thử PostgreSQL thật bao gồm admin cuối cùng đồng thời, phiên khi đổi quyền, phạm vi/hết hạn quyền, cạnh tranh giữ quà cuối, bảo vệ giữ điểm/tồn, hoàn từng phần theo giá gốc, nhập kho có kiểm nhận, voucher đã dùng, duyệt độc lập/hạn mức, tiêu chí bất biến, cấp lại tường minh, thu hồi quyền lợi đã dùng/chưa dùng, hàng loạt chạy lại và migration không hồi sinh quyền đã thu hồi. Kiểm thử E2E cũ được chuyển sang luồng tiếp nhận/hoàn/nhập thực tế.


Kết quả kiểm tra: toàn bộ backend **270 passed**; gate cuối vòng đời/quyền/tài khoản **28 passed**, gate hoàn trả/voucher **2 passed**. Web **309 passed**, 16 legacy skipped, production build đạt. Mobile **259 passed**, TypeScript đạt. Kiểm tra lỗi Python và `git diff --check` đạt. Đây là kết quả kiểm thử workspace, không phải xác nhận đã phát hành lên môi trường thật.
