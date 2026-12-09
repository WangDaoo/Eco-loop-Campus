# Progress — EcoLoop Campus automated testing plan

## 2026-09-04

- Đã đọc các skill: using-superpowers, brainstorming, planning-with-files, writing-plans, code-review và systematic-debugging.
- Đã phân loại công việc là kiến trúc kiểm thử đa thành phần.
- Đã kiểm kê framework test và các file test hiện có.
- Đã xác nhận phạm vi hồ sơ chỉ dùng khoa, không dùng ngành/chuyên ngành.
- Đang đối chiếu contract và chạy baseline trước khi viết kế hoạch cuối.
- Baseline backend pass 72/72; mobile pass 216/216 và typecheck pass.
- Baseline Web Admin fail 6 test Bins, pass 257 và skip 16.
- Đã xác định 9 sai lệch/rủi ro logic cần test đỏ, gồm phân quyền initial-data, hoàn tồn kho, trạng thái reward, ownership tình nguyện viên, token của tài khoản bị khóa, generic admin bypass, mission tự tăng và hồ sơ khoa.
- Đã viết design contract tại `docs/superpowers/specs/2026-09-04-backend-api-sync-automated-testing-design.md`.
- Đã viết implementation plan 9 task tại `docs/superpowers/plans/2026-09-04-backend-api-sync-automated-testing.md`.
- Đã viết kiểm kê lỗi ban đầu tại `docs/testing/INITIAL_DEFECT_AUDIT_2026-09-04.md`.
- Đã tự rà soát placeholder, tên contract, phạm vi chỉ có khoa và `git diff --check`; không phát hiện lỗi whitespace/placeholder.

## 2026-09-05

- Task 1 hoàn tất: cập nhật 6 test Bins cũ theo contract mã thùng/QR tự sinh và nhãn accessible hiện tại.
- Bổ sung regression cho dãy mã có khoảng trống; test chờ dữ liệu API tải xong trước khi mở form để tránh kiểm tra race của UI.
- Focused gate: 10/10 test Bins pass.
- Full Web Admin gate: 25/25 suites pass; 263 passed, 16 skipped, exit code 0.
- Bắt đầu Task 2: PostgreSQL integration harness sử dụng riêng `TEST_DATABASE_URL` và từ chối database không có hậu tố `_test`.
- Task 2 hoàn tất: PostgreSQL smoke suite pass 4/4 trên `ecoloop_campus_test`; API client đăng nhập bằng dữ liệu seed thật.
- Full backend gate sau khi thêm harness: 73 passed, 2 PostgreSQL tests skipped khi thiếu biến, 52 warnings, exit code 0.
- Checkpoint commits: `92fa5f80` (Task 1) và `dfd4ea4c` (Task 2).
- Chuyển sang thứ tự P0 do chủ dự án chốt: Task 4 auth/privacy trước, hồ sơ Task 3 để cuối.
- P0-A hoàn tất: token cũ của account không còn dùng được sau khi khóa; `initial-data` được lọc tại SQL theo role/owner. Commit `53bef392`.
- P0-B hoàn tất theo hai root cause/commit riêng: chặn generic admin bypass transaction (`4c61a982`) và bắt buộc tình nguyện viên sở hữu submission đã scan khi upload proof/chuyển trạng thái (`42230d2b`).
- P0-C đã chạy test đỏ xác nhận direct mission advance có thể tự tăng và schema cũ không nhận status `completed`/chưa có event metadata.
- P0-C đã sửa bằng domain-event PostgreSQL idempotent, thưởng mission nguyên tử, bỏ orchestration phía Mobile và bổ sung race test hai event cuối đồng thời.
- Gate P0-C: mission integration 4/4; full Backend 89/89; Mobile 216/216; TypeScript typecheck pass. Commit `682775be`.
- Bắt đầu P0-D/Task 7: đổi thưởng, hoàn tồn kho và cạnh tranh transaction.
- P0-D/Task 7 hoàn tất: scan là handover nguyên tử `pending → fulfilled`; kiểm tra lại điểm/kho dưới row lock; QR hết hạn được persist; admin reversal `fulfilled → cancelled` hoàn điểm và từng item stock đúng một lần.
- Test đổi thưởng PostgreSQL thật 20/20 bao phủ quantity/catalog sai, TTL, active batch, invalid/replay QR, locked actor, balance/stock stale, hai scan đồng thời, hai batch tranh item cuối, refund và cùng status ở Mobile/Admin.
- Full gate Task 7: Backend 107 passed; Mobile 216 passed; typecheck pass; Web Admin 263 passed, 16 skipped. Commit `a8f8baf0`.
- Chuyển sang hoàn thiện luồng đóng góp rác thật và E2E đồng bộ xuyên client.
- Task 5 hoàn tất: luồng thật create → scan → upload proof → confirm được chạy qua FastAPI/PostgreSQL; số thập phân được bind đúng kiểu numeric, points/history chỉ ghi một lần và Mobile/Admin đọc cùng row.
- Bổ sung validation số lượng create/confirm, chặn station full và waste inactive, map business error ổn định; 20/20 submission integration tests pass, auth + submission regression 25/25 pass.
- Full backend lần đầu sau thay đổi có 125 pass và một test contract cũ đòi snake_case; đã cập nhật assertion sang canonical `referenceId`. Mobile 216/216 và typecheck pass. Commit `411283f5`.
- Bắt đầu Task 3 theo thứ tự chủ dự án: hồ sơ mã sinh viên + dropdown 11 khoa HYUTE + số điện thoại, không có ngành/chuyên ngành/lớp.
- Task 3 hoàn tất và commit `28f820a4`: profile PostgreSQL/API/Mobile/Admin đồng bộ; Backend 140, Mobile 221, Admin 264 cùng typecheck đều xanh tại checkpoint.
- Task 8 hoàn tất và commit `1c470378`: canonical fixtures, error envelope và client contract khóa user/faculty/submission/point/reward items; Web Admin submission review dùng state-machine endpoint.
- Task 9 bổ sung ba E2E xuyên vai trò, runner có guard database `_test`, JUnit từng tầng, ma trận test và mẫu defect.
- Full gate chạy hai lượt liên tiếp trên database test sạch: mỗi lượt Backend unit 78/78, PostgreSQL integration 71/71, Mobile 223/223, typecheck pass, Web Admin 273/273 với 16 fallback legacy skip; exit code chung 0.
- Bắt đầu UAT APK hai thiết bị: người dùng xác nhận điện thoại không cùng Wi-Fi và duyệt phương án APK standalone dùng public tunnel.
- Đã xác định `assembleDebug` phụ thuộc Metro; chọn build type `uat` kế thừa release và ký debug key để cài/test độc lập.
- TDD RED: `scripts/uat_setup.test.ps1` exit 1 đúng lý do thiếu `scripts/setup_uat.ps1`; test cũng khóa database `_uat`, tunnel, JS bundle, checksum, tài khoản UAT và cleanup theo PID.
- TDD GREEN: thêm build type Android `uat`, URL file PostgreSQL tùy chọn có chặn path traversal, mật khẩu seed override từ runtime, setup/stop script và hướng dẫn test hai thiết bị.
- Systematic debugging xác định JDK lỗi do workspace Unicode, không phải phiên bản/corrupt archive; regression guard buộc UAT bootstrap dùng ổ `subst` ASCII.
- Đã tạo `ecoloop_campus_uat`, seed 18 users và dữ liệu nghiệp vụ, khởi chạy backend port 8010 cùng Cloudflare Quick Tunnel.
- Build `createBundleUatJsAndAssets` thành công trong 6m40s; `assembleUat` thành công trong 15m03s với 1098 task.
- Bản APK pre-review có SHA-256 `a3508f386d7f1b8ea066564e6acf131d6c46c5d94ae968419cf1db570868bc75`; đã được thay thế sau hardening vòng đời UAT.
- Code review UAT phát hiện các rủi ro cleanup không tới được, wrapper PID thay vì child PID, PID reuse, port bị chiếm, health nhầm database, dùng chung auth secret, stock seed vô hạn và restart reset dữ liệu.
- TDD hardening: thêm process identity gồm executable/start time, kiểm tra tương thích Windows PowerShell/PowerShell 7, port guard, exact database health, auth secret UAT riêng, seed marker/`-ResetData`, tồn kho hữu hạn và cleanup khi tunnel lỗi.
- Re-review phát hiện health timeout có thể xảy ra trước khi lưu service PID; đã lưu identity launcher ngay sau launch và cleanup cả cây process đã xác thực. Test parent→child pass trên PowerShell 7 và Windows PowerShell; outer environment restore nay bao trùm cả bootstrap/init sớm.
- Seed CLI không còn in runtime password; regression mới chứng minh secret override không xuất hiện trong stdout.
- Behavioral lifecycle verification: stop chỉ dừng đúng backend/cloudflared đã ghi nhận; identity giả bị từ chối; setup thất bại dọn sạch listener/PID; restart không `-ResetData` giữ stock đã đổi từ 30 xuống 29.
- APK UAT cuối 116093416 bytes; SHA-256 `367d9025badd3ba54dbbc4eb3446951e57d858614b31154f9f156c6befe6f6d8`.
- Artifact verification cuối: checksum khớp, chữ ký APK v1/v2 hợp lệ, package `com.ecoloopcampus.mobile.uat`, nhãn `Eco-loop Campus UAT`, version `1.0.0-uat`, bundle chứa public API URL, public database health `ok` trên `ecoloop_campus_uat`, auth secret tách biệt và stock badge bằng 30.
- Full gate cuối exit 0: Backend unit 80/80; PostgreSQL integration 71/71; Mobile 223/223 và typecheck pass; Web Admin 273/273 với 16 legacy fallback skip.


## Giai đoạn 1 ngày 08/12/2026

- Đã thêm backend quản lý phiên, khôi phục mật khẩu SMTP và API mức điểm/ngưỡng/audit.
- Schema mới chạy thành công và chạy lặp lại thành công trên PostgreSQL 16 thử nghiệm.
- 13 regression PostgreSQL mới pass. Đã thêm kiểm thử API xuyên auth/rates/audit và đang chạy hồi quy toàn bộ.
- Mobile 245 test hiện có pass, web production build pass. Typecheck đã sửa hai lỗi chuẩn hóa trường mới.
- Lỗi môi trường khi cài package trong sandbox được khắc phục bằng chạy cài đặt có quyền truy cập mạng. Test web ban đầu fail do mock endpoint cũ, đang cập nhật theo contract mới.


### Kết quả bàn giao giai đoạn 1

- Backend full gate trên Python 3.10.11/TensorFlow 2.13: 217 passed. Nhóm auth/integrity sau rà soát tương thích danh mục cũ: 35 passed, gồm một test mới bổ sung.
- Web Admin: 296 passed, 16 legacy skipped; production build pass. Mobile: 249 passed; TypeScript pass, nhóm contract/backend store 17 passed sau chỉnh lưu token.
- Model load pass trên runtime chuẩn, không cần thay đổi code AI. Môi trường riêng nằm tại .runtime/backend-venv.
- Migration được kiểm thử trên PostgreSQL 16 tại database riêng ecoloop_integrity_test. Có script backend/local_db/upgrade_transaction_integrity.py cho máy chủ hiện có.
- Luồng gửi email được kiểm thử qua SMTP giả lập. Cần SMTP_HOST/SMTP_FROM và thông tin máy chủ mail để xác minh gửi thật.
- Snapshot của giao dịch cũ đang mở lấy cấu hình khi nâng cấp. Giao dịch đã xác nhận chưa lưu đơn giá giữ trường trống. Ngưỡng số lượng/tần suất mặc định tắt, kiểm tra ảnh trùng bật.


## Giai đoạn 2 ngày 08/12/2026

- Đã thêm schema ca trực, phiếu công việc, snapshot vật liệu thu gom, đối tác, lô bàn giao và allocation nguồn.
- Quyền quét/xác nhận volunteer gắn với ca checked_in tại đúng trạm trong PostgreSQL. Admin giữ quyền xử lý ngoại lệ.
- Thu gom dùng khóa trạm NO KEY UPDATE cùng confirmation, membership theo submission; tổng khác đơn vị được giữ riêng.
- Trang web Vận hành và trang đối tác qua token header đã triển khai. Mobile nhận ca/công việc và check-in/check-out qua API.
- Bộ test đầu: 9/10 test PostgreSQL mới pass, ca thất bại do assertion bỏ qua lịch sử ca đã hủy của chính người đó, đã sửa assertion theo quyền sở hữu.
- Mobile 249 regression pass, typecheck pass. Web 296 regression pass; 4 test tương tác mới pass. Đang kiểm tra concurrency bổ sung và full backend.


### Kết quả bàn giao giai đoạn 2

- Đã triển khai ca phân công/check-in/check-out, điều phối thu gom/bảo trì, snapshot vật liệu, đối tác, lô bàn giao và xác nhận qua liên kết riêng.
- Full backend gate 228 passed. Gate cuối operations + authorization + submission 41 passed, gồm race xác nhận/thu gom, race phân bổ nguồn vào lô và race hai xác nhận đối tác.
- Web 300 passed, 16 legacy skipped; production build pass. Mobile 251 passed; TypeScript pass.
- Script migration chạy thành công và chạy lặp trên PostgreSQL 16 test. Cluster tạm đã được dừng.
- Khi nâng cấp, volunteer cần ca được phân công và check-in tại đúng trạm. Nguồn lô bàn giao là các lần thu gom có snapshot chi tiết mới. Lịch sử cũ vẫn dùng cutoff để tránh gom lại vật liệu đã lấy.
- Token đối tác có hạn bảy ngày, được lưu dạng hash, truyền qua header và chỉ xác nhận một lần. Admin tự chuyển liên kết cho đối tác, các kiểm thử dùng PostgreSQL riêng và UI tự động.

### Kết quả bàn giao giai đoạn 3 — 08/12/2026

- Danh mục loại rác và nhiệm vụ có giao diện quản trị. Nhiệm vụ đã có sự kiện tham gia không đổi điều kiện/thưởng hoặc xóa lịch sử.
- Thông báo PostgreSQL theo tài khoản, trạng thái đọc, outbox Expo tùy cấu hình, kiểm tra phiên trước khi gửi. Chưa gửi push thật.
- Khiếu nại chốt một lần, bút toán điều chỉnh riêng và phúc đáp. Phản hồi có trao đổi hai chiều, quyền đọc theo chủ sở hữu.
- Mobile cache dữ liệu đọc theo tài khoản, lưu bền vững ảnh và hàng đợi bản nháp. Backend giữ khóa chống trùng trong cùng transaction và kiểm tra clientOwnerId. Không tạo QR hoặc cộng điểm từ cache.
- Kho quà có số dư đầu, nhập/xuất có lý do và bút toán đổi/hoàn quà tham chiếu lô. Ngưỡng tồn thấp tạo thông báo quản trị.
- Sao lưu custom dump + uploads + SHA-256, phối hợp khóa file, phục hồi vào database rỗng/thư mục mới. Đã kiểm tra vòng sao lưu/phục hồi thật trên database test riêng.
- Full backend 241 pass, nhóm cuối 34 pass. Web 303 pass/16 legacy skip và build pass. Mobile 257 pass/typecheck pass.
- Đã sửa worker AI nhận đúng queue và event loop khi nhiều vòng đời ứng dụng kiểm thử cùng tồn tại. Hướng dẫn tại `docs/daily-tools-operations.md`.

### Kết quả bàn giao giai đoạn 4 — 09/12/2026

- Chiến dịch theo khoảng tham gia, tiến độ từ đóng góp đã xác nhận. Tài trợ gồm cam kết/thực nhận/chi, tham chiếu chống trùng, khóa chống chi vượt số dư và hủy chứng từ có lưu vết.
- Nhóm cộng đồng, tham gia/rời nhóm, bài và trả lời chờ duyệt, xuất bản/ẩn, thông báo kết quả. Ghi chú kiểm duyệt chỉ cho tác giả và admin.
- Báo cáo tác động dùng khối lượng đối tác thực nhận, tách đơn vị, hệ số có nguồn/ngày hiệu lực/phiên bản; xuất CSV có căn cứ và bảo vệ công thức bảng tính. Không khai báo hệ số sản xuất giả.
- IoT có khóa hash, xoay/thu hồi, sequence chống phát lại, giới hạn thời gian/tốc độ, cảnh báo đầy và bảo vệ số đo trước lần thu gom hoặc trước số đo mới hơn. Không cộng điểm từ telemetry.
- Registry model, SHA-256, xác nhận thứ tự lớp, kiểm tra hình dạng và chạy thử trước kích hoạt. Lịch sử triển khai và chuyển lại phiên bản, provenance và thống kê suy luận. Đã kiểm tra với MobileNetV2 thật có trong repo.
- Full backend 251 pass (`.runtime/engagement-backend-full.txt`). Nhóm cuối engagement + model + transaction integrity + backup 33 pass (`.runtime/engagement-backend-final.txt`).
- Web 306 pass, 16 legacy skip, 36 suites. Nhóm cuối 5 pass, production build pass. Mobile 257 pass, TypeScript pass. Static Python checks và `git diff --check` pass.
- Migration full schema chạy liên tiếp hai lần thành công trên PostgreSQL 16 test. Các thay đổi chưa được áp dụng vào database sản xuất, chưa phát hành APK mới, chưa thử Docker image/cảm biến/push thật.
- Tài liệu tổng hợp tại `docs/feature-completion-status.md`, hướng dẫn chi tiết tại `docs/engagement-measurement-operations.md`.


### Tài khoản, danh hiệu và quyền lợi P0–P3 — 09/12/2026

- Cập nhật tài khoản theo id bằng UPDATE, không upsert; bảo vệ admin cuối cùng ở DB kể cả thao tác đồng thời. Đổi quyền thu hồi phiên, QR nhận quà kiểm tra lại vai trò/trạng thái và chặn tự phát.
- Quyền nghiệp vụ theo điểm/thời hạn, sinh viên giữ vai trò student. Nhập quyền volunteer cũ một lần thành quyền kế thừa, không hồi sinh quyền đã thu hồi khi chạy lại schema. Cần rà soát quyền kế thừa khi nâng cấp môi trường thật.
- Sổ đề nghị/duyệt thưởng có hạn mức, duyệt độc lập, nguồn cấp và QR. Giữ điểm/tồn trước bàn giao, chống dùng vượt giữ và chống trùng khi thử lại.
- Trả từng dòng/số lượng, tiếp nhận/kiểm tra riêng, hoàn theo giá lúc nhận, nhập tồn riêng và idempotent. Voucher đã dùng không hoàn điểm, không tăng tồn, không đánh dấu đã trả.
- Danh hiệu có phiên bản tiêu chí bất biến, snapshot bằng chứng, kỳ chốt, điểm thành tích riêng, cấp lại có liên kết. Vô hiệu nguồn đình chỉ danh hiệu, quyền lợi chưa nhận được thu hồi; quà đã dùng mở đối soát. Tra cứu công khai chỉ khi chủ tài khoản cho phép và không có PII.
- Cấp hàng loạt lưu từng kết quả, thử lại bỏ qua dòng thành công; đối soát yêu cầu quyết định độc lập và không tự trừ ví hoặc tăng tồn.
- Web có trang Danh hiệu / Quyền lợi; mobile có quyền nhận quà, yêu cầu trả, kỳ thành tích, quyền nghiệp vụ và lối vào ca/quét cho sinh viên được cấp quyền. Xếp hạng thành tích không dùng số dư tiêu dùng.
- Toàn bộ backend 270 pass; gate cuối P0/lifecycle/authorization 28 pass sau cập nhật hợp đồng điểm thành tích và vai trò người nhận; gate trả từng phần/voucher 2 pass. Các gate schema chạy lặp, backup/restore và E2E qua PostgreSQL 16 riêng.
- Web 309 pass, 16 legacy skip, build pass. Mobile 259 pass, typecheck pass. Ruff F401/F821/E9 và git diff --check pass.
- Chưa migrate DB sản xuất, chưa phát hành APK mới. Hướng dẫn: docs/account-recognition-benefits-implementation-2026-12-09.md.


### Lập kế hoạch phát triển tiếp — 09/12/2026

- Phạm vi: kế hoạch toàn bộ 6 nhóm người dùng đưa ra; mục 1–2 là đợt triển khai đầu, có pilot một điểm thu gom và một điểm phát quà. Không thực hiện code sản phẩm hoặc phát hành trong nhiệm vụ lập kế hoạch.
- Đã đối chiếu kho/tồn/đặt giữ và quyền hiện tại; tiếp tục đặc tả chuyển đổi dữ liệu, transaction, workflow công việc và phụ thuộc tích hợp.

- Đã tạo docs/next-phase-warehouse-workqueue-plan-2026-12-09.md: P4-00 đến P4-11, migration tồn chung sang địa điểm, cấp/hoàn đúng kho, điều chuyển/kiểm kê độc lập, worker công việc có outbox/nhắc việc/phân trang và tiêu chí pilot. Bổ sung lộ trình P5–P8, tiêu chí nghiệm thu và đầu vào từng bên.
- Đã chọn tồn PostgreSQL theo kho và projection công việc từ nguồn nghiệp vụ; không thêm microservice/hàng đợi ngoài cho MVP. Đang rà soát cuối nội dung và phụ thuộc; không sửa mã sản phẩm.

- Hoàn tất rà soát kế hoạch: đủ 12 gói P4, cả 6 nhóm và pilot; không còn placeholder; đã xác minh các điểm tích hợp hiện có và kiểm tra git diff --check trên tài liệu. Các chức năng mới vẫn ở trạng thái kế hoạch, không thay đổi product code hoặc chạy migration trong nhiệm vụ này.

## P4 hoàn thiện mã và bàn giao ngày 09/12/2026

- Địa điểm/quyền kho/đầu kỳ, giữ–phát–trả tại kho, đổi nơi nhận xoay QR, điều chuyển nhận từng phần, quarantine và kiểm kê độc lập đã triển khai. Web Admin có kho và bảng việc; mobile có kho, tiếp nhận trả, nhận việc và lịch sử quyết định.
- Backend toàn bộ ở mốc P4 đầu: 282 pass (.runtime/p4-backend-full.txt). Nhóm lifecycle sau bổ sung: 27 pass (.runtime/p4-final-domain-tests.txt). P4 cuối: 14 pass (.runtime/p4-extra-gate.txt), gồm nhận cùng key đồng thời, phạm vi hồ sơ và worker rollback/khôi phục.
- Diễn tập database riêng: 15 pass (.runtime/p4-pilot-drill.xml). Web đầy đủ: 312 pass/16 legacy skip (.runtime/p4-web-release.txt); mobile: 260 pass và typecheck pass (.runtime/p4-mobile-done.txt, p4-mobile-type-done.txt).
- Benchmark P95 sau khởi tạo 869,03 ms/10.000 hồ sơ nguồn giả lập; lưu kết quả không có secrets tại docs/verification/p4-work-benchmark-2026-12-09.json. Không đại diện máy chủ thật.
- Runbook: docs/p4-inventory-workqueue-pilot-runbook-2026-12-09.md. Còn bước bên vận hành: kết nối dữ liệu thật, đếm/ký đầu kỳ, cấu hình worker, phát hành/cài mobile và nghiệm thu 5 ngày hoạt động/tối đa 30 người. Chưa bật production hoặc thực hiện pilot vật lý.
