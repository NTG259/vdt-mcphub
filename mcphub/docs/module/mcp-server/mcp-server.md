# Quản lý MCP Server

## 1. Mục tiêu

MCPHub đóng vai trò một "hub" trung gian: nó kết nối tới nhiều MCP server bên ngoài (nơi thực sự cung cấp các công cụ — tool, prompt mẫu, tài nguyên — resource), rồi gộp lại và expose ra một cổng duy nhất cho các agent/AI client gọi vào. Module "MCP Server" là phần lõi chịu trách nhiệm:

- Cho phép quản trị viên (và ở mức hạn chế hơn, người dùng thường) khai báo, cấu hình và duy trì kết nối tới các MCP server bên ngoài, dưới nhiều hình thức kết nối khác nhau (chạy tiến trình cục bộ, gọi qua HTTP/SSE, hoặc bọc một API REST theo đặc tả OpenAPI).
- Theo dõi và duy trì trạng thái sống (kết nối/ngắt kết nối/lỗi/chờ xác thực) của từng server, tự động thử kết nối lại khi cần.
- Cho phép bật/tắt riêng lẻ từng tool, prompt, resource mà một server expose ra, và ghi đè mô tả (description) của chúng để phù hợp với ngữ cảnh sử dụng nội bộ.
- Là nền tảng để module Group quyết định server/tool nào được expose cho agent gọi vào.

Kết quả mong muốn: quản trị viên có một nơi duy nhất để thêm mới, cấu hình, giám sát và vận hành (bật/tắt, tải lại, cài lại) toàn bộ các MCP server đang được MCPHub tích hợp, mà không cần can thiệp trực tiếp vào file cấu hình hay khởi động lại toàn hệ thống.

Giá trị nghiệp vụ: giảm chi phí tích hợp nhiều nguồn công cụ AI khác nhau, tập trung việc cấp quyền/ẩn hiện tool ở một chỗ, và giữ hệ thống hoạt động ổn định (tự phục hồi kết nối, dọn sạch tiến trình con) khi các server bên ngoài không ổn định.

## 2. Phạm vi

### Có làm

- Thêm mới, sửa cấu hình, đổi tên, xoá một MCP server.
- Bật/tắt (enable/disable) một server.
- Tải lại (reload) kết nối tới một server khi cấu hình hoặc trạng thái xác thực thay đổi.
- Cài lại (reinstall) gói cài đặt của server chạy dạng tiến trình cục bộ được cài qua trình quản lý gói.
- Xoá cache cài đặt (runner cache) ở cấp hệ thống.
- Bật/tắt riêng từng tool, prompt, resource mà một server expose ra; ghi đè và khôi phục mô tả mặc định của chúng.
- Theo dõi trạng thái kết nối (đang kết nối, đã kết nối, mất kết nối, chờ xác thực OAuth) và hiển thị cho quản trị viên.
- Áp dụng quyền sở hữu (owner) và mức hiển thị (public/private) cho từng server.
- Cho phép agent/MCP client liệt kê và gọi tool/prompt/resource của các server đã kết nối, thông qua cấu hình Group.

### Không làm

- Không tự phát hiện hoặc gợi ý MCP server mới trên "chợ" (marketplace) — đó là phạm vi của module khác nếu có.
- Không thay thế cơ chế Group trong việc quyết định server nào được expose ra endpoint công khai — module này chỉ quản lý bản thân server và các thành phần nó cung cấp.
- Không tự động sinh hoặc quản lý toàn bộ vòng đời token OAuth phía người dùng cuối (module chỉ ghi nhận trạng thái "cần xác thực" và lưu thông tin phiên chờ; luồng hoàn tất xác thực chi tiết cần xác nhận thêm ở tài liệu khác).
- Không xử lý việc tính chi phí/token sử dụng theo tool (thuộc phạm vi theo dõi chi phí riêng).

## 3. Actor

- **Admin**: có toàn quyền trên mọi server trong hệ thống — kể cả server do người dùng khác sở hữu và server riêng tư. Là actor duy nhất được phép tạo/sửa server chạy dạng tiến trình cục bộ (thực thi lệnh trên máy chủ), được xoá cache cài đặt toàn hệ thống, và cấu hình các thiết lập hệ thống liên quan (registry gói, chỉ mục cài đặt...).
- **User thường**: chỉ được tạo/sửa/xoá/bật-tắt các server do chính mình sở hữu, và chỉ được tạo server kết nối từ xa (không thực thi lệnh trên máy chủ). Chỉ nhìn thấy server của mình và server được đánh dấu công khai (public) do người khác tạo; không được sửa hay xoá server công khai của người khác.
- **Agent/MCP client**: là bên gọi vào hệ thống qua một Group (hoặc qua route dùng chung nếu được bật ở cấp hệ thống) để liệt kê và thực thi tool, lấy prompt, đọc resource. Không có quyền quản trị; chỉ thấy những gì server/tool đang bật và được Group cho phép.
- **External system (chính MCP server đích)**: hệ thống bên ngoài mà MCPHub kết nối tới để lấy danh sách tool/prompt/resource và thực thi lệnh gọi. Có thể yêu cầu xác thực (OAuth, header xác thực...), có thể tự thông báo khi danh sách tool/prompt/resource của nó thay đổi để MCPHub đồng bộ lại.

## 4. Luồng nghiệp vụ

### Luồng chính

**a) Thêm mới một server**

1. Người dùng (admin hoặc user thường) nhập tên server và cấu hình kết nối: loại server (chạy tiến trình cục bộ / kết nối SSE / kết nối Streamable HTTP / bọc OpenAPI), cùng thông tin tương ứng (lệnh & tham số, hoặc URL, hoặc đặc tả OpenAPI).
2. Hệ thống kiểm tra tính hợp lệ của cấu hình (đủ thông tin bắt buộc theo loại server đã chọn) và kiểm tra quyền của người tạo đối với loại cấu hình này.
3. Hệ thống gán chủ sở hữu (owner) cho server: user thường luôn là chủ sở hữu của server mình tạo; admin có thể chỉ định chủ sở hữu khác hoặc để mặc định.
4. Cấu hình được lưu lại là bản ghi mới, mặc định ở trạng thái bật (enabled) và ở chế độ hiển thị riêng tư (private) trừ khi người tạo chọn khác.
5. Hệ thống khởi tạo kết nối tới server đích trong nền: mở kênh giao tiếp, lấy danh sách tool/prompt/resource mà server đó cung cấp, và cập nhật trạng thái kết nối.
6. Ngay sau khi tạo, server đã xuất hiện trong danh sách (ở trạng thái "đang kết nối") dù việc kết nối nền có thể chưa hoàn tất, để tránh người dùng bị mất dấu server vừa tạo.

**b) Sửa cấu hình / đổi tên server**

1. Người dùng chỉnh sửa cấu hình của một server mà mình có quyền truy cập.
2. Hệ thống kiểm tra hợp lệ tương tự như khi tạo mới, và kiểm tra lại quyền theo loại cấu hình mới.
3. Nếu chỉ thay đổi mức hiển thị (public/private) mà không đổi gì khác, hệ thống cập nhật ngay mà không ngắt/mở lại kết nối, tránh gián đoạn không cần thiết.
4. Nếu có đổi tên, hệ thống kiểm tra tên mới chưa tồn tại, thực hiện đổi tên, và đồng bộ lại mọi tham chiếu tới server này trong các Group đang sử dụng nó.
5. Với các thay đổi cấu hình khác (loại kết nối, thông tin xác thực, tham số kết nối...), hệ thống đóng kết nối hiện tại và khởi tạo lại kết nối theo cấu hình mới.

**c) Bật/tắt server**

1. Người dùng chuyển trạng thái bật/tắt (enabled) của một server mình có quyền truy cập.
2. Khi tắt: hệ thống ngắt kết nối hiện tại (đóng phiên giao tiếp, dừng hẳn tiến trình con nếu server chạy dạng tiến trình cục bộ) và đánh dấu server ở trạng thái "đã ngắt kết nối, đang tắt".
3. Khi bật lại: hệ thống thử kết nối lại tới server đích và cập nhật trạng thái tương ứng.

**d) Tải lại (reload) và cài lại (reinstall) server**

1. Reload: đóng kết nối hiện có và khởi tạo lại theo đúng cấu hình đang lưu — dùng khi cấu hình vừa thay đổi ở nơi khác hoặc khi cần làm mới phiên xác thực.
2. Reinstall: chỉ áp dụng cho server chạy dạng tiến trình cục bộ được cài đặt qua trình quản lý gói hỗ trợ làm mới cache; hệ thống xoá/đánh dấu làm mới cache cài đặt tương ứng rồi thực hiện lại quy trình reload.

**e) Bật/tắt và ghi đè mô tả cho tool/prompt/resource**

1. Với mỗi tool/prompt/resource mà một server expose ra, quản trị viên (hoặc chủ sở hữu server) có thể bật/tắt hiển thị riêng lẻ, độc lập với trạng thái bật/tắt của cả server.
2. Có thể ghi đè phần mô tả (description) hiển thị cho agent, khác với mô tả gốc do server đích cung cấp.
3. Có thể đặt lại (reset) để xoá phần mô tả ghi đè, quay về đúng mô tả gốc mới nhất lấy từ server đích; trạng thái bật/tắt riêng vẫn được giữ nguyên nếu đang tắt.
4. Mọi thay đổi trên đều làm hệ thống phát tín hiệu "danh sách tool đã thay đổi" tới các phiên agent đang kết nối.

**f) Agent gọi tool/prompt/resource qua Group**

1. Agent kết nối vào một endpoint gắn với một Group cụ thể (hoặc endpoint dùng chung nếu được bật).
2. Hệ thống xác định tập server thuộc Group đó, lọc ra những server đang bật và đã kết nối thành công.
3. Với mỗi tool/prompt/resource, hệ thống áp dụng: trạng thái bật/tắt ở cấp server, danh sách tool được Group cho phép (toàn bộ hoặc một tập con), và mô tả đã được ghi đè (nếu có).
4. Khi agent gọi một tool cụ thể, hệ thống xác định đúng server đích, chuyển tiếp lời gọi, và trả kết quả về cho agent; hoạt động này có thể được ghi nhận lại phục vụ theo dõi.

### Luồng lỗi/ngoại lệ

- Khi thiếu thông tin bắt buộc theo loại server (ví dụ chọn kết nối từ xa nhưng không có địa chỉ, hoặc chọn OpenAPI nhưng không có đặc tả), hệ thống từ chối lưu và báo rõ trường còn thiếu.
- Khi người dùng thường cố tạo/sửa một server chạy dạng tiến trình cục bộ (thực thi lệnh trên máy chủ), hệ thống từ chối thao tác vì đây là hành động chỉ dành cho admin.
- Khi tên server đã tồn tại (lúc tạo mới hoặc đổi tên), hệ thống từ chối và yêu cầu chọn tên khác.
- Khi xoá một server đang được ít nhất một Group sử dụng, hệ thống từ chối xoá và liệt kê các Group liên quan, trừ khi thao tác xoá được xác nhận buộc thực hiện — lúc đó server sẽ được gỡ khỏi toàn bộ các Group đó trước khi xoá.
- Khi người dùng không có quyền truy cập server (không phải chủ sở hữu và không phải admin), hệ thống từ chối thao tác xem/sửa/xoá/bật-tắt.
- Khi cài lại (reinstall) được yêu cầu trên một server không hỗ trợ làm mới cache cài đặt, hoặc trên một server đang bị tắt, hệ thống từ chối với thông báo rõ nguyên nhân thay vì thực hiện một nửa.
- Khi kết nối tới server đích thất bại (timeout, sai cấu hình, server đích không phản hồi), hệ thống đánh dấu server ở trạng thái mất kết nối kèm thông báo lỗi, nhưng không làm gián đoạn các server khác.
- Khi server đích yêu cầu xác thực OAuth mà chưa có phiên hợp lệ, hệ thống chuyển trạng thái server sang "chờ xác thực" kèm đường dẫn xác thực để người quản trị hoàn tất, thay vì báo lỗi kết nối thông thường.
- Khi một lời gọi tool gặp lỗi xác thực/tài nguyên không tồn tại tạm thời trên kết nối kiểu kết nối từ xa, hệ thống tự thử kết nối lại một lần trước khi trả lỗi cuối cùng cho agent.
- Khi việc tắt hoặc xoá server không dừng được tiến trình con đúng cách (tiến trình không phản hồi tín hiệu dừng nhẹ nhàng), hệ thống buộc dừng sau một khoảng thời gian chờ ngắn để tránh tiến trình mồ côi tồn đọng.
- Khi một thao tác thêm hàng loạt (nhiều server cùng lúc) có một số mục không hợp lệ, hệ thống vẫn tạo thành công các mục hợp lệ và báo cáo chi tiết mục nào thất bại kèm lý do, thay vì huỷ toàn bộ.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Server (MCP Server) | Cấu hình một MCP server bên ngoài mà MCPHub kết nối tới, gồm loại kết nối, thông tin xác thực, và các tuỳ chọn vận hành | Cấu hình: bật/tắt (enabled). Thời gian thực (runtime): đang kết nối, đã kết nối, mất kết nối, chờ xác thực OAuth | Thuộc về một chủ sở hữu (owner); có thể được gán vào nhiều Group; chứa danh sách Tool/Prompt/Resource |
| Tool | Một công cụ (chức năng) mà server đích expose ra để agent gọi thực thi | Bật/tắt riêng; có thể có mô tả ghi đè | Thuộc một Server; xuất hiện trong Group nếu được cho phép |
| Prompt | Một prompt mẫu do server đích cung cấp | Bật/tắt riêng; có thể có mô tả ghi đè | Thuộc một Server |
| Resource | Một tài nguyên (định danh theo URI) do server đích cung cấp | Bật/tắt riêng; có thể có mô tả ghi đè | Thuộc một Server |
| Owner (người sở hữu) | Người dùng tạo/chịu trách nhiệm cấu hình một server | Đang hoạt động | Một người dùng có thể sở hữu nhiều Server |
| Chế độ hiển thị (visibility) | Xác định server có được người dùng khác (ngoài chủ sở hữu và admin) nhìn thấy hay không | private (mặc định) / public | Là thuộc tính của Server |
| Phiên chờ xác thực OAuth | Thông tin tạm giữ khi server đích yêu cầu xác thực trước khi sử dụng được | Đang chờ (pending) → hoàn tất | Gắn với một Server |
| Cấu hình Proxy (proxychains) | Thiết lập proxy áp dụng khi khởi chạy server dạng tiến trình cục bộ | Bật/tắt | Gắn với một Server (chỉ áp dụng cho loại chạy tiến trình cục bộ) |
| Group | Tập hợp các server (và với mỗi server là một tập tool được phép) được expose ra một endpoint cho agent | Đang hoạt động | Tham chiếu nhiều Server; mỗi tham chiếu giới hạn tập Tool cụ thể hoặc toàn bộ |

Lưu ý: cấu hình server được lưu trữ ở một trong hai nguồn dữ liệu tương đương về nghiệp vụ — tệp cấu hình dạng JSON (mặc định) hoặc cơ sở dữ liệu quan hệ (khi hệ thống được vận hành ở chế độ dùng cơ sở dữ liệu) — cả hai đảm bảo cùng một tập quy tắc nghiệp vụ mô tả trong tài liệu này.

## 6. Quy tắc nghiệp vụ

- Tên server là duy nhất trong toàn hệ thống; đổi tên phải kiểm tra tên mới chưa tồn tại và phải cập nhật đồng bộ mọi tham chiếu trong các Group.
- Cấu hình một server bắt buộc phải có ít nhất một trong ba: địa chỉ kết nối từ xa, đặc tả OpenAPI (địa chỉ hoặc schema), hoặc lệnh + tham số để chạy tiến trình cục bộ.
- Loại server (nếu khai báo) chỉ được là một trong bốn loại đã hỗ trợ; loại kết nối từ xa (SSE/Streamable HTTP) bắt buộc có địa chỉ kết nối; loại OpenAPI bắt buộc có đặc tả.
- Thiết lập header HTTP chỉ có ý nghĩa với các loại kết nối qua mạng (SSE/Streamable HTTP/OpenAPI), không áp dụng cho server chạy tiến trình cục bộ.
- Chỉ admin được tạo/sửa server có tính "đặc quyền" (chạy tiến trình cục bộ, có lệnh/tham số thực thi trên máy chủ); người dùng thường chỉ được thao tác trên server kết nối từ xa thuần tuý.
- Người dùng thường không thể tự đặt chủ sở hữu khác cho server — server luôn thuộc về chính người tạo; admin có thể chỉ định hoặc giữ nguyên chủ sở hữu.
- Chế độ hiển thị mặc định của một server mới là riêng tư (private); chỉ khi được đặt là công khai (public), người dùng khác ngoài chủ sở hữu mới nhìn thấy nó trong danh sách.
- Không thể xoá một server đang được tham chiếu bởi ít nhất một Group, trừ khi thao tác xoá được xác nhận thực hiện buộc (force); khi đó server sẽ được gỡ khỏi toàn bộ Group liên quan trước khi bị xoá.
- Khi một server bị tắt (disabled), hệ thống ngắt kết nối ngay lập tức và dừng hẳn tiến trình liên quan (nếu là loại chạy cục bộ); khi bật lại, hệ thống tự động kết nối lại.
- Thao tác cài lại (reinstall) chỉ áp dụng cho server chạy tiến trình cục bộ được cài đặt qua các trình quản lý gói được hỗ trợ làm mới cache; không áp dụng cho các loại kết nối khác, và không thể thực hiện trên server đang bị tắt.
- Tool/prompt/resource mặc định ở trạng thái bật nếu chưa có cấu hình riêng; việc tắt một mục là một thiết lập ghi đè, không xoá mục đó khỏi danh sách server đích cung cấp.
- Mô tả ghi đè là tuỳ chọn cho từng tool/prompt/resource; thao tác đặt lại sẽ xoá phần mô tả ghi đè và trả về đúng mô tả gốc mới nhất từ server đích, đồng thời giữ nguyên trạng thái bật/tắt nếu mục đó đang bị tắt.
- Khi một lần cập nhật cấu hình chỉ thay đổi chế độ hiển thị mà không đổi bất kỳ thông số kết nối nào khác, hệ thống không ngắt/mở lại kết nối, nhằm tránh gián đoạn phục vụ không cần thiết.
- Với server kiểu kết nối từ xa dạng SSE mà không khai báo chu kỳ giữ kết nối (keep-alive), hệ thống áp dụng giá trị mặc định để tránh kết nối bị rớt do không hoạt động.
- Cơ chế giữ kết nối định kỳ (keep-alive) chỉ áp dụng cho loại kết nối qua mạng, và phải được bật rõ ràng theo từng server (mặc định tắt).
- Cấu hình proxy dạng proxychains chỉ áp dụng cho server chạy tiến trình cục bộ, và chỉ hoạt động trên môi trường Linux/macOS; trên Windows, thiết lập này bị bỏ qua.
- Tên tool/prompt hiển thị ra cho agent luôn được gắn thêm tên server phía trước để phân biệt khi nhiều server cùng cung cấp tool trùng tên.
- Khi agent gọi vào qua một Group, một tool chỉ khả dụng nếu đồng thời: server chứa nó đang bật và đã kết nối, tool đang ở trạng thái bật tại cấp server, và (nếu Group giới hạn danh sách cụ thể) tool nằm trong danh sách được Group cho phép.
- Khi server đích trả lỗi xác thực/tài nguyên tạm thời trên kết nối qua mạng, hệ thống tự động thử kết nối lại một lần trước khi báo lỗi cho agent.
- Khi server đích yêu cầu xác thực OAuth, hệ thống chuyển trạng thái sang "chờ xác thực" và không lộ thông tin bí mật của phiên xác thực (như mã xác minh nội bộ) ra ngoài giao diện quản trị.

## 7. Quyền hạn và bảo mật

- Admin: được xem, tạo, sửa, xoá, bật/tắt, tải lại và cài lại mọi server trong hệ thống — không phân biệt chủ sở hữu hay chế độ hiển thị; là actor duy nhất được xoá cache cài đặt ở cấp toàn hệ thống và thay đổi các thiết lập hệ thống liên quan đến việc cài đặt/kết nối server.
- User thường: chỉ được tạo/sửa/xoá/bật-tắt/tải lại/cài lại server do chính mình sở hữu, và chỉ với loại server kết nối từ xa (không được thao tác trên server chạy tiến trình cục bộ dù là của chính mình hay người khác). Chỉ nhìn thấy server của mình và server công khai của người khác trong danh sách; không có quyền chỉnh sửa server công khai không thuộc sở hữu của mình.
- Dữ liệu nhạy cảm cần lưu ý: lệnh/tham số thực thi và biến môi trường của server chạy cục bộ, header xác thực, thông tin OAuth (client secret, access/refresh token), thông tin xác thực OpenAPI (API key, thông tin OAuth2/OpenID Connect), và thông tin proxy (tài khoản/mật khẩu nếu có) — đây đều là thông tin kết nối/bí mật, không nên hiển thị công khai cho người không có quyền quản trị/sở hữu.
- Với người dùng không phải admin, thông tin cấu hình chi tiết của toàn bộ hệ thống (bao gồm cấu hình server) không được trả về nguyên trạng qua các API tổng hợp cấu hình; cần xác nhận thêm liệu từng trường bí mật (ví dụ token OAuth, mật khẩu proxy) có được che/ẩn riêng khi trả về cấu hình của một server cụ thể mà người dùng đó sở hữu hay không.
- Chưa xác nhận được trong phạm vi đã rà soát liệu có nhật ký kiểm toán (audit log) riêng cho các thao tác tạo/sửa/xoá/bật-tắt server hay không — cần xác nhận thêm; hoạt động gọi tool trong quá trình vận hành có được ghi nhận riêng phục vụ theo dõi hoạt động.
- Các thao tác cần được xác nhận rõ ràng trước khi thực hiện (do có tác động khó hoàn tác hoặc gây gián đoạn dịch vụ): xoá server, xoá "buộc" một server đang được Group sử dụng, và cài lại (reinstall) một server vì thao tác này xoá cache cài đặt và khởi động lại kết nối.

## 8. Tích hợp/phụ thuộc

- Phụ thuộc vào giao thức MCP chuẩn (qua các hình thức: chạy tiến trình cục bộ, kết nối SSE, kết nối Streamable HTTP) để giao tiếp với server đích, lấy danh sách tool/prompt/resource và thực thi lời gọi.
- Với server loại OpenAPI: phụ thuộc vào việc phân tích đặc tả OpenAPI (từ địa chỉ hoặc schema tĩnh) để chuyển đổi các endpoint REST thành tool có thể gọi được, kể cả trường hợp cần xác thực OAuth2 để gọi API.
- Phụ thuộc vào module Group để xác định server/tool nào thực sự được expose ra cho agent gọi vào; bản thân module server không tự mở endpoint công khai.
- Phụ thuộc vào lớp lưu trữ cấu hình dùng chung của hệ thống (tệp cấu hình JSON hoặc cơ sở dữ liệu quan hệ, tuỳ chế độ vận hành) để lưu và đọc cấu hình server.
- Phụ thuộc vào cơ chế cache của trình quản lý gói cài đặt (dùng khi khởi chạy server chạy tiến trình cục bộ được cài qua các trình quản lý gói được hỗ trợ) cho thao tác cài lại (reinstall) và xoá cache toàn hệ thống.
- Có thể phụ thuộc vào một proxy mạng (HTTP/HTTPS, hoặc proxychains cho tiến trình cục bộ) khi server đích chỉ truy cập được qua proxy.
- Hoạt động gọi tool có thể liên quan tới dịch vụ ghi nhận hoạt động (để theo dõi lịch sử sử dụng) — cần xác nhận thêm phạm vi bắt buộc/tuỳ chọn của tích hợp này.
- Khi một phụ thuộc bên ngoài (server đích, dịch vụ xác thực OAuth, trình quản lý gói) gặp lỗi hoặc không phản hồi: hệ thống phản ánh lỗi bằng trạng thái riêng của server đó (mất kết nối kèm thông báo, hoặc chờ xác thực) mà không làm gián đoạn các server khác đang hoạt động bình thường; danh sách tool/prompt/resource cho agent chỉ bao gồm những server đang kết nối thành công.
- Giới hạn tích hợp đã biết: proxy dạng proxychains chỉ hỗ trợ trên Linux/macOS (không hỗ trợ Windows); thao tác cài lại chỉ hỗ trợ với một số trình quản lý gói nhất định.

## 9. Tiêu chí chấp nhận

- Tạo được cả bốn loại server hợp lệ (chạy tiến trình cục bộ, SSE, Streamable HTTP, OpenAPI) với thông báo lỗi rõ ràng khi thiếu trường bắt buộc theo từng loại.
- Người dùng thường bị chặn (kèm thông báo phù hợp) khi cố tạo/sửa server chạy tiến trình cục bộ hoặc có lệnh thực thi.
- Không thể xoá một server đang thuộc ít nhất một Group nếu không xác nhận xoá buộc; sau khi xoá buộc, server không còn xuất hiện trong bất kỳ Group nào.
- Bật/tắt server phản ánh đúng và ngay lập tức trạng thái kết nối thực tế (ngắt kết nối khi tắt, tự kết nối lại khi bật).
- Tải lại (reload) luôn áp dụng đúng cấu hình mới nhất đang lưu; cài lại (reinstall) chỉ thành công với server chạy tiến trình cục bộ được cài qua trình quản lý gói hỗ trợ, và báo lỗi rõ ràng (không phải lỗi hệ thống chung chung) khi không đủ điều kiện.
- Bật/tắt và ghi đè mô tả cho từng tool/prompt/resource hoạt động độc lập với nhau và độc lập với trạng thái tổng thể của server; thao tác đặt lại mô tả luôn trả về đúng mô tả gốc mới nhất từ server đích.
- Danh sách server trả về đúng theo quyền của người gọi: admin thấy toàn bộ; người dùng thường chỉ thấy server của mình và server công khai của người khác.
- Đổi tên server không làm mất cấu hình và cập nhật đồng bộ mọi tham chiếu trong Group.
- Đổi tên/xoá/xoá buộc, bật/tắt, tải lại, cài lại đều là các thao tác được xác nhận rõ ràng trước khi thực hiện trên giao diện, tránh thao tác nhầm gây gián đoạn.
- Khi server đích yêu cầu xác thực OAuth hoặc mất kết nối, trạng thái tương ứng phải hiển thị rõ ràng cho quản trị viên thay vì một lỗi chung không rõ nguyên nhân.
- Thêm hàng loạt nhiều server cùng lúc trả về kết quả chi tiết theo từng mục (thành công/thất bại kèm lý do), không làm mất các mục đã tạo thành công do lỗi của mục khác.
