# Vận hành chiến dịch, cộng đồng, IoT và model

## Nâng cấp và giao diện

Chạy `backend/local_db/upgrade_transaction_integrity.py` với `DATABASE_URL` của môi trường cần nâng cấp, rồi khởi động lại backend. Script áp dụng toàn bộ schema hiện tại trong một transaction. Build lại web và mobile để có màn hình mới.

Web có mục **Tham gia / Đo lường**, gồm chiến dịch, tài trợ, cộng đồng, tác động và IoT. Sổ model nằm trong **Cài đặt model**. Mobile vào **Cá nhân → Chiến dịch và cộng đồng** để tham gia, gửi bài/trao đổi và xem tác động.

## Chiến dịch và tài trợ

Chiến dịch có thời gian bắt đầu/kết thúc và có thể giới hạn một loại rác. Sinh viên và tình nguyện viên đăng ký tham gia trước khi đóng góp. Tiến độ chỉ tính lượt đã xác nhận, có thời điểm tạo trong thời gian chiến dịch và khoảng thời gian người đó tham gia. Rời rồi tham gia lại tạo khoảng tham gia mới, giữ lịch sử cũ. Không tự cộng điểm cho việc tham gia hoặc đăng bài.

Sau khi có người tham gia, thời gian và bộ lọc loại rác được giữ nguyên. Có thể sửa tên, mô tả hoặc đóng chiến dịch. Tạo chiến dịch mới khi thay đổi điều kiện.

Sổ tài trợ phân biệt cam kết, thực nhận và khoản chi, dùng VND nguyên. Mỗi chứng từ có mã tham chiếu và ghi chú. Cam kết và thực nhận cần nhà tài trợ. Cam kết không làm tăng số dư có thể chi. Backend khóa chiến dịch khi ghi sổ, vì vậy hai người ghi đồng thời không thể chi vượt thực nhận.

Gửi lại cùng loại chứng từ, mã tham chiếu và nội dung trả về bản ghi cũ. Cùng mã nhưng khác nội dung bị từ chối. Chứng từ sai được hủy ghi nhận có lý do, giữ bản gốc và người thực hiện trong nhật ký. Không hủy thực nhận nếu làm số dư âm. Nếu cần, hủy chứng từ chi sai trước, rồi hủy chứng từ thực nhận và ghi lại với tham chiếu mới. Hệ thống không kết nối ngân hàng và không tự chuyển tiền.

## Cộng đồng

Admin tạo nhóm và có thể lưu trữ/mở lại nhóm. Người dùng đang đăng nhập đọc nội dung đã duyệt và tham gia nhóm để viết bài hoặc trả lời bài gốc. Nội dung tối đa 2.000 ký tự, được xử lý như văn bản thuần.

Bài và trả lời mới chờ kiểm duyệt. Người gửi thấy nội dung chờ của mình. Người khác chỉ thấy nội dung đã xuất bản, và trả lời chỉ xuất hiện khi bài gốc còn được xuất bản. Admin có thể xuất bản hoặc ẩn với ghi chú, người gửi nhận thông báo. Màn hình quản trị ưu tiên nội dung chờ trong tối đa 500 bản ghi mỗi lần tải, sau khi duyệt sẽ tải tiếp các mục còn lại. Không trả email, điện thoại hay hồ sơ học vụ của tác giả trong feed.

## Tác động

Báo cáo giữ riêng các đơn vị đóng góp đã xác minh. Số món không được cộng vào khối lượng kg. Khối lượng tái chế là `received_weight_kg` của các vật liệu trong lô đã được đối tác xác nhận thực nhận.

Mỗi hệ số có loại vật liệu, kg CO2e/kg, nguồn HTTP/HTTPS, phương pháp và ngày hiệu lực. Hệ số không được tự tạo hoặc mặc định theo tên rác. Báo cáo chọn phiên bản có hiệu lực gần nhất tại ngày thực nhận của từng vật liệu. Hệ số mới được lưu thành bản ghi mới, giữ lại phiên bản cũ. Cần kiểm tra phạm vi của nguồn, địa bàn và phương thức xử lý trước khi nhập hệ số.

CO2 là ước tính, chưa phải kết quả kiểm định độc lập. Phần vật liệu không có hệ số được nêu riêng. Web xuất CSV gồm khối lượng thực nhận, hệ số, kết quả ước tính, mã phiên bản, URL nguồn và phương pháp. Lưu CSV cùng ngày xuất khi dùng cho báo cáo chính thức. Hệ số nhập với hiệu lực trong quá khứ có thể cập nhật ước tính của các báo cáo xem lại sau này.

## IoT

Admin đăng ký thiết bị theo trạm, nhận khóa ngẫu nhiên chỉ hiển thị ở phản hồi tạo/xoay khóa. Database chỉ giữ SHA-256 của khóa và nhật ký không lưu hash này. Dùng HTTPS trong môi trường chạy thật, giữ khóa trong cấu hình bảo mật của thiết bị.

Giao thức gửi số đo là `POST /api/iot/readings`, header `X-Device-Id` và `X-Device-Key`, body JSON.

```json
{
  "sequence": 1,
  "recordedAt": "2026-12-09T08:00:00+07:00",
  "fullness": 92,
  "battery": 80,
  "weightKg": 12.345
}
```

`battery` và `weightKg` có thể bỏ qua. `fullness` và pin là số nguyên 0–100, khối lượng không âm. Đồng bộ đồng hồ thiết bị. Thời gian đo không được xa hơn 24 giờ trong quá khứ hoặc 5 phút trong tương lai. Tối đa 120 số đo mỗi phút cho mỗi thiết bị.

Sequence tăng đơn điệu, được lưu bền vững trên thiết bị. Gửi lại cùng sequence/nội dung trả về bản đã nhận, không cập nhật lại trạm. Sửa nội dung sequence đã dùng, gửi sequence cũ hoặc đảo thời gian đo bị từ chối. Xoay khóa tạo phiên bản khóa mới và reset sequence máy chủ về -1, lúc đó firmware có thể bắt đầu lại từ 0. Khóa cũ và thiết bị bị thu hồi không gửi được số đo.

Độ đầy từ 90% chuyển trạm đang hoạt động sang đầy và báo admin. Dưới 70% có thể chuyển trạm đầy về hoạt động để tránh dao động trạng thái liên tục. Trạm bảo trì/đóng không bị số đo mở lại. Dữ liệu gửi chậm trước lần thu gom gần nhất, hoặc trước số đo mới hơn của thiết bị khác tại cùng trạm, chỉ lưu lịch sử với `applied=false`. Nó không ghi đè độ đầy hiện tại.

Số đo khối lượng IoT chỉ là telemetry, không thay số cân/xác minh giao dịch hoặc khối lượng đối tác thực nhận, cũng không cộng Ecopoint. Admin dùng cảnh báo để tạo và phân công phiếu công việc qua mục Vận hành.

## Model AI

Đặt artifact `.h5` hoặc `.keras` trong `backend/model` trên máy chạy backend, hoặc thư mục chỉ định bằng `MODEL_ARTIFACT_DIR`. Docker cần đóng gói artifact trong image mới hoặc cung cấp thư mục model chỉ đọc. File không được tải từ URL tùy ý qua API, không nằm trong thư mục uploads công khai.

Đăng ký tên, artifact và căn cứ đánh giá trong sổ model. Accuracy/F1 và số mẫu là số liệu người đánh giá cung cấp, phải ghi rõ tập dữ liệu và phạm vi. Backend không biến số liệu này thành kết quả đánh giá tự động.

Backend kiểm tra SHA-256, tải model bằng runtime hiện có, xác nhận input `(None,224,224,3)`, output 10 lớp theo thứ tự hiện tại và chạy suy luận mẫu có kết quả hữu hạn 0–1. Artifact không tương thích bị từ chối trước khi đổi cấu hình. Khai báo thứ tự lớp phải theo huấn luyện thực tế, việc kiểm tra hình dạng không tự chứng minh mô hình đã được huấn luyện đúng thứ tự.

Kích hoạt cần lý do. Mỗi lần kích hoạt là bản ghi triển khai mới, không xóa lịch sử. Muốn chuyển lại, chọn phiên bản cũ và nhập lý do. Backend kiểm tra lại checksum trước khi đổi con trỏ cấu hình. Tệp thay đổi hoặc model lỗi không thay phiên bản đang được chọn.

Các tiến trình backend đọc con trỏ cấu hình ở lần suy luận tiếp theo, tải và kiểm tra artifact khi cần rồi dùng bản đã tải trong bộ nhớ. Kết quả máy chủ có `modelVersion` và `inferenceId`; sự kiện lưu hash ảnh, lớp, confidence, thời gian xử lý và tài khoản gọi. Thống kê confidence là mức tự tin, không phải accuracy. Model mặc định trước khi đăng ký vẫn giữ luồng cũ và không được gắn nhãn giả là một phiên bản đã đánh giá.

Các artifact đã đăng ký cần được lưu trong kho phát hành cùng SHA-256 và triển khai tới mọi máy chạy backend. Bản sao database/uploads không đóng gói artifact model hoặc tập huấn luyện. Khi phục hồi, cung cấp đúng artifact theo SHA-256 trước khi phục vụ nhận diện. Model chạy cục bộ trên mobile có vòng phát hành APK riêng, không bị đổi bởi thao tác kích hoạt model máy chủ.

## Xác minh trước khi dùng thật

Kiểm thử tự động dùng database riêng có hậu tố `_test`, nhà tài trợ và thiết bị giả. Suy luận/đăng ký model đã được kiểm tra với artifact MobileNetV2 có sẵn trong repo. Chưa kết nối cảm biến vật lý, không gửi push thật và không khai báo hệ số tác động sản xuất. Cần chạy migration và cấu hình runtime thật trước khi đưa các màn hình mới cho người dùng.
