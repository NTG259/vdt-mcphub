# Quản lý người dùng (Users)

## 1. Mục tiêu

Module Users giúp **quản trị viên (admin)** kiểm soát ai được phép đăng nhập vào dashboard quản trị MCPHub và với quyền hạn nào. Đây là nơi duy nhất để admin xem toàn bộ danh sách tài khoản đang tồn tại trong hệ thống, tạo tài khoản mới cho người khác (đồng nghiệp, vận hành viên...), chỉnh sửa quyền/email/mật khẩu của một tài khoản, xoá tài khoản không còn dùng, và xem thống kê nhanh về số lượng admin/user.

Kết quả mong muốn sau khi sử dụng: hệ thống luôn có một danh sách tài khoản rõ ràng, mỗi tài khoản có đúng một vai trò (admin hoặc user thường), và luôn tồn tại ít nhất một admin có thể quản trị toàn bộ hệ thống.

Giá trị nghiệp vụ: đây là lớp kiểm soát truy cập đầu tiên của toàn bộ dashboard — nếu không quản lý tốt danh sách tài khoản và quyền hạn, mọi tính năng khác của MCPHub (quản lý server, group, testing...) đều có nguy cơ bị truy cập trái phép.

## 2. Phạm vi

### Có làm

- Xem danh sách toàn bộ tài khoản (không lộ mật khẩu).
- Xem chi tiết một tài khoản theo username.
- Tạo tài khoản mới: username, mật khẩu ban đầu, email (tuỳ chọn), vai trò admin hoặc user thường.
- Cập nhật tài khoản: đổi vai trò (admin/user), đổi email, admin đặt lại (reset) mật khẩu hộ người dùng khác.
- Xoá tài khoản (trừ tài khoản đang đăng nhập của chính admin thực hiện thao tác).
- Xem thống kê: tổng số tài khoản, số admin, số user thường.
- Tự động khởi tạo một tài khoản admin mặc định khi hệ thống khởi động lần đầu và chưa có tài khoản nào trong hệ thống.

### Không làm

- Không xử lý luồng người dùng tự đăng ký tài khoản công khai — luồng này (`/auth/register`) thuộc module xác thực (auth), không cần đăng nhập trước, và luôn tạo tài khoản với vai trò user thường.
- Không xử lý việc người dùng tự đổi mật khẩu của chính mình — luồng này (`/auth/change-password`) cũng thuộc module auth và yêu cầu xác nhận mật khẩu hiện tại. Module Users chỉ có nghiệp vụ "admin đặt lại mật khẩu hộ người khác", không phải "tự đổi mật khẩu".
- Không xử lý đăng nhập, đăng xuất, cấp/kiểm tra token — thuộc module auth.
- Không có tính năng quên mật khẩu / khôi phục qua email.
- Không có xác thực đa yếu tố (MFA/OTP).
- Không có audit log riêng ghi lại lịch sử ai đã tạo/sửa/xoá tài khoản nào.
- Không phân quyền chi tiết theo từng tài nguyên — hệ thống chỉ có hai mức quyền: admin (toàn quyền) và user thường (quyền hạn chế), không có vai trò trung gian.
- Không tích hợp với nhà cung cấp danh tính ngoài (SSO/OAuth/LDAP) để quản lý tài khoản.

## 3. Actor

- **Admin**: toàn quyền trên module Users — xem danh sách, xem chi tiết, tạo tài khoản mới, sửa quyền/email/mật khẩu của bất kỳ tài khoản nào (trừ đổi username), xoá tài khoản khác (không được tự xoá chính mình), xem thống kê.
- **User (tài khoản thường)**: không được truy cập bất kỳ chức năng nào của module Users (bị chặn cả ở giao diện lẫn API). User vẫn có thể tự đổi mật khẩu của chính mình, nhưng đó là nghiệp vụ thuộc module auth, không thuộc module Users.
- **Hệ thống (lúc khởi động)**: tự động kiểm tra và tạo tài khoản admin mặc định nếu chưa có tài khoản nào tồn tại.
- **Operator/Vận hành**: có thể cấu hình biến môi trường mật khẩu admin trước khi khởi động lần đầu để chỉ định sẵn mật khẩu cho tài khoản admin mặc định, thay vì để hệ thống tự sinh ngẫu nhiên.

## 4. Luồng nghiệp vụ

### Luồng chính

1. **Xem danh sách tài khoản**: Admin mở trang quản lý người dùng → hệ thống xác thực đăng nhập, kiểm tra vai trò admin → trả về danh sách tài khoản (đã loại bỏ mật khẩu) → giao diện hiển thị bảng gồm username, email, vai trò.
2. **Tạo tài khoản mới**: Admin nhập username, mật khẩu ban đầu, tuỳ chọn email, tuỳ chọn tick "Administrator" → hệ thống kiểm tra username/mật khẩu bắt buộc, kiểm tra độ mạnh mật khẩu, kiểm tra username chưa tồn tại → băm mật khẩu và lưu tài khoản mới → trả về thông tin tài khoản (không kèm mật khẩu) → giao diện đóng form và tải lại danh sách.
3. **Sửa tài khoản**: Admin chọn một tài khoản → có thể đổi vai trò admin/user, đổi email, và/hoặc đặt mật khẩu mới cho tài khoản đó → nếu đổi vai trò từ admin xuống user, hệ thống kiểm tra đây không phải admin cuối cùng → nếu đặt mật khẩu mới, hệ thống kiểm tra độ mạnh mật khẩu → cập nhật và trả về tài khoản đã cập nhật.
4. **Xoá tài khoản**: Admin chọn một tài khoản khác (không phải chính mình) → xác nhận qua hộp thoại cảnh báo → hệ thống kiểm tra không xoá admin cuối cùng → xoá tài khoản, đồng thời thu hồi mọi bearer key mà tài khoản đó sở hữu → giao diện tải lại danh sách.
5. **Xem thống kê**: Admin xem tổng số tài khoản, số admin, số user thường trên giao diện (nếu có màn hình sử dụng dữ liệu này).
6. **Khởi tạo admin mặc định**: Khi hệ thống khởi động, trước khi mở các tuyến API cho người dùng, hệ thống kiểm tra danh sách tài khoản. Nếu rỗng, hệ thống tự tạo một tài khoản admin (username "admin"): mật khẩu lấy từ biến môi trường cấu hình sẵn nếu có, nếu không thì tự sinh một chuỗi ngẫu nhiên đủ mạnh và in ra nhật ký khởi động đúng một lần kèm nhắc nhở đổi mật khẩu sau khi đăng nhập.

### Trải nghiệm khi thao tác

- Trang danh sách hiển thị số lượng tài khoản, cho phép làm mới thủ công, và nút thêm tài khoản mới.
- Form thêm/sửa tài khoản là hộp thoại (modal) với validate cơ bản phía giao diện trước khi gửi lên máy chủ; nút submit chuyển sang trạng thái đang xử lý (loading) khi đang gửi yêu cầu.
- Với tài khoản đang đăng nhập, giao diện gắn nhãn "You" và ẩn nút xoá để tránh admin tự xoá chính mình.
- Xoá tài khoản luôn đi qua hộp thoại xác nhận riêng trước khi gọi API xoá thật.

### Luồng lỗi/ngoại lệ

- Chưa đăng nhập hoặc token không hợp lệ → từ chối truy cập (401), không cho vào bất kỳ API nào của module.
- Đã đăng nhập nhưng không phải admin → từ chối (403) với thông báo yêu cầu quyền quản trị; giao diện cũng tự chặn hiển thị nội dung trang và báo "cần quyền quản trị viên để quản lý người dùng".
- Thiếu username hoặc mật khẩu khi tạo tài khoản → từ chối, yêu cầu nhập đủ hai trường.
- Mật khẩu không đạt yêu cầu độ mạnh (khi tạo mới hoặc khi admin đặt lại mật khẩu) → từ chối, kèm danh sách lỗi cụ thể (thiếu độ dài, thiếu chữ, thiếu số, thiếu ký tự đặc biệt).
- Tạo tài khoản với username đã tồn tại → từ chối, báo tài khoản đã tồn tại hoặc tạo thất bại.
- Sửa/xoá một username không tồn tại → báo không tìm thấy tài khoản.
- Cố hạ quyền admin của admin cuối cùng xuống user thường → bị chặn, báo rõ "không thể gỡ quyền admin của admin cuối cùng".
- Cố xoá admin cuối cùng → thao tác xoá thất bại, không thực hiện.
- Cố xoá chính tài khoản đang đăng nhập → bị chặn ở máy chủ ("không thể xoá tài khoản của chính mình"), đồng thời nút xoá cho chính tài khoản này bị ẩn trên giao diện.
- Yêu cầu cập nhật nhưng không có trường nào thay đổi (không đổi quyền/email/mật khẩu) → từ chối, yêu cầu ít nhất một trường cần cập nhật.
- Lỗi hệ thống/kết nối dữ liệu → trả lỗi máy chủ chung, giao diện hiển thị banner lỗi có thể đóng và cho phép bấm làm mới để thử lại.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Tài khoản (User) | Một tài khoản đăng nhập dashboard, gồm username, mật khẩu (đã băm), vai trò (admin/user), email tuỳ chọn | Tồn tại hoặc đã bị xoá (không có trạng thái khoá/vô hiệu hoá tạm thời) | Sở hữu 0..n khoá xác thực API (bearer key); là chủ thể được middleware xác thực gán vào mỗi yêu cầu sau khi đăng nhập |
| Bearer key (liên quan) | Khoá xác thực API do một tài khoản sở hữu, dùng thay JWT trong một số luồng gọi API | Bị thu hồi/xoá khi chủ sở hữu (tài khoản) bị xoá | Thuộc về đúng một tài khoản (owner) |

Các trường dữ liệu quan trọng ở mức nghiệp vụ của một tài khoản:

- **Định danh (username)**: duy nhất trong toàn hệ thống, dùng để đăng nhập; không thể đổi sau khi tạo.
- **Định danh nội bộ**: chỉ xuất hiện khi hệ thống chạy ở chế độ cơ sở dữ liệu (một mã định danh duy nhất riêng cho mỗi tài khoản); ở chế độ lưu bằng tệp cấu hình, định danh chính vẫn là username.
- **Mật khẩu**: luôn được lưu ở dạng đã băm, không bao giờ hiển thị hay trả về nguyên văn.
- **Vai trò (isAdmin)**: cờ xác định tài khoản là quản trị viên (toàn quyền) hay người dùng thường (quyền hạn chế).
- **Email**: thông tin liên hệ tuỳ chọn, không dùng để đăng nhập.
- **Thời điểm tạo/cập nhật**: chỉ được ghi nhận khi hệ thống chạy ở chế độ cơ sở dữ liệu.

## 6. Quy tắc nghiệp vụ

- Username là duy nhất và bất biến — không thể đổi username sau khi tài khoản đã được tạo.
- Hệ thống luôn phải có ít nhất một admin: không cho phép hạ quyền admin cuối cùng xuống user thường, cũng không cho phép xoá admin cuối cùng.
- Một admin không được tự xoá chính tài khoản của mình qua module này (chặn ở cả máy chủ và giao diện).
- Mật khẩu (khi tạo tài khoản mới, hoặc khi admin đặt lại mật khẩu cho một tài khoản) bắt buộc đạt độ mạnh tối thiểu: từ 8 ký tự trở lên, có ít nhất một chữ cái, một chữ số và một ký tự đặc biệt. Lưu ý: phần kiểm tra nhanh trên giao diện thêm/sửa tài khoản chỉ yêu cầu tối thiểu 6 ký tự, nhưng quy tắc thực sự được máy chủ thực thi là yêu cầu 8 ký tự và đủ loại ký tự nêu trên — nếu không đạt, máy chủ vẫn từ chối và trả về danh sách lỗi cụ thể.
- Mật khẩu luôn được băm bằng thuật toán băm mật khẩu một chiều trước khi lưu trữ; không bao giờ được lưu ở dạng văn bản thuần và không bao giờ được trả về trong bất kỳ phản hồi API nào (kể cả cho admin).
- Chỉ tài khoản có vai trò admin mới được phép gọi bất kỳ chức năng nào của module Users (xem, tạo, sửa, xoá, thống kê); tài khoản user thường bị từ chối ở toàn bộ các chức năng này.
- Khi hệ thống khởi động lần đầu và danh sách tài khoản đang rỗng, hệ thống tự động tạo đúng một tài khoản admin mặc định (username "admin"); việc này chỉ xảy ra một lần duy nhất — các lần khởi động sau (khi đã có tài khoản) sẽ không tạo lại.
- Mật khẩu ban đầu của tài khoản admin mặc định: lấy từ biến môi trường cấu hình sẵn nếu operator đã thiết lập trước khi khởi động; nếu không, hệ thống tự sinh ngẫu nhiên một mật khẩu đủ mạnh và chỉ hiển thị nó một lần duy nhất trên nhật ký khởi động, kèm khuyến cáo đổi mật khẩu ngay sau lần đăng nhập đầu tiên.
- Khi xoá một tài khoản, toàn bộ bearer key mà tài khoản đó sở hữu cũng bị xoá theo, để tránh còn khoá xác thực "mồ côi" vẫn có thể dùng được sau khi chủ tài khoản đã bị xoá.
- Ràng buộc "duy nhất" đối với email chỉ được đảm bảo khi hệ thống chạy ở chế độ cơ sở dữ liệu; ở chế độ lưu bằng tệp cấu hình, email không bị kiểm tra trùng lặp.

## 7. Quyền hạn và bảo mật

- **Ai được xem**: chỉ admin xem được danh sách và chi tiết tài khoản (của mình và của người khác). User thường không có quyền xem danh sách tài khoản.
- **Ai được tạo/sửa/xoá**: chỉ admin. Admin có thể tạo tài khoản mới hộ người khác (tự chọn mật khẩu ban đầu cho họ), và có thể đặt lại mật khẩu cho bất kỳ tài khoản nào khác mà không cần biết mật khẩu cũ của họ — đây là điểm khác biệt quan trọng so với việc một người dùng tự đổi mật khẩu của chính mình.
- **Ranh giới với module xác thực (auth)**: việc người dùng tự đổi mật khẩu của chính mình (yêu cầu xác nhận đúng mật khẩu hiện tại) thuộc API đổi mật khẩu của module auth, **không** thuộc module Users. Việc tự đăng ký tài khoản công khai (không cần đăng nhập trước, luôn tạo tài khoản user thường) và việc đăng nhập/lấy token cũng thuộc module auth. Module Users chỉ phục vụ nghiệp vụ "admin quản trị tài khoản của người khác" sau khi đã đăng nhập với quyền admin.
- **Dữ liệu nhạy cảm**: mật khẩu là dữ liệu nhạy cảm nhất — luôn được băm khi lưu và bị loại bỏ triệt để khỏi mọi phản hồi API (xem danh sách, xem chi tiết, tạo, sửa). Username/email được xem là thông tin định danh, chỉ admin được xem đầy đủ.
- **Audit log**: không có cơ chế ghi lại lịch sử ai đã tạo/sửa/xoá tài khoản nào trong module này.
- **Masking/redaction**: trường mật khẩu bị loại bỏ khỏi mọi phản hồi API liên quan đến tài khoản; không có trường nhạy cảm nào khác cần che giấu thêm.
- **Thao tác cần xác nhận**: xoá tài khoản bắt buộc phải xác nhận qua hộp thoại cảnh báo trên giao diện trước khi gọi API xoá thật; các quy tắc chặn (không xoá/hạ quyền admin cuối cùng, không tự xoá chính mình) được máy chủ kiểm tra độc lập, không chỉ dựa vào giao diện.
- **Rủi ro cần lưu ý khi vận hành**: mật khẩu admin mặc định do hệ thống tự sinh chỉ hiển thị đúng một lần trên nhật ký khởi động — nếu bỏ lỡ, cần có cách khác để khôi phục quyền truy cập (thiết lập lại qua biến môi trường trước khi khởi động lại, hoặc can thiệp trực tiếp vào dữ liệu lưu trữ), việc này nằm ngoài phạm vi nghiệp vụ của module Users.

## 8. Tích hợp/phụ thuộc

- Phụ thuộc cơ chế xác thực của module auth (đăng nhập bằng token hoặc bearer key) để xác định danh tính và vai trò (admin hay không) của người gọi trước khi cho phép truy cập bất kỳ chức năng nào của module Users.
- Phụ thuộc tầng lưu trữ kép của hệ thống: mặc định dữ liệu tài khoản được lưu trong tệp cấu hình chung của hệ thống; khi hệ thống được cấu hình chạy với cơ sở dữ liệu, toàn bộ dữ liệu tài khoản được quản lý hoàn toàn trong cơ sở dữ liệu, không còn đọc/ghi từ tệp cấu hình.
- Liên kết với chức năng quản lý khoá xác thực API (bearer key): khi một tài khoản bị xoá, các khoá bearer key do tài khoản đó sở hữu cũng bị thu hồi theo.
- Vai trò admin/user của tài khoản quyết định tập quyền được cấp khi đăng nhập, được nhiều màn hình/chức năng khác trong dashboard sử dụng để giới hạn hoặc mở quyền thao tác, không chỉ riêng module Users.
- Khi tầng lưu trữ (cơ sở dữ liệu hoặc tệp cấu hình) gặp lỗi, các chức năng của module trả về lỗi máy chủ chung; giao diện hiển thị thông báo lỗi có thể đóng và cung cấp nút làm mới để người dùng thử lại, đồng thời hiển thị trạng thái đang tải khi chờ phản hồi.
- Module không tích hợp với nhà cung cấp danh tính ngoài (SSO/OAuth/LDAP) và không tích hợp gửi email (mời tài khoản mới, thông báo, khôi phục mật khẩu).

## 9. Tiêu chí chấp nhận

- Chỉ tài khoản có vai trò admin mới truy cập được các chức năng xem/tạo/sửa/xoá/thống kê tài khoản; mọi yêu cầu khác đều bị từ chối truy cập.
- Hệ thống không bao giờ rơi vào trạng thái không còn admin nào: mọi thao tác dẫn tới kết quả 0 admin (hạ quyền hoặc xoá) đều phải bị chặn với thông báo rõ ràng.
- Không thể tồn tại hai tài khoản trùng username; không thể đổi username của một tài khoản đã tồn tại.
- Mật khẩu luôn được lưu ở dạng đã băm; không có chức năng nào trả mật khẩu (dù đã băm hay chưa) ra bên ngoài.
- Mật khẩu khi tạo tài khoản mới hoặc khi admin đặt lại mật khẩu phải đạt yêu cầu độ mạnh tối thiểu (độ dài, có chữ, có số, có ký tự đặc biệt); nếu không đạt, hệ thống phải trả lỗi liệt kê rõ từng điều kiện chưa thoả mãn.
- Ở lần khởi động đầu tiên khi chưa có tài khoản nào, hệ thống phải tự tạo đúng một tài khoản admin mặc định; các lần khởi động sau (khi đã có tài khoản) không được tạo thêm tài khoản admin mặc định nữa.
- Admin không thể tự xoá chính tài khoản của mình, dù qua giao diện hay gọi trực tiếp chức năng xoá.
- Khi xoá thành công một tài khoản, mọi bearer key thuộc tài khoản đó phải được thu hồi/xoá kèm theo, không để lại khoá còn hiệu lực của một tài khoản đã không còn tồn tại.
- Giao diện danh sách tài khoản phải thể hiện đúng các trạng thái: đang tải, rỗng (chưa có tài khoản, có lối tắt thêm nhanh), có dữ liệu (bảng danh sách kèm vai trò và hành động sửa/xoá phù hợp với từng tài khoản), và trạng thái lỗi có thể đóng.
- Trang quản lý tài khoản trên giao diện phải tự chặn hiển thị nội dung và báo yêu cầu quyền admin nếu người dùng hiện tại không phải admin, không chỉ dựa vào việc máy chủ từ chối request.
