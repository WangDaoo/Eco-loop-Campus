# Phân tích quản lý tài khoản danh hiệu và phần thưởng

Ngày phân tích 09/12/2026. Đối chiếu mã nguồn tại commit `045135f7` và kiểm chứng trong PostgreSQL test riêng. Đây là đề xuất nghiệp vụ và các điểm cần sửa, chưa phải tính năng mới đã triển khai.

Nên hoàn thiện hệ thống theo ba vòng đời độc lập: quyền sử dụng tài khoản, danh hiệu ghi nhận thành tích và quyền nhận thưởng. Mỗi vòng đời có đối tượng cấp, người có thẩm quyền, thời hạn, bằng chứng, trạng thái và cách thu hồi riêng. Các quyền lợi liên quan được nối bằng tham chiếu để đối soát tác động khi thu hồi.

## 1 Hiện trạng và khoảng trống đã xác minh

| Nội dung | Hiện trạng | Phần cần hoàn thiện |
|---|---|---|
| Hồ sơ tài khoản | Có cập nhật hồ sơ, kiểm tra định dạng email, mã sinh viên, khoa và điện thoại | Đường lưu user chung bỏ qua `id`, có thể insert thay vì update và lỗi trùng email. Xác thực email hoặc việc đang học chưa được chứng minh chỉ bằng các trường này |
| Trạng thái tài khoản | Có active, pending, locked, rejected; khóa hoặc đổi mật khẩu thu hồi phiên | Chưa có lý do, thời hạn khóa, quy trình đóng/mở lại, bảo vệ quản trị viên cuối cùng và kiểm kê giao dịch đang chờ |
| Vai trò | Một trường `users.role`; API đọc vai trò hiện tại từ database | Thiếu quyền bổ sung theo phạm vi/thời hạn. Đổi role chưa thu hồi phiên cũ; sinh viên chuyển thành volunteer không còn thuộc các API chỉ dành cho student |
| Danh hiệu | Có xếp hạng, nhiệm vụ và tên hiển thị | Chưa có danh mục danh hiệu, phiên bản tiêu chí, hồ sơ cấp, bằng chứng, đình chỉ, thu hồi hoặc tra cứu hiệu lực |
| Xếp hạng | Mobile sắp theo `users.points`, là số điểm ví hiện còn | Đổi quà làm giảm điểm ví và thứ hạng. Không phù hợp để mặc nhiên dùng làm thành tích học kỳ |
| Đổi quà | Có QR, snapshot giá, kiểm tra số dư/tồn lúc phát, chống xử lý lặp và sổ kho | Tạo QR chưa giữ điểm/tồn. Chưa có quyền nhận thưởng độc lập, nguồn cấp, hạn mức cá nhân và bước thu hồi quyền đó |
| Người nhận bị khóa | Hàm phát quà kiểm tra người xuất đang hoạt động | QR cũ của người nhận bị khóa vẫn phát được trong thử nghiệm vì thiếu kiểm tra lại người nhận ở bước phát |
| Quà đã phát | Admin hủy lô sẽ hoàn điểm và tăng lại tồn | Chưa có hồ sơ nhận lại quà, tình trạng quà, hoàn một phần hoặc xác nhận voucher còn chưa dùng |

Bằng chứng mã nguồn:

- `backend/app.py:1005` khai báo resource users; `backend/app.py:1255` là hàm lưu chung. Allowlist không có `id`, trong khi câu lệnh dùng insert và xử lý xung đột theo id.
- `backend/app.py:724` cập nhật trạng thái tài khoản, chưa có kiểm tra số admin còn hoạt động.
- `backend/local_db/schema.sql:1274` thu hồi phiên khi đổi password/status, chưa gồm role. API vẫn đọc role từ database nên quyền bị hạ không chỉ phụ thuộc JWT cũ; vấn đề là phiên cũ tiếp tục được sử dụng với quyền mới.
- `backend/local_db/schema.sql:551`, `:620`, `:673` lần lượt tạo yêu cầu, phát và hủy lô đổi quà.
- `ecoloop-campus-mobile/ecoloop-campus-mobile/src/services/leaderboard.ts:19` lọc student đang hoạt động và sắp theo điểm ví.

Kiểm chứng đã thực hiện bằng hàm nghiệp vụ SQL và thao tác dữ liệu có rollback trong database `_test`. Riêng sửa hồ sơ đã gọi hàm Python backend thật. Chưa chạy UAT các tình huống này qua giao diện:

- Khóa người nhận sau khi tạo QR, sau đó quét bằng admin đang hoạt động: lô vẫn chuyển sang `fulfilled`.
- Hủy lô đã phát khi chưa có một quy trình nhận lại quà riêng: tồn tăng từ 2 lên 3.
- Đổi role: phiên thử nghiệm vẫn có `revoked_at = null`.
- Tầng dữ liệu cho phép trạng thái admin đang hoạt động về 0; hàm cập nhật trạng thái hiện không có chốt bảo vệ tương ứng.
- Lưu hồ sơ hiện có qua hàm chung: gặp `UniqueViolation` do insert với email đã tồn tại.

Việc tạo QR chưa giữ chỗ là chính sách hiện tại, đã có test xác nhận; nó không đồng nghĩa hệ thống đang trừ âm kho. Cần quyết định rõ QR chỉ là yêu cầu hay là cam kết đã giữ quyền nhận. Tương tự, tạm ngừng danh mục quà không nên mặc nhiên bị hiểu là thu hồi toàn bộ quyền đã cấp trước đó.

## 2 Những khái niệm cần tách rõ

| Đối tượng | Ý nghĩa | Ví dụ |
|---|---|---|
| Tài khoản | Danh tính và khả năng đăng nhập | Sinh viên đang hoạt động, tài khoản đang khóa để xác minh |
| Quyền nghiệp vụ | Được làm gì, ở đâu và đến khi nào | Xác nhận đóng góp tại trạm A trong học kỳ, xuất quà tại kho B |
| Danh hiệu | Ghi nhận đã đạt tiêu chí nào | Tình nguyện viên tiêu biểu học kỳ, người đóng góp bền bỉ |
| Quyền nhận thưởng | Một quyền lợi cụ thể đã cấp cho một người | Được nhận một bình nước trong đợt khen thưởng |
| Giao dịch phát thưởng | Việc bàn giao hoặc sử dụng quyền lợi | Nhân viên kho đã giao bình nước, voucher đã được dùng |

Ví dụ sinh viên tham gia tình nguyện vẫn giữ hồ sơ và các chức năng sinh viên. Quyền trực trạm là quyền bổ sung có thời hạn. Danh hiệu tình nguyện viên tiêu biểu ghi nhận kết quả đã đạt, không tự tạo quyền duyệt điểm hay quyền xuất kho.

## 3 Quản lý tài khoản và quyền nghiệp vụ

### Xác minh và vòng đời

- Hồ sơ cần có trạng thái xác minh riêng, người xác minh và căn cứ phù hợp với trường. Email đúng định dạng hoặc trùng miền không tự chứng minh đang là sinh viên.
- Minh chứng định danh chỉ lưu và tải qua quyền phù hợp; không đưa thẻ sinh viên hoặc tài liệu nhạy cảm vào thư mục ảnh công khai.
- Tách trạng thái đăng nhập khỏi đơn xin quyền tình nguyện. Chờ duyệt quyền bổ sung không nhất thiết phải khóa toàn bộ chức năng sinh viên đã được xác minh.
- Khóa tài khoản phải có mã lý do, nội dung xử lý, người thực hiện, thời điểm bắt đầu và thời điểm xét lại hoặc kết thúc.
- Đóng tài khoản khi thôi sử dụng giữ mã định danh và lịch sử giao dịch. Không xóa dây chuyền sổ điểm, kho, danh hiệu hoặc biên bản phát quà.
- Đổi email, cấp quyền cao và khôi phục tài khoản cần xác minh lại danh tính. Quyền quản trị nên có MFA và bước xác thực lại khi thao tác nhạy cảm.
- Người bị khóa vẫn có kênh hỗ trợ/khiếu nại được xác minh danh tính, không dùng token bị khóa để mở lại toàn bộ API.

### Cấp và thu hồi quyền

Luồng đề xuất: đề nghị → xét duyệt → có hiệu lực → hết hạn hoặc thu hồi. Quyền cần tên quyền, phạm vi trạm/kho/chiến dịch, thời gian hiệu lực, người đề nghị, người duyệt và lý do.

Nên bắt đầu bằng các nhóm quyền thực tế, tránh tạo quá nhiều vai trò:

| Nhóm quyền | Được làm | Chốt kiểm soát |
|---|---|---|
| Quản lý tài khoản | Xác minh hồ sơ, khóa/mở tài khoản trong phạm vi được giao | Không tự cấp quyền quản trị hoặc vô hiệu hóa admin cuối cùng |
| Xác nhận đóng góp | Quét, xác minh tại trạm được giao | Vẫn cần ca trực hợp lệ; không xác nhận giao dịch của chính mình |
| Quản lý danh hiệu | Soạn tiêu chí, lập danh sách và xử lý hồ sơ cấp/thu hồi | Quyết định nhạy cảm cần người duyệt khác người đề nghị |
| Quản lý chương trình thưởng | Quản lý điều kiện, nguồn quà, hạn mức và đề nghị cấp | Không mặc nhiên có quyền xác nhận đã bàn giao |
| Thủ kho/phát thưởng | Phát quà và tiếp nhận hoàn trả tại kho được giao | Không tự duyệt cấp thưởng hoặc xác nhận đã nhận quà cho bản thân |
| Quản trị hệ thống | Quản lý cấu hình và cấp các quyền được ủy quyền | Không được vượt quy tắc số dư, tạo trùng quyền lợi hoặc bỏ qua lịch sử |

Cấp/đổi/thu hồi quyền nhạy cảm phải làm mất hiệu lực phiên cũ và yêu cầu đăng nhập lại. Quyền hiệu lực được kiểm tra ở từng yêu cầu API, gồm trạng thái tài khoản, phạm vi, thời hạn và ràng buộc đối tượng. Đây là cách áp dụng nguyên tắc quyền tối thiểu và kiểm tra quyền trên từng request của [OWASP Authorization Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

Phải chặn việc tự khóa, hạ quyền hoặc thu hồi admin cuối cùng, kể cả hai admin cùng thao tác đồng thời. Nếu người bị thu hồi quyền còn ca, QR đã nhận hoặc phiếu xuất kho đang chờ thì lập bàn giao/phân công lại, không tự coi công việc đó đã hoàn tất.

## 4 Danh hiệu có tiêu chí và bằng chứng

Danh mục danh hiệu gồm tên, mô tả, ảnh, loại, phạm vi, tiêu chí, thời gian xét, đơn vị phát hành, phiên bản và quyền lợi đi kèm nếu có. Tiêu chí đã dùng cấp danh hiệu phải giữ phiên bản cũ. Tạm ngừng danh mục chỉ dừng cấp mới, không xóa các lần đã cấp.

Tách ba loại:

- Thành tích tích lũy: công nhận một mốc đã đạt, có thể không hết hạn.
- Danh hiệu theo kỳ: ghi rõ học kỳ/năm/chiến dịch, chốt kết quả theo kỳ.
- Chứng nhận tư cách đang hiệu lực: có thời hạn và phụ thuộc tư cách hiện tại; không dùng lẫn với thành tích đã đạt trong quá khứ.

Một số mẫu để trường lựa chọn, chưa phải ngưỡng đã được chốt:

| Danh hiệu | Căn cứ nên dùng | Cơ chế cấp |
|---|---|---|
| Người đóng góp bền bỉ | Lượt được xác nhận trên nhiều ngày khác nhau | Tự xét theo tiêu chí công bố, chống lặp cùng kỳ |
| Tiên phong thu gom giấy | Khối lượng giấy được xác minh theo cùng đơn vị | Tự xét mốc, không quy số món thành kg tùy ý |
| Tình nguyện viên tiêu biểu | Ca/công việc đã hoàn tất, bằng chứng chất lượng | Đề cử và duyệt theo kỳ, không chỉ đếm check-in |
| Sinh viên xanh học kỳ | Điểm thành tích hợp lệ trong kỳ, có thời gian đối soát | Chốt kết quả, giải quyết hòa hạng theo quy tắc công bố |
| Đại sứ chiến dịch | Kết quả và quyết định của đơn vị tổ chức | Cấp theo danh sách được duyệt và biên bản |

Điểm thành tích cần tách khỏi điểm tiêu dùng. Chi đổi quà không làm mất thành tích đã đạt. Hoàn điểm đổi quà cũng không tạo thành tích mới. Các khoản cộng thủ công không mặc nhiên được dùng để xét danh hiệu. Có thể tính thành tích từ sổ sự kiện đóng góp/nhiệm vụ hợp lệ, không bắt buộc xây thêm một ví điểm có thể tiêu.

Nếu dùng xếp hạng theo kỳ, công bố trước mốc tính thời gian, khoảng chờ xác minh, cách xử lý hòa hạng và ngày chốt. Không lấy thứ tự tên làm tiêu chí phân giải danh hiệu khi bằng điểm. Kết quả đã chốt lưu snapshot và các giao dịch căn cứ.

### Hồ sơ cấp và trạng thái

Mỗi lần cấp lưu người nhận, phiên bản tiêu chí, kỳ xét, bằng chứng, người/luồng đề nghị, người duyệt, thời điểm cấp, thời hạn và mã tra cứu. Bằng chứng phải tham chiếu giao dịch/ca/nhiệm vụ đã xác minh, không chỉ lưu một con số tổng.

Luồng chính: đề cử hoặc tự phát hiện đủ điều kiện → kiểm tra → phê duyệt → đã cấp. Sau cấp có thể còn hiệu lực, tạm đình chỉ, hết hạn hoặc đã thu hồi.

- Tạm đình chỉ dùng khi đang kiểm tra và có thể khôi phục sau kết luận.
- Thu hồi dùng khi kết luận cấp sai, căn cứ không hợp lệ hoặc vi phạm đúng chính sách đã công bố. Cần lý do, bằng chứng và thẩm quyền tương ứng.
- Thu hồi sai thì cấp lại hồ sơ mới tham chiếu hồ sơ cũ, giữ lịch sử quyết định. Không xóa vết thu hồi hoặc âm thầm làm mã cũ có hiệu lực lại.
- Khóa tài khoản, đổi khoa hoặc hết nhiệm kỳ tình nguyện không tự xóa một danh hiệu thành tích được cấp đúng.
- Bộ tự xét phải nhận biết hồ sơ đã thu hồi; không cấp lại ngay ở lần chạy sau chỉ vì tổng điểm vẫn vượt ngưỡng.

[Open Badges 3.0](https://standards.1edtech.org/open-badges/specifications/standards/v3p0) là tham chiếu cho quan hệ người nhận, thành tích, tiêu chí, đơn vị cấp và kiểm tra hiệu lực. [W3C Bitstring Status List 1.0](https://www.w3.org/TR/2025/REC-vc-bitstring-status-list-20250515/) phân biệt đình chỉ có thể đảo ngược với thu hồi không đảo ngược. Đây là hướng tham chiếu thiết kế; chưa có triển khai ký chứng nhận hoặc chứng nhận tương thích chuẩn trong EcoLoop.

Giai đoạn đầu nên có trang tra cứu mã danh hiệu do server xác nhận trạng thái hiện tại. Công khai tối thiểu thông tin cần thiết, không công khai email, điện thoại, mã sinh viên đầy đủ hoặc lý do kỷ luật. Người dùng chọn danh hiệu còn hiệu lực muốn hiển thị, việc ẩn hiển thị không phải thu hồi.

## 5 Cấp phát và thu hồi phần thưởng

### Nguồn cấp và loại quyền lợi

Nguồn có thể là đổi điểm, đạt danh hiệu, kết quả chiến dịch hoặc quyết định khen thưởng thủ công. Mọi nguồn đều cần hồ sơ cấp cho một người cụ thể, không dùng việc tạo quà giá 0 để thay thế cơ chế cấp thưởng theo danh sách.

Chương trình phải quy định đối tượng, thời gian, số lượng tối đa/người/kỳ, số lượng toàn chương trình, nguồn quà/ngân sách, nơi nhận, hạn nhận và cách xử lý hết hạn/thu hồi. Tách quà vật lý, voucher dùng một lần, quyền sử dụng dịch vụ và thưởng điểm vì cách hoàn trả khác nhau.

Việc cấp quà tài trợ cần kiểm tra hạn mức đã phân bổ. Nghiệp vụ cấp quà không tự tạo thêm một khoản chi tiền nếu chi phí đã được ghi ở bước mua/nhập; quà được tài trợ hiện vật cũng không biến thành khoản thực nhận tiền giả.

### Đổi điểm có giữ chỗ

Luồng đề xuất: yêu cầu → duyệt/kiểm tra điều kiện → giữ điểm và quà → sẵn sàng nhận → đã bàn giao. Đợt nhỏ có thể tự duyệt ngay nếu thỏa chính sách và còn hạn mức.

- Điểm có thể tiêu = số dư đã ghi sổ trừ các khoản đang giữ hợp lệ.
- Khi giữ điểm chưa ghi thêm bút toán chi thật. Khi phát quà, chuyển khoản giữ thành khoản chi đúng một lần.
- Tồn có thể cấp = tồn sử dụng được trừ lượng đang giữ. Hàng chờ kiểm tra/không đạt được quản lý riêng, không dùng để cấp.
- Hết hạn hoặc hủy trước bàn giao thì giải phóng khoản giữ. Không cộng thêm điểm hoàn nếu chưa có khoản chi.
- Tạo yêu cầu, giữ chỗ và phát lại sau lỗi mạng cần khóa chống trùng riêng. Việc một người chỉ có một QR chờ không thay cho hạn mức theo chương trình và hồ sơ cấp.

Nếu giai đoạn đầu chưa làm giữ chỗ, giao diện phải gọi QR là yêu cầu chờ và nêu điều kiện kiểm tra lại khi nhận. Không hứa đã được bảo đảm quà chỉ vì đã tạo QR.

### Kiểm tra trước bàn giao

Kiểm tra lại tài khoản/điều kiện người nhận, quyền và ca/phạm vi của người phát, tình trạng quyền nhận thưởng, hạn nhận, QR còn hiệu lực, số dư/kho/hạn mức còn đáp ứng và đúng nơi nhận. Gắn việc xác nhận với người nhận, ví dụ xác nhận trong app hoặc đối chiếu định danh tối thiểu tại quầy. QR cầm tay không nên là căn cứ duy nhất cho quà có kiểm soát.

Phân biệt tạm ngừng nhận yêu cầu mới với lệnh thu hồi một chương trình/lô quà vì lỗi hoặc gian lận. Trạng thái danh mục không đủ thể hiện cả hai ý nghĩa.

### Quy tắc thu hồi theo thời điểm

| Tình huống | Xử lý quyền và điểm | Xử lý kho/voucher |
|---|---|---|
| Quyền đã cấp nhưng chưa phát | Đình chỉ hoặc thu hồi, vô hiệu QR, giải phóng giữ chỗ; hoàn điểm chỉ nếu đã chi thật và được duyệt | Giải phóng giữ kho; không tăng số vật lý đang có |
| Quà vật lý đã bàn giao | Mở hồ sơ yêu cầu hoàn trả, ghi số lượng và căn cứ quyết định điểm | Chỉ ghi nhận nhận lại sau khi có người tiếp nhận và bằng chứng |
| Quà nhận lại còn dùng được | Điểm xử lý theo quyết định hoàn trả, giá điểm snapshot và số lượng được chấp nhận | Qua kiểm tra rồi mới chuyển vào tồn có thể cấp |
| Quà nhận lại hỏng/thiếu | Có quyết định riêng cho hoàn toàn bộ/một phần hoặc từ chối hoàn | Đưa vào kiểm tra/hỏng/xử lý hao hụt, không tự cộng tồn dùng được |
| Voucher chưa dùng | Thu hồi mã với bên cung cấp, chờ xác nhận kết quả trước khi quyết toán | Không tự tái sử dụng mã cũ |
| Voucher đã dùng hoặc dịch vụ đã sử dụng | Ghi nhận không thể thu hồi quyền lợi đã tiêu thụ, mở đối soát nếu có vi phạm | Không tạo lại tồn/mã bằng thao tác hoàn điểm |

Hồ sơ hoàn trả cần theo dòng quà và số lượng. Tổng hoàn/thu hồi không vượt phần đã bàn giao chưa được xử lý trước đó. Hủy một dòng không mặc nhiên hủy cả lô. Số điểm dùng snapshot lúc cấp, không dùng giá danh mục mới.

Với nhà cung cấp voucher, timeout không chứng minh đã thu hồi thành công. Giữ trạng thái chờ đối soát và dùng mã tham chiếu/idempotency để hỏi lại. Không phát mã mới hoặc hoàn quyền lợi hai lần khi chưa rõ kết quả.

## 6 Tác động liên thông khi xử lý vi phạm

| Hành động | Hệ quả nên có | Phần được giữ lại |
|---|---|---|
| Khóa tài khoản để xác minh | Thu hồi phiên, chặn giao dịch mới, đóng băng quyền nhận chưa sử dụng theo chính sách; rà QR và công việc đang chờ | Lịch sử và danh hiệu thành tích hợp lệ, các nghĩa vụ đối soát |
| Thu hồi quyền tình nguyện | Chặn thao tác nghiệp vụ tương ứng, yêu cầu đăng nhập lại, bàn giao ca/công việc | Chức năng sinh viên và thành tích tình nguyện đã xác nhận đúng |
| Tạm ngừng loại danh hiệu | Dừng cấp mới | Những lần cấp hợp lệ trước đó |
| Thu hồi danh hiệu cấp sai | Vô hiệu mã tra cứu hiệu lực, xét các quyền lợi liên quan chưa dùng, lập đối soát phần đã dùng | Hồ sơ cấp/thu hồi và các đóng góp độc lập vẫn hợp lệ |
| Thu hồi quyền nhận quà chưa phát | Vô hiệu QR và giải phóng giữ điểm/kho | Chứng từ cấp và quyết định thu hồi |
| Nhận lại quà đã phát | Xử lý điểm và kho qua các bước kiểm nhận riêng | Chứng từ phát ban đầu và các phần chưa được hoàn |

Không dùng một thao tác thu hồi danh hiệu để xóa mọi thành tích, trừ mọi điểm hoặc nhập lại tất cả quà của người đó.

Nếu phải thu hồi thưởng điểm nhưng người dùng đã tiêu hết, không tự làm âm ví hoặc giả vờ đã thu đủ. Lập khoản cần đối soát có nguồn gốc, thẩm quyền và chính sách xử lý riêng. Khi cả hoàn quà và thu hồi thưởng cùng liên quan một vụ việc, phải tính phần đã thu/hoàn lũy kế để không truy thu hai lần.

Màn hình thao tác cần cho biết trước số phiên bị thu hồi, số QR/quyền lợi bị ảnh hưởng, công việc cần bàn giao và việc nào còn phải xác minh thủ công. Thu hồi cần lý do và thông báo cho người bị ảnh hưởng. Thông báo gửi lỗi không được làm mất quyết định nghiệp vụ đã ghi nhận.

## 7 Hồ sơ cần quản lý và màn hình sử dụng

Tái sử dụng sổ điểm, sổ kho, nhật ký và thông báo hiện có. Bổ sung các nhóm hồ sơ về mặt nghiệp vụ:

1. Hồ sơ xác minh tài khoản, khóa/mở và yêu cầu khôi phục.
2. Cấp quyền có phạm vi/thời hạn, đề nghị, phê duyệt và sự kiện thu hồi.
3. Danh mục/phiên bản danh hiệu, kỳ xét, bằng chứng và từng lần cấp.
4. Chương trình thưởng, nguồn/hạn mức và từng quyền nhận đã cấp.
5. Giữ điểm, giữ hàng và kết quả bàn giao theo dòng.
6. Yêu cầu thu hồi/hoàn trả, tiếp nhận, kiểm tra và quyết định xử lý.
7. Vụ việc đối soát liên thông, các khoản đã hoàn/thu hồi và khiếu nại.

Một hồ sơ cấp tối thiểu có người nhận, đối tượng/phiên bản, nguồn phát sinh, phạm vi/kỳ, thời hạn, người đề nghị, người duyệt, lý do, bằng chứng và lịch sử trạng thái. Dùng cùng nguyên tắc ghi lịch sử nhưng giữ các ràng buộc riêng cho quyền, danh hiệu và quà.

Web nên có các màn hình Hồ sơ tài khoản, Cấp quyền và duyệt quyền, Danh mục và đợt xét danh hiệu, Sổ cấp danh hiệu, Chương trình và sổ cấp thưởng, Phát thưởng và hoàn trả, Đối soát và khiếu nại.

Mobile có Quyền đang hiệu lực, Danh hiệu của tôi kèm căn cứ/trạng thái, Quyền nhận thưởng/hạn nhận/nơi nhận, Lịch sử phát và hoàn trả, Thông báo quyết định và yêu cầu xem xét lại. Ví hiển thị rõ điểm có thể dùng và điểm đang giữ; bảng thành tích dùng thước đo riêng.

Cấp theo danh sách cần bước kiểm tra trước: người trùng, không đủ điều kiện, vượt hạn mức, thiếu quà hoặc thiếu thẩm quyền. Khi chạy hàng loạt, ghi kết quả từng người và khóa chống trùng để tiếp tục sau lỗi; không biến số dòng được gửi thành số quyền lợi đã cấp thành công.

## 8 Thứ tự triển khai đề xuất

| Ưu tiên | Phạm vi | Điều kiện hoàn thành |
|---|---|---|
| P0 | Sửa cập nhật user theo id; bảo vệ admin cuối cùng; kiểm tra người nhận khi phát quà; thu hồi phiên khi đổi quyền; tách hành động hủy sau bàn giao khỏi hoàn kho mặc định | Tái hiện được các lỗi hiện tại, có test hồi quy backend thật; khóa tài khoản không còn để QR cũ được xử lý trái chính sách |
| P1 | Quyền bổ sung theo thời hạn/phạm vi; hồ sơ cấp quà, giữ điểm/tồn, xác nhận nhận lại và hoàn một phần | Sinh viên tình nguyện giữ chức năng sinh viên; không giữ/chi/hoàn trùng và không có tồn sử dụng được từ quà chưa kiểm nhận |
| P2 | Danh hiệu có phiên bản/bằng chứng, điểm thành tích, kỳ xét và mã tra cứu | Chi đổi quà không làm mất thành tích; một căn cứ/kỳ không cấp lặp; đình chỉ/thu hồi kiểm tra được |
| P3 | Quyền lợi đi kèm danh hiệu, cấp theo danh sách, đối soát liên thông và voucher đối tác | Thu hồi không tạo lại quyền đã tiêu thụ, không truy thu hai lần, thao tác nhạy cảm có người duyệt độc lập |

Các ca nghiệm thu cần có: hai admin cùng hạ quyền; người tự duyệt quyền/quà của mình; thu hồi trong lúc đang quét QR; hai giao dịch giữ cùng số điểm/quà cuối; hết hạn và phát cùng lúc; trả một phần nhiều lần; voucher nhà cung cấp timeout; đổi tiêu chí sau cấp; thu hồi rồi bộ tự xét chạy lại; khiếu nại được chấp nhận sau thu hồi; đổi quà không làm tụt điểm thành tích; cấp hàng loạt bị gián đoạn rồi chạy tiếp.

Thiết kế này ưu tiên đóng các khoảng trống quyền và cấp phát trước khi bổ sung thêm nhiều loại danh hiệu hoặc hình thức thưởng.
