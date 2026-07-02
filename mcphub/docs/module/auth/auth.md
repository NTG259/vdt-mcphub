# Xác thực và phân quyền truy cập Dashboard (Auth)

## 1. Mục tiêu

Module Auth là lớp hạ tầng bắt buộc, đứng trước toàn bộ API quản trị (dashboard API) của MCPHub. Nó trả lời hai câu hỏi cho mỗi request đi vào: "ai đang gọi" và "người này có được phép gọi hay không".

- Đảm bảo chỉ người dùng đã đăng nhập hợp lệ (hoặc hệ thống dùng khóa hợp lệ) mới thao tác được với cấu hình server MCP, group, người dùng, cài đặt hệ thống, v.v.
- Cung cấp danh tính (username, quyền admin) cho các lớp nghiệp vụ phía sau dùng để lọc dữ liệu theo người sở hữu (owner-based visibility).
- Cho phép vận hành linh hoạt theo môi trường: bắt buộc đăng nhập (mặc định), bỏ qua đăng nhập cho môi trường nội bộ/demo (skipAuth), hoặc xác thực bằng khóa tĩnh cho tích hợp máy-với-máy (bearer key hệ thống).
- Hỗ trợ chế độ chỉ-đọc (readonly) cho môi trường demo công khai, độc lập với việc đăng nhập.
- Giá trị nghiệp vụ: bảo vệ dữ liệu cấu hình (thường chứa secret của các MCP server) khỏi truy cập trái phép, đồng thời không làm phức tạp hoá việc triển khai self-host một-người-dùng.

### Phạm vi có làm và không làm

Đây là phần quan trọng cần làm rõ vì tài liệu cũ (`docs/features/authentication.md`, hiện không còn tồn tại trong repo) và một số chuỗi i18n còn sót lại (`auth.loginWithGoogle`, `auth.loginWithGithub`, `auth.loginWithOIDC`, `auth.orContinue`, các khoá `auth.error.*` liên quan OAuth) khiến người đọc dễ lầm tưởng MCPHub hỗ trợ đăng nhập mạng xã hội hoặc đóng vai trò OAuth authorization server. Đã xác minh trực tiếp trên mã nguồn hiện tại (grep toàn bộ `src/` với các từ khoá `betterAuth`, `OAuthClient`, `OAuthAuthorizationCode`, `OAuthToken`, `authorization server`):

- Không tồn tại tích hợp Better Auth (không có file, package, import nào liên quan `better-auth`).
- Không có route/controller/service nào triển khai MCPHub như một OAuth authorization server cho việc đăng nhập dashboard (không có `/oauth/authorize`, `/oauth/token`, không có bảng OAuth client/token). Một commit gần đây đã xoá hẳn các type `IOAuthClient`/`IOAuthAuthorizationCode`/`IOAuthToken` vì "không có nơi đọc/ghi nào trong toàn bộ codebase".
- Trang đăng nhập (`LoginPage.tsx`) chỉ render một form username/password; import `GitHubIcon` tồn tại nhưng không được dùng ở đâu trong JSX — là tàn dư chưa dọn, không phải tính năng đang hoạt động. Các key i18n về "continue with Google/GitHub/OIDC" cũng là tàn dư chưa xoá.
- Có một `OAuthServerConfig` khác trong `src/types/index.ts` (`systemConfig.oauthServer`) và cơ chế "dynamic client registration" trong `serverController.ts`, nhưng đây là cấu hình OAuth cho việc **MCPHub expose các MCP server của nó ra cho MCP client bên ngoài** (một mối quan tâm hoàn toàn khác, thuộc module giao thức MCP) — **không** liên quan đến việc đăng nhập vào dashboard và nằm ngoài phạm vi tài liệu này.

**Có làm** (đã xác minh qua `middlewares/auth.ts`, `controllers/authController.ts`, `routes/index.ts`):

- Đăng nhập/đăng ký bằng username + password nội bộ, cấp JWT.
- Xác thực bằng bearer key tĩnh do admin cấu hình, chỉ chấp nhận khoá hệ thống loại "toàn quyền" (all-access) cho các route quản trị dashboard.
- Chế độ bỏ qua đăng nhập toàn cục (skipAuth) cho dashboard API, gán một danh tính khách ảo có quyền admin.
- Chế độ chỉ-đọc toàn cục (readonly) chặn các thao tác ghi trừ một số path được whitelist.
- Middleware `requireAdmin` giới hạn một số route chỉ admin mới gọi được.

**Không làm**:

- Không đăng nhập qua nhà cung cấp danh tính bên ngoài (Google/GitHub/OIDC/SSO).
- Không có luồng OAuth authorization code / refresh token cho việc đăng nhập dashboard.
- Không có xác thực đa yếu tố (MFA), không có refresh token riêng cho JWT dashboard (JWT có hạn dùng cố định 24 giờ, hết hạn phải đăng nhập lại).
- Không giới hạn số lần đăng nhập sai (không có khoá tài khoản tạm thời sau nhiều lần sai — cần lưu ý là một hạn chế, xem mục 9).

## 2. Bối cảnh và vấn đề hiện tại

- Trước khi request được xử lý, dashboard API cần biết chủ thể gọi request để: (a) từ chối truy cập trái phép, (b) áp dụng bộ lọc dữ liệu theo người sở hữu (server/group riêng tư chỉ chủ sở hữu hoặc admin thấy được), (c) phân biệt route chỉ-admin.
- MCPHub thường được self-host, một số triển khai chỉ có một admin duy nhất (không có nhu cầu SSO phức tạp) — vì vậy cơ chế xác thực hiện tại cố tình đơn giản: JWT nội bộ + bearer key tĩnh, thay vì kéo theo một nhà cung cấp OAuth bên thứ ba.
- Có nhu cầu triển khai ở môi trường demo công khai (không muốn bắt người xem đăng nhập) → sinh ra cờ `skipAuth`; đồng thời cần chặn ghi dữ liệu ở môi trường đó → sinh ra cờ `readonly`. Hai cờ này độc lập với nhau và có thể bật/tắt riêng.
- Có nhu cầu tích hợp máy-với-máy (ví dụ agent/script gọi thẳng API dashboard mà không qua form đăng nhập) → sinh ra bearer key hệ thống.
- Giả định quan trọng: mật khẩu admin mặc định được sinh ngẫu nhiên khi khởi tạo lần đầu (hoặc lấy từ biến môi trường `ADMIN_PASSWORD`); nếu người vận hành đặt `ADMIN_PASSWORD=admin123`, hệ thống coi đó là "mật khẩu mặc định" và cảnh báo ngay sau khi đăng nhập thành công.
- Ràng buộc bảo mật quan trọng: `JWT_SECRET` nếu không được cấu hình qua biến môi trường sẽ được sinh ngẫu nhiên **mỗi lần khởi động tiến trình** — nghĩa là token cũ sẽ mất hiệu lực sau mỗi lần restart nếu không đặt `JWT_SECRET` cố định trong môi trường production.

## 3. Actor và use case

- **Admin (isAdmin = true)**: đăng nhập, đổi mật khẩu, quản lý user khác, xem/sửa mọi server & group (kể cả server riêng tư của người khác), gọi các route chỉ-admin (ví dụ khu vực testing/sandbox), quản lý bearer key hệ thống, bật/tắt skipAuth và readonly.
- **User thường (isAdmin = false)**: đăng nhập bằng tài khoản tự đăng ký hoặc được admin tạo, đổi mật khẩu của chính mình, xem/thao tác dữ liệu mà mình sở hữu hoặc dữ liệu công khai; không gọi được route chỉ-admin.
- **Guest ảo (chỉ tồn tại khi bật skipAuth)**: không cần đăng nhập, hệ thống tự gán một danh tính `guest` có quyền admin cho toàn bộ request tới dashboard API không kèm token — dùng cho môi trường demo/nội bộ tin cậy.
- **Hệ thống ngoài / tích hợp máy-với-máy**: xác thực bằng bearer key hệ thống (loại toàn quyền) thay vì đăng nhập tương tác; khi xác thực thành công được đối xử như một danh tính "system" có quyền admin.
- **Người dùng ẩn danh chưa xác thực**: chỉ gọi được các endpoint công khai không cần token (health check, `/config`, `/public-config`) hoặc các request GET khi hệ thống đang ở chế độ readonly (không ảnh hưởng đến việc có cần đăng nhập hay không — hai điều kiện độc lập).

### Use case chính

1. Người dùng đăng nhập bằng username/password → nhận JWT → dùng JWT cho các request tiếp theo.
2. Người dùng tự đăng ký tài khoản mới (mặc định không phải admin) → nhận JWT ngay sau khi đăng ký (đăng ký hiện không yêu cầu phải đăng nhập trước, tức là mở công khai).
3. Người dùng đã đăng nhập đổi mật khẩu của chính mình.
4. Hệ thống ngoài gọi API dashboard kèm header bearer token khớp với một khoá hệ thống toàn quyền đã cấu hình.
5. Admin bật `skipAuth` cho môi trường demo → mọi truy cập dashboard không cần đăng nhập, được coi là guest-admin.
6. Admin bật `readonly` cho môi trường demo → mọi thao tác ghi (trừ whitelist) bị chặn bất kể đã đăng nhập hay chưa.

### Use case phụ

- Lấy thông tin người dùng hiện tại (`/auth/user`) để dashboard hiển thị tên, quyền, danh sách permission.
- Frontend kiểm tra cấu hình công khai (`/public-config`) trước khi quyết định có hiển thị màn hình đăng nhập hay tự động coi là đã đăng nhập (trường hợp skipAuth).
- Cảnh báo mật khẩu mặc định ngay sau khi admin đăng nhập bằng mật khẩu mặc định `admin123`.

### Luồng thành công và luồng lỗi

- Thành công: thông tin đăng nhập đúng → trả JWT + thông tin user + danh sách quyền.
- Lỗi sai username/password: trả lỗi 401 "invalid_credentials", không tiết lộ username có tồn tại hay không (thông báo lỗi giống nhau cho cả hai trường hợp).
- Lỗi thiếu token / token không hợp lệ / hết hạn: 401 "No token, authorization denied" hoặc "Token is not valid".
- Lỗi thiếu quyền admin trên route chỉ-admin: 403 "Admin access required".
- Lỗi thao tác ghi khi đang readonly: 403 kèm thông báo readonly, xảy ra **trước** cả bước kiểm tra token.

## 4. Luồng nghiệp vụ

### Luồng chính — Đăng nhập

1. Điều kiện trước: đã có tài khoản (username/password) trong hệ thống — mặc định có sẵn tài khoản `admin` được khởi tạo ở lần chạy đầu tiên với mật khẩu lấy từ biến môi trường `ADMIN_PASSWORD` hoặc mật khẩu ngẫu nhiên (in ra log một lần).
2. Người dùng nhập username + password trên form đăng nhập.
3. Hệ thống kiểm tra dữ liệu đầu vào không rỗng.
4. Hệ thống tìm tài khoản theo username, so khớp mật khẩu đã băm.
5. Nếu hợp lệ: phát hành JWT có hạn dùng 24 giờ, chứa id, username, cờ isAdmin; đồng thời trả về danh sách quyền tương ứng.
6. Nếu tài khoản là `admin` và đang dùng đúng mật khẩu mặc định `admin123` (và không phải bản dev): trả thêm cờ cảnh báo để giao diện hiển thị popup nhắc đổi mật khẩu ngay.
7. Điều kiện sau: client lưu JWT (localStorage phía frontend) và đính kèm vào các request tiếp theo qua header `x-auth-token` hoặc query `?token=`.

### Luồng chính — Xác thực mỗi request vào dashboard API

Mỗi request tới các route được bảo vệ được middleware xác thực đánh giá tuần tự theo đúng thứ tự ưu tiên sau (dừng lại ngay khi có kết quả):

1. **Kiểm tra chế độ chỉ-đọc trước tiên**: nếu hệ thống đang bật readonly và request là thao tác ghi (không phải GET) và không thuộc path được whitelist (chỉ có nhóm path `/tools/`) → từ chối ngay với lỗi 403, không cần biết danh tính người gọi.
2. **Bearer key hệ thống toàn quyền**: nếu tính năng bearer auth đang bật và có ít nhất một khoá đang bật, hệ thống đọc token từ header cấu hình được (mặc định `Authorization: Bearer <token>`), so khớp an toàn (tránh timing attack) với các khoá đã cấu hình. Chỉ khoá loại "hệ thống" (system) và phạm vi "toàn quyền" (all) mới được chấp nhận cho API quản trị dashboard — khoá phạm vi hẹp theo nhóm (`accessType = groups`) hoặc khoá cấp cho từng user bị từ chối ở lớp này (chúng chỉ hợp lệ cho các route MCP/SSE, không phải API quản trị). Khớp thành công → gán danh tính `system`, quyền admin, và dừng lại (không xét JWT nữa).
3. **JWT token**: nếu không có bearer key hợp lệ, hệ thống đọc token từ header `x-auth-token` hoặc query `?token=`, xác minh chữ ký và hạn dùng bằng khoá bí mật cấu hình. Hợp lệ → gán danh tính lấy từ payload token và tiếp tục xử lý request.
4. **Chế độ bỏ qua đăng nhập (skipAuth)**: chỉ được xét khi **không có token nào được gửi kèm** và request thuộc nhóm API dashboard (`/api/...`). Nếu `skipAuth` đang bật → gán danh tính khách ảo `guest` với quyền admin, không cần xác minh gì thêm.
5. **Không có gì khớp**: từ chối với lỗi 401 (thiếu token) hoặc token không hợp lệ.

Sau khi middleware xác thực gán danh tính vào request, một middleware kế tiếp (user context) đưa danh tính đó vào một "ngữ cảnh" (context) cho toàn bộ vòng đời xử lý request, để các tầng service phía sau (lọc server riêng tư, xác định quyền sở hữu, v.v.) truy vấn được người dùng hiện tại mà không cần truyền tham số qua nhiều lớp.

Một số route (kênh SSE/MCP theo từng user) có luồng xác thực riêng: yêu cầu danh tính đã xác thực khớp đúng với username trong đường dẫn, nếu không khớp thì từ chối truy cập (403); nếu request kèm bearer key hợp lệ thì cho qua để lớp xử lý MCP tự áp policy theo phạm vi của khoá.

Với các route yêu cầu quyền admin (ví dụ khu vực testing/sandbox nội bộ, một số thao tác quản lý người dùng/cấu hình), sau khi xác thực xong hệ thống kiểm tra thêm cờ admin trên danh tính; thiếu quyền admin → từ chối 403, không phân biệt lý do trước đó danh tính đến từ JWT, bearer key, hay guest ảo (guest ảo và bearer-key hệ thống luôn được coi là admin nên luôn qua được bước này).

### Luồng chính — Đổi mật khẩu

1. Điều kiện trước: người dùng đã đăng nhập (có JWT hợp lệ).
2. Nhập mật khẩu hiện tại + mật khẩu mới + xác nhận mật khẩu mới.
3. Hệ thống kiểm tra độ mạnh mật khẩu mới (ít nhất 8 ký tự, có chữ, có số, có ký tự đặc biệt).
4. Hệ thống xác minh mật khẩu hiện tại đúng.
5. Cập nhật mật khẩu mới (được băm lại trước khi lưu).
6. Điều kiện sau: mật khẩu cũ không còn dùng được; các JWT đã phát hành trước đó **vẫn còn hiệu lực** cho tới khi hết hạn 24 giờ (đổi mật khẩu không thu hồi token đang có).

### Luồng lỗi/ngoại lệ

- Thiếu username/password khi đăng nhập hoặc đăng ký → lỗi validate 400, liệt kê từng trường sai.
- Đăng ký username đã tồn tại → từ chối với thông báo "User already exists".
- Sai mật khẩu hiện tại khi đổi mật khẩu → 401.
- Mật khẩu mới không đạt độ mạnh yêu cầu → 400, liệt kê rõ từng tiêu chí chưa đạt.
- Lỗi hệ thống (DB lỗi, v.v.) khi đăng nhập/đăng ký/đổi mật khẩu → 500, thông báo lỗi chung, không lộ chi tiết nội bộ.
- Gọi route chỉ-admin mà không phải admin → 403.
- Gọi route ghi dữ liệu khi đang readonly → 403, xảy ra sớm nhất trong pipeline, trước cả bước xác thực danh tính.

## 5. Mô hình dữ liệu mức khái niệm

| Thực thể | Ý nghĩa | Trạng thái/Vòng đời chính | Quan hệ |
| --- | --- | --- | --- |
| Người dùng (User) | Tài khoản đăng nhập dashboard, gồm username, mật khẩu đã băm, cờ quyền admin | Được tạo qua đăng ký hoặc do admin tạo → tồn tại cho tới khi bị xoá; mật khẩu có thể đổi | Sở hữu server/group riêng tư; là chủ thể của JWT phát hành |
| JWT Token | Vé xác thực phiên đăng nhập, không lưu trữ server-side | Phát hành khi đăng nhập/đăng ký thành công → hết hạn sau 24 giờ hoặc mất hiệu lực nếu bí mật ký (JWT secret) đổi | Gắn với một người dùng tại thời điểm phát hành (không tự cập nhật nếu quyền người dùng đổi sau đó, cho tới khi đăng nhập lại) |
| Bearer Key (hệ thống) | Khoá tĩnh cấp cho tích hợp máy-với-máy, có thể bật/tắt, có phạm vi truy cập | Do admin tạo/bật/tắt/xoá; tồn tại độc lập với vòng đời người dùng | Một khoá có thể gắn với một owner (khoá cấp theo user) hoặc là khoá hệ thống dùng chung; chỉ khoá hệ thống phạm vi toàn quyền mới truy cập được dashboard API |
| Danh tính request (Request Identity) | Kết quả trung gian mà middleware xác thực gán vào mỗi request: gồm id/username/isAdmin, nguồn gốc (JWT / bearer key / guest ảo) | Tồn tại trong phạm vi một request, không lưu trữ | Được các tầng service dùng để lọc dữ liệu theo quyền sở hữu |
| Cấu hình hệ thống liên quan Auth (SystemConfig.routing) | Các cờ vận hành: bật/tắt bearer auth, `skipAuth`, tên header bearer, v.v. | Thay đổi bởi admin qua trang cài đặt, áp dụng ngay cho request kế tiếp | Ảnh hưởng trực tiếp tới cách middleware xác thực đánh giá |
| Cờ Readonly | Cấu hình toàn cục (biến môi trường), độc lập với đăng nhập | Cố định theo tiến trình đang chạy (đọc từ biến môi trường lúc khởi động) | Áp dụng cho mọi request bất kể danh tính |

## 6. Quy tắc nghiệp vụ

- Một request chỉ được coi là "đã xác thực" khi thoả đúng một trong ba nguồn: bearer key hệ thống toàn quyền hợp lệ, JWT hợp lệ, hoặc guest ảo khi bật skipAuth và không có token nào được gửi.
- Bearer key chỉ được chấp nhận cho API quản trị dashboard nếu đồng thời: tính năng bearer auth đang bật, có khoá đang bật khớp giá trị, khoá đó thuộc loại hệ thống (không phải khoá cấp cho user) và có phạm vi toàn quyền (không phải phạm vi giới hạn theo nhóm). Khoá phạm vi hẹp bị từ chối tuyệt đối ở lớp dashboard, dù giá trị token đúng — invariant này nhằm tránh một khoá được cấp giới hạn cho một agent/nhóm cụ thể lại vô tình có quyền quản trị toàn hệ thống.
- So khớp bearer token phải dùng so sánh an toàn (constant-time) để tránh rò rỉ thông tin qua thời gian phản hồi.
- skipAuth chỉ có tác dụng khi **hoàn toàn không có token nào** được gửi kèm; nếu client gửi kèm token (dù sai), hệ thống ưu tiên xác minh token đó và có thể từ chối truy cập ngay cả khi skipAuth đang bật — skipAuth không phải là "tắt xác thực hoàn toàn" mà là "cho phép truy cập ẩn danh khi không cố xác thực".
- skipAuth chỉ áp dụng cho các request tới nhóm API dashboard (`/api/...`); không tự động áp dụng cho các route khác.
- Guest ảo và bearer key hệ thống hợp lệ luôn có quyền admin (`isAdmin = true`) — không có khái niệm guest quyền hạn chế.
- Route gắn `requireAdmin` chỉ chấp nhận danh tính có `isAdmin = true`, không phân biệt nguồn gốc danh tính.
- Đăng ký tài khoản mới hiện không yêu cầu người gọi phải đăng nhập trước (route công khai), tài khoản mới luôn được tạo với `isAdmin = false`.
- Đăng ký chỉ ràng buộc mật khẩu tối thiểu 6 ký tự, **không** áp dụng bộ quy tắc độ mạnh mật khẩu (8 ký tự, chữ+số+ký tự đặc biệt) như khi đổi mật khẩu — đây là một sự không nhất quán đang tồn tại trong hệ thống, cần lưu ý khi đánh giá rủi ro.
- Chế độ readonly được đánh giá **trước** bước xác thực danh tính; một thao tác ghi bị chặn do readonly ngay cả khi người gọi có JWT admin hợp lệ.
- Whitelist ghi khi readonly hiện chỉ gồm nhóm path `/tools/` (ví dụ cho phép gọi thực thi tool ngay cả ở chế độ demo readonly); mọi path ghi khác đều bị chặn.
- JWT không bị thu hồi khi đổi mật khẩu hoặc khi admin xoá quyền của user — token cũ vẫn hợp lệ về mặt chữ ký cho tới khi hết hạn 24 giờ; đây là giới hạn cần biết khi đánh giá quy trình thu hồi quyền khẩn cấp.
- Nếu không cấu hình `JWT_SECRET` cố định, secret được sinh ngẫu nhiên mỗi lần khởi động tiến trình → mọi JWT đã phát hành trước đó mất hiệu lực sau khi restart; đây được coi là hành vi chấp nhận được cho môi trường dev nhưng là rủi ro vận hành cho production nếu không đặt biến môi trường.

## 7. Thiết kế trải nghiệm người dùng

- **Màn hình đăng nhập**: chỉ có form username/password (không có nút đăng nhập mạng xã hội dù một số chuỗi văn bản liên quan còn tồn tại trong file ngôn ngữ — không hiển thị ra giao diện). Có trạng thái loading khi đang gửi yêu cầu ("Đang đăng nhập..."), thông báo lỗi rõ ràng cho từng trường hợp: thiếu thông tin nhập, sai thông tin đăng nhập, không kết nối được máy chủ, hoặc lỗi không xác định.
- **Cảnh báo mật khẩu mặc định**: nếu tài khoản `admin` đăng nhập thành công bằng mật khẩu mặc định, một hộp thoại cảnh báo bảo mật hiện ra ngay, có lối tắt đi tới trang cài đặt để đổi mật khẩu.
- **Bỏ qua đăng nhập (skipAuth) ở phía giao diện**: trước khi hiển thị màn hình đăng nhập, frontend gọi một endpoint cấu hình công khai để biết trước hệ thống có đang bật skipAuth hay không; nếu có, giao diện coi như đã đăng nhập với một người dùng khách quyền admin, không hiển thị form đăng nhập.
- **Bảo vệ route ở frontend**: các trang yêu cầu đăng nhập sẽ tự động điều hướng người dùng chưa xác thực về trang đăng nhập, có ghi nhớ URL muốn quay lại sau khi đăng nhập thành công (chỉ chấp nhận URL nội bộ, chặn điều hướng ra domain khác).
- **Form đổi mật khẩu**: hiển thị gợi ý theo thời gian thực về các tiêu chí độ mạnh mật khẩu (đủ ký tự, có chữ, có số, có ký tự đặc biệt) khi người dùng gõ mật khẩu mới; báo lỗi rõ khi mật khẩu xác nhận không khớp; có trạng thái thành công riêng biệt sau khi đổi thành công.
- **Thông báo lỗi thiếu quyền**: khi gọi API bị từ chối do thiếu quyền admin hoặc do readonly, thông báo trả về đủ rõ để giao diện hiển thị cho người dùng biết lý do (không phải lỗi chung chung).

## 8. Tích hợp và phụ thuộc

- Phụ thuộc dữ liệu người dùng và bearer key: đọc/ghi qua tầng DAO (JSON file theo mặc định, hoặc PostgreSQL khi bật chế độ dùng cơ sở dữ liệu) — cùng một hợp đồng nghiệp vụ áp dụng cho cả hai chế độ lưu trữ.
- Phụ thuộc cấu hình hệ thống (`SystemConfig.routing`) để biết: có bật bearer auth hay không, có bật skipAuth hay không, tên header dùng cho bearer token. Thay đổi các cờ này có hiệu lực ngay từ request kế tiếp, không cần khởi động lại tiến trình.
- Middleware xác thực chạy trước hầu hết controller nghiệp vụ khác (server, group, người dùng, cài đặt, testing...) — mọi lỗi ở tầng này chặn hoàn toàn request đi tiếp, các tầng phía sau không cần tự kiểm tra lại danh tính cơ bản (nhưng một số controller có thêm kiểm tra quyền admin cục bộ cho hành động nhạy cảm hơn).
- Ngữ cảnh người dùng (được thiết lập ngay sau khi xác thực) là phụ thuộc ngầm của nhiều service khác (ví dụ lọc server/group theo quyền sở hữu) — nếu middleware xác thực không chạy hoặc chạy sai thứ tự, các service đó có thể nhận nhầm "không có người dùng" và áp dụng chính sách mặc định (thường là coi như truy cập ẩn danh, không có ngữ cảnh riêng).
- Endpoint cấu hình công khai (`/config`, `/public-config`) không yêu cầu xác thực, phục vụ cho bước khởi tạo giao diện phía frontend trước khi biết trạng thái đăng nhập.
- Không phụ thuộc bất kỳ nhà cung cấp danh tính (identity provider) bên ngoài nào ở thời điểm hiện tại.
- Khi dependency lưu trữ (DAO/DB) lỗi trong lúc đăng nhập/đăng ký/đổi mật khẩu, hệ thống trả lỗi máy chủ 500 chung, không để lộ chi tiết kỹ thuật, và không cấp token trong trường hợp lỗi.

## 9. Bảo mật và quyền hạn

- **Thứ tự ưu tiên xác thực** (áp dụng cho mọi request tới dashboard API): (1) readonly-guard chặn ghi sớm nhất nếu áp dụng → (2) bearer key hệ thống toàn quyền → (3) JWT hợp lệ → (4) guest ảo qua skipAuth (chỉ khi hoàn toàn không có token) → (5) từ chối. Thứ tự này là bất biến quan trọng: không được đảo bearer key và JWT, vì bearer key hợp lệ sẽ ghi đè hoàn toàn nhu cầu kiểm tra JWT.
- **Ai được xem/tạo/sửa/xoá/chạy thao tác**: người dùng đã xác thực nói chung được thao tác trên dữ liệu mình sở hữu hoặc dữ liệu công khai; chỉ admin (bất kể nguồn gốc: JWT admin, bearer key hệ thống, hay guest ảo) được thao tác trên các route đánh dấu chỉ-admin và trên dữ liệu của người dùng khác.
- **Dữ liệu nhạy cảm**: mật khẩu người dùng (luôn lưu dưới dạng băm, không bao giờ trả về client), giá trị bearer key, JWT secret. JWT payload mang username và cờ admin — không nên nhét thêm dữ liệu nhạy cảm khác vào payload vì JWT chỉ được ký, không được mã hoá nội dung (ai cũng giải mã đọc được payload nếu có token).
- **Rủi ro của skipAuth**: khi bật, **mọi request tới dashboard API không kèm token đều được coi là admin ẩn danh** — tương đương tắt xác thực hoàn toàn cho toàn bộ API quản trị (tạo/sửa/xoá server, group, người dùng, cấu hình hệ thống). Đây là cờ có mức rủi ro cao nhất trong toàn bộ module; chỉ nên bật trong môi trường mạng nội bộ tin cậy hoặc demo dữ liệu không nhạy cảm, tuyệt đối không bật trên một dashboard mở ra Internet công khai không kiểm soát truy cập ở lớp mạng.
- **Rủi ro của readonly bypass path**: whitelist ghi hiện tại (`/tools/`) cho phép request POST tới nhóm path này đi qua ngay cả khi readonly đang bật, với mục đích cho môi trường demo vẫn thực thi được tool. Điều này có nghĩa readonly **không phải là bảo đảm tuyệt đối "không có tác dụng phụ nào xảy ra"** — nếu tool được cấu hình có khả năng ghi dữ liệu ra ngoài (gọi API bên thứ ba, ghi file, v.v.), readonly ở tầng dashboard không ngăn được điều đó. Cần đánh giá riêng độ an toàn của các tool được expose khi bật readonly cho môi trường công khai.
- **Rủi ro khác cần lưu ý**: không có giới hạn số lần thử đăng nhập sai (không rate-limit riêng theo tài khoản, chỉ có rate-limit chung theo route xác thực ở tầng hạ tầng) — tăng rủi ro brute-force nếu không có lớp bảo vệ bổ sung; JWT không có cơ chế thu hồi sớm, đổi mật khẩu hoặc hạ quyền một user không làm mất hiệu lực các token đã phát hành trước đó cho tới khi tự hết hạn.
- **Audit log**: các sự kiện xác thực quan trọng (bearer auth thành công/thất bại, lý do từ chối khoá phạm vi hẹp) hiện được ghi ra log ứng dụng (console) kèm id/tên khoá — hữu ích cho điều tra sự cố, nhưng đây là log vận hành chung, không phải một audit trail có cấu trúc/tồn tại lâu dài dành riêng cho bảo mật.
- **Masking/redaction**: giá trị bearer key và mật khẩu không được trả về nguyên văn trong các API đọc cấu hình (chỉ băm hoặc ẩn); cần đảm bảo nguyên tắc này được giữ nhất quán ở mọi endpoint trả về thông tin người dùng/khoá.
- **Thao tác cần xác nhận/cảnh báo rõ ràng trước khi thực hiện**: bật skipAuth, bật/tắt readonly, tạo hoặc bật một bearer key phạm vi toàn quyền, đổi mật khẩu khỏi mật khẩu mặc định — nên có xác nhận hoặc cảnh báo rõ ràng trên giao diện quản trị vì tác động bảo mật rộng (hiện tại chỉ cảnh báo mật khẩu mặc định là có popup chuyên biệt; các cờ còn lại phụ thuộc vào UI trang cài đặt tự triển khai mức cảnh báo).
