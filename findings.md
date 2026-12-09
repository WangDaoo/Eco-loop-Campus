# Findings — EcoLoop Campus automated testing

## Quan sát ban đầu

- Backend dùng FastAPI, psycopg và PostgreSQL functions cho các transaction chính.
- Web Admin dùng React Scripts/Jest và vẫn còn một số lớp tương thích Supabase/localStorage.
- Mobile dùng Expo/React Native, TypeScript và `node:test`.
- Test hiện có bao phủ nhiều unit/source guard, nhưng chưa chứng minh đầy đủ E2E giữa hai client và một PostgreSQL thật.
- Schema người dùng hiện chỉ có trường `group`; chưa có danh mục `faculty` chuẩn hóa.
- Reward hiện có trạng thái trung gian `scanned` và endpoint admin finalize, khác với quyết định nghiệp vụ mới “quét QR là đã bàn giao/fulfilled”.

## Baseline ngày 2026-09-04

- Backend: `72 passed`, có 52 cảnh báo deprecation; phần lớn endpoint test monkeypatch lớp database nên chưa kiểm chứng transaction PostgreSQL thật.
- Mobile: `216 passed`; TypeScript `tsc --noEmit` pass. Nhiều test là source guard hoặc mock fetch, chưa phải E2E với FastAPI/PostgreSQL.
- Web Admin: `257 passed`, `16 skipped`, `6 failed`. Cả 6 lỗi nằm trong `src/App.test.js` quanh luồng Bins sau khi mã thùng/QR được chuyển sang tự sinh; test vẫn nhập mã thủ công hoặc tìm nhãn cũ.

## Sai lệch/rủi ro tìm thấy từ code

1. `load_mobile_initial_data` trả toàn bộ `users`, predictions, submissions, point history, feedback, reward redemptions, proof images và QR logs cho mọi role được phép. Đây là rủi ro lộ dữ liệu và contract chưa phân vai.
2. `finalize_reward_redemption_batch` hoàn điểm khi reject/cancel sau scan nhưng không tăng lại `rewards.stock`.
3. `scan_reward_redemption_batch` trả `scanned`, trong khi nghiệp vụ đã chốt là quét QR đồng nghĩa đã giao quà và phải trả `fulfilled`.
4. `confirm_recycling_submission` không kiểm tra tình nguyện viên xác nhận có phải người đã scan/được gán hay không; một tình nguyện viên active khác có thể tác động lên giao dịch.
5. `require_role_user` chỉ kiểm tra role, không chặn user đã bị `locked/rejected/pending` nếu họ còn bearer token hợp lệ.
6. Generic admin resource cho phép ghi trực tiếp `users.points`, `point-history` và `recycling-submissions.status`, có thể bypass transaction/audit/state machine.
7. Mission progress và thưởng điểm được tăng từ endpoint do mobile chủ động gọi; sinh viên có thể gọi endpoint trực tiếp không gắn với event backend đã xác minh.
8. Hồ sơ hiện chỉ có `group`; chưa có `studentCode`, `facultyCode`, `phoneNumber` hoặc cờ hoàn thiện hồ sơ; register chưa kiểm tra email trường/mã sinh viên/khoa.
9. Reward stock chỉ được kiểm tra khi tạo batch, không được kiểm tra bằng lỗi nghiệp vụ rõ ràng ngay trước khi trừ lúc scan; cạnh tranh tồn kho có thể rơi xuống lỗi constraint PostgreSQL khó hiểu.

Các mục 1–9 là phát hiện tĩnh cần được khóa bằng test đỏ trên PostgreSQL/API thật trước khi sửa. Riêng 6 lỗi Web Admin đã được tái hiện bằng test suite hiện tại.

## Kết quả kiểm chứng P0 ngày 2026-09-05

- `ECL-AUTH-001` đã tái hiện và sửa: mọi protected request đều đọc trạng thái account hiện tại; token phát hành trước khi khóa trả `403` và không ghi dữ liệu.
- `ECL-DATA-001` đã tái hiện và sửa: student/volunteer chỉ nhận private collection thuộc quyền; leaderboard chỉ trả profile public tối thiểu của student active.
- `ECL-POINT-001` và `ECL-SUB-002` đã tái hiện và sửa: generic admin resource không thể ghi trực tiếp point history/submission state hoặc tạo user kèm balance/status đặc quyền.
- `ECL-SUB-001` đã tái hiện và sửa: chỉ volunteer đã scan mới được upload proof/confirm/reject/review; admin vẫn có override theo role.
- `ECL-MISSION-001` đã tái hiện và sửa: endpoint advance từ client trả `405`; submission-confirmed/feedback-created gọi PostgreSQL event idempotent trong cùng transaction. Hai final event đồng thời chỉ thưởng một lần.
- `ECL-REWARD-001/002/003` đã tái hiện và sửa trong `a8f8baf0`: scan khóa batch/user/reward rồi chuyển thẳng `fulfilled`; stock contention trả business error ổn định; admin cancellation hoàn điểm và stock một lần.
- Trước sửa, quantity không hợp lệ bị ép thành `1`, expired status bị rollback cùng exception, scan chỉ ghi `scanned`, và stock race rơi ra tên check constraint PostgreSQL. Các hành vi này hiện có regression test thật.

## Nguồn sự thật cần đối chiếu

- PostgreSQL: `backend/local_db/schema.sql`
- FastAPI: `backend/app.py`
- Mobile contracts/state: `ecoloop-campus-mobile/ecoloop-campus-mobile/src`
- Web Admin contracts/state: `frontend/eco-loop-campus-admin/src/admin`

## Kết quả hoàn tất Task 3, 8 và 9

- Hồ sơ sinh viên/tình nguyện viên đã chuẩn hóa theo mã sinh viên, một trong 11 khoa HYUTE và số điện thoại; account cũ phải hoàn thiện profile trước khi dùng business API.
- Contract snapshot dùng chung đã phát hiện và sửa việc Mobile làm rơi reward items, Web Admin hạ `fulfilled` thành `pending`, cùng đường ghi submission CRUD bỏ qua state machine.
- FastAPI trả error envelope ổn định `{detail, code}`; Mobile/Web Admin giữ lỗi HTTP, malformed JSON, timeout và offline thay vì báo local success.
- E2E Scenario A/B/C trên PostgreSQL thật chứng minh submission chỉ cộng một lần, reward debit/refund/stock nguyên tử và actor pending/locked/non-owner không tạo mutation.
- Full gate hai lượt liên tiếp đều exit `0`; không còn P0/P1 mở trong phạm vi 12 defect đã kiểm kê.

## Khảo sát UAT APK hai thiết bị

- Mobile mặc định dùng `10.0.2.2:8000`, chỉ phù hợp Android emulator; thiết bị ở mạng khác cần API public.
- `assembleDebug` là debuggable variant nên React Native bỏ bước bundle JS và đòi Metro; không phù hợp artifact gửi cho hai điện thoại từ xa.
- Android hiện có debug keystore và release đang ký bằng debug key. Biến thể `uat` kế thừa release, không minify và thêm application id suffix sẽ cho APK standalone nhưng vẫn tách khỏi app production.
- Repo đã có Cloudflare quick tunnel và ghi URL vào `.runtime/api_public_url.txt`; URL thay đổi khi tunnel restart.
- `setup_public_release.bat` đang gộp production/public release. UAT cần wrapper riêng với database hậu tố `_uat`, test accounts và artifact/checksum riêng.
- Seed demo mặc định dùng mật khẩu `123456`; public UAT phải override bằng mật khẩu sinh ngẫu nhiên và chỉ lưu trong `.runtime/uat_accounts.txt` đã gitignore.
- `init_local_postgres.ps1` đã nhận `DatabaseName` nhưng luôn ghi đè `.runtime/DATABASE_URL.txt`; cần tham số filename được kiểm tra để UAT dùng `UAT_DATABASE_URL.txt` mà không đụng runtime database mặc định.
- JDK Temurin 17 hợp lệ nhưng Java không khởi động được trực tiếp từ đường dẫn workspace chứa ký tự tiếng Việt; cùng binary chạy qua ổ `subst` ASCII hoạt động bình thường. UAT bootstrap và Gradle vì vậy đều dùng đường dẫn ASCII tạm.
- UAT runtime được tách vào `ecoloop_campus_uat`, dùng `UAT_DATABASE_URL.txt` và mật khẩu seed sinh ngẫu nhiên trong `.runtime/uat_accounts.txt`.
- APK UAT dùng package `com.ecoloopcampus.mobile.uat`, version `1.0.0-uat`, chứa JS bundle và URL Cloudflare thay vì phụ thuộc Metro.
- Cloudflare Quick Tunnel không có cam kết uptime và URL thay đổi sau khi restart; APK phải build/cài lại nếu tunnel được tạo lại.
- Không thể quản lý UAT an toàn bằng PID trần hoặc PID của wrapper PowerShell: phải lưu PID, executable và start time của chính Python listener/cloudflared rồi xác thực cả ba trước khi stop.
- PowerShell 7 tự chuyển ISO date trong JSON thành `DateTime`, còn Windows PowerShell giữ string; process identity phải xử lý cả hai kiểu để không diễn giải sai ngày/tháng theo locale.
- Health UAT phải xác nhận đồng thời `configured=true`, `status=ok` và database đúng `ecoloop_campus_uat`; chỉ nhận HTTP 200 có thể vô tình trỏ APK vào backend/database khác.
- Normal restart phải giữ nguyên điểm và tồn kho phục vụ test xuyên thiết bị; chỉ `-ResetData` mới seed lại. Reward badge UAT có stock khởi tạo 30 để kiểm chứng debit/refund thật.


## Giai đoạn 1 ngày 08/12/2026

- Thiết kế năm phần đã được duyệt. Nguồn mức điểm được thống nhất theo waste_types, lưu snapshot vào giao dịch. Legacy API point_rules được đồng bộ qua trigger.
- Phiên và mã khôi phục lưu PostgreSQL, thu hồi qua trigger khi đổi mật khẩu/trạng thái account.
- Audit trigger lọc password_hash và ghi cùng transaction. Actor được truyền qua ContextVar của request và SET LOCAL trên connection.
- PostgreSQL Windows gặp lỗi Unicode đường dẫn workspace và thiếu các thư mục rỗng trong cluster tạm. Đã dùng cluster ASCII trong thư mục Temp, bind localhost cổng 55432, database ecoloop_integrity_test.
- Các gói web/mobile được cài thành công. Python runtime trên máy là 3.13 với TensorFlow 2.21, khác runtime 3.10/2.13 được repo mô tả.


### Kết quả bàn giao giai đoạn 1

- Backend full gate trên Python 3.10.11/TensorFlow 2.13: 217 passed. Nhóm auth/integrity sau rà soát tương thích danh mục cũ: 35 passed, gồm một test mới bổ sung.
- Web Admin: 296 passed, 16 legacy skipped; production build pass. Mobile: 249 passed; TypeScript pass, nhóm contract/backend store 17 passed sau chỉnh lưu token.
- Model load pass trên runtime chuẩn, không cần thay đổi code AI. Môi trường riêng nằm tại .runtime/backend-venv.
- Migration được kiểm thử trên PostgreSQL 16 tại database riêng ecoloop_integrity_test. Có script backend/local_db/upgrade_transaction_integrity.py cho máy chủ hiện có.
- Luồng gửi email được kiểm thử qua SMTP giả lập. Cần SMTP_HOST/SMTP_FROM và thông tin máy chủ mail để xác minh gửi thật.
- Snapshot của giao dịch cũ đang mở lấy cấu hình khi nâng cấp. Giao dịch đã xác nhận chưa lưu đơn giá giữ trường trống. Ngưỡng số lượng/tần suất mặc định tắt, kiểm tra ảnh trùng bật.


## Thiết kế giai đoạn 2

- Bảng bin_collections cũ chỉ lưu mốc thời gian. Luồng mới lưu membership của từng submission và dòng vật liệu theo đơn vị. Legacy cutoff vẫn xác định phần đã thu trước nâng cấp.
- Lô đã hủy giữ nguyên các dòng lịch sử, chỉ giải phóng allocation để tái lập lô khác. Lô received giữ nguồn vĩnh viễn để không tính vật liệu hai lần.
- Liên kết đối tác là capability bảy ngày, token hash lưu DB và không xuất hiện trong audit. API nhận token qua header, giao diện giữ token trong hash route.
- Yêu cầu trước đó của người dùng cho phép tự triển khai chi tiết thông thường, không hỏi duyệt lại từng bước.


### Kết quả bàn giao giai đoạn 2

- Đã triển khai ca phân công/check-in/check-out, điều phối thu gom/bảo trì, snapshot vật liệu, đối tác, lô bàn giao và xác nhận qua liên kết riêng.
- Full backend gate 228 passed. Gate cuối operations + authorization + submission 41 passed, gồm race xác nhận/thu gom, race phân bổ nguồn vào lô và race hai xác nhận đối tác.
- Web 300 passed, 16 legacy skipped; production build pass. Mobile 251 passed; TypeScript pass.
- Script migration chạy thành công và chạy lặp trên PostgreSQL 16 test. Cluster tạm đã được dừng.
- Khi nâng cấp, volunteer cần ca được phân công và check-in tại đúng trạm. Nguồn lô bàn giao là các lần thu gom có snapshot chi tiết mới. Lịch sử cũ vẫn dùng cutoff để tránh gom lại vật liệu đã lấy.
- Token đối tác có hạn bảy ngày, được lưu dạng hash, truyền qua header và chỉ xác nhận một lần. Admin tự chuyển liên kết cho đối tác, các kiểm thử dùng PostgreSQL riêng và UI tự động.

### Phát hiện và xác minh giai đoạn 3–4 — 09/12/2026

- Dùng khóa yêu cầu bền vững và fingerprint trong cùng transaction để bản nháp không tạo lặp giao dịch khi mất phản hồi sau commit. Kiểm tra clientOwnerId ở cả upload và tạo giao dịch bảo vệ việc đổi tài khoản khi hàng đợi đang gửi.
- Lịch sử kho cần baseline lúc nâng cấp, không tái tạo các lần nhập/xuất không có chứng từ. Đổi/hoàn quà ghi bút toán qua trigger trong cùng transaction.
- Số dư tài trợ phải khóa theo chiến dịch ở cả ghi chi và hủy chứng từ. Cam kết không phải tiền có thể chi. Hai khoản chi đồng thời không thể vượt tiền thực nhận.
- Số đo IoT đến chậm không được ghi đè trạm sau thu gom hoặc số đo mới hơn. Telemetry không thay số liệu thực nhận, không cộng điểm.
- CO2 không có hệ số mặc định. Báo cáo và CSV giữ nguồn, phương pháp, ngày hiệu lực và mã hệ số, tách số lượng theo đơn vị.
- Kiểm tra hình dạng model không chứng minh được thứ tự lớp ngữ nghĩa. Registry yêu cầu khai báo đúng classKeys và người đánh giá đối chiếu cấu hình huấn luyện, đồng thời kiểm tra checksum/tải/chạy thử trước kích hoạt.
- Full backend 251 pass, nhóm cuối 33 pass; web 306 pass và 16 legacy skip, nhóm cuối 5 pass/build pass; mobile 257 pass/typecheck pass. Đã thử phục hồi database/ảnh thật trong môi trường test và chạy migration lặp hai lần.
- PostgreSQL test đã dừng sau xác minh. Không có database sản xuất được nâng cấp, APK mới, email/push thật hoặc cảm biến thật trong lần triển khai mã nguồn này. Hướng dẫn và trạng thái có tại `docs/feature-completion-status.md`.

### Phân tích bổ sung tài khoản danh hiệu và thưởng — 09/12/2026

- Đã kiểm chứng trên DB test: QR đổi quà tạo trước khi khóa người nhận vẫn fulfilled; hủy lô fulfilled tăng tồn 2 lên 3 mà chưa có hồ sơ nhận lại riêng; đổi role không thu hồi phiên; dữ liệu cho phép không còn admin hoạt động. Hàm cập nhật trạng thái cũng chưa có chốt admin cuối cùng.
- Gọi hàm Python save_admin_resource với user hiện có xác nhận lỗi insert trùng email do allowlist users bỏ id. Các phép thử dữ liệu có rollback/dọn DB test, không thao tác môi trường thật.
- Hiện chưa có sổ danh hiệu; leaderboard dùng điểm ví nên chi đổi quà làm tụt hạng. Nên tách thành tích từ sự kiện hợp lệ với điểm có thể tiêu, không dùng danh hiệu làm quyền admin/volunteer.
- Thiết kế đề xuất tách tài khoản/quyền bổ sung, hồ sơ cấp danh hiệu và quyền nhận quà; quyền có phạm vi/thời hạn; giữ điểm/tồn; thu hồi chưa phát khác với nhận lại/kiểm tra quà đã phát; voucher tiêu thụ không tạo lại tồn.
- Nguồn nghiên cứu chính: OWASP Authorization Cheat Sheet, 1EdTech Open Badges 3.0 và W3C Bitstring Status List 1.0 Recommendation. Bản thiết kế đầy đủ ở docs/account-award-reward-lifecycle-analysis-2026-12-09.md, chưa triển khai sửa mã sản phẩm.


### Khảo sát kế hoạch sau P0–P3 — 09/12/2026

- Số dư quà hiện ở rewards.stock; reward_stock_movements và reward_reservations không có khóa địa điểm. pickup_bin_id trong lô là nơi hẹn nhận, không chứng minh tồn thật tại đó. Kho theo điểm phải chuyển cả đặt giữ, phát, nhập trả và điều chỉnh danh mục sang cùng sổ tồn địa điểm; không chỉ bổ sung bảng hiển thị.
- permission_grants hiện chỉ có contribution.verify/reward.fulfill và bin_id; mở kho cần thực thể địa điểm và mã quyền kho riêng, không biến kho thành thùng rác hoặc tự nâng role sinh viên.
- Đề nghị thưởng, hoàn trả, khiếu nại, giao dịch chờ kiểm tra và quyền có hạn đã có nguồn dữ liệu. Bảng công việc phải liên kết nguồn, giữ trạng thái/phê duyệt tại nghiệp vụ gốc, không tạo đường hoàn điểm/duyệt thưởng qua thao tác hoàn thành task.
- Các thay đổi P0–P3 còn trong working tree; kế hoạch mới cần checkpoint baseline riêng trước sửa sản phẩm, giữ nguyên lịch sử và các test cũ.

- Tài liệu chuẩn đối chiếu cho các đợt sau: OpenID Connect Core (https://openid.net/specs/openid-connect-core-1_0.html) định nghĩa định danh issuer/sub; RFC 9700 (https://www.rfc-editor.org/rfc/rfc9700.html) hướng dẫn an toàn OAuth/PKCE; SCIM RFC 7644 (https://www.rfc-editor.org/info/rfc7644/) là lựa chọn đồng bộ nếu phía trường hỗ trợ, không giả định trường đã có SCIM. Open Badges 3.0 (https://www.imsglobal.org/spec/ob/v3p0/) có cấu trúc achievement credential, proof và status; ví dụ cryptosuite eddsa-rdfc-2022. Các lựa chọn tích hợp trong plan là đề xuất, không phải xác nhận hệ thống trường/đối tác đã sẵn sàng.
- Worker push hiện dùng PostgreSQL outbox/FOR UPDATE SKIP LOCKED; có thể tái dùng cách vận hành cho work queue, không cần thêm hạ tầng hàng đợi cho MVP.

## P4 triển khai ngày 09/12/2026

- Baseline P0–P3 được chốt tại 18258336 trên codex/p4-inventory-workqueue. Không tìm thấy DATABASE_URL thật hoặc .runtime/DATABASE_URL.txt; số tồn vật lý thật chưa thể kiểm kê tại workspace.
- Đã chuyển giữ/phát/hoàn và đổi nơi nhận sang inventory_location_id, số dư usable/quarantine với ledger bất biến. Chuyển đổi là thao tác rõ ràng, có cửa sổ counting và hủy chứng từ đảo trước active.
- Công việc là projection từ hồ sơ nghiệp vụ; trạng thái generic không thay quyết định tài chính. Worker dùng khóa transaction, outbox và dedup thông báo; GET cũng đồng bộ khi worker tắt.
- Sửa đường dẫn giao dịch bất thường từ AI predictions sang Ecopoints/submissions đúng nguồn. Liên kết khiếu nại mở và focus đúng hồ sơ.
- Benchmark nguồn thực giả lập 10.000 hàng: warm P95 869,03 ms, cold 2.221,33 ms; PostgreSQL 16.15 cục bộ tắt fsync. Chưa xác minh mạng/tải production.
