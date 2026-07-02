# Bearer Key (token xác thực tĩnh)

## 1. Mục tiêu

Bearer key là một token tĩnh, dài hạn, dùng để một client hoặc agent bên ngoài (không phải người dùng ngồi trước trình duyệt) có thể gọi vào MCPHub mà không cần đăng nhập bằng tài khoản/mật khẩu để lấy phiên JWT. Đây là cơ chế "credential kiểu API key" bổ sung cho luồng đăng nhập thông thường, phù hợp với các hệ thống tự động (agent, script tích hợp, CLI, dịch vụ nội bộ khác) cần kết nối liên tục vào MCPHub theo cách không tương tác.

Tính năng phục vụ hai nhu cầu khác nhau:

- Cấp cho một hệ thống ngoài một token có thể gọi vào một hoặc nhiều nhóm server (group) cụ thể, giới hạn đúng phạm vi công việc cần thiết — hạn chế rủi ro nếu token bị lộ.
- Cấp cho một tài khoản người dùng cụ thể một token "thay mặt" họ, để agent của người dùng đó gọi vào hệ thống với đúng danh tính và quyền hạn của người dùng, mà không cần người dùng nhập lại mật khẩu mỗi lần.

Kết quả mong muốn: quản trị viên (và người dùng thường, trong phạm vi của chính họ) có thể tạo, xem trạng thái, bật/tắt và thu hồi các bearer key một cách độc lập với việc đổi mật khẩu tài khoản, đồng thời kiểm soát chặt phạm vi mà mỗi token được phép sử dụng.

## 2. Phạm vi

### Có làm

- Tạo bearer key ở hai loại: key hệ thống (system) do quản trị viên quản lý, và key gắn với một người dùng cụ thể (user).
- Với key hệ thống: chọn phạm vi truy cập là "toàn quyền" (mọi group) hoặc "giới hạn theo danh sách group" cụ thể.
- Bật/tắt (enable/disable) một key mà không cần xoá, để tạm dừng quyền truy cập.
- Đổi tên, đổi phạm vi truy cập (đối với key hệ thống) của một key đã tạo.
- Xoá vĩnh viễn một key.
- Danh sách key: quản trị viên xem được toàn bộ key trong hệ thống; người dùng thường chỉ xem được các key user-level thuộc về chính họ.
- Che (mask) giá trị token khi hiển thị lại, chỉ hiển thị đầy đủ đúng một lần tại thời điểm tạo.
- Dọn dẹp key user-level khi tài khoản người dùng sở hữu bị xoá.

### Không làm

- Không hỗ trợ xoay vòng (rotate/regenerate) giá trị token cho một key đã tồn tại — muốn đổi token phải tạo key mới rồi vô hiệu hoá/xoá key cũ.
- Không hỗ trợ thời hạn hết hạn tự động (không có cơ chế TTL/expiry) hay giới hạn số lần gọi.
- Không hỗ trợ đổi loại key (system ↔ user) hay đổi chủ sở hữu sau khi đã tạo.
- Không thay thế cơ chế đăng nhập JWT của dashboard cho người dùng thông thường — bearer key chỉ là kênh xác thực song song dành cho gọi API tự động.
- Không quản lý các cơ chế xác thực khác (OAuth cho MCP server nguồn, API key của chế độ hosted) — các cơ chế này nằm ngoài phạm vi tài liệu này dù có thể cùng tồn tại trên một request.

## 3. Actor

- **Admin**: tạo/sửa/xoá/bật-tắt mọi bearer key (cả loại hệ thống lẫn loại user-level của bất kỳ ai); là actor duy nhất có thể tạo key hệ thống hoặc tạo key user-level thay cho người dùng khác.
- **User (người dùng thường)**: chỉ có thể tạo, xem, sửa, xoá bearer key user-level của chính mình; không thể tạo key hệ thống, không thể chỉnh phạm vi truy cập theo group của key.
- **External system / Agent**: bên cầm giữ token, dùng nó để gọi vào endpoint MCP (và, nếu là key hệ thống toàn quyền, có thể gọi cả API quản trị của dashboard) thay vì đăng nhập.
- **Hệ thống (cơ chế xác thực của MCPHub)**: kiểm tra token gửi kèm mỗi request, đối chiếu với danh sách key đang bật, áp phạm vi truy cập tương ứng trước khi cho phép request đi tiếp.

## 4. Luồng nghiệp vụ

### Luồng chính — tạo và sử dụng key hệ thống (system)

1. Admin mở màn hình quản lý key, chọn tạo key mới với loại "system".
2. Admin chọn phạm vi truy cập: "Toàn quyền" (dùng được cho mọi group/route MCP) hoặc "Theo group cụ thể" — nếu chọn theo group, admin chọn danh sách group được phép.
3. Hệ thống sinh một token ngẫu nhiên, lưu bản ghi key ở trạng thái bật (enabled) mặc định, và trả về **giá trị token đầy đủ đúng một lần** để admin sao chép.
4. Admin cấu hình token này cho hệ thống/agent bên ngoài, dùng làm bearer token khi gọi vào MCPHub.
5. Ở mỗi request tiếp theo, hệ thống đối chiếu token với các key đang bật; nếu khớp và request nằm trong phạm vi được phép (route toàn cục/tên group nằm trong danh sách cho phép, hoặc là key toàn quyền), request được coi là đã xác thực.
6. Với key hệ thống có phạm vi "toàn quyền" và đang bật, token đó còn dùng gọi được cả các API quản trị của dashboard (không chỉ endpoint MCP).
7. Admin có thể bật/tắt hoặc xoá key bất kỳ lúc nào để tạm dừng hoặc thu hồi vĩnh viễn quyền truy cập.

### Luồng chính — tạo và sử dụng key theo người dùng (user-level)

1. Người dùng (hoặc admin thay mặt một người dùng) tạo key loại "user", gắn với đúng một tài khoản người dùng làm chủ sở hữu.
2. Hệ thống sinh token, lưu key, trả về token đầy đủ một lần duy nhất.
3. Agent của người dùng dùng token này để gọi vào endpoint MCP theo route gắn với người dùng đó; hệ thống xác nhận token thuộc về đúng người dùng được yêu cầu trong route trước khi cho qua.
4. Key user-level không dùng để gọi API quản trị dashboard, bất kể còn bật hay không.
5. Chủ sở hữu (hoặc admin) có thể bật/tắt/xoá key này bất cứ lúc nào.

### Luồng lỗi/ngoại lệ

- Thiếu tên key, hoặc tên bị trùng trong cùng phạm vi (cùng loại key, cùng chủ sở hữu) → yêu cầu tạo/sửa bị từ chối.
- Tạo key user-level nhưng không chỉ định được chủ sở hữu hợp lệ (tài khoản không tồn tại) → bị từ chối.
- Người dùng thường cố tạo key hệ thống, hoặc cố đổi phạm vi truy cập theo group của key hệ thống → bị từ chối do không đủ quyền.
- Danh sách group được chọn cho key hệ thống có tham chiếu tới một group không tồn tại → toàn bộ thao tác bị huỷ, không có group nào được lưu một phần.
- Người dùng cố sửa/xoá key không thuộc về mình (và không phải admin) → bị từ chối.
- Token gửi kèm request không khớp bất kỳ key nào đang bật, hoặc khớp một key đã bị tắt → request được coi như chưa xác thực bằng bearer key, hệ thống thử tiếp các cơ chế xác thực khác (nếu có) thay vì báo lỗi ngay.
- Token khớp một key hệ thống bị giới hạn theo group, nhưng request gọi vào route không thuộc danh sách group cho phép (kể cả route toàn cục) → truy cập bị từ chối.
- Token khớp một key user-level, nhưng route đang gọi lại chỉ định một người dùng khác với chủ sở hữu key → truy cập bị từ chối.
- Token khớp một key (bất kỳ loại/phạm vi nào) nhưng request đang gọi vào API quản trị của dashboard và key đó không phải loại hệ thống + toàn quyền → bị từ chối truy cập dashboard (dù key vẫn có thể hợp lệ cho endpoint MCP).
- Cờ cấu hình toàn hệ thống tắt cơ chế xác thực bằng bearer key: với API dashboard, hệ thống bỏ qua bearer key và chuyển sang xét các cơ chế xác thực khác; với endpoint MCP, request vẫn được cho đi tiếp (không chặn), nhưng nếu có token hợp lệ đi kèm thì token đó vẫn được dùng để gắn danh tính/phạm vi cho request.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Bearer key | Một token tĩnh đại diện cho quyền gọi vào hệ thống thay cho đăng nhập; có tên gợi nhớ, giá trị token, loại (system/user), phạm vi truy cập (toàn quyền/theo group) | Đang bật (enabled) / đang tắt (disabled) | Có thể thuộc về một người dùng (chủ sở hữu, chỉ áp dụng cho loại user; có thể để trống với key hệ thống); có thể liên kết tới nhiều group khi phạm vi là "theo group" |
| Liên kết key–group | Ghi nhận một key hệ thống được phép dùng cho một group cụ thể, chỉ tồn tại khi phạm vi truy cập của key là "theo group" | Còn liên kết / đã gỡ liên kết khi key đổi phạm vi hoặc bị xoá | Thuộc về đúng một bearer key và đúng một group |
| Người dùng (chủ sở hữu) | Tài khoản đăng nhập dashboard mà một key user-level đại diện | Tồn tại / đã bị xoá | Một người dùng có thể sở hữu nhiều key user-level; nếu tài khoản bị xoá, các key user-level thuộc về tài khoản đó được dọn dẹp theo |
| Group | Nhóm server MCP mà một key hệ thống có thể được cấp quyền gọi vào khi ở phạm vi "theo group" | — (vòng đời quản lý ở module Group) | Có thể được nhiều key hệ thống tham chiếu tới |

Vòng đời của một bearer key: được tạo (sinh token, hiển thị một lần) → tồn tại ở trạng thái bật, có thể được sửa tên/phạm vi hoặc chuyển bật/tắt nhiều lần → kết thúc khi bị xoá thủ công, hoặc (với key user-level) khi tài khoản chủ sở hữu bị xoá.

## 6. Quy tắc nghiệp vụ

- Mỗi key thuộc đúng một trong hai loại: **system** (không nhất thiết thuộc về ai, do admin toàn quyền quản lý) hoặc **user** (bắt buộc gắn với một chủ sở hữu là tài khoản người dùng có thật).
- Chỉ key loại **system** mới có khái niệm phạm vi truy cập "toàn quyền" hay "theo group"; key loại **user** luôn hoạt động với đầy đủ quyền của chính chủ sở hữu, không cấu hình danh sách group.
- Tên key phải duy nhất trong cùng một phạm vi định danh (cùng loại key + cùng chủ sở hữu); hai người dùng khác nhau vẫn có thể đặt trùng tên key của riêng mình.
- Khi phạm vi truy cập của key hệ thống đổi từ "theo group" sang "toàn quyền", danh sách group giới hạn trước đó bị xoá theo.
- Danh sách group cho phép chỉ được lưu khi tất cả tham chiếu group đều xác định được (theo tên hoặc theo id); nếu có bất kỳ group nào không tìm thấy, thao tác bị huỷ toàn bộ (không lưu một phần).
- Người dùng thường chỉ được tạo key loại user gắn với chính họ; chỉ admin mới được chọn kind, chọn chủ sở hữu thay người khác, hoặc tạo/sửa phạm vi truy cập của key hệ thống.
- Quyền sửa/xoá một key thuộc về admin (mọi key) hoặc chính chủ sở hữu key đó (chỉ áp dụng cho key loại user, đúng chủ sở hữu).
- **Chỉ bearer key loại hệ thống, đang bật, và có phạm vi "toàn quyền" mới được dùng để gọi các API quản trị của dashboard.** Bất kỳ key nào không thoả cả ba điều kiện này (là key user-level, hoặc bị giới hạn theo group) đều bị từ chối khi dùng cho mục đích gọi dashboard, kể cả khi token hợp lệ và còn hiệu lực cho việc gọi endpoint MCP.
- Với endpoint MCP (nơi client/agent thực sự trao đổi dữ liệu với các MCP server), phạm vi được thực thi theo đúng loại key: key hệ thống toàn quyền được gọi mọi route; key hệ thống theo group chỉ được gọi route toàn cục nếu phạm vi là toàn quyền (route toàn cục luôn bị từ chối với key giới hạn theo group), và chỉ được gọi route gắn với group nằm trong danh sách cho phép; key user-level chỉ được gọi route gắn đúng với chủ sở hữu của nó.
- Một key bị tắt (disabled) được coi như không tồn tại đối với mọi mục đích xác thực, dù bản ghi vẫn còn trong danh sách quản lý.
- Toàn hệ thống có một công tắc bật/tắt cơ chế xác thực bằng bearer key; khi tắt, các key vẫn được lưu nhưng không còn là điều kiện bắt buộc để truy cập — với endpoint MCP, hệ thống không chặn request dù thiếu hoặc sai token, nhưng vẫn ưu tiên dùng token hợp lệ (nếu có) để xác định danh tính/phạm vi.

## 7. Quyền hạn và bảo mật

- **Bearer key là dữ liệu nhạy cảm ở mức tương đương mật khẩu**: ai cầm được giá trị token coi như có toàn bộ quyền mà key đó đại diện, không cần biết thêm bất kỳ thông tin đăng nhập nào khác. Đặc biệt, một key hệ thống toàn quyền tương đương với việc sở hữu quyền quản trị viên đầy đủ trên toàn bộ API quản trị của dashboard — lộ loại key này có mức rủi ro cao nhất trong hệ thống.
- Giá trị token đầy đủ chỉ được trả về **đúng một lần** tại thời điểm tạo key; mọi lần xem lại sau đó (danh sách, chỉnh sửa) chỉ hiển thị dạng che (ẩn phần giữa), không thể tra cứu lại giá trị gốc qua giao diện hay API quản lý.
- **Không có tính năng xoay vòng (rotate) token cho một key đã tồn tại.** Khi nghi ngờ hoặc xác nhận token bị lộ, cách xử lý là: tắt hoặc xoá ngay key đang bị lộ để vô hiệu hoá token cũ, sau đó tạo một key mới và phân phối lại token mới cho hệ thống/agent liên quan. Việc tắt/xoá có hiệu lực ngay cho các lần gọi tiếp theo.
- Phân quyền quản lý key: admin quản lý được mọi key trong hệ thống; người dùng thường chỉ xem/sửa/xoá được key user-level của chính mình, không thấy được key của người dùng khác hay key hệ thống.
- Việc xác định "ai được gọi dashboard API" và "ai được gọi endpoint MCP" là hai lớp kiểm soát tách biệt và được thực thi ở hai nơi khác nhau trong hệ thống — một key chỉ hợp lệ cho MCP không tự động có quyền cho dashboard, đây là ranh giới bảo mật cố ý và không được phép bị phá vỡ.
- Khi tài khoản người dùng chủ sở hữu một key user-level bị xoá, các key user-level của tài khoản đó được dọn dẹp theo để tránh còn sót token còn hiệu lực nhưng không rõ chủ; ở lớp lưu trữ quan hệ, việc xoá tài khoản được thiết kế để không âm thầm xoá cứng bản ghi key nhằm tránh mất dấu vết một token có thể vẫn đang được dùng.
- Không có audit log riêng cho việc ai đã tạo/sửa/xoá bearer key nào trong phạm vi đã khảo sát; hệ thống chỉ ghi log vận hành khi một request xác thực thành công/thất bại bằng bearer key (phục vụ chẩn đoán, không phải audit trail đầy đủ).
- Thao tác xoá key ở giao diện quản lý yêu cầu người dùng xác nhận trước khi thực hiện, vì đây là hành động thu hồi quyền truy cập không thể hoàn tác (token cũ không thể khôi phục lại).

## 8. Tích hợp/phụ thuộc

- Bearer key phụ thuộc vào module **Người dùng** để xác định chủ sở hữu hợp lệ của key user-level; nếu tài khoản không tồn tại, không thể tạo được key loại này.
- Bearer key phụ thuộc vào module **Group** để xác thực và ghi nhận danh sách group được phép khi key hệ thống ở phạm vi "theo group"; group phải tồn tại tại thời điểm gán, việc đổi tên/xoá group về sau có thể ảnh hưởng tới khả năng khớp phạm vi khi xác thực.
- Cơ chế xác thực chung của hệ thống (áp dụng cho cả API quản trị dashboard và endpoint MCP) gọi vào danh sách bearer key đang bật ở mỗi request để đối chiếu token; đây là một trong nhiều phương thức xác thực được thử song song với đăng nhập bằng JWT và (ở endpoint MCP) xác thực OAuth — bearer key không phải phương thức duy nhất, các phương thức được thử tuần tự cho tới khi có một phương thức xác nhận được request.
- Tên header chứa token và việc token có được chấp nhận qua tham số truy vấn (dành cho client không tự đặt được header) là cấu hình chung ở cấp hệ thống, áp dụng cho toàn bộ các key chứ không cấu hình riêng theo từng key.
- Nếu module Group hoặc module Người dùng không khả dụng/lỗi khi đang xử lý một request xác thực bằng bearer key theo phạm vi group hoặc theo chủ sở hữu, request đó bị coi là không xác định được phạm vi và bị từ chối thay vì mặc định cho qua.
- Giới hạn tích hợp: cơ chế này không áp dụng cho các phương thức xác thực khác của MCPHub (đăng nhập JWT, OAuth phía MCP server nguồn, API key của chế độ hosted) — các cơ chế đó có vòng đời và quy tắc quản lý riêng, chỉ cùng tồn tại trên cùng một request ở vai trò "được thử nếu bearer key không khớp".

## 9. Tiêu chí chấp nhận

- Admin tạo được key hệ thống với phạm vi toàn quyền hoặc theo danh sách group, nhận được token đầy đủ đúng một lần.
- Người dùng thường tạo được key user-level cho chính mình, không tạo được key hệ thống hay key thay mặt người khác.
- Token trả về sau lần tạo đầu tiên không thể xem lại nguyên vẹn qua danh sách/chỉnh sửa key ở các lần sau.
- Key bị tắt hoặc bị xoá không còn xác thực được cho bất kỳ request nào ngay từ lần gọi tiếp theo.
- Gọi API quản trị dashboard bằng key user-level, hoặc bằng key hệ thống bị giới hạn theo group, đều bị từ chối; chỉ key hệ thống toàn quyền đang bật mới thành công.
- Gọi endpoint MCP bằng key hệ thống theo group nhưng nhắm tới group không nằm trong danh sách cho phép (hoặc route toàn cục) bị từ chối; nhắm tới group được phép thì thành công.
- Gọi endpoint MCP bằng key user-level nhưng theo route của người dùng khác bị từ chối; theo đúng route của chủ sở hữu thì thành công.
- Tạo/sửa key hệ thống với danh sách group có chứa một group không tồn tại bị từ chối toàn bộ, không lưu một phần dữ liệu.
- Đặt trùng tên key trong cùng phạm vi (cùng loại + cùng chủ sở hữu) bị từ chối với thông báo rõ ràng; trùng tên khác phạm vi (khác chủ sở hữu) vẫn được chấp nhận.
- Người dùng không phải admin và không phải chủ sở hữu key không sửa/xoá được key đó, nhận phản hồi từ chối quyền truy cập rõ ràng.
- Xoá tài khoản người dùng kéo theo việc key user-level của tài khoản đó không còn dùng xác thực thành công được nữa.
