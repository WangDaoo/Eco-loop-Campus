# Kế hoạch kho theo địa điểm và quản trị công việc EcoLoop Campus

Ngày lập: 09/12/2026. Phạm vi gồm sáu nhóm chức năng đã chọn; đợt đầu triển khai **kho quà theo địa điểm và bảng công việc**, sau đó chạy thử tại một điểm thu gom và một điểm phát quà. Các mục lịch hẹn, đối tác/voucher, tài khoản trường và chứng nhận điện tử triển khai ở các đợt sau.

Kết quả đợt đầu: biết quà nằm ở đâu, còn bao nhiêu, đang giữ cho ai; điều chuyển có người giao và người nhận; quản trị mở hệ thống thấy việc cần làm, người phụ trách, hạn xử lý và lịch sử quyết định. Đây là kế hoạch triển khai; các chức năng mới trong tài liệu chưa được thực hiện.

## 1. Thứ tự và mốc bàn giao

| Đợt | Nội dung | Đầu ra để nghiệm thu |
| --- | --- | --- |
| P4-A | Kho quà theo địa điểm | Tồn/giữ theo kho, cấp và hoàn đúng nơi, điều chuyển, kiểm kê, sổ biến động và phân quyền kho. |
| P4-B | Bảng công việc cần xử lý | Một hàng đợi có phân công, hạn xử lý, nhắc quá hạn, liên kết hồ sơ nguồn và lịch sử. |
| Pilot | Một điểm thu gom, một điểm phát quà | Chạy luồng thật có đối chiếu vật lý, kiểm tra quyền và bằng chứng bàn giao; có quy trình xử lý lỗi. |
| P5 | Giờ hoạt động và đặt lịch | Lịch mở cửa, loại rác tiếp nhận, hạn mức khung giờ, đặt/hủy/check-in/no-show. |
| P6 | Voucher và cổng đối tác | Mã voucher đơn chiếc, phát/sử dụng/thu hồi, tài khoản đối tác và đối soát. |
| P7 | Tài khoản liên thông trường | Đăng nhập trường, liên kết đúng tài khoản, đồng bộ học vụ, rà soát quyền theo kỳ. |
| P8 | Chứng nhận thành tích có thể xuất ra ngoài | Credential ký số, tải/chia sẻ, kiểm chứng chữ ký và trạng thái thu hồi/hết hạn. |

Chuẩn bị môi trường pilot, danh mục quà, người vận hành và yêu cầu kết nối trường/đối tác có thể tiến hành song song với P4. Mở pilot với người dùng thật sau khi P4-A/P4-B qua tiêu chí nghiệm thu. Khảo sát giao thức SSO và nhà cung cấp voucher làm sớm để không phải chờ đầu vào ở P6/P7.

Các mốc được chốt bằng kết quả bàn giao. Ngày phát hành cụ thể được lập khi có người phụ trách, môi trường và đầu vào tích hợp; không dùng tiến độ code để thay cho kiểm kê vật lý hoặc xác nhận từ trường/đối tác.

## 2. Nền hiện tại và điểm cần thay đổi

| Thành phần hiện có | Ý nghĩa đối với đợt mới |
| --- | --- |
| `rewards.stock` | Số dư chung theo quà; chưa thể hiện hàng ở từng kho. |
| `reward_reservations` | Giữ hàng theo lô/quà, chưa giữ tại một địa điểm cụ thể. |
| `reward_stock_movements` | Có lịch sử biến động chung; dùng làm lịch sử trước thời điểm chuyển đổi. |
| `reward_redemption_batches.pickup_bin_id` | Ghi nơi nhận; chưa phải chứng minh tồn vật lý tại nơi đó. |
| `permission_grants` | Quyền xác minh/phát quà theo `bin_id`; cần thêm quyền và phạm vi kho. |
| Đề nghị thưởng, hồ sơ trả, khiếu nại, giao dịch chờ kiểm tra, quyền hết hạn | Có nguồn để tạo bảng công việc; các quyết định vẫn thuộc nghiệp vụ nguồn. |
| Thông báo và worker push | Có outbox PostgreSQL để tái sử dụng cho nhắc việc. |
| Schema chuẩn và bộ test PostgreSQL/Web/Mobile | Tiếp tục dùng migration chuẩn, kiểm thử transaction thật và hợp đồng các client. |

Các thay đổi P0–P3 đang ở working tree. Mốc đầu khi triển khai là kiểm tra và tạo checkpoint baseline riêng, giữ các thay đổi đó nguyên vẹn trước khi chuyển cấu trúc tồn.

## 3. Phương án kiến trúc được đề xuất

| Phương án | Đánh giá |
| --- | --- |
| Chỉ thêm địa điểm hiển thị, tiếp tục trừ tồn chung | Không đáp ứng yêu cầu giữ và phát đúng nơi; loại khỏi phương án triển khai. |
| Tồn theo địa điểm trong PostgreSQL hiện tại, ledger có tham chiếu, API tương thích có kiểm soát | **Chọn cho P4**: giữ transaction điểm/tồn cùng database, tận dụng FastAPI và bộ kiểm thử hiện có. |
| Tách dịch vụ kho và thêm hệ thống hàng đợi riêng | Chỉ cân nhắc khi có nhu cầu triển khai độc lập hoặc tải đo được vượt kiến trúc hiện tại. |

Backend thêm module `inventory.py`, `work_queue.py`, `work_queue_worker.py`; đăng ký router trước các route CRUD tổng quát trong `app.py`. Các thay đổi SQL vẫn đi qua `backend/local_db/schema.sql`. Chỉ tách các hàm tồn đang bị ảnh hưởng; không refactor toàn bộ backend trong đợt này.

Web thêm trang Kho theo điểm và Công việc; mobile bổ sung tồn/nơi nhận, thao tác kho cho người được phân công và danh sách việc thuộc quyền. Tài khoản sinh viên được cấp quyền nghiệp vụ vẫn giữ vai trò sinh viên.

## 4. P4-A Kho quà theo địa điểm

### 4.1. Dữ liệu và quyền

Các thực thể dự kiến cần có:

| Thực thể | Dữ liệu chính |
| --- | --- |
| `inventory_locations` | Mã kho/điểm phát, tên, địa chỉ, trạng thái và người phụ trách. Kho nội bộ không bắt buộc là điểm thu gom. |
| Liên kết địa điểm với `bins` | Ánh xạ điểm nhận cũ sang kho phục vụ; không tự biến mọi thùng rác thành kho quà. |
| `inventory_balances` | Số dùng được và số cách ly của từng quà tại từng địa điểm; khóa duy nhất địa điểm/quà. |
| `inventory_movements` | Sổ nhập/xuất/điều chuyển/kiểm kê/nhập trả, địa điểm, số trước/sau, nguồn chứng từ, người thực hiện, lý do và thời gian. |
| `inventory_transfers`, `inventory_transfer_lines`, `inventory_transfer_holds` | Phiếu điều chuyển, dòng hàng và giữ chỗ tại kho nguồn. |
| `inventory_transfer_receipts`, dòng tiếp nhận | Mỗi lần thực nhận theo dòng xuất, số tốt/hỏng, người nhận, bằng chứng và chênh lệch cộng dồn. |
| `inventory_stocktakes`, `inventory_count_lines` | Phạm vi kiểm kê, số sổ sách, số đếm, chênh lệch, bằng chứng và người duyệt. |
| Mở rộng giữ quà và dòng nhận/trả hiện có | Snapshot kho xuất, kho nhận trả, loại hàng và tham chiếu biến động. |

Quyền dự kiến: `inventory.view`, `inventory.receive`, `inventory.dispatch`, `inventory.transfer.request`, `inventory.transfer.approve`, `inventory.count`, `inventory.adjust.approve`. Các quyền có địa điểm và thời hạn; cấp quyền không tự cấp role admin. Quyền phát quà hiện có được ánh xạ qua địa điểm phục vụ và kiểm tra lại ở server. Quyền kho không tự cho phép duyệt thưởng hoặc hoàn điểm.

### 4.2. Quy tắc tồn phải giữ

1. **Khả dụng tại kho = số dùng được − giữ nhận quà còn hiệu lực − giữ điều chuyển còn hiệu lực.** Hàng cách ly và hàng đang vận chuyển không được cấp cho người nhận mới.
2. Giữ hàng, bàn giao, hoàn điểm và biến động kho liên quan thực hiện trong transaction có kiểm tra quyền. Khóa các dòng tồn theo cùng thứ tự địa điểm/quà để hạn chế deadlock.
3. Mỗi chứng từ và lần xử lý có mã chống trùng. Gửi lại sau mất kết nối phải trả kết quả cũ, không tạo thêm lần xuất/nhập.
4. Mọi loại cấp thưởng và đổi điểm đều dùng tồn ở nơi nhận đã chọn. Không tự lấy hàng ở kho khác khi kho được chọn hết hàng.
5. Đổi nơi nhận phải giữ đủ ở nơi mới và giải phóng nơi cũ trong cùng transaction; nếu thất bại thì giữ nguyên yêu cầu cũ. Mã nhận cũ hết hiệu lực sau khi đổi thành công.
6. `rewards.stock` sau chuyển đổi là số tổng hợp phục vụ tương thích, không còn là chỗ nhập/sửa tồn trực tiếp. Các API danh mục và công cụ kho cũ phải được chuyển sang luồng mới hoặc trả lỗi hướng dẫn chọn kho; không duy trì hai nguồn tồn độc lập.
7. Lô đã phát giữ snapshot kho xuất. Hàng trả phải được tiếp nhận tại một kho có quyền, ghi cách ly/đủ điều kiện và chỉ nhập số dùng được sau quyết định kiểm nhận. Nếu một dòng trả gồm cả hàng tốt và hỏng, cần chi tiết kiểm nhận tách số lượng/tình trạng, tổng không vượt số gốc. Hoàn điểm tiếp tục dùng hồ sơ P1, không tạo đường hoàn thứ hai.
8. Hàng vật lý chưa biết tồn không được coi là tồn vô hạn. Dịch vụ không quản lý bằng số món vật lý giữ chính sách hạn mức riêng; voucher được đếm theo số lượng ở P4 và mở rộng đến từng mã ở P6.

### 4.3. Điều chuyển và kiểm kê

Điều chuyển có luồng `draft → submitted → approved → dispatched → partially_received/received → closed`. Trước khi xuất có thể từ chối/hủy và giải phóng giữ; sau khi xuất phải nhận, trả lại hoặc chốt chênh lệch bằng chứng từ.

- Gửi duyệt kiểm tra và giữ số lượng tại kho nguồn. Duyệt lại phải kiểm tra giữ còn hợp lệ; giữ có thời hạn, hết hạn thì yêu cầu đặt lại.
- Khi xuất: giảm số dùng được tại nguồn và ghi số đang vận chuyển. Người nhận xác nhận thực nhận độc lập với người giao; không dùng một tài khoản xác nhận cả hai đầu.
- Cho phép nhận nhiều lần trong giới hạn đã xuất. Hàng tốt vào tồn dùng được, hàng hỏng vào cách ly; phần thiếu tạo việc đối soát. Không tự coi thiếu là đã nhận hoặc tự trả lại tồn nguồn.
- Chứng từ nhận lặp không nhập thêm hàng. Mọi quyết định chốt thiếu/hỏng phải có lý do, người duyệt và biến động liên kết; không xóa dòng lịch sử.

Kiểm kê MVP khóa nghiệp vụ vật lý và đặt giữ mới trong phạm vi kho/quà đang đếm, các phạm vi khác tiếp tục hoạt động. Giữ nhận quà cũ được bảo toàn hoặc giải phóng khi hết hạn/hủy; không phát hàng trong phạm vi đang kiểm kê. Phiên kiểm kê có hạn khóa tối đa cấu hình được, mặc định 4 giờ; hết hạn chuyển gián đoạn và không tự áp dụng số đếm cũ.

Người đếm và người duyệt điều chỉnh phải khác nhau. Nếu số đếm thấp hơn số đang giữ, hồ sơ ở trạng thái cần xử lý: xác minh chênh lệch và xử lý các quyền nhận liên quan trước khi điều chỉnh. Không tạo tồn âm hoặc âm khả dụng để đóng kiểm kê.

### 4.4. API và giao diện dự kiến

API quản trị: danh mục địa điểm, tồn/giữ theo địa điểm, sổ biến động có phân trang; tạo/gửi/duyệt/xuất/nhận/chốt điều chuyển; mở/ghi đếm/duyệt kiểm kê. API nghiệp vụ được kiểm tra quyền kho tại từng action, không chỉ tại màn hình.

Mobile đọc số khả dụng tại nơi nhận, giữ đúng nơi, xem hướng dẫn nhận và yêu cầu đổi nơi. Người được cấp quyền kho có giao diện giao/nhận bằng mã chứng từ và nhập số thực tế. Dữ liệu cache có thời điểm cập nhật; xác nhận xuất/nhận cần phản hồi server, không hoàn tất từ cache.

Web cần hiển thị cho từng quà: số dùng được, số đang giữ và người/lô đang giữ, khả dụng, cách ly, đang vận chuyển. Chọn một số trên bảng mở được danh sách chứng từ giải thích số đó. Tổng hợp phải tách rõ hàng tại kho và hàng vận chuyển.

### 4.5. Chuyển dữ liệu

1. Sao lưu và thử phục hồi trên staging. Lập báo cáo quà/tồn/giữ/lô cũ trước chuyển đổi.
2. Nhập danh mục kho và ánh xạ điểm phát; lập số đầu kỳ theo kiểm đếm có người xác nhận. Hàng chưa xác định nơi lưu ở danh sách chờ phân bổ và không được phát; không tự chia đều hoặc nhân tồn chung cho các kho.
3. Quà vật lý có `stock=null` phải được kiểm đếm trước khi bật cấp tại kho. Không tự suy diễn là 0 hoặc vô hạn.
4. Đóng nhận yêu cầu mới trong cửa sổ chuyển đổi. Các lô chờ cũ chưa có giữ theo kho được hết hạn/hủy theo nghiệp vụ, giải phóng giữ và thông báo tạo lại; không hoàn điểm vì chưa trừ. Lô đã phát giữ nguyên lịch sử, đánh dấu dữ liệu trước chuyển đổi, không gán giả kho xuất.
5. Chạy script có mã phiên chuyển đổi và chống chạy lặp; xác minh tổng số đầu kỳ, giữ và các khoản chênh lệch. Điểm chưa phân bổ là chênh lệch cần giải quyết, không phải tồn sử dụng được.
6. Triển khai backend/web/mobile tương thích; client cũ chỉ được ghi nếu nơi nhận ánh xạ duy nhất và còn hợp lệ. Yêu cầu thiếu/khác địa điểm bị từ chối có hướng dẫn cập nhật, không tự chọn kho.
7. Chạy shadow report đối chiếu trong staging trước khi bật ghi. Sau khi đã có biến động thật, nếu có lỗi thì đóng ghi phạm vi bị lỗi và sửa theo chứng từ; không bật lại cơ chế tồn chung hoặc phục hồi backup làm mất giao dịch mới.

### 4.6. Gói thực hiện và kiểm thử

| Mã | Công việc | Điều kiện hoàn thành |
| --- | --- | --- |
| P4-00 | Chốt baseline P0–P3, hợp đồng cũ và bộ test | Có checkpoint, danh sách API ghi tồn và test baseline trước sửa. |
| P4-01 | Địa điểm, quyền kho, số đầu kỳ, ledger | Một quà tồn khác nhau ở hai kho; xem/ghi khác phạm vi bị chặn; migration chạy lặp không nhân tồn. |
| P4-02 | Chuyển đặt giữ/phát/hoàn/điều chỉnh sang kho | Hai người tranh hàng cuối tại một kho chỉ một người giữ thành công; hết ở A không lấy tồn B; giá điểm gốc và hoàn từng phần vẫn đúng. |
| P4-03 | Điều chuyển và tiếp nhận | Giữ nguồn trước xuất; nhận đúng một lần, nhận từng phần/hỏng/thiếu có đối soát; người giao không tự nhận. |
| P4-04 | Kiểm kê và duyệt chênh lệch | Khóa đúng phạm vi; người đếm không tự duyệt; không ghi giảm dưới giữ; khóa hết hạn không áp dụng đếm cũ. |
| P4-05 | Web/mobile, phân trang, hướng dẫn nhận | Xem được số ở đâu và giữ cho ai; thao tác mất phản hồi thử lại an toàn; đổi nơi thất bại không mất giữ cũ. |
| P4-06 | Migration staging và hồi quy | Qua test cạnh tranh, thu hồi quyền khi đang thao tác, trả về kho khác, client cũ, backup/restore và E2E. |

## 5. P4-B Bảng công việc cần xử lý

### 5.1. Phạm vi và nguồn việc

| Nguồn | Công việc | Hoàn thành khi |
| --- | --- | --- |
| Đề nghị cấp thưởng | Chờ duyệt, thiếu điều kiện hoặc thiếu tồn | Hồ sơ nguồn được duyệt/từ chối bằng endpoint thưởng. |
| Yêu cầu trả quà | Chờ nhận, chờ duyệt hoàn, chờ nhập tồn đã kiểm tra | Từng bước nguồn được thực hiện; bước sau sinh việc tương ứng. |
| Khiếu nại | Tiếp nhận và trả lời | Hồ sơ nguồn có kết quả/phúc đáp. |
| Giao dịch bất thường | Xem bằng chứng và chốt kiểm tra | Giao dịch nguồn đã được xử lý đúng trạng thái. |
| Quyền kế thừa/sắp hết hạn/đã hết hạn | Rà soát phạm vi/thời hạn, cấp mới hoặc xác nhận không gia hạn | Có quyết định; việc không tự kéo dài quyền. |
| Kho mới | Điều chuyển chờ nhận, thiếu/hỏng, kiểm kê chênh lệch | Chứng từ nguồn được tiếp nhận/chốt. |
| Đối soát quyền lợi | Quà đã phát sau thu hồi danh hiệu/chương trình | Hồ sơ đối soát được giải quyết đúng quy định độc lập. |

Trạng thái công việc: `open`, `in_progress`, `waiting`, `blocked`, `resolved`, `cancelled`. Đổi người phụ trách, hạn hoặc mức ưu tiên là thao tác quản trị công việc. Nút xử lý nghiệp vụ mở đúng hồ sơ gốc; không có nút hoàn thành chung có thể bỏ qua duyệt thưởng, hoàn điểm hoặc kiểm nhận kho.

### 5.2. Mô hình và cơ chế đồng bộ

- `work_items`: nguồn/loại việc/lần phát sinh, địa điểm, người phụ trách, mức ưu tiên, hạn UTC, trạng thái và phiên bản xử lý. Khóa duy nhất trên nguồn/loại/lần phát sinh.
- `work_item_events`: lịch sử phân công, nhận việc, thay hạn có lý do, chờ/bị chặn và đóng việc; giữ actor/thời gian.
- `work_queue_policies`: quy tắc hạn, người được giao, ngưỡng nhắc và cấp nhận escalations.
- Outbox nghiệp vụ bền vững để tạo/cập nhật việc sau commit; worker lấy lô bằng khóa PostgreSQL và có retry. Job đối chiếu định kỳ sửa projection bị thiếu; không phụ thuộc vào việc ai đang mở trình duyệt.
- Trạng thái thật luôn đọc từ hồ sơ nguồn. Endpoint xử lý kiểm tra lại trạng thái/phiên bản khi có hai người cùng mở việc; một quyết định thắng, người còn lại được yêu cầu tải lại.
- Việc chỉ được mở lại khi nghiệp vụ phát sinh lần mới có phiên bản/sự kiện tương ứng. Job đối chiếu không tự mở lại một nhắc việc đã được xử lý nếu nguồn không có thay đổi mới.
- Thông báo có khóa duy nhất theo việc/mốc nhắc/người nhận. Worker chạy lại không tạo việc hoặc gửi nhắc trùng. Người mất quyền không tiếp tục nhận nội dung nguồn.
- GET danh sách/thống kê có kiểm tra phạm vi ở server và phân trang, không ghép các API cũ bị giới hạn 500 dòng ở trình duyệt.

Mục tiêu vận hành đề xuất: việc mới xuất hiện trong 60 giây sau nguồn được ghi; worker khởi động lại vẫn tiếp tục phần còn lại. Danh sách mặc định 25 dòng, tối đa 100; kiểm thử tải ít nhất 10.000 việc với mục tiêu P95 đọc trang đầu dưới 2 giây trên môi trường staging đã ghi cấu hình. Đây là tiêu chí cần đo khi triển khai.

### 5.3. Phân công, hạn xử lý và giao diện

Người phụ trách phải đang hoạt động và đủ quyền nghiệp vụ/phạm vi. Được giao việc không tự được cấp quyền. Đề nghị cần người duyệt độc lập không được giao quyết định duyệt cho người đề nghị hoặc người nhận. Quyền hết hạn/thu hồi sẽ đưa việc chưa xử lý về trạng thái cần phân công lại, không tự nâng quyền người cũ.

Mặc định đề xuất, cấu hình được và tính theo giờ liên tục: kiểm tra bất thường 24 giờ; tiếp nhận/duyệt hồ sơ trả 24 giờ mỗi bước; duyệt thưởng 48 giờ; khiếu nại 72 giờ. Nhắc rà soát quyền trước 7 ngày và 1 ngày. Việc gấp hơn phải có lý do và hạn được lưu trong lịch sử. Quá hạn chỉ nhắc/chuyển cấp phụ trách; không tự duyệt, hoàn điểm hoặc xử phạt sinh viên.

Web có tổng quan Việc của tôi/Chưa phân công/Quá hạn/Đang chờ, lọc địa điểm–loại–ưu tiên–người phụ trách, tìm mã hồ sơ, lịch sử và liên kết xử lý. Chỉ số tổng hợp dùng cùng điều kiện phân quyền với danh sách. Mobile cho người vận hành xem/nhận việc thuộc quyền và mở luồng nghiệp vụ hiện có.

| Mã | Công việc | Điều kiện hoàn thành |
| --- | --- | --- |
| P4-07 | Quy tắc sinh việc, schema và API phân trang | Mỗi nguồn mở có đúng việc cần thiết; phân quyền áp dụng cả danh sách, đếm và chi tiết. |
| P4-08 | Outbox, worker và backfill dữ liệu đang mở | Sự kiện chỉ phát sau commit; rollback không sinh việc; replay/restart không nhân việc. |
| P4-09 | Phân công, nhận việc, hạn, nhắc và chuyển cấp | Hai người nhận cùng việc có một người thắng; hết quyền được phân công lại; nhắc không trùng. |
| P4-10 | Kết nối xử lý hồ sơ nguồn | Đóng việc không vượt quyền hoặc bỏ qua duyệt độc lập; nguồn đã chốt ở màn hình khác tự đồng bộ. |
| P4-11 | Web/mobile và kiểm thử tải | Việc của tôi/quá hạn dùng được, phân trang không bỏ/trùng dòng; đạt ngân sách tải đã đo. |

## 6. Pilot và điều kiện mở rộng

Phạm vi đề xuất: một điểm thu gom, một điểm phát quà công khai và một kho nguồn nội bộ đã kiểm đếm để thử điều chuyển. Kho nguồn có thể trong cùng cơ sở nhưng cần khu quản lý hàng rõ ràng. Có ít nhất hai người khác nhau thực hiện giao/nhận và đủ admin cho quyết định cần duyệt độc lập.

Chuẩn bị môi trường, HTTPS/API, bản web/mobile cùng phiên bản, danh mục và quyền có thời hạn, số đầu kỳ có xác nhận, backup và nơi lưu bằng chứng. Pilot dùng tài khoản được xác minh; SSO có thể đưa vào sau ở P7.

Đề xuất chạy 5 ngày hoạt động, tối đa 30 người tham gia ở vòng đầu. Đây là quy mô thử được đề xuất, có thể điều chỉnh theo năng lực điểm vận hành.

| Giai đoạn | Thao tác | Bằng chứng cần giữ |
| --- | --- | --- |
| Chuẩn bị | Kiểm kê đầu kỳ, thử phục hồi staging, rà soát quyền kế thừa, kiểm tra client | Biên bản số đầu kỳ, ma trận quyền, bản build và kết quả restore. |
| Diễn tập | Đặt giữ, phát, đổi nơi, trả một phần, điều chuyển thiếu/hỏng, mất phản hồi | Mã giao dịch và đối chiếu điểm/tồn/giữ; không gửi lặp tác động. |
| Chạy giới hạn | Nhận đóng góp, phát quà, nhận trả và xử lý việc thật | Chứng từ gốc, người phụ trách, thời gian xử lý và quyết định. |
| Chốt mỗi ngày | Đối chiếu tồn dùng được/cách ly/đang đi/đang giữ và việc quá hạn | Chênh lệch có hồ sơ và người xử lý; không sửa số âm thầm. |
| Đánh giá mở rộng | Tổng hợp lỗi và năng lực vận hành | Báo cáo tiêu chí dưới đây, quyết định phạm vi tiếp theo. |

Điều kiện mở rộng: không còn lỗi mức mất/trùng điểm, mất/trùng tồn hoặc vượt quyền; 100% biến động có nguồn; mọi chênh lệch có kết luận hoặc hồ sơ được giao và tạm khóa hàng liên quan; không có giữ mồ côi quá hạn xử lý; từng loại việc quan trọng đã được diễn tập; người vận hành tự làm được ca bình thường và ca lỗi. Có lỗi nghiêm trọng thì dừng ghi tại phạm vi liên quan, bảo toàn đọc/lịch sử và xử lý chứng từ.

## 7. Các đợt tiếp theo

### P5 Giờ hoạt động và đặt lịch

1. Danh mục giờ mở cửa theo địa điểm, ngày nghỉ/ngoại lệ, loại rác tiếp nhận và giới hạn mỗi lượt. Địa điểm lịch có thể là điểm thu gom hiện có hoặc điểm phát đã ánh xạ; điểm thu gom không bắt buộc quản lý tồn quà. Giờ địa phương Asia/Ho_Chi_Minh, lưu thời gian UTC.
2. Sinh khung giờ và hạn mức phục vụ tách khỏi lượng tồn. Đặt nhận quà phải đồng thời còn chỗ và còn giữ hàng; điểm hết hàng không được hứa quà chỉ vì còn lịch.
3. Đặt/hủy/đổi lịch, nhắc trước hẹn, check-in và người không đến. Không trừ điểm/phạt chỉ vì no-show; hết hạn giữ được giải phóng theo chính sách đã hiển thị.
4. Đổi lịch sau giờ giữ cũ cần đặt lại giữ hợp lệ; không âm thầm gia hạn QR. Điểm đóng đột xuất sinh việc liên hệ/đổi lịch và giải phóng đúng các giữ bị ảnh hưởng.
5. Web quản trị lịch/công suất, mobile xem lịch và quản lý hẹn; kiểm thử hai người tranh suất cuối, đóng điểm và hết hạn đồng thời với check-in.

Phụ thuộc: địa điểm/tồn P4-A và hàng đợi/thông báo P4-B. Nghiệm thu bằng lịch đúng ngoại lệ, không quá số chỗ, không hứa hàng vượt giữ, mỗi lần đổi/hủy có thông báo và lịch sử.

### P6 Voucher và cổng đối tác

1. Tài khoản nhân viên đối tác gắn tổ chức/địa điểm, quyền có hạn; tách vai trò bên tái chế và bên cung cấp ưu đãi. Đối tác chỉ xem hồ sơ của mình.
2. Danh mục ưu đãi và kho mã đơn chiếc: `available → held → issued → consumed`; hết hạn/thu hồi là trạng thái riêng. Mã chống trùng và được bảo vệ khi lưu, chỉ lộ cho người nhận hoặc người có quyền; audit không ghi mã bí mật.
3. Giữ và phát mã nối lô quyền nhận hiện tại. Mã nhận quà nội bộ và mã voucher sử dụng tại đối tác có mục đích khác nhau. Hạn giữ không vượt hạn mã, chương trình hoặc lô nhận; phát mã kiểm tra lại người nhận, quyền người phát, hiệu lực danh hiệu và trạng thái mã. Trừ điểm/phát mã phải cùng quyết định nghiệp vụ hợp lệ.
4. API tra cứu/xác nhận dùng, webhook có xác thực/chống phát lại, khóa idempotency và sổ đối soát. Mất phản hồi từ nhà cung cấp ghi trạng thái cần xác minh và truy vấn lại; không tự phát mã thứ hai hay hoàn điểm khi chưa biết kết quả.
5. Thu hồi mã chưa dùng có xác nhận. Mã đã dùng đi qua hồ sơ đối soát P3, không quay về tồn. Cổng tái chế bổ sung danh sách/lịch sử bàn giao từ luồng liên kết hiện có, không tạo lại lô vật liệu.

Có thể thực hiện luồng đối tác xác nhận trên cổng trước; kết nối tự động bật khi có API sandbox, đặc tả mã/trạng thái, khóa xác thực và quy tắc hủy của nhà cung cấp. Nghiệm thu: dùng cùng mã hai lần chỉ thành công một lần, nhân viên A không truy cập đối tác B, replay webhook không đổi sổ, hết hạn/đã dùng không được cấp lại.

### P7 Tài khoản liên thông với trường

1. Tiếp nhận thông tin IdP trường, giao thức hỗ trợ, claim mẫu, định danh học vụ ổn định, trạng thái học và môi trường thử. Ưu tiên OpenID Connect Authorization Code + PKCE nếu trường hỗ trợ; SAML cần adapter riêng khi đó là giao thức thực tế.
2. Tách identity liên thông khỏi tài khoản nội bộ. Với OIDC, liên kết bằng cặp issuer/subject, không tự ghép tài khoản chỉ vì cùng email. Người đã có tài khoản xác thực lại trước khi liên kết; trường hợp trùng định danh cần hồ sơ xử lý.
3. Đồng bộ học vụ bằng API, hoặc SCIM nếu trường có hỗ trợ, với mã sự kiện/phiên bản và lịch sử. Tách trạng thái đang học/tốt nghiệp/tạm nghỉ khỏi trạng thái đăng nhập kỹ thuật.
4. Chính sách đề xuất: người đang học tham gia chức năng sinh viên; tốt nghiệp/tạm nghỉ dừng quyền lợi mới theo quy định đã công bố và mở việc rà soát quyền nghiệp vụ. Giữ lịch sử điểm, danh hiệu và hồ sơ; quyền lợi đã cấp xử lý theo chính sách của chương trình, không tự xóa hoặc trừ ví.
5. Đổi trạng thái đủ điều kiện/quyền sẽ thu hồi phiên phù hợp. Sự cố IdP hoặc thiếu dữ liệu trong một lần đồng bộ không được hiểu là toàn bộ sinh viên đã bị loại. Giữ tài khoản quản trị khẩn cấp được kiểm soát, bảo vệ admin cuối cùng và không suy ra quyền admin từ tên nhóm chưa được ánh xạ.

OIDC cung cấp lớp xác thực và định danh; chính sách học vụ/quyền vẫn do EcoLoop áp dụng. Thiết kế đăng nhập đối chiếu [OpenID Connect Core](https://openid.net/specs/openid-connect-core-1_0.html) và [OAuth Security BCP RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html). [SCIM RFC 7644](https://www.rfc-editor.org/info/rfc7644/) là lựa chọn cho quản lý identity khi trường có endpoint tương ứng.

Nghiệm thu: email đổi không sinh tài khoản mới, không chiếm được tài khoản bằng email trùng, sự kiện cũ không đảo trạng thái mới, đồng bộ lặp không nhân dữ liệu, thay đổi đủ điều kiện áp dụng đúng mà không làm mất chứng từ.

### P8 Chứng nhận thành tích xuất ra ngoài hệ thống

1. Dùng phiên bản tiêu chí/kỳ/bằng chứng đã chốt ở P2 làm nguồn cấp credential; mỗi lần phát hành có id, issuer HTTPS ổn định, người nhận, tiêu chí, ngày cấp/hạn và tham chiếu bằng chứng phù hợp quyền riêng tư.
2. Xuất credential theo Open Badges 3.0 và ký bằng thư viện có hỗ trợ chuẩn; cryptosuite đề xuất ban đầu `eddsa-rdfc-2022`, phải qua test vector và kiểm chứng tương thích trước bật phát hành. Khóa riêng ở dịch vụ quản lý bí mật/khóa, có xoay khóa và giữ khóa công khai cũ để kiểm chứng lịch sử.
3. Cung cấp tải credential, PDF có QR dẫn đến bản kiểm chứng và chia sẻ có kiểm soát. PDF là bản trình bày; bản credential ký số là đối tượng kiểm chứng. Không nhúng email, số điện thoại hoặc bằng chứng cá nhân vào công khai mặc định.
4. Công bố trạng thái thu hồi/đình chỉ/hết hạn theo dạng chuẩn được triển khai và nối quyết định P2/P3. Bản đã ký không bị ghi đè; cấp lại có liên kết. Khi không tải được nguồn trạng thái, báo chưa kiểm chứng được trạng thái hiện tại.
5. Thử với công cụ kiểm chứng độc lập: sửa nội dung/chữ ký sai bị phát hiện, khóa xoay vẫn xác minh bản cũ, danh hiệu thu hồi bị phản ánh, xuất lặp không cấp quyền lợi lần nữa. Thực hiện kiểm tra conformance trước khi công bố mức tương thích hoặc chứng nhận bên ngoài.

Open Badges 3.0 định nghĩa achievement credential và cơ chế kiểm chứng; bản hiện hành có ví dụ DataIntegrityProof, cryptosuite và status entry. Chi tiết triển khai đối chiếu [đặc tả Open Badges 3.0](https://www.imsglobal.org/spec/ob/v3p0/).

Phụ thuộc trực tiếp là dữ liệu P2 ổn định, issuer công khai, dịch vụ giữ khóa và quy trình thu hồi. SSO không bắt buộc để ký credential; định danh người nhận cần ổn định và có chính sách liên kết khi SSO được bật.

## 8. Phạm vi file và chiến lược kiểm thử

| Nhóm | Điểm tích hợp dự kiến |
| --- | --- |
| SQL | `backend/local_db/schema.sql`, script chuyển số đầu kỳ/ánh xạ có dry-run và dấu mốc chống chạy lặp. |
| Backend kho | Module `inventory.py`; cập nhật các hàm giữ/phát/finalize, `benefit_workflows.py`, ghi kho trong `daily_tools.py`, kiểm tra quyền trong `permission_controls.py`. |
| Backend công việc | Module `work_queue.py`, `work_queue_worker.py`, hooks/outbox tại nghiệp vụ nguồn, đăng ký lifecycle worker trong `app.py`, tái dùng thông báo. |
| Web | Trang kho/điều chuyển/kiểm kê và công việc; cập nhật `AdminApp.js`, dịch vụ gọi API và nơi hiển thị tồn/cấp thưởng hiện tại. |
| Mobile | Kho/nơi nhận, quyền vận hành và việc của tôi; cập nhật types, adapters, backend store, context và các màn hình nhận/trả/quét. |
| Test | Bộ PostgreSQL mới cho inventory/work queue; mở rộng lifecycle, authorization, E2E, contract; test Web tương tác và Mobile/typecheck. |

Test transaction dùng PostgreSQL riêng hậu tố `_test`. Bổ sung bảng mới vào harness và kiểm tra migration/backup/restore. Các test cạnh tranh cần gồm: đặt quà và điều chuyển cùng tranh một món; hai lần nhận; hai lần duyệt chênh lệch; thu hồi quyền giữa lúc thao tác; hủy/đổi nơi/QR quét đồng thời; đặt giữ trong kiểm kê; hai người nhận cùng việc; worker crash trước/sau commit; hạn quyền đổi khi việc đang mở. Kiểm tra toàn bộ đường CRUD cũ để không còn đường sửa tồn chung ngoài kiểm soát.

Gates trước mỗi mốc phát hành: test phù hợp chức năng mới, regression backend, contract Web/Mobile, build web và typecheck mobile. Build APK và thử hai thiết bị ở giai đoạn pilot; kiểm tra push thật chỉ khi đã cấu hình dịch vụ. Ghi kết quả thực tế, không dùng test mock làm bằng chứng đã tích hợp trường/đối tác.

## 9. Đầu vào và trách nhiệm cần có khi triển khai

| Đầu vào | Bên cung cấp/chốt | Dùng ở mốc |
| --- | --- | --- |
| Danh sách kho/điểm, người quản lý, số kiểm đếm và loại quà | Vận hành trường | P4-01 và chuyển đổi. |
| Người giao/nhận, admin duyệt độc lập, quy tắc xử lý thiếu/hỏng | Vận hành và chủ dự án | P4-03/P4-04, pilot. |
| Hạn xử lý/đối tượng nhận quá hạn, phạm vi quyền | Chủ dự án và quản trị | P4-07/P4-09; dùng mặc định đề xuất để bắt đầu staging. |
| Host HTTPS, database đích, backup, bản APK và thiết bị | Người quản trị môi trường | Trước pilot. |
| Giờ mở cửa, ngoại lệ và công suất khung giờ | Các điểm phục vụ | P5. |
| Đối tác thử, sandbox/API/webhook, chính sách dùng/hủy mã | Nhà cung cấp/đơn vị tái chế | P6. |
| Metadata IdP, client/redirect đăng ký, mapping học vụ và tài khoản thử | Bộ phận CNTT trường | P7. |
| Tên đơn vị phát hành, miền issuer, dịch vụ quản lý khóa, chính sách công khai | Trường và quản trị môi trường | P8. |

Đợt code đầu tiên nên kết thúc ở **P4-02: đặt giữ và phát/hoàn quà đúng kho trên staging**, trước khi đưa điều chuyển/kiểm kê và hàng đợi vào mốc kế tiếp. Mỗi gói sau tiếp tục dựa trên sổ và quyền đã qua nghiệm thu.
