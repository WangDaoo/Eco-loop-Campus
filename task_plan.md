# Kế hoạch lập chiến lược kiểm thử EcoLoop Campus

## Triển khai P4 kho và công việc ngày 09/12/2026

- [complete] Chốt baseline P0–P3 ở commit 18258336 trên nhánh codex/p4-inventory-workqueue.
- [complete] P4-01/02: địa điểm, quyền kho, số đầu kỳ và transaction giữ/phát/hoàn theo kho; đổi nơi nhận xoay QR nguyên tử.
- [complete] P4-03/04: điều chuyển, nhận từng phần, kiểm kê độc lập và xử lý chênh lệch.
- [complete] P4-07/10: bảng công việc, phân công, hạn, worker phục hồi/chống trùng và kết nối nghiệp vụ nguồn.
- [complete] Web/mobile, migration thử và gói diễn tập pilot. Backend toàn bộ mốc đầu 282 pass; gate lifecycle 27 pass; P4 cuối 14 pass; diễn tập độc lập 15 pass. Web 312 pass/16 legacy skip; mobile 260 pass, typecheck pass. Benchmark giả lập 10.000 hồ sơ P95 869,03 ms sau khởi tạo, chưa đại diện máy chủ thật.
- [pending_external] Kiểm kê tồn thật, chuyển môi trường triển khai, phát hành/cài mobile và pilot vật lý 5 ngày hoạt động, tối đa 30 người. Không có DATABASE_URL thật trong cấu hình workspace; không suy ra tồn vật lý từ fixture thử.

## Lập kế hoạch giai đoạn sau P0–P3 ngày 09/12/2026

- [complete] Đối chiếu mã hiện tại và thiết kế kho theo điểm, điều chuyển, kiểm kê, bảng công việc.
- [complete] Viết kế hoạch triển khai chi tiết mục 1–2 và chạy thử tại một điểm thu gom/một điểm phát quà.
- [complete] Lập lộ trình mục 3–6 với phụ thuộc bên trường, đối tác và chứng nhận.
- [complete] Rà soát tiêu chí nghiệm thu, chuyển đổi dữ liệu, kiểm thử và bàn giao kế hoạch tại docs/next-phase-warehouse-workqueue-plan-2026-12-09.md; chưa triển khai mã sản phẩm trong nhiệm vụ lập plan.

## Triển khai tài khoản danh hiệu và thưởng ngày 09/12/2026

- [complete] P0 cập nhật tài khoản theo id, bảo vệ admin cuối cùng, thu hồi phiên khi đổi quyền, kiểm tra người nhận khi phát quà.
- [complete] P1 quyền bổ sung có phạm vi/thời hạn, sổ cấp thưởng, giữ điểm/tồn và hoàn trả từng phần.
- [complete] P2 danh hiệu có phiên bản/bằng chứng, điểm thành tích, kỳ xét.
- [complete] P3 quyền lợi liên kết, cấp hàng loạt có chống trùng và đối soát/thu hồi liên thông.
- [complete] Giao diện web/mobile, migration tương thích và hồi quy toàn hệ thống. Backend toàn bộ 270 pass; gate cuối 28 pass và 2 ca hoàn trả pass. Web 309 pass/16 legacy skip, build pass. Mobile 259 pass và typecheck pass.

## Phân tích tài khoản, danh hiệu và phần thưởng ngày 09/12/2026

- [complete] Đối chiếu code hiện tại, nghiên cứu OWASP/Open Badges/W3C và kiểm chứng năm trường hợp tài khoản/đổi quà trong database test riêng.
- [complete] Đề xuất luồng cấp phát, tạm đình chỉ, thu hồi, hoàn trả, phân quyền và ưu tiên P0–P3 trong docs/account-award-reward-lifecycle-analysis-2026-12-09.md. Chỉ nghiên cứu và thiết kế, chưa sửa mã sản phẩm.

## Triển khai giai đoạn 3 ngày 08/12/2026

- [complete] Danh mục loại rác/nhiệm vụ và thông báo bền vững.
- [complete] Khiếu nại, phản hồi hai chiều và sổ kho quà.
- [complete] Cache và hàng đợi gửi sau trên mobile, chống trùng ở backend.
- [complete] Sao lưu, kiểm tra và phục hồi database cùng uploads.
- [complete] Full backend 241 pass, nhóm bổ sung cuối 34 pass, web 303 pass với 16 legacy skip và build pass, mobile 257 pass và typecheck pass. Push thật và APK mới cần cấu hình/phát hành ở môi trường chạy.

## Triển khai giai đoạn 4 ngày 08/12/2026

- [complete] Chiến dịch, nhà tài trợ và sổ đối soát tài trợ.
- [complete] Nhóm cộng đồng, thành viên và kiểm duyệt nội dung.
- [complete] Báo cáo tác động và CSV, hệ số có nguồn và phiên bản.
- [complete] IoT chống phát lại, thu hồi/xoay khóa và số đo độ đầy, bảo vệ số đo trước lần thu gom.
- [complete] Quản lý artifact, kiểm tra checksum/hình dạng/chạy thử và kích hoạt/rollback model AI, provenance suy luận.
- [complete] Giao diện web/mobile hoàn tất. Full backend 251 pass; nhóm cuối 33 pass. Web 306 pass với 16 legacy skip, nhóm cuối 5 pass và build pass. Mobile 257 pass và typecheck pass. Migration chạy lặp hai lần trên PostgreSQL test.

## Triển khai giai đoạn 2 ngày 08/12/2026

- [complete] Ca trực, phiếu công việc, snapshot thu gom và quyền xác nhận theo trạm.
- [complete] Đối tác, lô bàn giao và xác nhận thực nhận qua liên kết có thời hạn.
- [complete] Web quản trị và mobile tình nguyện viên.
- [complete] Full backend 228 pass, nhóm hồi quy cuối 41 pass (bao gồm các ca đồng thời bổ sung), web 300 pass với 16 legacy skip và build pass, mobile 251 pass và typecheck pass.

## Triển khai giai đoạn 1 ngày 08/12/2026

- [complete] Thiết kế đã duyệt, kiểm tra runtime và chuẩn bị migration tương thích dữ liệu cũ.
- [complete] Thống nhất đơn giá và snapshot giao dịch.
- [complete] Phiên đăng nhập và khôi phục mật khẩu SMTP.
- [complete] Kiểm tra bất thường và nhật ký quản trị cùng transaction.
- [complete] Giao diện web/mobile và regression. Backend toàn bộ 217 test pass, nhóm cuối 35 test pass. Web 296 pass và 16 legacy skip, build pass. Mobile 249 pass, typecheck pass.
- Các giai đoạn 2–4 thuộc lộ trình tiếp theo, chưa triển khai trong thay đổi giai đoạn 1.

## Mục tiêu

Tạo một kế hoạch kiểm thử tự động bám sát code hiện tại, tập trung xác minh tính đúng đắn và đồng bộ của PostgreSQL, FastAPI, Web Admin và ứng dụng mobile cho ba luồng: hồ sơ sinh viên chỉ có khoa, đóng góp rác và đổi điểm/đổi thưởng.

## Phạm vi đã chốt

- Hồ sơ học vụ chỉ yêu cầu `faculty`; không có ngành hoặc chuyên ngành.
- Khoa được chọn từ danh mục HYUTE bằng dropdown, không nhập tự do.
- Trọng tâm là logic backend/API/transaction và hợp đồng đồng bộ giữa Web Admin–Mobile.
- Kết quả kiểm thử phải tạo báo cáo lỗi có bằng chứng tái hiện, nguyên nhân theo ranh giới hệ thống và mức độ ưu tiên.

## Các giai đoạn

- [complete] 1. Kiểm kê code, schema, API và test hiện có
- [complete] 2. Chạy baseline test và ghi nhận sai lệch thực tế
- [complete] 3. Xây dựng ma trận contract, transaction và phân quyền
- [complete] 4. Viết kế hoạch kiểm thử tự động chi tiết
- [complete] 5. Tự rà soát độ bao phủ và bàn giao

## Thực thi implementation plan

- [complete] Task 1. Khóa baseline và sửa drift của test Web Admin
- [complete] Task 2. Tạo PostgreSQL integration harness an toàn
- [complete] Task 3. Hồ sơ sinh viên chỉ có khoa
- [complete] Task 4. Authentication, authorization và privacy payload
- [complete] Task 5. Transaction đóng góp rác và ownership tình nguyện viên
- [complete] Task 6. Nhiệm vụ chống tự cộng điểm
- [complete] Task 7. Đổi điểm/đổi thưởng và cạnh tranh transaction
- [complete] Task 8. Contract sync Web Admin–Mobile
- [complete] Task 9. E2E hai vai trò và báo cáo lỗi

## Thứ tự thực thi đã được chủ dự án ưu tiên

- [complete] P0-A. Task 4 — token tài khoản bị khóa và privacy của `initial-data`
- [complete] P0-B. Task 5 — chặn admin bypass transaction điểm/trạng thái và ownership tình nguyện viên
- [complete] P0-C. Task 6 — mission chỉ tăng từ domain event
- [complete] P0-D. Task 7 — hoàn tồn kho và transaction đổi thưởng
- [complete] Luồng thật. Task 5 + Task 7 — đóng góp rác và đổi thưởng xuyên API/client
- [complete] Hồ sơ cuối. Task 3 — mã sinh viên, khoa HYUTE, số điện thoại và E2E đồng bộ

## Quy tắc

- Sửa logic sản phẩm theo chu trình test đỏ → sửa tối thiểu → regression test; mỗi nhóm lỗi có checkpoint riêng.
- Mỗi lỗi phải có mã, mức độ, bước tái hiện, expected/actual, lớp gây lỗi và test hồi quy đề xuất.
- Ưu tiên test PostgreSQL/FastAPI thật; mock chỉ dùng cho UI và lỗi mạng có kiểm soát.

## UAT APK hai thiết bị — 2026-09-05

- [complete] UAT-1. Khóa contract build `uat` standalone, ký debug key và không phụ thuộc Metro.
- [complete] UAT-2. Tạo PostgreSQL UAT riêng, seed tài khoản theo vai trò và guard hậu tố `_uat`.
- [complete] UAT-3. Khởi chạy backend UAT cùng public tunnel, nhúng URL API vào APK.
- [complete] UAT-4. Build, checksum và kiểm tra APK cài đặt được.
- [complete] UAT-5. Viết hướng dẫn test chi tiết cho hai điện thoại và Web Admin.
- [complete] UAT-6. Chạy regression/build verification và bàn giao artifact.

### Quyết định UAT

- Hai điện thoại không cần cùng Wi-Fi với máy phát triển.
- APK UAT phải chứa JavaScript bundle và chạy không cần Metro.
- Dùng Cloudflare quick tunnel hiện có cho lần test đầu; tunnel phải còn chạy trong suốt buổi test.
- Không dùng database test tự động hoặc database sản xuất; database UAT phải có hậu tố `_uat`.
