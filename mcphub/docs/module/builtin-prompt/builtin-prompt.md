# Builtin Prompt (Prompt & Skill có sẵn của MCPHub)

## 1. Mục tiêu

MCPHub cho phép admin định nghĩa sẵn các prompt do chính hệ thống sở hữu — không gắn với bất kỳ MCP server upstream nào — và expose các prompt này ra ngoài qua giao thức MCP chuẩn (`prompts/list`, `prompts/get`) để mọi MCP client (Claude Desktop, IDE, agent...) có thể liệt kê và sử dụng như một prompt bình thường.

Có hai dạng builtin prompt:

- **Template**: prompt tĩnh, dùng làm boilerplate/system prompt tái sử dụng, mặc định được bật ngay khi tạo.
- **Skill**: prompt mô tả một "kỹ năng" (kịch bản) đầy đủ hơn — bắt buộc có tiêu đề hiển thị, mặc định bị tắt cho tới khi admin chủ động bật, và có thể được dùng làm kịch bản kiểm thử tự động cho một agent (thông qua module Test Session).

Kết quả mong muốn: admin xây dựng được một thư viện prompt/kỹ năng dùng chung cho toàn bộ hệ thống, không phụ thuộc vào việc server MCP nào đang online, đồng thời có thể kiểm chứng chất lượng của một skill bằng cách chạy thử trước khi đưa vào sử dụng thật.

Giá trị nghiệp vụ: chuẩn hoá các prompt/hướng dẫn dùng chung (tránh copy-paste giữa nhiều client), tách biệt rõ prompt do hệ thống quản lý với prompt do từng MCP server cung cấp, và cho phép kiểm thử một skill với bộ công cụ (tool) thật của một nhóm server trước khi công bố.

## 2. Phạm vi

### Có làm

- Quản lý vòng đời builtin prompt: tạo, xem danh sách, xem chi tiết, sửa, xoá.
- Phân loại prompt theo `type`: `template` (mặc định) hoặc `skill`.
- Hỗ trợ template có biến dạng `{{tên_biến}}`, đi kèm danh sách `arguments` mô tả từng biến (tên, tiêu đề, mô tả, bắt buộc hay không).
- Gắn kèm nhiều builtin resource cho một prompt (tài liệu hướng dẫn, safety policy...) qua quan hệ nhiều-nhiều.
- Gắn tag để phân loại, tìm kiếm skill.
- Bật/tắt từng prompt độc lập; chỉ prompt đang bật mới được expose ra MCP client.
- Ràng buộc dữ liệu: không cho bật skill nếu resource đính kèm đang bị tắt; không cho xoá/tắt resource đang được skill đang-bật tham chiếu (được kiểm soát ở phía module Builtin Resource).
- Dùng skill làm kịch bản chạy test tự động với một agent, trong phạm vi công cụ của một group cụ thể (điều phối bởi module Test Session).

### Không làm

- Không quản lý prompt của các MCP server upstream (đó là một luồng riêng: server tự khai báo prompt, admin chỉ bật/tắt hoặc ghi đè mô tả).
- Không thực thi hay diễn giải logic nghiệp vụ bên trong template — việc "render" chỉ đơn thuần là thay thế chuỗi `{{biến}}`.
- Không tự sinh nội dung template hộ admin.
- Tài liệu này không đi vào quy trình chạy test chi tiết (agent nào, sandbox nào) — phần đó thuộc tài liệu module Test Session; ở đây chỉ mô tả điểm giao giữa hai module.

## 3. Actor

- **Admin**: toàn quyền tạo, sửa, xoá, bật/tắt builtin prompt và skill; là actor duy nhất được phép ghi.
- **User (đã đăng nhập, không phải admin)**: chỉ được xem danh sách/chi tiết builtin prompt (không được tạo/sửa/xoá).
- **MCP client (hệ thống ngoài)**: gọi vào MCPHub qua giao thức MCP để liệt kê (`prompts/list`) và lấy nội dung (`prompts/get`) của các prompt đang bật; không phân biệt được prompt này là builtin hay đến từ server upstream.
- **Test Session (hệ thống nội bộ khác)**: đọc một skill đã bật để làm kịch bản chạy thử tự động với một mô hình/agent, không chỉnh sửa builtin prompt.

## 4. Luồng nghiệp vụ

### Luồng chính — Tạo và công bố một prompt/skill

1. Admin nhập tên định danh (slug chữ thường, số, dấu gạch ngang), nội dung template, và tuỳ chọn: tiêu đề, mô tả, danh sách `arguments`, danh sách resource đính kèm, tag, trạng thái bật/tắt.
2. Hệ thống kiểm tra tính hợp lệ của toàn bộ dữ liệu (xem mục 6).
3. Nếu là `skill`, hệ thống bắt buộc phải có tiêu đề và mặc định tạo ở trạng thái tắt, trừ khi admin chỉ định rõ.
4. Nếu prompt được tạo ở trạng thái bật và có đính kèm resource, hệ thống kiểm tra toàn bộ resource đính kèm đang ở trạng thái bật; nếu có resource bị tắt thì từ chối tạo.
5. Prompt được lưu lại và ngay lập tức (nếu đang bật) xuất hiện trong danh sách `prompts/list` mà MCP client nhìn thấy.
6. Khi client gọi `prompts/get` với tên prompt và truyền tham số, hệ thống thay thế các placeholder `{{biến}}` trong template bằng giá trị tham số tương ứng và trả về nội dung đã render.

### Luồng phụ — Cập nhật / bật-tắt

1. Admin sửa một prompt đã có; trường `name` (định danh) là bất biến, không thể đổi sau khi tạo.
2. Nếu đổi `type` sang `skill` hoặc đang là `skill`, tiêu đề vẫn bắt buộc phải khác rỗng.
3. Nếu chuyển prompt sang trạng thái bật và prompt có resource đính kèm, hệ thống kiểm tra lại toàn bộ resource đính kèm đang bật — có resource nào đang tắt thì từ chối cập nhật.
4. Admin xoá một prompt: hệ thống xoá luôn các liên kết prompt–resource liên quan; prompt biến mất khỏi `prompts/list` ngay sau đó.

### Luồng phụ — Dùng skill để chạy test tự động

1. Admin/user chọn một skill đang bật, chọn model và group (tập hợp công cụ) để chạy thử.
2. Hệ thống xác thực: skill phải tồn tại, đúng loại `skill`, và đang bật — nếu không thoả sẽ từ chối khởi tạo phiên test.
3. Nội dung template của skill được render bằng tham số người dùng nhập, các resource đính kèm (đang bật) được nạp kèm làm ngữ cảnh bổ sung cho agent.
4. Agent chạy thử skill với bộ công cụ của group đã chọn; kết quả (đạt/không đạt/lỗi, log, các lời gọi công cụ) được ghi lại ở phiên test — không làm thay đổi dữ liệu của builtin prompt.

### Luồng lỗi/ngoại lệ

- Thiếu tên hoặc tên không đúng định dạng slug: từ chối, báo lỗi định dạng.
- Thiếu nội dung template hoặc template rỗng sau khi loại bỏ khoảng trắng: từ chối.
- `type` khác `template`/`skill`: từ chối.
- `type = skill` mà thiếu tiêu đề: từ chối (áp dụng cả khi tạo mới lẫn khi cập nhật).
- Danh sách `arguments` sai định dạng (không phải mảng object, thiếu tên, trùng tên tham số): từ chối, nêu rõ tên tham số vi phạm.
- Danh sách resource đính kèm chứa URI không tồn tại: từ chối, trả về danh sách URI không tìm thấy.
- Cố bật (trực tiếp hoặc gián tiếp) một prompt có resource đính kèm đang bị tắt: từ chối với thông báo xung đột.
- Cố đổi tên (`name`) prompt đã tồn tại: từ chối, tên là bất biến.
- Tạo trùng tên: từ chối, báo trùng định danh.
- Gọi sửa/xoá/tạo khi không phải admin: từ chối truy cập.
- Gọi test session với skill không tồn tại, không đúng loại, hoặc đang tắt: từ chối khởi tạo phiên test và báo rõ lý do.
- Prompt/skill đang tắt sẽ không xuất hiện trong `prompts/list` và không thể lấy nội dung qua `prompts/get` dù client biết tên chính xác.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Builtin Prompt | Một prompt/skill do hệ thống sở hữu, có thể expose qua MCP | Bật / Tắt | Nhiều-nhiều với Builtin Resource; được Test Session tham chiếu khi `type = skill` |
| Prompt Argument | Mô tả một biến `{{tên}}` xuất hiện trong template | — (thuộc tính con của Prompt) | Thuộc về đúng một Builtin Prompt |
| Liên kết Prompt–Resource | Ghi nhận một prompt đang tham chiếu tới một builtin resource cụ thể | — | Nối Builtin Prompt và Builtin Resource (N-N) |
| Builtin Resource | Tài liệu/nội dung có sẵn (hướng dẫn, safety policy...) đính kèm prompt | Bật / Tắt | Được nhiều Builtin Prompt tham chiếu |
| Test Session | Một lần chạy thử một skill với một model/group cụ thể | queued → running → passed/failed/error/cancelled | Tham chiếu tới đúng một Builtin Prompt (loại skill) |

Các trường dữ liệu quan trọng ở mức nghiệp vụ của Builtin Prompt:

- **Tên định danh (`name`)**: slug duy nhất, dùng làm tên prompt trong giao thức MCP; bất biến sau khi tạo.
- **Loại (`type`)**: `template` hoặc `skill` — quyết định các ràng buộc bắt buộc (tiêu đề, trạng thái mặc định) và việc có được dùng làm kịch bản test hay không.
- **Tiêu đề, mô tả**: thông tin hiển thị cho người dùng/admin.
- **Nội dung mẫu (`template`)**: thân prompt, chứa các placeholder `{{biến}}`.
- **Danh sách tham số (`arguments`)**: mô tả từng biến trong template (tên, tiêu đề, mô tả, bắt buộc).
- **Danh sách resource đính kèm**: các builtin resource được nạp kèm khi skill chạy thử hoặc dùng làm ngữ cảnh bổ sung.
- **Tag**: nhãn phân loại, tự động chuẩn hoá về chữ thường và loại trùng.
- **Trạng thái bật/tắt (`enabled`)**: quyết định prompt có được expose ra MCP client hay không.

## 6. Quy tắc nghiệp vụ

- Tên định danh phải là slug hợp lệ (chữ thường, số, dấu gạch ngang; không bắt đầu/kết thúc bằng gạch ngang) và duy nhất trong toàn hệ thống.
- Tên định danh bất biến — không thể thay đổi sau khi tạo, kể cả khi cập nhật các trường khác.
- Nội dung template là bắt buộc và không được rỗng.
- `type` chỉ nhận một trong hai giá trị: `template` hoặc `skill`; mặc định là `template` nếu không chỉ định.
- Khi `type = skill`, trường tiêu đề là bắt buộc (áp dụng cho cả tạo mới và cập nhật).
- Skill mới tạo mặc định ở trạng thái tắt, trừ khi admin chỉ định rõ giá trị bật; prompt loại `template` mặc định bật.
- Danh sách `arguments`, nếu có, mỗi phần tử phải có tên không rỗng và tên không được trùng lặp trong cùng một prompt.
- Danh sách resource đính kèm, nếu có: mỗi URI phải trỏ tới một builtin resource đã tồn tại; danh sách được loại trùng tự động.
- **Không được bật một prompt (hoặc chuyển một prompt đang tắt sang bật) nếu bất kỳ resource đính kèm nào của nó đang ở trạng thái tắt** — đây là một invariant bắt buộc kiểm tra cả khi tạo lẫn khi cập nhật.
- Tag được chuẩn hoá: trim khoảng trắng, chuyển chữ thường, loại bỏ trùng lặp.
- Chỉ prompt có trạng thái bật mới được liệt kê (`prompts/list`) và trả nội dung (`prompts/get`) cho MCP client; prompt builtin không bị lọc theo group như prompt của server upstream — hễ bật là hiển thị cho mọi client kết nối.
- Việc "render" template chỉ là thay thế chuỗi `{{tên_biến}}` bằng giá trị tham số tương ứng; biến không được cung cấp giá trị sẽ giữ nguyên placeholder.
- Một skill chỉ có thể được dùng làm kịch bản chạy test khi đang ở trạng thái bật và đúng loại `skill`.

## 7. Quyền hạn và bảo mật

- Chỉ admin được tạo, sửa, xoá builtin prompt; các thao tác ghi trả lỗi từ chối truy cập nếu người gọi không có quyền admin.
- Người dùng đã đăng nhập (không cần là admin) được xem danh sách và chi tiết builtin prompt.
- Nội dung template và resource đính kèm của một skill (đặc biệt là safety policy) có thể chứa hướng dẫn vận hành nhạy cảm; việc kiểm soát ai được xem nội dung resource nhạy cảm thuộc trách nhiệm của module Builtin Resource.
- Không có bước xác nhận bổ sung (confirm) ở tầng API cho hành động xoá prompt hay tắt skill; tầng giao diện quản trị có hộp thoại xác nhận trước khi xoá.
- Việc bật một skill có ảnh hưởng trực tiếp tới những gì mọi MCP client nhìn thấy — cần cân nhắc như một thao tác công bố nội dung ra bên ngoài, không chỉ là bật một cờ nội bộ.

## 8. Tích hợp/phụ thuộc

- **Builtin Resource (quan hệ nhiều-nhiều)**: một builtin prompt có thể đính kèm nhiều builtin resource (ví dụ tài liệu hướng dẫn, safety policy), và một resource có thể được nhiều prompt cùng tham chiếu. MCPHub chặn việc bật một prompt nếu resource đính kèm đang tắt, và (ở phía module Builtin Resource) chặn việc tắt/xoá một resource khi vẫn còn skill đang bật tham chiếu tới nó — đảm bảo không có skill nào bị "gãy" ngữ cảnh khi công bố.
- **Test Session**: một builtin prompt loại `skill` (đang bật) được dùng làm kịch bản đầu vào để chạy thử tự động — nội dung template sau khi render và các resource đính kèm được nạp làm ngữ cảnh cho agent, agent sau đó thao tác với bộ công cụ của một group cụ thể trong môi trường cách ly. Test Session chỉ đọc dữ liệu skill, không chỉnh sửa nó; kết quả kiểm thử được lưu độc lập ở module Test Session, không quay ngược ảnh hưởng tới builtin prompt.
- **Giao thức MCP**: builtin prompt được gộp chung với prompt của các MCP server upstream khi trả lời `prompts/list`/`prompts/get`, nhưng builtin prompt luôn được kiểm tra trước — nếu tên trùng với một prompt builtin đang bật, hệ thống trả nội dung builtin thay vì đi hỏi server upstream.
- **Giới hạn**: nếu resource đính kèm bị xoá hoặc đổi trạng thái ngoài luồng kiểm soát chuẩn (ví dụ can thiệp trực tiếp vào dữ liệu), skill có thể tham chiếu tới resource không còn hợp lệ; khi đó Test Session sẽ chỉ nạp các resource còn tồn tại và đang bật, bỏ qua phần còn thiếu.

## 9. Tiêu chí chấp nhận

- Tạo được prompt loại `template` với tên hợp lệ, template không rỗng; prompt xuất hiện ngay trong `prompts/list` nếu đang bật.
- Tạo được prompt loại `skill` với tiêu đề bắt buộc; skill mới mặc định ở trạng thái tắt và không xuất hiện trong `prompts/list` cho tới khi được bật.
- Không thể tạo/cập nhật prompt với tên không đúng định dạng slug, template rỗng, `type` không hợp lệ, hoặc `arguments` sai định dạng/trùng tên — mỗi trường hợp phải trả lỗi rõ ràng theo đúng nguyên nhân.
- Không thể đổi trường tên định danh sau khi prompt đã được tạo.
- Không thể bật một prompt/skill khi có resource đính kèm đang tắt; hệ thống phải liệt kê rõ các URI đang gây xung đột.
- Không thể tạo/cập nhật prompt tham chiếu tới URI resource không tồn tại; hệ thống liệt kê rõ URI bị thiếu.
- Chỉ admin thực hiện được các thao tác tạo/sửa/xoá; user thường bị từ chối với lỗi phân quyền rõ ràng.
- Prompt bị tắt hoặc bị xoá không còn xuất hiện trong `prompts/list` và không thể lấy nội dung qua `prompts/get`.
- Gọi `prompts/get` với tham số hợp lệ trả về nội dung đã thay thế đúng toàn bộ placeholder tương ứng.
- Khởi tạo một phiên test với skill không tồn tại, sai loại, hoặc đang tắt phải bị từ chối trước khi phiên test được tạo.
