# Cấu hình hệ thống (System Configuration / sys-config)

## 1. Mục tiêu

Module "Cấu hình hệ thống" cung cấp một nơi tập trung để quản trị viên bật/tắt các "công tắc" vận hành ảnh hưởng tới toàn bộ MCPHub, mà không cần sửa file cấu hình thủ công hay khởi động lại tiến trình. Nó điều khiển:

- Các tuyến (route) MCP nào được phép truy cập (route toàn cục không cần group, route theo tên group).
- Có bắt buộc xác thực bằng bearer token cho các endpoint MCP hay không, và tên header dùng để nhận token đó.
- Có cho phép bỏ qua đăng nhập dashboard hay không (chế độ dành cho phát triển cục bộ).
- Giới hạn dung lượng body JSON mà server chấp nhận.
- Cấu hình registry cài đặt gói (npm, Python) dùng khi MCPHub tự cài server MCP dạng stdio, và base URL công khai dùng cho OAuth callback / thẻ chia sẻ group.
- Có nén bớt kết quả trả về của tool (giảm token) hay không, và theo chiến lược nào.
- Ký tự phân tách giữa tên server và tên tool/prompt khi hiển thị cho client.
- Có tự động "hồi phục" (rebuild) phiên làm việc (session) MCP khi tiến trình bị khởi động lại hay không.

Người dùng cần tính năng này: quản trị viên hệ thống (admin) vận hành một instance MCPHub dùng chung cho nhiều người/nhiều nhóm. Kết quả mong muốn: admin có thể điều chỉnh hành vi bảo mật, hiệu năng và tương thích của toàn hub ngay trên giao diện, thay đổi có hiệu lực gần như tức thời cho các request tiếp theo. Giá trị nghiệp vụ: giảm rủi ro vận hành (không phải sửa file JSON tay, không cần restart), cho phép mỗi triển khai tự điều chỉnh mức độ bảo mật phù hợp với môi trường (dev/nội bộ/production).

## 2. Phạm vi

### Có làm

- Lưu trữ một bản ghi cấu hình hệ thống duy nhất (singleton), gồm các nhóm: định tuyến (routing), cài đặt (install), nén kết quả tool (toolResultCompression), ký tự phân tách tên (nameSeparator), cấu hình OAuth server nội bộ (oauthServer), bật/tắt tự phục hồi phiên (enableSessionRebuild).
- Cho phép đọc cấu hình hiện tại và cập nhật từng phần (chỉ gửi trường cần đổi, các trường khác giữ nguyên).
- Cho phép reset cấu hình về mặc định (ở tầng DAO).
- Cung cấp một endpoint công khai (không cần đăng nhập) để frontend biết có nên bỏ qua màn hình đăng nhập hay không.
- Áp dụng cấu hình ngay cho các request kế tiếp thông qua một lớp cache trong bộ nhớ, đồng bộ với dữ liệu lưu trữ bền vững (file JSON hoặc PostgreSQL).
- Hoạt động đồng nhất ở cả hai chế độ lưu trữ: file `mcp_settings.json` (mặc định) và PostgreSQL (khi bật `USE_DB=true`).

### Không làm

- Không quản lý cấu hình riêng theo từng server MCP hay từng group (đó là phạm vi của module server/group).
- Không quản lý danh sách bearer key cụ thể (chỉ bật/tắt yêu cầu bearer auth nói chung; danh sách key là một module riêng).
- Không cung cấp UI quản trị cho phần cấu hình OAuth server nội bộ (`oauthServer`) — trường này tồn tại trong schema và có thể cập nhật qua API, nhưng qua rà soát mã nguồn không thấy nơi nào trong logic runtime hiện tại đọc/sử dụng giá trị này (khả năng là phần còn sót lại của một tính năng OAuth authorization server đã được tái cấu trúc/loại bỏ một phần).
- Không có cơ chế versioning/audit log riêng cho lịch sử thay đổi cấu hình hệ thống.
- Không giới hạn tần suất (rate limit) riêng cho việc thay đổi cấu hình, ngoài rate limit chung áp dụng cho mọi API đã xác thực.

## 3. Actor

- **Admin**: actor chính. Trên giao diện, chỉ tài khoản có quyền admin mới nhìn thấy các khối cấu hình định tuyến, cài đặt, hệ thống và bearer auth (được ẩn/hiện theo quyền `settings:*`). Admin là người duy nhất được thiết kế để thay đổi các công tắc này.
- **User (người dùng thường)**: không thấy các khối cấu hình hệ thống trên giao diện; khi gọi API lấy toàn bộ settings, hệ thống chỉ trả về cho họ một phần rất hẹp của cấu hình (base URL cài đặt) cùng các bearer key thuộc sở hữu của chính họ, các trường còn lại bị lược bỏ.
- **Guest (khách, khi bật "Skip Authentication")**: không phải đăng nhập, nhưng được gán ngay quyền admin đầy đủ trên dashboard nếu cờ `skipAuth` đang bật — xem chi tiết rủi ro ở mục Bảo mật.
- **Operator/hệ thống nội bộ (tiến trình khởi động MCPHub)**: đọc cấu hình một lần khi khởi động (nạp cache) và các module vận hành khác (xác thực, định tuyến MCP, cài đặt server, nén kết quả tool) đọc cấu hình này liên tục trong quá trình xử lý request để quyết định hành vi.
- **External system (MCP client bên ngoài)**: chịu tác động gián tiếp — hành vi kết nối của client (có cần bearer token không, route nào khả dụng, giới hạn kích thước body) phụ thuộc vào cấu hình do admin thiết lập, nhưng client không tự thay đổi được cấu hình này.

## 4. Luồng nghiệp vụ

### Luồng chính — Admin xem và cập nhật cấu hình hệ thống

1. Admin đăng nhập dashboard, mở trang Cài đặt (Settings). Trang gọi API lấy toàn bộ settings để hiển thị giá trị hiện tại của các khối cấu hình (định tuyến, cài đặt registry, nén kết quả tool, ký tự phân tách, bật tự phục hồi session, khoá bearer).
2. Nếu chưa từng có cấu hình nào được lưu, hệ thống coi như đang dùng bộ giá trị mặc định an toàn (route toàn cục bật, route theo tên group bật, bearer auth bật, `skipAuth` tắt, giới hạn body 1mb, nén kết quả tool tắt...).
3. Admin bật/tắt một công tắc hoặc sửa một giá trị (ví dụ tắt "Skip Authentication", đổi header nhận bearer token, đổi registry npm nội bộ, bật nén kết quả tool, đổi ký tự phân tách tên, bật tự phục hồi session).
4. Hệ thống xác thực dữ liệu gửi lên hợp lệ (đúng kiểu boolean/string/number, chuỗi rỗng bị loại, số phải dương...). Nếu không có trường hợp lệ nào trong yêu cầu, yêu cầu bị từ chối.
5. Hệ thống hợp nhất (merge) giá trị mới vào cấu hình hiện có theo từng nhóm — chỉ nhóm/field được gửi lên mới bị ghi đè, các nhóm khác giữ nguyên.
6. Cấu hình mới được lưu bền vững (vào file `mcp_settings.json` hoặc bảng cấu hình trong PostgreSQL, tuỳ chế độ vận hành) và đồng thời được nạp lại vào bộ nhớ đệm (cache) để các request tiếp theo trong cùng tiến trình dùng ngay giá trị mới mà không cần đọc lại từ đĩa/CSDL.
7. Dashboard hiển thị lại giá trị đã lưu và thông báo thành công. Các hành vi liên quan (xác thực MCP, định tuyến, cài đặt gói, nén kết quả tool, ký tự phân tách tên) áp dụng giá trị mới ngay từ request kế tiếp.

### Luồng phụ — Frontend kiểm tra có nên bỏ qua đăng nhập không

1. Khi ứng dụng dashboard khởi động, trước khi hiển thị màn hình đăng nhập, frontend gọi một endpoint công khai (không cần token) để hỏi cờ `skipAuth` hiện tại.
2. Nếu `skipAuth` đang bật, frontend coi như người dùng đã đăng nhập với một tài khoản khách có quyền admin đầy đủ, bỏ qua hẳn màn hình đăng nhập.
3. Nếu tắt, luồng đăng nhập bình thường diễn ra.

### Luồng lỗi/ngoại lệ

- **Payload không hợp lệ**: nếu yêu cầu cập nhật không chứa bất kỳ trường hợp lệ nào ở mọi nhóm cấu hình, hệ thống trả lỗi "Invalid system configuration provided" và không lưu gì.
- **Route toàn cục bị tắt**: khi client MCP kết nối không chỉ định group trong khi `enableGlobalRoute` đang tắt, hệ thống từ chối với thông báo yêu cầu chỉ định group ID.
- **Bearer auth tắt nhưng client vẫn gửi token / không gửi token**: nếu `enableBearerAuth` tắt, hệ thống bỏ qua hoàn toàn việc kiểm tra bearer key (coi như không xác thực theo kênh này); MCPHub sẽ chuyển sang cơ chế xác thực khác (JWT/`skipAuth`) nếu có.
- **Route theo tên group bị tắt**: khi client dùng tên group thay vì ID group để kết nối trong khi `enableGroupNameRoute` đang tắt, hệ thống không khớp được group theo tên và coi như group không tồn tại.
- **Lưu cấu hình thất bại** (ví dụ lỗi ghi file/CSDL): hệ thống trả lỗi 500 "Failed to save system configuration", cấu hình trong bộ nhớ đệm không được cập nhật, giữ nguyên giá trị cũ.
- **Dependency (đăng ký npm/python) không khả dụng khi cài server**: đây là rủi ro vận hành gián tiếp — nếu admin trỏ `install.pythonIndexUrl`/`install.npmRegistry` sai hoặc registry nội bộ không khả dụng, các server MCP dạng stdio cài qua `uvx/uv/python`/`npm/npx/pnpm/yarn/node` sẽ không cài đặt được gói, nhưng bản thân module cấu hình không kiểm tra tính khả dụng của registry tại thời điểm lưu.

## 5. Thực thể và dữ liệu

| Thực thể / nhóm dữ liệu | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Cấu hình hệ thống (singleton) | Bản ghi cấu hình duy nhất cho toàn hub, luôn tồn tại đúng một bản ghi (ở chế độ CSDL, khoá là `default`); ở chế độ file, là một khối `systemConfig` trong `mcp_settings.json` | Tồn tại / được tự tạo với giá trị rỗng nếu chưa có | Không có khoá ngoại tới thực thể khác; được nhiều module khác (xác thực, định tuyến MCP, cài đặt server, nén kết quả tool) đọc để quyết định hành vi |
| Nhóm Định tuyến (routing) | Bật/tắt các đường vào MCP và cơ chế xác thực liên quan | Bật/tắt độc lập theo từng cờ | Ảnh hưởng trực tiếp tới module xác thực (auth) và module kết nối MCP (sse/streamable HTTP) |
| Nhóm Cài đặt (install) | Cấu hình registry cài gói và base URL công khai của hub | Có thể để trống (dùng registry mặc định của hệ điều hành/công cụ) | Ảnh hưởng tới quá trình cài đặt server MCP dạng stdio và tới việc sinh URL OAuth/OpenAPI |
| Nhóm Nén kết quả tool (toolResultCompression) | Bật/tắt và cấu hình chiến lược rút gọn nội dung văn bản lớn trả về từ tool trước khi gửi cho client MCP | Bật/tắt, có ngưỡng số (token tối thiểu để nén, ngân sách token đầu ra) và chiến lược (auto/json/log/search/diff/text) | Ảnh hưởng tới nội dung phản hồi tool của mọi server MCP |
| Ký tự phân tách tên (nameSeparator) | Ký tự dùng ghép `tên-server` + `tên-tool/prompt` khi hiển thị cho client MCP | Một chuỗi ngắn, mặc định `-` | Ảnh hưởng tới cách đặt tên tool hiển thị ra ngoài, đặc biệt với các server chạy theo hình thức "hosted runtime" |
| Cấu hình OAuth server nội bộ (oauthServer) | Các tham số cho một OAuth authorization server tích hợp trong MCPHub (thời hạn access/refresh token, mã ủy quyền, có yêu cầu client secret/state không, danh sách scope, đăng ký client động) | Có thể để trống; hiện chưa thấy được tiêu thụ bởi logic runtime nào khác ngoài chính API cập nhật | Về mặt schema thuộc cấu hình hệ thống, nhưng chưa xác định được module tiêu thụ trong mã nguồn hiện tại |
| Cờ tự phục hồi phiên (enableSessionRebuild) | Bật/tắt việc tự động tạo lại phiên MCP khi tiến trình khởi động lại nhưng client vẫn gửi kèm session ID cũ | Bật/tắt, mặc định tắt | Ảnh hưởng tới trải nghiệm kết nối liên tục của client MCP khi hub khởi động lại |

Về vòng đời: cấu hình hệ thống không có trạng thái "nháp/đã duyệt" — mọi thay đổi có hiệu lực ngay khi lưu thành công. Không có cơ chế xoá cấu hình, chỉ có "reset về mặc định" ở tầng lưu trữ.

## 6. Quy tắc nghiệp vụ

**Bất biến (invariant) chung**

- Chỉ tồn tại đúng một bản ghi cấu hình hệ thống cho toàn hub (mô hình singleton); không có khái niệm cấu hình theo user hay theo server ở đây.
- Cập nhật là **hợp nhất từng phần theo nhóm**: gửi lên nhóm nào thì chỉ nhóm/trường đó bị thay đổi, các nhóm/trường khác giữ nguyên giá trị đang lưu — admin không cần gửi lại toàn bộ cấu hình mỗi lần chỉnh một mục.
- Một yêu cầu cập nhật phải chứa ít nhất một trường hợp lệ ở một trong các nhóm (routing, install, toolResultCompression, nameSeparator, enableSessionRebuild, oauthServer); nếu không, yêu cầu bị từ chối toàn bộ.
- Sau khi lưu thành công, bộ nhớ đệm cấu hình trong tiến trình được cập nhật ngay lập tức để các request tiếp theo dùng giá trị mới mà không cần đọc lại nguồn lưu trữ bền vững.

**Các cờ/nhóm cấu hình quan trọng và tác động**

- `routing.enableGlobalRoute` (mặc định bật): cho phép hay từ chối kết nối vào route MCP toàn cục (không chỉ định group). Khi tắt, mọi client phải chỉ định group ID mới kết nối được.
- `routing.enableGroupNameRoute` (mặc định bật): cho phép định tuyến bằng **tên** group thay vì chỉ bằng ID group. Khi tắt, việc tra group theo tên bị vô hiệu — client bắt buộc dùng ID.
- `routing.enableBearerAuth` (mặc định bật): bắt buộc các request tới endpoint MCP phải có bearer token hợp lệ khớp với một trong các bearer key đang bật. Khi tắt, lớp xác thực bearer bị bỏ qua hoàn toàn cho các endpoint MCP.
- `routing.bearerAuthHeaderName` (mặc định `Authorization`): tên header dùng để đọc bearer token. Cho phép đổi sang header khác trong trường hợp header `Authorization` mặc định đã bị một lớp trung gian (reverse proxy, gateway) sử dụng cho mục đích khác.
- `routing.jsonBodyLimit` (mặc định `1mb`): giới hạn kích thước body JSON mà Express chấp nhận, áp dụng cho toàn bộ API kể cả tải lên schema OpenAPI. Giá trị quá nhỏ có thể khiến các yêu cầu hợp lệ (ví dụ upload cấu hình lớn) bị từ chối; giá trị quá lớn tăng rủi ro bị lạm dụng để gửi payload khổng lồ.
- `routing.skipAuth` (mặc định tắt): cho phép bỏ qua đăng nhập dashboard — người dùng chưa đăng nhập được gán thẳng vai trò khách với quyền admin đầy đủ trên các API quản trị (không ảnh hưởng tới xác thực của endpoint MCP, vốn vẫn do `enableBearerAuth`/bearer key kiểm soát riêng).
- `install.pythonIndexUrl` / `install.npmRegistry`: registry dùng khi MCPHub tự cài server MCP chạy qua `uvx/uv/python` hoặc `npm/npx/pnpm/yarn/node`. Chỉ áp dụng cho server chạy theo kiểu tiến trình con (stdio), không áp dụng cho server SSE/HTTP từ xa.
- `install.baseUrl` (mặc định `http://localhost:3000`): base URL công khai dùng khi sinh URL cho callback OAuth, cho thẻ chia sẻ group, và cho URL server trong tài liệu OpenAPI được sinh tự động.
- `toolResultCompression.enabled` (mặc định tắt), `minTokens` (mặc định 2000), `maxOutputTokens` (mặc định 1200), `strategy` (mặc định `auto`, các giá trị hợp lệ: auto/json/log/search/diff/text): chỉ nén các khối văn bản có kích thước ước tính (số token) từ `minTokens` trở lên, cố gắng đưa về không quá `maxOutputTokens`. Giá trị số phải là số dương hữu hạn, nếu không hợp lệ sẽ bị bỏ qua (giữ giá trị cũ); chiến lược không hợp lệ tự động rơi về `auto`.
- `nameSeparator` (mặc định `-`, giới hạn 5 ký tự trên giao diện): ký tự nối giữa tên server và tên tool/prompt hiển thị ra ngoài cho client MCP.
- `enableSessionRebuild` (mặc định tắt): khi bật, nếu client gửi kèm session ID của một phiên MCP đã mất do tiến trình khởi động lại, hệ thống sẽ âm thầm tạo lại phiên tương ứng thay vì báo lỗi phiên không tồn tại.
- `oauthServer.*`: các tham số thời hạn token, yêu cầu client secret/state, danh sách scope cho phép, và đăng ký client động — được lưu và có thể cập nhật qua API, nhưng theo rà soát mã nguồn hiện chưa có nơi nào trong luồng xử lý runtime tiêu thụ các giá trị này.

**Quy tắc phân quyền (theo thiết kế giao diện và theo API đọc dữ liệu)**

- Trên giao diện, chỉ admin nhìn thấy và thao tác được với các khối cấu hình định tuyến, cài đặt, hệ thống; người dùng thường không thấy các khối này.
- Khi gọi API lấy toàn bộ settings, người dùng không phải admin chỉ nhận được một phần rất hẹp của cấu hình hệ thống (base URL cài đặt), toàn bộ phần còn lại (routing, bearer auth, nén kết quả tool, nameSeparator, oauthServer...) bị lược bỏ khỏi phản hồi.

## 7. Quyền hạn và bảo mật

- **Ai được xem**: endpoint đọc cấu hình đầy đủ yêu cầu đã đăng nhập; với người dùng không phải admin, phản hồi bị lọc chỉ còn base URL cài đặt và các bearer key do chính họ sở hữu — các cờ nhạy cảm (bearer auth, skipAuth, registry cài đặt, nameSeparator, oauthServer...) không bị lộ cho người dùng thường qua API này.
- **Ai được sửa — điểm cần lưu ý về mặt bảo mật**: endpoint cập nhật cấu hình hệ thống chỉ yêu cầu request đã được xác thực (có JWT hoặc bearer key hợp lệ), **không có bước kiểm tra rõ ràng quyền admin** trong tầng xử lý của endpoint này — khác với một endpoint nhạy cảm khác cùng nhóm (xoá cache cài đặt) vốn có kiểm tra rõ ràng và từ chối với thông báo "Only admins can..." nếu người gọi không phải admin. Việc chỉ admin mới thấy/sửa được các khối cấu hình này hiện chủ yếu được đảm bảo ở giao diện (ẩn UI theo quyền), là kiểm soát phía client — nếu một người dùng thường tự gọi thẳng API cập nhật cấu hình hệ thống, về mặt mã nguồn không có rào chắn phía máy chủ ngăn họ thay đổi các công tắc toàn hub (bao gồm cả việc tự tắt bearer auth hoặc bật `skipAuth`). Đây là điểm nên được xác nhận/khắc phục ở tầng API.
- **Rủi ro khi bật `skipAuth`**: theo đúng mô tả trong giao diện, bật cờ này cho phép truy cập dashboard mà không cần đăng nhập, và người dùng chưa xác thực sẽ được cấp quyền admin đầy đủ (tài khoản khách "guest" với `isAdmin: true`) cho các API quản trị (không ảnh hưởng riêng tới xác thực của endpoint MCP). Đây là cấu hình chỉ nên dùng trong môi trường phát triển cục bộ (dev local); bật trong môi trường production tương đương với việc mở toàn bộ quyền quản trị dashboard cho bất kỳ ai truy cập được vào địa chỉ mạng của hub.
- **Rủi ro khi tắt `enableBearerAuth`**: tắt cờ này loại bỏ hoàn toàn yêu cầu bearer token cho các endpoint MCP (kết nối SSE/Streamable HTTP tới server/group). Nếu không có lớp xác thực khác thay thế ở biên mạng, các endpoint MCP sẽ mở công khai. Cờ này mặc định bật ("default on") theo đúng mô tả trong giao diện, ngụ ý đây là trạng thái an toàn được khuyến nghị.
- **Dữ liệu nhạy cảm và việc che dữ liệu (masking)**: khi xuất cấu hình đầy đủ (export MCP settings) cho mục đích sao lưu/di chuyển, hệ thống chủ động loại bỏ mật khẩu người dùng và loại bỏ giá trị token của bearer key khỏi bản xuất; ở API lấy toàn bộ settings dùng cho trang cài đặt, token bearer key cũng được rút gọn hiển thị (chỉ hiện vài ký tự đầu/cuối) thay vì trả nguyên văn.
- **Hành động cần xác nhận trước khi thực hiện**: trên giao diện, thao tác "Xoá cache cài đặt" (clear npm/uv cache) yêu cầu người dùng xác nhận qua hộp thoại cảnh báo trước khi thực hiện, vì có thể khiến các server phải tải lại gói ở lần khởi động kế tiếp. Các thay đổi cờ bật/tắt khác (route, bearer auth, skipAuth, nén kết quả tool, tự phục hồi session) được áp dụng ngay khi bấm nút mà không có bước xác nhận bổ sung, dù đây là các thay đổi ảnh hưởng toàn hub.
- **Audit log**: không có cơ chế ghi log lịch sử ai đã thay đổi cấu hình hệ thống, thay đổi gì, vào lúc nào, ở phạm vi module này.

## 8. Tích hợp/phụ thuộc

- **Module xác thực (auth)**: đọc `routing.enableBearerAuth`, `routing.bearerAuthHeaderName`, `routing.skipAuth` trên mỗi request tới API quản trị để quyết định có yêu cầu token hay không, header nào chứa token, và có cho phép người dùng khách truy cập với quyền admin hay không.
- **Module kết nối MCP (SSE/Streamable HTTP) và module group**: đọc `routing.enableGlobalRoute` và `routing.enableGroupNameRoute` trên mỗi lần thiết lập kết nối để quyết định route toàn cục/route theo tên group có được phép hay không; đọc `enableSessionRebuild` để quyết định có tự tạo lại phiên khi session ID cũ không còn tồn tại hay không.
- **Middleware xử lý request chung**: đọc `routing.jsonBodyLimit` để cấu hình giới hạn kích thước body JSON cho phần lớn các route (trừ các route stream MCP).
- **Module cài đặt/khởi chạy server MCP (stdio)**: đọc `install.pythonIndexUrl` và `install.npmRegistry` mỗi khi khởi chạy một server MCP chạy qua `uvx/uv/python` hoặc `npm/npx/pnpm/yarn/node`, để trỏ registry cài gói phù hợp (ví dụ registry nội bộ trong mạng doanh nghiệp).
- **Module sinh URL công khai (OAuth callback, tài liệu OpenAPI, thẻ chia sẻ group)**: đọc `install.baseUrl` làm base URL mặc định khi không có URL cụ thể nào khác được truyền vào.
- **Module nén kết quả tool**: đọc `toolResultCompression.*` cho mỗi kết quả trả về từ tool để quyết định có nén hay không và nén theo chiến lược nào; ưu tiên đọc từ bộ nhớ đệm trong tiến trình, chỉ truy vấn lại nguồn lưu trữ bền vững nếu bộ nhớ đệm chưa có dữ liệu.
- **Module đặt tên tool cho "hosted runtime"**: đọc `nameSeparator` để ghép/tách tiền tố tên server khỏi tên tool khi hiển thị hoặc khi nhận yêu cầu từ client.
- **Tiến trình khởi động hub**: nạp toàn bộ cấu hình hệ thống vào bộ nhớ đệm ngay khi khởi động, trước khi bắt đầu phục vụ request, để tránh có request đầu tiên phải chờ đọc nguồn lưu trữ bền vững.
- **Hai nguồn lưu trữ bền vững song song (không đồng thời)**: mặc định cấu hình nằm trong file `mcp_settings.json` (khối `systemConfig`); khi vận hành ở chế độ PostgreSQL, cấu hình nằm trong một bảng riêng với đúng một bản ghi khoá cố định, tự tạo với giá trị mặc định nếu chưa tồn tại. Toàn bộ các module tiêu thụ ở trên đều thao tác qua một lớp truy cập dữ liệu chung, không cần biết đang chạy ở chế độ nào.
- **Điều gì xảy ra khi dependency lỗi**: nếu việc đọc cấu hình từ nguồn lưu trữ bền vững gặp lỗi (file hỏng, mất kết nối CSDL), các module tiêu thụ có xu hướng dùng lại giá trị mặc định an toàn đã hard-code (ví dụ route bật, bearer auth bật, `skipAuth` tắt) thay vì làm sập toàn bộ luồng xử lý request; riêng thao tác lưu cấu hình mới sẽ báo lỗi rõ ràng cho admin và không cập nhật bộ nhớ đệm.
- **Giới hạn tích hợp**: registry cài đặt (`install.pythonIndexUrl`/`npmRegistry`) chỉ áp dụng cho server chạy dạng tiến trình con cục bộ, không áp dụng cho server kết nối qua SSE/HTTP từ xa hay server chạy trên hạ tầng hosted bên ngoài.

## 9. Tiêu chí chấp nhận

- Đọc cấu hình hệ thống trả về đúng giá trị đang lưu, và trả về bộ giá trị mặc định hợp lý khi chưa từng có cấu hình nào được lưu (không được để trống/`undefined` gây lỗi ở các module tiêu thụ).
- Cập nhật một phần (chỉ gửi một nhóm/một trường) không được làm mất giá trị của các nhóm/trường khác đang lưu.
- Yêu cầu cập nhật không có trường hợp lệ nào phải bị từ chối rõ ràng, không được lưu cấu hình rỗng đè lên cấu hình cũ.
- Sau khi lưu thành công, các request MCP/API tiếp theo trong cùng tiến trình phải phản ánh đúng giá trị mới (route bị tắt phải bị chặn ngay, bearer auth bị tắt phải ngưng yêu cầu token ngay) mà không cần khởi động lại hub.
- Bật `skipAuth` phải cho phép truy cập dashboard không cần đăng nhập với quyền admin; tắt lại phải khôi phục yêu cầu đăng nhập bình thường.
- Endpoint công khai kiểm tra `skipAuth` phải hoạt động được mà không cần token, và không được lộ thêm dữ liệu nhạy cảm ngoài cờ `skipAuth` và tập quyền tối thiểu cần thiết để dựng giao diện.
- Khi xuất cấu hình để sao lưu, mật khẩu người dùng và token bearer key đầy đủ không được xuất hiện trong dữ liệu xuất ra.
- Hành vi phải nhất quán giữa hai chế độ lưu trữ (file JSON và PostgreSQL) — cùng một thao tác cập nhật phải cho ra cùng một kết quả đọc lại, bất kể chế độ nào đang được bật.
- Giá trị số (ngưỡng token nén, ngân sách token đầu ra) không hợp lệ (không phải số dương) phải bị từ chối/bỏ qua thay vì được lưu và gây lỗi ở bước xử lý sau (nén kết quả tool).
- Cần làm rõ và/hoặc bổ sung kiểm soát quyền admin ở tầng máy chủ cho thao tác cập nhật cấu hình hệ thống, để việc phân quyền không chỉ dựa vào việc ẩn/hiện trên giao diện.
