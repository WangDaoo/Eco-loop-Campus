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

### Đợt hoàn thiện giao diện và sửa lỗi — 27/12/2026

- Gộp ba nhánh đang lệch nhau vào `feat/pro-ui-unified`, kiểm thử lại từ backend đến web và mobile trước khi sửa giao diện. `main` chưa thay đổi.
- Web quản trị và ứng dụng di động dùng chung phông chữ Be Vietnam Pro. Trang quản trị dùng tông xanh rêu đậm, điểm nhấn xanh chanh; ứng dụng giữ bảng màu gốc (xem mục 28/12). Làm lại toàn bộ trang quản trị; tách Kiểm soát giao dịch thành hai tab, bảng chuyển thành thẻ trên màn hình hẹp, có bước xác nhận trước khi từ chối, hủy hoặc hoàn tác.
- Mobile gom gửi rác và phản hồi vào một màn hình hai tab, làm lại Ca trực, Quét QR, Bản đồ, Bảng xếp hạng và Hồ sơ.
- Lỗi đã sửa ở backend: ngưỡng AI bị mất sau khi kích hoạt model, nhiệm vụ hoàn thành sớm vì đếm lượt thay cho khối lượng, báo cáo tính nhầm ngày với hoạt động sáng sớm, admin tự khóa tài khoản đang dùng, mã quà sinh viên hủy bị ghi sai trạng thái, dữ liệu lon nhôm và giày dép sai nhóm, đổi tên avatar có sẵn bị từ chối.
- Lỗi đã sửa ở mobile: nhận diện AI không gửi phiên đăng nhập, nút chụp ảnh không mở trên Android mới, phiên cũ còn lại khi đăng xuất lúc mạng chậm, bấm hai lần tạo hai yêu cầu.
- Rà soát chéo toàn bộ thay đổi của đợt này: 13 vấn đề xác nhận, đã sửa 10. Ba vấn đề còn lại không gây hại nên giữ nguyên.
- Full backend 275 pass trên PostgreSQL 17. Web 355 pass, 16 legacy skip, 42 suites, production build pass với `CI=true`. Mobile 440 pass, TypeScript pass, Android debug build pass và đã chạy trên máy ảo.
- Database đang có cần chạy `backend/local_db/upgrade_transaction_integrity.py` để nhận cách tính nhiệm vụ mới, nhóm lon nhôm và gộp dòng cài đặt trùng. Nhiệm vụ đã hoàn thành sai trước đây được giữ nguyên.
- 28/12/2026: thanh "Tạo mã QR" ghim dưới màn hình nay ghi rõ loại rác và số lượng sẽ gửi. Trước đó có thể tạo mã với loại rác mặc định mà không nhìn thấy, vì gợi ý AI chỉ áp dụng khi bấm "Dùng gợi ý". Mobile 441 pass, TypeScript pass.
- 28/12/2026: build APK release, chạy trên máy ảo qua địa chỉ Wi-Fi nội bộ: đăng nhập, năm tab chính, bản đồ, chụp ảnh, nhận diện AI và tạo mã QR. APK ký bằng khóa debug, chỉ dùng để cài thử.
- 28/12/2026: trả ứng dụng di động về bảng màu gốc (hồng, san hô, xanh da trời, xanh đậm, kem, bạc hà), khối bo tròn viền đáy dày và linh vật ở màn mở app, Lịch sử, Bảng xếp hạng, Đổi quà, Quét mã. Bố cục và phông chữ giữ theo bản mới. Khác bản gốc để dễ đọc: chữ trên nút, thẻ và thanh điều hướng màu san hô dùng xanh đậm thay cho trắng; chữ san hô cỡ nhỏ và xanh lá dùng sắc đậm hơn. Màu khai báo tại `src/theme/colors.ts`.
- 28/12/2026: kiểm thử tay toàn bộ app (sinh viên, tình nguyện viên) trên máy ảo và toàn bộ trang quản trị trên trình duyệt, dùng database thử. Các lỗi đáng kể đã sửa:
  - Quét mã đổi quà bằng app chưa từng chạy được: app đổi mã sang chữ hoa còn máy chủ so chữ thường. Sửa tại `scan_reward_redemption_batch`, nên bản app cũ cũng dùng được sau khi nâng cấp database.
  - Khung quét và khung chụp ảnh đen trên máy có camera không hỗ trợ cỡ ảnh vuông.
  - Admin thay hoặc xóa ảnh đại diện mẫu thì tài khoản đang dùng ảnh đó vẫn giữ đường dẫn cũ, tệp cũ không được dọn.
  - Trang Phản hồi trên web bị sập khi lưu ghi chú gặp lỗi mạng; ghi chú xử lý bị mất khi đổi trạng thái; tạo phản hồi trả lỗi 500; trang Kiểm thử AI luôn thất bại do thiếu phiên đăng nhập.
  - Chi tiết lượt đang chờ có lại mã QR và mã đối chiếu; báo đổi quà thành công ghi rõ quà và người nhận; tình nguyện viên không còn nhận thông báo về việc chính mình vừa làm.
  - Chữ bị cắt trên máy nhỏ hoặc khi phóng chữ 130%: thanh điều hướng, nút, nhãn trạng thái, tên trạm, bảng xếp hạng.
- 28/12/2026, sau khi sửa: backend 293 pass trên PostgreSQL 17, web 381 pass/16 legacy skip/44 suites, production build pass với `CI=true`, mobile 483 pass, TypeScript pass. Script nâng cấp database chạy xong trên database thử. APK release đã build lại và thử trên máy ảo.
- Các sửa đổi trong `schema.sql` chỉ có tác dụng trên database đang chạy sau khi chạy `backend/local_db/upgrade_transaction_integrity.py`.
- 28/12/2026: làm lại trang đăng nhập của app và web quanh linh vật quả chanh, giữ nguyên bảng màu gốc. Linh vật được vẽ lại bằng vector, nhìn theo ô đang nhập, che mắt khi gõ mật khẩu và reo lên khi đăng nhập đúng. Người bật chế độ giảm chuyển động thấy bản tĩnh. Linh vật mới cũng thay bản cũ ở các màn còn lại của app.
- 28/12/2026: sinh viên và tình nguyện viên chụp hoặc chọn ảnh riêng làm ảnh đại diện trong Hồ sơ, và gỡ được ảnh đó. Máy chủ xoay đúng chiều, cắt vuông, thu về tối đa 512 px và bỏ thông tin vị trí kèm theo ảnh. Quản trị viên xem ảnh lớn và gỡ ảnh không phù hợp ở trang Người dùng, bắt buộc ghi lý do; người dùng nhận thông báo. Chi tiết: mục "Avatar Presets and Personal Photos" trong `README.md`.
- 28/12/2026, sau trang đăng nhập và ảnh riêng: backend 318 pass, web 403 pass/16 legacy skip/48 suites, production build pass với `CI=true`, mobile 518 pass, TypeScript pass. Hai test backend từng quá thời gian kết nối khi máy đang tải nặng, chạy lại thì đạt. Đã thử tay ảnh riêng trên máy ảo và web: chọn từ thư viện, chụp bằng camera, từ chối quyền camera, gỡ ảnh, quản trị viên gỡ ảnh kèm lý do và thông báo tới người dùng. Bảng Người dùng trên web hết bị rớt tên xuống dòng ở màn hình 1366 px. APK trong `dist/` đã build lại với địa chỉ `http://10.0.2.2:8000`, nên chỉ kết nối được trên máy ảo Android; điện thoại thật cần bản build riêng.
- Giới hạn đã biết: ảnh riêng hiển thị ngay, không qua bước duyệt trước; mã đổi quà chỉ quét bằng camera, chưa nhập tay; APK gắn cứng địa chỉ máy chủ lúc build, nên máy chủ đổi địa chỉ mạng thì phải build lại.
- Chưa kiểm tra: điện thoại thật, migration trên database sản xuất, email/push/cảm biến thật. Tên ứng dụng sau khi cài và logo màn hình khởi động native vẫn là bản cũ. Nhiệm vụ "hôm nay" và "trong tuần" chưa tự lặp lại.
