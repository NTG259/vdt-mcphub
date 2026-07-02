# Context Footprint (Chi phí ngữ cảnh)

## 1. Mục tiêu

MCPHub gom nhiều MCP server phía sau một hub duy nhất. Mỗi server mang theo nhiều tool, prompt, resource — và khi một agent AI kết nối vào một server (hoặc một group gồm nhiều server), toàn bộ định nghĩa (tên, mô tả, schema tham số...) của các tool/prompt/resource đó bị nạp thẳng vào context window của model, chiếm một lượng token nhất định trước cả khi model bắt đầu suy luận cho người dùng. Nạp quá nhiều định nghĩa cùng lúc dễ khiến model bị "loãng" ngữ cảnh, giảm chất lượng trả lời hoặc chạm giới hạn token của nhà cung cấp model.

Tính năng Context Footprint ước lượng số token mà tập định nghĩa tool/prompt/resource của một server, hoặc của một group, sẽ chiếm dụng trong context window, rồi hiển thị con số này ngay trên dashboard. Mục tiêu là giúp admin và người quản lý cấu hình nhìn thấy "sức nặng ngữ cảnh" của từng server/group trước khi quyết định bật thêm tool, ghép thêm server vào group, hay giữ nguyên cấu hình hiện tại.

- Người dùng cần: một con số tham chiếu nhanh, không cần công cụ đo đếm token thủ công, để so sánh server/group nào đang "nặng" hơn về ngữ cảnh.
- Kết quả mong muốn: trên mỗi card server/group, người dùng thấy ngay chi phí ước tính (đã bật / tổng khả dụng) và có thể đào sâu để biết tool/prompt/resource nào đang tốn nhiều token nhất.
- Giá trị nghiệp vụ: hỗ trợ ra quyết định cấu hình (bật/tắt tool, thêm/bớt server khỏi group) nhằm giảm rủi ro tràn ngữ cảnh, mà không cần rời khỏi dashboard.

## 2. Phạm vi

### Có làm

- Ước tính số token cho toàn bộ tool, prompt, resource của từng server đang kết nối.
- Tổng hợp chi phí theo từng group, dựa trên các server thành viên đang kết nối và cấu hình chọn lọc tool/prompt/resource riêng của group đó.
- Phân biệt hai mức chi phí: **Gross** (tổng chi phí nếu toàn bộ định nghĩa được nạp, kể cả phần đang tắt) và **Exposed** (chỉ tính phần thực sự đang được bật, tức phần thật sự gửi cho model).
- Hiển thị chi phí trên dashboard: badge tổng trên card server và card group, cùng bảng chi tiết chi phí từng tool/prompt/resource khi người dùng mở rộng card server.
- Tính lại theo thời gian thực mỗi khi dashboard tải dữ liệu — không có bước tính trước hay lên lịch định kỳ.

### Không làm

- Không lưu trữ (persist) số liệu chi phí vào database hay file cấu hình; đây thuần là phép tính tại thời điểm gọi, không có bảng dữ liệu hay lịch sử theo dõi biến động.
- Không có nghiệp vụ tạo/sửa/xoá (CRUD) — module chỉ đọc trạng thái runtime hiện có của server và group rồi tính toán, không thay đổi bất kỳ cấu hình nào.
- Không tính chi phí riêng theo từng model LLM cụ thể của khách hàng (GPT, Claude, Gemini...) — chỉ dùng một cách đếm token chung, mang tính ước lượng tương đối để so sánh giữa các server/group với nhau, không phải con số chính xác tuyệt đối cho một model cụ thể.
- Không tính chi phí phát sinh khi thực thi tool (dữ liệu input/output lúc gọi tool) — chỉ tính chi phí của phần định nghĩa (schema, mô tả) bị nạp vào context ngay khi kết nối.
- Không tự động cảnh báo, chặn hay khoá cấu hình khi chi phí vượt một ngưỡng nào đó — tính năng chỉ hiển thị số liệu để người dùng tự đánh giá.

## 3. Actor

- **Admin**: xem chi phí ngữ cảnh của mọi server/group trong hệ thống, dùng để cân nhắc cấu hình group hoặc bật/tắt tool ở quy mô toàn hệ thống.
- **User (thành viên thường, đã đăng nhập)**: xem cùng dữ liệu chi phí như admin — endpoint hiện không giới hạn theo quyền sở hữu hay visibility riêng của từng server/group.
- **Agent/AI client**: là đối tượng chịu ảnh hưởng gián tiếp của tính năng — chi phí ước tính mô tả đúng phần dữ liệu mà agent sẽ nhận khi kết nối vào server/group, nhưng bản thân agent không gọi tính năng này.
- **External system**: không có.

## 4. Luồng nghiệp vụ

### Luồng chính

1. Người dùng mở dashboard (trang tổng quan server hoặc trang quản lý group).
2. Giao diện gọi song song hai API: lấy chi phí theo từng server và lấy chi phí theo từng group.
3. Với mỗi server đang kết nối và đang bật, hệ thống duyệt toàn bộ tool, prompt, resource của server đó, dựng lại đúng phần dữ liệu định nghĩa mà client MCP sẽ gửi cho model, rồi ước lượng số token của phần dữ liệu đó cho từng item.
4. Hệ thống cộng dồn thành hai con số cho mỗi server: **Gross** (cộng toàn bộ item, kể cả item đang bị tắt) và **Exposed** (chỉ cộng các item đang bật — phần thực sự lọt vào context của model).
5. Kết quả hiển thị dưới dạng badge dạng "Exposed/Gross" (định dạng rút gọn, ví dụ 4.2k) trên card server. Người dùng có thể mở rộng card để xem bảng chi tiết chi phí từng tool/prompt/resource, sắp xếp giảm dần theo chi phí, giúp xác định ngay item nào đang "nặng" nhất.
6. Song song, với mỗi group, hệ thống duyệt các server thành viên đang kết nối, cộng dồn chi phí Gross của toàn bộ item thuộc các server đó, và chi phí Exposed chỉ tính các item vừa đang bật ở server vừa nằm trong danh sách tool/prompt/resource mà group đó chọn hiển thị (nếu group giới hạn tập con item cho từng server thành viên).
7. Kết quả chi phí group hiển thị dưới dạng badge trên card group, kèm theo số lượng server thành viên đang kết nối trên tổng số server thành viên của group.

### Luồng lỗi/ngoại lệ

- Khi server chưa kết nối hoặc đang bị tắt: chi phí trả về bằng 0 cho cả Exposed và Gross, server được đánh dấu "không kết nối"; card server hiển thị dấu gạch ngang thay vì số liệu, không suy diễn số liệu từ lần kết nối trước.
- Khi group có server thành viên chưa kết nối: server đó bị loại hẳn khỏi tổng chi phí của group (không cộng như một giá trị 0); giao diện hiển thị thêm dòng "X trên Y server đã kết nối" để người dùng biết con số chi phí hiển thị hiện chưa phản ánh đầy đủ toàn bộ group.
- Khi gọi API chi phí gặp lỗi (backend lỗi, timeout...): giao diện ghi nhận lỗi, không hiển thị badge chi phí cho phần bị lỗi, nhưng không chặn phần còn lại của dashboard (chi phí server và chi phí group được lấy độc lập với nhau).
- Server hoặc group không sở hữu tool/prompt/resource nào: chi phí bằng 0, đây là kết quả hợp lệ, không phải lỗi.

## 5. Thực thể và dữ liệu

Đây không phải các thực thể được lưu trữ (không có bảng dữ liệu riêng) mà là các đối tượng kết quả được tính toán tại thời điểm gọi, từ trạng thái runtime của server và group hiện có.

| Thực thể (khái niệm) | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Chi phí server (Server cost) | Tổng chi phí ngữ cảnh ước tính (token) của một server, tại thời điểm gọi | đang kết nối / không kết nối | Gồm nhiều "chi phí item"; là đầu vào để tổng hợp chi phí group |
| Chi phí item (Item cost) | Chi phí ước tính của một định nghĩa tool, prompt hoặc resource cụ thể | đang bật (exposed) / đang tắt | Thuộc về một chi phí server |
| Chi phí group (Group cost) | Tổng chi phí ngữ cảnh của một group, suy ra từ chi phí của các server thành viên đang kết nối, sau khi áp dụng bộ lọc chọn item riêng của group | dựa trên số server thành viên đang kết nối trên tổng số thành viên | Tổng hợp từ nhiều chi phí server, đối chiếu với cấu hình chọn lọc tool/prompt/resource của group |

Các trường dữ liệu quan trọng ở mức nghiệp vụ:

- Với chi phí server: tên server, trạng thái kết nối, chi phí Exposed, chi phí Gross, danh sách chi phí từng item (loại item, tên, chi phí, trạng thái bật/tắt).
- Với chi phí group: tên group, số server thành viên đang kết nối, tổng số server thành viên, chi phí Exposed và Gross ở mức trực tiếp (direct) của group.

## 6. Quy tắc nghiệp vụ

- Đơn vị tính là **token** ước lượng, dùng một bộ đếm token chung cho mọi loại model; đây là con số mang tính ước lượng tương đối để so sánh giữa các server/group, không cam kết khớp chính xác với cách đếm token thực tế của từng nhà cung cấp model.
- Cách ước lượng ở mức khái niệm: với mỗi tool/prompt/resource, hệ thống dựng lại đúng phần dữ liệu định nghĩa mà client MCP sẽ gửi cho model — tên và mô tả (đối với mọi loại), thêm schema tham số đối với tool, danh sách tham số đối với prompt, và URI/kiểu MIME đối với resource — rồi đếm số token của chuỗi dữ liệu đó. Mô tả càng dài hoặc schema tham số càng phức tạp thì chi phí ước tính của item đó càng cao.
- **Gross** luôn cộng toàn bộ item bất kể trạng thái bật/tắt, đại diện cho câu hỏi "nếu bật hết mọi thứ thì tốn bao nhiêu token". **Exposed** chỉ cộng các item đang ở trạng thái bật, đại diện cho chi phí thực tế đang gửi vào context của model. Theo định nghĩa, Exposed luôn nhỏ hơn hoặc bằng Gross.
- Resource không có cờ bật/tắt riêng ở tầng server như tool và prompt, nên mặc định được coi là đang "expose" trong cả Gross lẫn Exposed, trừ khi có cờ trạng thái tường minh khác.
- Chi phí chỉ được tính cho server đang kết nối và đang bật; server ngắt kết nối hoặc bị tắt luôn trả về chi phí bằng 0, hệ thống không ước tính dựa trên dữ liệu của lần kết nối trước đó.
- Chi phí của một group là tổng chi phí của các server thành viên **đang kết nối**; server thành viên chưa kết nối bị loại hẳn khỏi phép tính (không tính là đóng góp 0), nên tổng chi phí group có thể chưa phản ánh đủ toàn bộ group nếu có server chưa kết nối.
- Với group, chi phí Exposed không chỉ phụ thuộc cờ bật/tắt ở từng server mà còn phụ thuộc cấu hình chọn lọc tool/prompt/resource riêng của group: một group có thể chỉ chọn hiển thị một tập con tool/prompt/resource của server thành viên; item nào không nằm trong danh sách được group chọn thì không được tính vào Exposed của group, dù server gốc có đang bật item đó.
- Hệ thống hiện **không định nghĩa ngưỡng cảnh báo dạng "cao/trung bình/thấp"** — chỉ hiển thị số liệu tuyệt đối (định dạng rút gọn kiểu 4.2k), việc đánh giá chi phí là cao hay thấp do người dùng tự cân nhắc dựa trên bối cảnh sử dụng.
- Số liệu chi phí không được lưu trữ lại; mỗi lần dashboard tải dữ liệu là một lần tính toán mới, hoàn toàn dựa trên trạng thái server/group hiện tại.

## 7. Quyền hạn và bảo mật

- Ai được xem: bất kỳ người dùng nào đã đăng nhập vào dashboard. Hai endpoint chi phí nằm trong nhóm route yêu cầu xác thực, nhưng không yêu cầu quyền admin và hiện không lọc theo quyền sở hữu hay visibility của từng server/group như API danh sách server thông thường vẫn áp dụng cho người dùng không phải admin.
- Hệ quả: một người dùng thường đã đăng nhập có thể xem được chi phí ngữ cảnh — bao gồm cả tên tool, prompt, resource — của toàn bộ server và group trong hệ thống, kể cả những server/group không thuộc quyền quản lý của họ.
- Không có thao tác tạo/sửa/xoá trong module này nên không phát sinh quy tắc phân quyền ghi dữ liệu.
- Dữ liệu nhạy cảm cần lưu ý: tên và cấu trúc định nghĩa (tên tham số, mô tả nghiệp vụ) của tool/prompt/resource có thể gián tiếp lộ thông tin cấu hình nội bộ của server cho người dùng không sở hữu server đó, do endpoint không lọc theo visibility.
- Không có audit log riêng cho hành vi xem chi phí, vì đây thuần là API đọc, không làm thay đổi trạng thái hệ thống.
- Không cần cơ chế masking/redaction — tính năng chỉ hiển thị tên item và số liệu token ước tính, không hiển thị nội dung thực thi hay dữ liệu vận hành của tool.
- Không có thao tác nguy hiểm nào trong module này (chỉ đọc/ước tính), do đó không cần bước xác nhận trước khi thực hiện.

## 8. Tích hợp/phụ thuộc

- Phụ thuộc vào dữ liệu runtime của các MCP server đang được MCPHub quản lý và kết nối: danh sách tool/prompt/resource, trạng thái bật/tắt của từng item, và trạng thái kết nối hiện tại của server.
- Phụ thuộc vào cấu hình group hiện có: danh sách server thành viên và danh sách tool/prompt/resource mà group đó chọn hiển thị cho từng server thành viên.
- Phụ thuộc vào một bộ đếm token dùng chung của hệ thống để ước lượng số token từ chuỗi dữ liệu định nghĩa của tool/prompt/resource.
- Frontend dashboard gọi hai API chi phí (theo server và theo group) song song khi tải trang; kết quả được đối chiếu (map) với dữ liệu server/group đã có sẵn trên giao diện để hiển thị badge và bảng chi tiết.
- Hai lời gọi API chi phí server và chi phí group độc lập với nhau: nếu một trong hai lỗi, phần dữ liệu còn lại vẫn hiển thị bình thường.
- Giới hạn tích hợp: chi phí chỉ phản ánh đúng những gì server đang công bố tại thời điểm gọi API. Danh sách tool/prompt/resource của một server là dữ liệu động, có thể thay đổi theo thời gian; nếu server vừa cập nhật danh sách tool nhưng dashboard chưa tải lại, số liệu chi phí hiển thị có thể chưa phản ánh trạng thái mới nhất.

## 9. Tiêu chí chấp nhận

- Với mỗi server đang kết nối và đang bật, hệ thống trả về đúng hai con số Exposed và Gross theo đúng quy tắc gộp (Exposed luôn nhỏ hơn hoặc bằng Gross), kèm danh sách chi tiết chi phí từng tool/prompt/resource.
- Với server không kết nối hoặc đang tắt, hệ thống trả về chi phí bằng 0 và đánh dấu rõ trạng thái "không kết nối"; giao diện không hiển thị nhầm số liệu chi phí cho trường hợp này.
- Với group, tổng chi phí chỉ tính từ các server thành viên đang kết nối, có áp dụng đúng bộ lọc chọn item riêng của group; nếu có server thành viên chưa kết nối, giao diện phải hiển thị rõ tỷ lệ "số server đã kết nối / tổng số server thành viên" để người dùng biết số liệu hiện tại chưa đầy đủ.
- Badge chi phí hiển thị đúng vị trí trên card server và card group, ở định dạng rút gọn dễ đọc (ví dụ 4.2k thay vì 4200).
- Khi mở rộng chi tiết chi phí của một server, danh sách item hiển thị đúng thứ tự chi phí giảm dần, đúng với chi phí đã tính cho từng item.
- Việc gọi API chi phí không được phép làm thay đổi bất kỳ dữ liệu cấu hình nào của server hay group (thuần đọc, không ghi).
- Lỗi khi lấy dữ liệu chi phí (server hoặc group) không được làm sập toàn bộ trang dashboard; phần dữ liệu còn lại vẫn hoạt động bình thường.
