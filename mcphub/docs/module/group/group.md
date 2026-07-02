# Quản lý Group (nhóm MCP server)

## 1. Mục tiêu

Group cho phép người dùng gom nhiều MCP server đã cấu hình trong MCPHub thành một "điểm truy cập" (endpoint) MCP độc lập, có thể chọn lọc chỉ expose một tập con tool/prompt/resource của từng server thay vì toàn bộ. Đây là cơ chế chính để:

- Tạo ra các endpoint MCP theo mục đích sử dụng (ví dụ: một group "coding-tools" chỉ gồm server Git + server filesystem, một group "research" chỉ gồm server search + server crawler), thay vì phải bật/tắt server thủ công cho từng client.
- Kiểm soát bề mặt (surface) mà một MCP client/agent nhìn thấy: chỉ những tool/prompt/resource được chọn trong group mới xuất hiện khi client liệt kê capability qua endpoint của group đó.
- Làm đơn vị cấp quyền: bearer key có thể bị giới hạn chỉ được gọi vào một số group nhất định (`accessType: 'groups'` + danh sách `allowedGroups`).
- Làm đơn vị đo lường: chi phí ngữ cảnh (context footprint, số token mà tool definitions chiếm dụng) được tính và hiển thị theo từng group để người dùng biết endpoint nào đang "nặng".

Kết quả mong muốn: người dùng tạo một group, chọn server và (tuỳ chọn) chọn tập tool/prompt/resource cụ thể trong từng server, sau đó lấy được một URL endpoint (`/sse/:group` hoặc `/mcp/:group`) để cấu hình trong MCP client.

## 2. Phạm vi

### Có làm

- Tạo, xem, sửa, xoá group (tên, mô tả, danh sách server).
- Thêm/xoá từng server trong group.
- Cấu hình cho mỗi server trong group: expose toàn bộ (`all`) hoặc một danh sách tool/prompt/resource cụ thể.
- Cập nhật riêng danh sách tool được phép cho một server trong group.
- Tạo hàng loạt (batch) nhiều group trong một request.
- Dùng group làm phạm vi lọc capability khi client kết nối vào endpoint `/sse/:group` hoặc `/mcp/:group`.
- Dùng group làm phạm vi cấp quyền cho bearer key.
- Xuất một group thành template cấu hình để tái sử dụng.

### Không làm

- Group không tự quản lý vòng đời kết nối tới server con (kết nối/health-check là trách nhiệm của server, không phải group).
- Group không có cờ "public/private" riêng của chính nó — khả năng hiển thị dữ liệu nhạy cảm phụ thuộc vào thuộc tính `visibility` của từng server con và cơ chế phân quyền chung, không phải một trường trên group.
- Group không kiểm soát việc gọi tool thành công hay thất bại về mặt nghiệp vụ của server đó — group chỉ quyết định tool/prompt/resource nào được liệt kê/cho phép gọi.

## 3. Actor

- **Admin**: tạo/sửa/xoá bất kỳ group nào (kể cả group không sở hữu), thêm/bớt server, cấu hình tool/prompt/resource, xem toàn bộ danh sách group trong hệ thống.
- **User thường (đã đăng nhập)**: có thể tạo group mới (group sẽ thuộc sở hữu của họ), chỉ được sửa/xoá/thêm-bớt server trên group do chính mình sở hữu. Khi liệt kê danh sách group, chỉ thấy các group mình sở hữu (không thấy group của người khác, kể cả khi group đó chứa server public).
- **Agent/MCP client**: không thao tác trực tiếp lên group qua API quản trị; kết nối vào group thông qua endpoint MCP (`/sse/:group`, `/mcp/:group`) bằng bearer key hoặc JWT, chỉ nhìn thấy tập tool/prompt/resource mà group cho phép.
- **Hệ thống ngoài**: module Testing (playground kiểm thử) và module Template dùng group làm phạm vi — một phiên kiểm thử (test session) có thể gắn với một group cụ thể; một group có thể được xuất thành template cấu hình.

## 4. Luồng nghiệp vụ

### Luồng chính — tạo và sử dụng một group

1. Người dùng (đã đăng nhập) tạo group mới: nhập tên (bắt buộc, duy nhất trong hệ thống), mô tả (tuỳ chọn), và chọn danh sách server có sẵn để đưa vào group.
2. Với mỗi server được chọn, người dùng có thể để mặc định "expose toàn bộ" (`all`) hoặc chọn cụ thể tool/prompt/resource nào được phép hiển thị qua group này.
3. Hệ thống kiểm tra tên group chưa tồn tại, lọc bỏ những server không còn tồn tại trong danh sách server hệ thống, gán chủ sở hữu (owner) là người tạo, rồi lưu group.
4. Group xuất hiện trong danh sách của người tạo, kèm URL endpoint dạng `/sse/<tên-group>` (và `/mcp/<tên-group>`) để dùng trong cấu hình MCP client.
5. Khi một MCP client kết nối vào endpoint theo tên/ID group, hệ thống xác thực (bearer key hoặc JWT), tra group tương ứng, lọc ra các server thuộc group còn hoạt động, rồi với từng server lọc tiếp tool/prompt/resource theo cấu hình đã chọn ở bước 2.
6. Client chỉ nhận được danh sách tool/prompt/resource đã lọc; khi gọi một tool nằm ngoài danh sách cho phép của group, tool đó coi như không tồn tại trong phạm vi group (không được liệt kê).
7. Người dùng có thể sửa lại group bất kỳ lúc nào: đổi tên/mô tả, thêm/bớt server, đổi lại tập tool/prompt/resource cho từng server, hoặc cập nhật hàng loạt danh sách server.
8. Người dùng xoá group khi không còn cần endpoint đó; các server con không bị ảnh hưởng (vẫn tồn tại độc lập, chỉ mất liên kết với group).

### Luồng phụ — endpoint trỏ trực tiếp vào một server (không qua group)

- Nếu tham số trong URL endpoint không khớp với tên/ID group nào đang tồn tại (hoặc khớp một group rỗng không có server), hệ thống thử coi tham số đó là tên của một server đơn lẻ; nếu khớp, endpoint hoạt động như một "group ảo" chỉ chứa đúng server đó với toàn bộ tool/prompt/resource của server này. Đây là cơ chế tương thích ngược giúp mỗi server luôn có thể được truy cập độc lập mà không cần tạo group riêng.

### Luồng lỗi/ngoại lệ

- Tạo group với tên đã tồn tại: hệ thống từ chối, không tạo, trả lỗi "group đã tồn tại".
- Tạo/sửa group thiếu tên: từ chối ngay từ đầu, yêu cầu bắt buộc phải có tên.
- Thêm server không tồn tại vào group (qua API thêm 1 server): bị từ chối.
- Cập nhật group với danh sách server chứa tên server không còn tồn tại trong hệ thống: những server không hợp lệ bị âm thầm loại bỏ khỏi danh sách lưu xuống, không làm cả request thất bại.
- Sửa/xoá/thêm-bớt server trên group mà người thực hiện không phải admin và không phải chủ sở hữu group: bị từ chối, coi như "không tìm thấy group" (không phân biệt lỗi 403/404 cho người gọi để tránh lộ thông tin tồn tại của group).
- Tạo hàng loạt (batch) nhiều group: mỗi group được kiểm tra và tạo độc lập; nếu một số group hợp lệ và một số không, các group hợp lệ vẫn được tạo, phần còn lại trả về lỗi tương ứng cho từng mục (kết quả "một phần thành công").
- Cấu hình tool/prompt/resource sai định dạng (không phải `"all"` hoặc mảng chuỗi): request bị từ chối trước khi ghi dữ liệu.
- Endpoint MCP được gọi với tham số group không khớp group nào và cũng không khớp tên server nào: không có capability nào được trả về cho phiên đó.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Group | Một endpoint MCP logic, gom nhiều server lại với nhau | Tồn tại / đã xoá (không có trạng thái nháp) | Có một owner (user); chứa nhiều liên kết Group-Server |
| Cấu hình server trong Group (Group-Server) | Ghi nhận server nào thuộc group đó, thứ tự hiển thị, và tập tool/prompt/resource được phép expose | Gắn/gỡ khỏi group | Thuộc về đúng một Group, tham chiếu tới đúng một Server |
| Server | MCP server đã cấu hình trong hệ thống (nguồn cung cấp tool/prompt/resource thật) | Bật/tắt, đã kết nối/chưa kết nối | Có thể thuộc nhiều Group khác nhau cùng lúc |
| Owner (User) | Người sở hữu group, dùng để phân quyền sửa/xoá | Là tài khoản đăng nhập hệ thống | Một user có thể sở hữu nhiều Group |
| Bearer key | Khoá xác thực cấp cho agent/hệ thống ngoài, có thể giới hạn chỉ dùng được một số Group | Còn hiệu lực / vô hiệu hoá | Có thể tham chiếu tới nhiều Group qua danh sách group được phép |
| Test session (module Testing) | Phiên chạy thử trong playground, có thể gắn với một Group để mô phỏng đúng bộ tool client sẽ thấy | Đang chạy / hoàn tất / huỷ | Tham chiếu tới một Group |

Ghi chú:
- Nếu chủ sở hữu (owner) của group bị xoá khỏi hệ thống, group không bị xoá theo mà trở thành group không có chủ sở hữu — vẫn hoạt động bình thường, admin có thể nhận lại quyền quản lý.
- Nếu một server bị xoá khỏi hệ thống, liên kết của server đó trong mọi group cũng biến mất theo (group không còn giữ tham chiếu tới server đã xoá).
- Việc đổi tên một server không làm mất liên kết của nó trong group — group vẫn nhận diện đúng server đó sau khi đổi tên.

## 6. Quy tắc nghiệp vụ

- Tên group là duy nhất trong toàn hệ thống; không được trùng tên với group khác kể cả khi đổi tên một group đã tồn tại.
- Mỗi server trong group có ba tập capability độc lập: tool, prompt, resource. Với mỗi tập, quy tắc là:
  - **Không cấu hình / để mặc định / giá trị "all"**: cho phép expose toàn bộ (mọi tool/prompt/resource server đó đang có và đang bật).
  - **Một mảng tên/URI cụ thể**: chỉ những mục nằm trong mảng mới được expose qua group đó.
  - **Mảng rỗng**: không có tool/prompt/resource nào thuộc loại đó được expose cho server này trong group — tương đương "khoá hẳn" loại capability này, dù server vẫn thuộc group.
- Chỉ những server còn tồn tại trong hệ thống mới được giữ lại trong danh sách server của group; server đã bị xoá hoặc chưa từng được cấu hình sẽ tự động bị loại khi tạo/cập nhật group.
- Quyền sửa đổi group (đổi tên/mô tả, thêm/bớt server, đổi cấu hình tool/prompt/resource, xoá group) chỉ dành cho admin hoặc chính chủ sở hữu group đó; người dùng khác không có quyền, kể cả khi biết ID group.
- Bất kỳ ai đã đăng nhập đều có thể tạo group mới; group mới tạo mặc định thuộc sở hữu người tạo.
- Danh sách group hiển thị cho một user không phải admin chỉ gồm các group do chính họ sở hữu; group của người khác không hiển thị trong danh sách quản trị dù bên trong group đó có chứa server công khai.
- Khi client thực sự kết nối vào endpoint của một group (không phải khi liệt kê group trong trang quản trị), quyền truy cập được quyết định bởi xác thực bearer key/JWT và khả năng hiển thị (visibility) của từng server con — không bị chặn chỉ vì group đó không do người dùng hiện tại sở hữu. Điều này đảm bảo một agent dùng bearer key hợp lệ vẫn gọi được vào group do admin tạo.
- Bearer key có thể được giới hạn (`accessType: 'groups'`) để chỉ dùng được với một danh sách group cụ thể; nếu bearer key không thuộc loại này (`accessType: 'all'`) thì được dùng với mọi group.

## 7. Quyền hạn và bảo mật

- Toàn bộ API quản trị group yêu cầu người dùng đã xác thực (đăng nhập); không có thao tác quản trị group nào công khai không cần đăng nhập.
- Sửa, xoá, thêm/bớt server, đổi cấu hình tool trên một group: chỉ admin hoặc chủ sở hữu group được phép; các actor khác nhận phản hồi như group không tồn tại.
- Xem danh sách group: bị lọc theo quyền sở hữu đối với người dùng không phải admin.
- Dữ liệu nhạy cảm liên quan gián tiếp: danh sách server và tool/prompt/resource được chọn trong group có thể phản ánh cấu trúc hạ tầng nội bộ (tên server, tên tool) — nên chỉ admin/chủ sở hữu mới xem/sửa được cấu hình chi tiết này.
- Hành động xoá group là hành động không thể hoàn tác (group bị xoá hẳn khỏi hệ thống); giao diện yêu cầu xác nhận trước khi xoá.
- Việc gán quyền truy cập group cho bearer key (danh sách `allowedGroups`) là điểm kiểm soát chính cho agent/hệ thống ngoài — cấu hình sai (ví dụ để `accessType: 'all'` cho một key lẽ ra cần giới hạn) sẽ khiến agent thấy được nhiều group hơn dự kiến.

## 8. Tích hợp/phụ thuộc

- **Server**: group phụ thuộc vào danh sách server đã cấu hình sẵn trong hệ thống; group chỉ tham chiếu (không sở hữu) server, và không thể thêm một server "ảo" chưa được cấu hình.
- **Bearer key / xác thực**: group là đơn vị mà bearer key và JWT dùng để giới hạn phạm vi truy cập MCP; endpoint của group đọc thông tin xác thực trước khi quyết định trả về capability nào.
- **Endpoint MCP (`/sse/:group`, `/mcp/:group`)**: đây là nơi cấu hình group thực sự phát huy tác dụng — mọi thay đổi cấu hình group (thêm/bớt server, đổi tool cho phép) có hiệu lực ngay cho các kết nối mới tới endpoint tương ứng.
- **Module đo chi phí ngữ cảnh (context cost)**: tổng hợp số lượng/kích thước tool đang được expose theo từng group để hiển thị "chi phí" ước tính trên giao diện quản trị.
- **Module Template**: một group có thể được xuất thành template cấu hình (bao gồm danh sách server và lựa chọn capability) để tái sử dụng hoặc chia sẻ.
- **Module Testing (playground)**: phiên kiểm thử có thể được gắn với một group để mô phỏng đúng những gì một agent thực sự thấy khi gọi vào group đó.
- Khi một dependency (ví dụ server con) không khả dụng hoặc bị tắt, server đó bị loại khỏi kết quả liệt kê capability của group thay vì làm lỗi toàn bộ request tới group.

## 9. Tiêu chí chấp nhận

- Tạo được group với tên duy nhất, có thể không chọn server nào (group rỗng vẫn tạo được).
- Không tạo được hai group trùng tên; API trả lỗi rõ ràng cho trường hợp này.
- Có thể thêm/bớt server khỏi group, và cập nhật lại toàn bộ danh sách server trong một lần gọi (batch).
- Có thể cấu hình riêng tool/prompt/resource cho từng server trong group, với ba lựa chọn hợp lệ: mặc định toàn bộ, danh sách cụ thể, hoặc rỗng (không expose gì).
- Cấu hình tool/prompt/resource sai định dạng bị từ chối, không được lưu xuống.
- Người không phải admin và không phải chủ sở hữu không thể sửa/xoá group của người khác.
- Danh sách group hiển thị đúng theo quyền sở hữu: admin thấy tất cả, user thường chỉ thấy group của mình.
- Khi client kết nối vào endpoint của group, chỉ nhận được đúng tập tool/prompt/resource đã cấu hình cho group đó — không nhiều hơn, không ít hơn.
- Xoá một group không làm mất server con hoặc ảnh hưởng tới group khác đang dùng chung server đó.
- Batch tạo nhiều group cho kết quả rõ ràng theo từng mục (thành công/thất bại riêng lẻ), không làm toàn bộ request thất bại chỉ vì một mục lỗi.
