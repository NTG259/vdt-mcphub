# Skill (địa chỉ riêng để đọc trực tiếp một skill)

> Tài liệu mô tả tính năng **đã triển khai**, mở rộng từ builtin-prompt loại `skill` hiện có (xem [[builtin-prompt]]). Phần "Hướng phát triển tiếp theo" ở cuối tài liệu là ý tưởng **chưa làm**.

## 1. Mục tiêu

Cho phép bất kỳ agent/hệ thống nào — kể cả agent chạy bên ngoài MCPHub, không phải MCP client đầy đủ — lấy được nội dung một skill chỉ bằng cách gọi đúng một địa chỉ (URL) cố định của skill đó, không cần thực hiện các bước bắt tay của giao thức MCP (kết nối, `prompts/list`, `prompts/get`).

- Giúp ai: agent/hệ thống bên ngoài muốn dùng lại một skill mà không cần cài đặt đầy đủ giao thức MCP; User và Admin muốn chia sẻ một địa chỉ để người khác lấy skill.
- Giải quyết vấn đề gì: trước đây skill chỉ lấy được qua `prompts/get` (đòi hỏi agent phải là MCP client thực sự, phải kết nối qua một Group).
- Kết quả mong muốn: mọi agent chỉ cần một địa chỉ cố định (`/skills/<name>`) là lấy được đúng nội dung skill mới nhất.
- Giá trị nghiệp vụ: giảm rào cản chia sẻ và tái sử dụng skill giữa nhiều agent/hệ thống khác nhau, không phụ thuộc vào việc agent phải implement đúng giao thức MCP chỉ để đọc một kịch bản.

## 2. Phạm vi

### Có làm

- Cấp cho mỗi skill một địa chỉ cố định `GET /skills/:name` (dùng đúng `name` — định danh phẳng hiện có của skill, không đổi định danh).
- Địa chỉ này **mở, không yêu cầu đăng nhập hay bearer key** — cùng triết lý "đã bật là công khai" như `prompts/list`/`prompts/get` hiện tại.
- Chỉ skill thoả cả ba điều kiện mới được phục vụ qua địa chỉ này: đúng loại `skill`, đang **bật** (`enabled`), và `visibility` là **public**. Thiếu một trong ba điều kiện, hoặc skill không tồn tại — trả lời giống hệt nhau (404 "Skill not found"), không tiết lộ thêm.
- Nội dung trả về là **đúng bản ghi skill dưới dạng JSON** (cùng cấu trúc dữ liệu đang dùng ở nơi khác trong hệ thống: id, tên, tiêu đề, mô tả, nội dung kịch bản, tham số, trạng thái, loại, danh sách URI resource đính kèm, tag, chủ sở hữu, chế độ hiển thị).
- Nếu người gọi truyền thêm tham số qua query string, hệ thống thay thế `{{tên_tham_số}}` trong nội dung kịch bản bằng giá trị tương ứng trước khi trả về — các trường khác của bản ghi giữ nguyên.
- Trên giao diện quản lý skill: nút **"Copy link"** — sao chép địa chỉ này vào clipboard; chỉ hiển thị khi skill đang bật và ở chế độ public (đúng điều kiện để địa chỉ thực sự truy cập được).
- Trên giao diện quản lý skill: nút **"Export .md"** — tải skill đang xem về máy dưới dạng file `.md` (tiêu đề, mô tả, tag, tham số, nội dung kịch bản gốc chưa render, danh sách tên/URI resource đính kèm — không kèm nội dung resource). Làm hoàn toàn ở phía giao diện, không gọi thêm API.

### Không làm

- Không cấp quyền gọi tool qua địa chỉ riêng của skill — chỉ trả nội dung; muốn gọi tool vẫn phải qua đúng luồng Group + giao thức MCP như hiện tại.
- Không đổi định danh skill sang dạng đường dẫn phân cấp (path) — vẫn dùng `name` (slug phẳng) như builtin-prompt hiện có. Xem mục "Hướng phát triển tiếp theo".
- Không kèm dấu thời điểm cập nhật gần nhất trong phản hồi (chưa hỗ trợ cache-invalidation cho bên gọi). Xem mục "Hướng phát triển tiếp theo".
- Không nhúng nội dung resource đính kèm vào phản hồi của địa chỉ riêng lẫn file export — chỉ liệt kê URI (địa chỉ riêng trả nguyên `resources: string[]` như bản ghi gốc; file export liệt kê tên/URI).
- Không chịu trách nhiệm việc agent bên ngoài có tự lưu (cache) lại nội dung đã lấy hay không — nằm ngoài phạm vi kiểm soát của MCPHub.
- Không thay đổi luồng "dùng skill làm kịch bản chạy Test Session" đã có ở [[test-session]] — đây chỉ là một cách lấy nội dung skill bổ sung.

## 3. Actor

- **User/Admin**: tạo, xem, sửa, xoá, bật/tắt skill của mình (cơ chế owner + visibility đã có sẵn từ builtin-prompt, không phải phần mới của tính năng này — xem [[builtin-prompt]]); trên giao diện quản lý, bấm "Copy link"/"Export .md" cho skill mình xem được.
- **Agent/hệ thống bên ngoài**: gọi `GET /skills/:name` (đã biết trước tên skill) để lấy nội dung, dùng làm ngữ cảnh cho việc của agent đó; không cần là MCP client đầy đủ, không cần xác thực.
- **MCP client**: vẫn tiếp tục lấy skill qua `prompts/list`/`prompts/get` như hiện tại — địa chỉ riêng là một đường lấy dữ liệu bổ sung, song song, không thay thế đường cũ.

## 4. Luồng nghiệp vụ

### Luồng chính — Agent bên ngoài lấy nội dung skill qua địa chỉ riêng

1. Agent (đã biết tên skill cần dùng) gọi `GET /skills/<name>`, có thể kèm tham số qua query string (ví dụ `?who=World`).
2. Hệ thống tra skill theo tên; nếu không tồn tại, không đúng loại `skill`, đang tắt, hoặc không phải `visibility: public` — trả 404 "Skill not found" (không phân biệt lý do).
3. Hệ thống thay thế các placeholder `{{tên_tham_số}}` trong nội dung kịch bản bằng giá trị được truyền qua query string (nếu có).
4. Hệ thống trả về nguyên bản ghi skill dưới dạng JSON, với trường nội dung kịch bản đã thay thế tham số.
5. Agent tự quyết định dùng nội dung này ngay, hoặc tự lưu lại (cache) để dùng cho lần sau — việc này nằm ngoài trách nhiệm của MCPHub.

### Luồng phụ — Copy link / Export .md từ giao diện quản lý

1. Người dùng mở màn hình quản lý skill, thấy skill mình được phép xem.
2. Nếu skill đang bật và ở chế độ public: bấm "Copy link" → địa chỉ `/skills/<name>` đầy đủ (kèm domain) được sao chép vào clipboard, có thông báo (toast) xác nhận.
3. Bấm "Export .md" (luôn hiển thị, không phụ thuộc trạng thái bật/tắt hay public/private) → trình duyệt tải ngay một file `.md` dựng từ đúng dữ liệu skill đang hiển thị trên trang, không gọi thêm request lên máy chủ.

### Luồng lỗi/ngoại lệ

- Gọi địa chỉ riêng với tên không tồn tại: trả 404 "Skill not found".
- Gọi địa chỉ riêng khi skill đang tắt, hoặc đang ở chế độ private, hoặc không phải loại `skill`: trả 404 "Skill not found" giống hệt trường hợp không tồn tại — không tiết lộ thêm.
- Truyền tham số qua query string nhưng không khớp tên placeholder nào trong kịch bản: tham số bị bỏ qua, nội dung kịch bản giữ nguyên các placeholder không khớp.
- Trong lúc MCPHub gặp sự cố/không phản hồi: mọi lời gọi tới địa chỉ riêng đều thất bại; skill không mất dữ liệu (vẫn còn nguyên trong lưu trữ của MCPHub), chỉ tạm thời không lấy được cho tới khi hệ thống hoạt động lại.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Skill (builtin-prompt loại `skill`) | Một kịch bản/kỹ năng, có thể lấy qua địa chỉ riêng hoặc qua `prompts/get` | Bật / Tắt; Public / Private | Nhiều-nhiều với Builtin Resource; thuộc về 1 chủ sở hữu; được Test Session tham chiếu khi dùng làm kịch bản test |

Không có thực thể dữ liệu mới nào được thêm cho tính năng này — địa chỉ riêng và các nút export/copy-link chỉ là một cách đọc/xuất thêm trên đúng bản ghi builtin-prompt đã có (xem [[builtin-prompt]] để biết đầy đủ các trường dữ liệu).

## 6. Quy tắc nghiệp vụ

- Chỉ skill đúng loại `skill`, đang bật, và ở chế độ `visibility: public` mới được phục vụ qua địa chỉ riêng; thiếu một điều kiện đều bị từ chối như nhau (404), không phân biệt lý do.
- Địa chỉ riêng không yêu cầu xác thực (không đăng nhập, không bearer key) — hễ skill thoả điều kiện ở trên là bất kỳ ai gọi đúng địa chỉ đều lấy được.
- Nội dung trả về là bản ghi skill nguyên vẹn ở dạng JSON; chỉ trường nội dung kịch bản được thay thế tham số theo query string truyền vào, các trường khác không đổi.
- Địa chỉ riêng không cấp quyền gọi tool — chỉ trả nội dung đọc; muốn gọi tool vẫn phải qua Group theo đúng giao thức MCP.
- Nút "Copy link" trên giao diện chỉ hiển thị khi skill đang bật và public — đảm bảo link được sao chép luôn là link thực sự truy cập được tại thời điểm sao chép.
- Nút "Export .md" hiển thị cho bất kỳ ai xem được chi tiết skill (theo đúng quyền xem hiện có của builtin-prompt), không phụ thuộc trạng thái bật/tắt hay public/private của skill đó, vì thao tác chỉ đọc dữ liệu đã hiển thị sẵn trên trang, không phải gọi qua địa chỉ riêng.
- Việc agent gọi vào địa chỉ riêng có tự lưu (cache) nội dung hay không là quyết định của agent đó; MCPHub không cam kết và không có cơ chế theo dõi việc này.

## 7. Quyền hạn và bảo mật

- Vì địa chỉ riêng của skill không có khoá truy cập, nội dung một khi skill đang bật và public được xem là **công khai với bất kỳ ai biết địa chỉ** — cần cân nhắc khi bật các skill có nội dung nhạy cảm.
- Quyền tạo/sửa/xoá/bật-tắt skill giữ nguyên như builtin-prompt hiện có (owner + visibility + quyền Admin) — tính năng này không mở thêm hay bớt quyền ghi nào, chỉ thêm một cách đọc.
- Nút "Copy link"/"Export .md" trên giao diện tuân theo đúng quyền xem chi tiết skill đã có sẵn (`canAccessOwnedItem`), không mở thêm quyền xem mới.

## 8. Tích hợp/phụ thuộc

- Kế thừa toàn bộ dữ liệu và quan hệ của builtin-prompt loại `skill` (xem [[builtin-prompt]]) — không có bảng/trường dữ liệu mới.
- Không phụ thuộc vào Group hay Sandbox Lease — địa chỉ riêng của skill chỉ trả nội dung, không đụng tới tool hay môi trường cách ly (xem [[sandbox-lease]]).
- Không ảnh hưởng tới luồng Test Session dùng skill làm kịch bản (xem [[test-session]]) — hai luồng độc lập, không chia sẻ code hay endpoint.

## 9. Tiêu chí chấp nhận

- Gọi `GET /skills/<name>` của một skill đang bật và public trả về đúng bản ghi skill dưới dạng JSON.
- Truyền tham số qua query string thay thế đúng các placeholder `{{tên_tham_số}}` tương ứng trong nội dung kịch bản trả về.
- Gọi `GET /skills/<name>` của một skill không tồn tại, đang tắt, hoặc đang private đều trả về 404 với cùng một thông điệp, không tiết lộ thêm.
- Gọi địa chỉ riêng không cần bất kỳ header xác thực nào.
- Trên giao diện quản lý skill, nút "Copy link" chỉ xuất hiện khi skill đang bật và public, và sao chép đúng địa chỉ `/skills/<name>` đầy đủ domain vào clipboard.
- Trên giao diện quản lý skill, nút "Export .md" tải được file `.md` đúng nội dung skill đang xem (tiêu đề, mô tả, tag, tham số, kịch bản gốc, danh sách tên/URI resource) mà không gọi thêm request lên backend.

## 10. Hướng phát triển tiếp theo (chưa làm)

Các ý tưởng từng được bàn nhưng **chưa triển khai**, giữ lại để cân nhắc sau:

- **Định danh dạng đường dẫn phân cấp**: thay `name` (slug phẳng) bằng một `path` phân cấp (ví dụ `team-a/xu-ly-hoa-don`) làm định danh chính — cho phép tổ chức skill theo nhóm/chủ đề. Đây là thay đổi lớn hơn (đổi định danh, đổi validation, đổi nơi tra cứu), rủi ro trung bình-cao vì hệ thống hiện không có cơ chế migration chính thức cho schema (xem đánh giá tác động đã thực hiện trước khi code phần địa chỉ riêng).
- **Dấu thời điểm cập nhật gần nhất trong phản hồi**: kèm `updatedAt` khi trả nội dung qua địa chỉ riêng, để agent gọi vào tự biết bản đã cache (nếu có) còn mới hay cần gọi lại. Hiện `updatedAt` chưa được DAO nào trả về (bị bỏ qua khi chuyển từ entity sang model dùng chung trong toàn hệ thống), nên cần sửa thêm ở tầng dữ liệu trước khi thêm vào phản hồi này.
