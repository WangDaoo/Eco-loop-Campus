# Bàn giao P4: kho theo điểm và bảng công việc

Ngày 09/12/2026. Baseline P0–P3: `18258336`, nhánh `codex/p4-inventory-workqueue`.

## Phạm vi triển khai

| Bước | Kết quả trong mã nguồn | Điều kiện trước vận hành thật |
|---|---|---|
| 1. Baseline và thống kê | Checkpoint P0–P3; công cụ kiểm kê dữ liệu chỉ đọc | Chạy báo cáo với kết nối được cấp tới database thật và ký biên bản đếm vật lý |
| 2. Địa điểm, quyền, đầu kỳ | Kho/điểm phát, ánh xạ điểm nhận, quyền hữu hạn theo kho, chứng từ đầu kỳ có hủy đảo | Nhập tên/địa chỉ thật, chỉ định người giao–nhận và người duyệt độc lập |
| 3. Giữ/phát/trả | Giữ tại nơi nhận; kiểm tra lại khi phát; đổi nơi nhận nguyên tử; trả tại kho thực nhận; tách hàng tốt/hỏng | Backend, schema, web và mobile cùng phiên bản |
| 4. Điều chuyển/kiểm kê | Giữ hàng khi đề nghị; duyệt độc lập; xuất rồi nhận từng phần; đối soát thiếu; đóng kiểm kê bằng người khác | Biên bản đối chiếu, thời hạn nhận và quy tắc xử lý thiếu do trường quyết định |
| 5. Bảng công việc | Hồ sơ nguồn, người phụ trách, hạn, lịch sử, chống tranh chấp phiên bản, nhắc hạn bền vững | Bật worker để nhắc khi không ai mở web; push bên ngoài cần cấu hình riêng |
| 6. Giao diện/diễn tập | Web Admin và màn hình mobile; script diễn tập database riêng; gói nghiệm thu | Build/cài bản mobile mới và chạy pilot vật lý 5 ngày, tối đa 30 người |

## Chuyển tồn chung sang tồn từng kho

Không tự chia đều tồn và không suy ra vị trí từ lịch sử phát quà. Không dùng các database mang hậu tố `_test` làm nguồn tồn thật.

1. Chốt bản đang chạy và bản sao lưu database/uploads theo quy trình hiện có. Kiểm tra archive và thử phục hồi vào môi trường trống trước lịch chuyển đổi. Ghi người chịu trách nhiệm, thời điểm dừng và đầu mối xử lý sự cố.
2. Cấp rõ `DATABASE_URL` trong phiên terminal; không đưa URL hoặc mật khẩu vào tài liệu/log chia sẻ. Xuất báo cáo chỉ đọc:

   ```powershell
   & .runtime/backend-venv/Scripts/python.exe backend/local_db/inventory_preflight.py --output .runtime/p4-stock-before.json
   ```

   Báo cáo gồm quà, tồn chung, số giữ, số lô đang chờ, kho/số đầu kỳ nếu đã có. Công cụ không xuất tên người giữ. Chi tiết người đang giữ chỉ có trong màn hình được phân quyền. Báo cáo dữ liệu chưa phải biên bản đếm vật lý.
3. Kiểm đếm từng SKU tại từng vị trí; tách hàng có thể phát, hỏng/cách ly và hàng đang ở người nhận. Tồn usable bao gồm hàng chưa phát đang giữ cho người nhận, không cộng thêm giữ lần nữa. Đối chiếu sai lệch bằng chứng từ có lý do trước khi nhập đầu kỳ. Với quà vật lý trước đây `stock=null`, khai tổng đếm được bằng `declaredTotal`; dịch vụ không quản lý theo số món.
4. Áp dụng `backend/local_db/upgrade_transaction_integrity.py` bằng kết nối đúng môi trường và triển khai backend tương thích. Schema không tự kích hoạt kho mới hoặc tạo vị trí vật lý giả. Tạo địa điểm, ánh xạ điểm nhận cũ vào điểm phát đúng và cấp quyền có hạn. Ánh xạ đã tạo không sửa tùy tiện; chọn đúng ngay từ bước này.
5. Trong Web **Kho theo điểm**, nhập đầu kỳ theo biên bản, mã chứng từ duy nhất và lý do. Lần ghi đầu tiên mở trạng thái `counting`: dừng tạo/phát quà và cập nhật tồn cũ để tránh dịch chuyển trong lúc phân bổ. Mỗi SKU có tổng phân bổ bằng tồn chung đã chốt; không được phân bổ vượt hoặc kích hoạt khi thiếu. Đầu kỳ hiện nhập số có thể phát; hàng hỏng sẵn có phải được xác nhận vào quarantine bằng phiên kiểm kê độc lập sau kích hoạt, trước khi mở pilot.
6. Nhập sai trước kích hoạt: hủy chứng từ đầu kỳ để ghi bút toán đảo; nhập lại bằng mã mới. Nếu bỏ đợt chuyển đổi, phải hủy hết đầu kỳ và đưa mọi balance về 0 rồi dùng **Trở về chuẩn bị**. Lịch sử không bị xóa.
7. Kiểm tra báo cáo đầu kỳ và bấm xác nhận kích hoạt. Server kiểm tra lại trong khóa chuyển đổi độc quyền. Lô chờ cũ chưa xác định kho sẽ hết hiệu lực, giữ được giải phóng và người nhận được thông báo tạo lại. Điểm chưa bị trừ. Không phát tiếp QR cũ sau thời điểm này.
8. Sau kích hoạt, `rewards.stock` là tổng usable để tương thích giao diện cũ; mọi biến động phải qua chứng từ từng kho. Tồn khả dụng = usable − giữ còn hiệu lực; quarantine không được giữ/phát. Điều chuyển đã xuất chưa nhận nằm trên chứng từ đang vận chuyển, không cộng vào usable ở hai kho. Tổng usable có thể giảm tạm trong thời gian này.
9. Chạy báo cáo chỉ đọc lần nữa vào `.runtime/p4-stock-after.json`. Đối chiếu theo SKU: đầu kỳ + nhập + nhận điều chuyển − xuất điều chuyển − phát + nhập lại hàng tốt ± kiểm kê; đối chiếu riêng quarantine và số đang vận chuyển. Ký bảng phân bổ và kiểm tra một lượt giữ–phát–trả tại đúng nơi.

Không có thao tác tự đưa hệ thống đang `active` về tồn chung. Sau khi phát sinh giao dịch thật, ưu tiên tạm dừng điểm bị ảnh hưởng và sửa bằng chứng từ. Chỉ phục hồi toàn bộ từ backup trong cửa sổ dừng đã kiểm soát, sau khi xử lý các giao dịch phát sinh; không phục hồi chồng lên hệ thống đang nhận giao dịch.

## Quy tắc thao tác

- Người giữ được xem nơi nhận, hạn giữ và đổi điểm nhận trước khi phát với lý do. Đổi nơi nhận phải đủ toàn bộ món ở nơi mới; thất bại giữ nguyên lô cũ. Thành công xoay QR, giữ nguyên hạn và điểm đang giữ. Hai thiết bị sửa lô cũ đồng thời sẽ có một yêu cầu bị từ chối.
- Điều chuyển giữ hàng tối đa 24 giờ trước xuất. Người đề nghị không tự duyệt; người xuất không tự xác nhận nhận. Nhận từng phần tách tốt/hỏng. Chốt thiếu bắt buộc quyết định chấp nhận thiếu và lý do; không tự bù hàng tại nguồn hoặc đích.
- Tiếp nhận trả ghi kho thực nhận và tách số tốt/hỏng vào quarantine. Hoàn điểm và cho nhập lại là hai quyết định nghiệp vụ; chỉ phần tốt được duyệt mới chuyển sang usable, một lần. Hồ sơ trả cũ chưa có kho phải dùng bước kiểm nhận di sản với bằng chứng thực tế.
- Kiểm kê đóng băng đúng kho/SKU tối đa 4 giờ; các kho khác tiếp tục hoạt động. Người đếm không tự duyệt. Không duyệt số đã quá hạn/thay đổi hoặc thấp hơn phần đang giữ. Hủy phiên hết hạn và mở phiên mới sau khi đếm lại.
- Bảng công việc phản ánh trạng thái hồ sơ nguồn. Nút **Đang chờ/Vướng điều kiện** không hoàn tiền, xuất kho hay cấp thưởng. Việc tự khép khi hồ sơ nghiệp vụ chuyển trạng thái; có lịch sử quyết định và lý do. Quyền hết hạn/thu hồi khiến phân công không còn hợp lệ được gỡ ở lượt đồng bộ kế tiếp; quyền API được kiểm tra ngay mỗi thao tác.

## Worker và theo dõi vận hành

Đặt `WORK_QUEUE_ENABLED=true` khi chạy backend pilot và khởi động lại dịch vụ. Worker chạy khoảng 30 giây/lượt; khóa PostgreSQL tránh hai worker gửi trùng. Mở bảng cũng đồng bộ hồ sơ khi worker tắt. Mặc định worker tắt để không tự chạy tác vụ trên môi trường chưa cấu hình.

- `GET /api/admin/work-health` cho admin xem trạng thái, lần chạy thành công, lỗi đã lược thông tin và sự kiện chưa xử lý.
- Thông báo sắp hạn gửi cho người phụ trách; quá hạn nhắc thêm admin. Mỗi việc/giai đoạn/người nhận/hạn chỉ ghi một thông báo. Đổi hạn tạo một chu kỳ nhắc mới.
- Thông báo trong ứng dụng được ghi bền vững. Gửi push ra thiết bị dùng cấu hình push/outbox sẵn có; chưa có cấu hình thì không coi là đã gửi push thật.
- Hằng ngày đối chiếu sự kiện chờ, việc quá hạn, điều chuyển chưa nhận, phiên kiểm kê hết hạn, usable/quarantine và các giữ sắp hết hạn. Không ghi nhận sự cố kỹ thuật như một quyết định chấp nhận thiếu hàng.

## Diễn tập tự động trước pilot

Tạo các database rỗng chuyên dùng; script có thể thay dữ liệu thử và không được dùng trên database thật:

```powershell
# Kết nối thử được cấp riêng qua biến môi trường.
& ./scripts/run_p4_pilot_drill.ps1 -DatabaseUrl $env:TEST_DATABASE_URL
# Script trên chỉ chấp nhận database tên ecoloop_p4_pilot_test.

# Đổi TEST_DATABASE_URL sang database ecoloop_p4_benchmark_test để đo tải.
& .runtime/backend-venv/Scripts/python.exe backend/local_db/benchmark_work_queue.py --replace-synthetic-data
```

Các ca bắt buộc: hai người tranh món cuối; nhận cùng chứng từ đồng thời; gửi lại sau mất phản hồi; từ chối người không đủ quyền/kho; hết hạn quyền; tự duyệt/tự nhận; kiểm kê khi đang giữ; đổi nơi nhận thiếu hàng; QR cũ; hủy đầu kỳ; schema áp lại; worker dừng trước commit và chạy lại; đối chiếu tổng sổ.

## Pilot vật lý: 5 ngày hoạt động, tối đa 30 người

Một điểm thu gom và một điểm phát quà, có thể dùng kho nội bộ làm nguồn điều chuyển. Giới hạn tối đa 30 người tham gia nhận quyền lợi; quản trị và nhân sự vận hành có danh sách riêng. Ngày bắt đầu chỉ chốt sau kiểm tra thiết bị, số đầu kỳ và các luồng cốt lõi đạt nghiệm thu. Không diễn giải 5 ngày hoạt động thành 5 ngày lịch nếu trường đóng cửa.

| Ngày hoạt động | Phạm vi | Chứng từ nghiệm thu |
|---|---|---|
| 1 | Kiểm tra tài khoản/quyền; đếm đầu ngày; giữ/phát tại đúng điểm với nhóm nhỏ | Danh sách người tham gia, phân công, biên bản mở điểm, lô giữ/phát |
| 2 | Bổ sung dần nhóm còn lại đến tối đa 30; thử mạng yếu và gửi lại thao tác | Mã yêu cầu gửi lại, kết quả không nhân điểm/tồn, ảnh chụp lỗi đã lược dữ liệu cá nhân |
| 3 | Điều chuyển có người giao–nhận khác nhau; nhận từng phần; một ca thiếu/hỏng có kiểm soát | Phiếu xuất/nhận, quyết định đối soát và ledger khớp |
| 4 | Trả một phần; nhận tại kho thực tế; duyệt hàng tốt và cách ly hỏng; kiểm kê độc lập | Phiếu trả/hoàn, tồn quarantine, biên bản đếm và duyệt |
| 5 | Đếm kết thúc; rà việc quá hạn; kiểm tra sao lưu/phục hồi môi trường thử; tổng kết | Bảng đối chiếu từng SKU, danh sách việc tồn và người xử lý, kết luận mở rộng/dừng |

Trước mỗi ngày: kiểm tra backend/worker/thiết bị, phân ca, chốt tồn usable/quarantine/đang vận chuyển và người chịu trách nhiệm. Cuối ngày: đối chiếu lô phát/hoàn/điều chuyển với ledger và số đếm; lưu biên bản có hai người xác nhận. Dừng phát tại điểm bị ảnh hưởng nếu âm tồn, phát trùng, sai người, quyền vượt phạm vi hoặc lệch chưa giải thích được; giữ chứng từ để điều tra.

Nghiệm thu mở rộng khi: không phát/trừ/hoàn trùng; không vượt tồn khả dụng; mọi chênh lệch có chứng từ và người chịu trách nhiệm; không truy cập ngoài phạm vi; việc còn mở có người/hạn; vận hành trường ký đủ 5 ngày. Không đạt thì ghi lỗi, sửa và thử lại phạm vi liên quan trước mở rộng.

## Bằng chứng kiểm tra tại workspace

- Backend toàn bộ ở mốc P4 đầu: 282 bài đạt; nhóm P4 + lifecycle sau bổ sung: 27 bài đạt.
- Diễn tập database độc lập: 15 bài đạt, có báo cáo `.runtime/p4-pilot-drill.xml`.
- P4 gate cuối: 14 bài đạt, gồm nhận chứng từ đồng thời và worker rollback/khôi phục. Web 312 bài đạt, 16 bài legacy bỏ qua; mobile 260 bài đạt và TypeScript đạt.
- Benchmark 10.000 hồ sơ nguồn giả lập, trang 25 việc, 20 lượt: P95 869,03 ms sau khởi tạo; lượt đầu 2.221,33 ms. PostgreSQL 16.15 cục bộ, fsync/synchronous_commit/full_page_writes tắt trong cluster thử. Chưa đo mạng, tải đồng thời hoặc máy chủ sản xuất; phải đo lại tại môi trường triển khai.
- Chưa kiểm kê dữ liệu thật, chưa chuyển database sản xuất, chưa phát hành APK và chưa chạy 5 ngày pilot vật lý. Đây là gói triển khai và diễn tập, không phải biên bản nghiệm thu của trường.
