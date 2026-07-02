# Tài nguyên tĩnh nội bộ (Builtin Resource)

## 1. Mục tiêu

Builtin Resource cho phép admin định nghĩa sẵn các nội dung tĩnh — văn bản hướng dẫn, tài liệu tham khảo, quy tắc an toàn (safety rule), hoặc dữ liệu mẫu — mà **không gắn với bất kỳ MCP server nào**. Nội dung này được hub expose ra ngoài như một resource chuẩn của giao thức MCP, có URI riêng, để AI agent/skill có thể liệt kê và đọc như đọc resource từ một MCP server thật.

Tính năng giải quyết các vấn đề:

- Cần cung cấp cho agent một tài liệu tham khảo, hướng dẫn nghiệp vụ, hoặc quy tắc an toàn dùng chung mà không cần dựng riêng một MCP server chỉ để phục vụ nội dung tĩnh.
- Cần đính kèm tài liệu tham khảo cho một skill (builtin prompt) mà không nhúng thẳng nội dung dài vào template của skill.
- Một số nội dung (ví dụ: thông tin đăng nhập dùng cho môi trường test) cần được đánh dấu nhạy cảm để hạn chế người xem trên dashboard.

Người dùng/vai trò chính: **admin** (người tạo, quản lý resource) và **agent/AI client** kết nối qua giao thức MCP (người tiêu thụ nội dung). User thường của dashboard chỉ xem được danh sách, không thao tác.

Kết quả mong muốn: admin có một nơi quản lý tập trung các resource tĩnh, resource được expose đúng và ổn định qua MCP, và nội dung nhạy cảm không bị lộ ra màn hình cho người dùng không phải admin.

### Có làm

- Tạo/sửa/xoá resource tĩnh (uri, tên, mô tả, mimeType, nội dung, trạng thái bật/tắt, loại, cờ nhạy cảm).
- Phân loại resource theo `type`: `static` (tài nguyên thông thường) hoặc `safety` (quy tắc an toàn).
- Đánh dấu resource là `sensitive` để ẩn nội dung thật trên dashboard đối với user không phải admin.
- Cho phép một skill (builtin prompt) tham chiếu tới một hoặc nhiều resource làm tài liệu đính kèm.
- Bảo vệ dữ liệu đang được tham chiếu: chặn tắt resource nếu còn skill đang bật dùng tới; yêu cầu xác nhận khi xoá resource đang được tham chiếu.
- Expose resource đã bật (enabled) ra ngoài qua giao thức MCP (liệt kê resource, đọc nội dung resource).

### Không làm

- Không hỗ trợ resource động/có tham số (resource template) — đó là cơ chế riêng của MCP server ngoài, không thuộc phạm vi builtin resource.
- Không có versioning/lịch sử thay đổi nội dung.
- Không giới hạn resource theo group hay theo user — resource đã bật hiển thị cho mọi group.
- Không mã hoá nội dung lưu trữ; cờ `sensitive` chỉ ẩn hiển thị trên dashboard, không phải cơ chế mã hoá hay kiểm soát truy cập ở tầng giao thức MCP.
- Không có audit log riêng cho việc xem/sửa/xoá resource.
- Không hỗ trợ nội dung nhị phân (ảnh, file đính kèm) — chỉ nội dung dạng text/JSON/markdown lưu trong một trường văn bản.

## 2. Actor

- **Admin**: có toàn quyền tạo, xem (kể cả nội dung nhạy cảm), sửa, xoá resource; là người duy nhất được thao tác ghi trên resource.
- **User thường (đã đăng nhập, không phải admin)**: chỉ xem được danh sách và thông tin mô tả của resource; nội dung của resource đánh dấu `sensitive` bị ẩn khỏi mọi phản hồi trả về cho họ.
- **Agent/AI client (kết nối qua giao thức MCP)**: liệt kê và đọc nội dung của các resource đang bật, thông qua các thao tác chuẩn của MCP (list resources, read resource). Kênh này không phân biệt admin hay không — bất kỳ client nào kết nối được tới hub đều đọc được nội dung đầy đủ của resource đã bật.
- **Hệ thống kiểm thử skill (Test Session)**: khi một skill có đính kèm resource được chạy thử, hệ thống tự nạp nội dung đầy đủ của các resource đó vào ngữ cảnh gửi cho model thử nghiệm.

## 3. Luồng nghiệp vụ

### Luồng chính — Tạo và sử dụng resource

1. Admin mở trang quản lý resource, nhập tên, mô tả, nội dung; hệ thống tự gợi ý URI từ tên (dạng `resource://...`), admin có thể sửa tay trước khi lưu.
2. Admin chọn loại resource (`static` mặc định, hoặc `safety`), MIME type (mặc định `text/plain`), và có thể bật cờ "sensitive" nếu nội dung chứa thông tin nhạy cảm.
3. Hệ thống kiểm tra bắt buộc phải có URI và nội dung, URI không được trùng với resource đã tồn tại; nếu hợp lệ, resource được lưu và mặc định ở trạng thái bật (enabled).
4. Resource đã bật lập tức xuất hiện trong danh sách resource mà hub trả về khi một agent/AI client liệt kê resource qua giao thức MCP, không phân biệt group đang kết nối.
5. Agent/AI client có thể đọc nội dung resource qua giao thức MCP bằng đúng URI đã tạo.
6. Admin có thể đính kèm resource vào một skill (builtin prompt) để làm tài liệu tham khảo cho skill đó.
7. Khi skill được chạy thử (test session), nội dung đầy đủ của các resource đính kèm được nạp vào ngữ cảnh gửi cho model.
8. Admin có thể sửa nội dung, mô tả, MIME type, trạng thái bật/tắt, loại, cờ nhạy cảm bất kỳ lúc nào; riêng URI không thể thay đổi sau khi tạo.
9. Khi không còn cần dùng, admin xoá resource; nếu resource đang không bị skill nào tham chiếu, xoá thành công ngay.

### Luồng lỗi/ngoại lệ

- Thiếu URI hoặc thiếu nội dung khi tạo → từ chối, báo lỗi thiếu dữ liệu bắt buộc.
- URI bị trùng với resource đã có → từ chối, báo trùng URI.
- Cố sửa URI của resource đã tồn tại → từ chối, URI là định danh kỹ thuật bất biến sau khi tạo.
- `type` gửi lên khác `static`/`safety` → từ chối, báo giá trị không hợp lệ.
- User không phải admin gọi thao tác tạo/sửa/xoá → từ chối truy cập.
- Tắt (disable) một resource đang được ít nhất một skill **đang bật** tham chiếu → bị chặn, hệ thống trả về danh sách các skill đang phụ thuộc để admin biết cần gỡ tham chiếu hoặc tắt skill trước.
- Xoá một resource đang được skill tham chiếu (kể cả skill đang tắt) → bị chặn theo mặc định, kèm danh sách skill liên quan; admin phải xác nhận "xoá cưỡng bức" thì mới xoá được — khi đó liên kết trong các skill đó bị gỡ nhưng skill vẫn giữ nguyên.
- Resource không tồn tại (id sai) khi xem/sửa/xoá → báo không tìm thấy.
- User thường cố đọc thử nội dung của resource nhạy cảm qua chức năng đọc thủ công trên dashboard → bị từ chối truy cập.

## 4. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái/thuộc tính chính | Quan hệ |
| --- | --- | --- | --- |
| Builtin Resource | Nội dung tĩnh do admin định nghĩa, có URI riêng, expose qua MCP, không thuộc về MCP server nào | `enabled` (bật/tắt), `type` (`static`/`safety`), `sensitive` (nhạy cảm hay không) | Có thể được 0..n Skill tham chiếu tới làm tài liệu đính kèm |
| Skill (Builtin Prompt) | Kịch bản/hướng dẫn cho agent, có thể đi kèm danh sách resource tham khảo | `enabled`, danh sách resource tham chiếu | Tham chiếu tới 0..n Builtin Resource |

Các trường dữ liệu quan trọng ở mức nghiệp vụ của Builtin Resource:

- **URI**: định danh duy nhất, dạng `resource://...`, bất biến sau khi tạo, dùng để skill tham chiếu và để agent đọc qua MCP.
- **Tên/mô tả**: thông tin hiển thị cho người quản trị và cho agent khi liệt kê resource.
- **MIME type**: kiểu nội dung (mặc định `text/plain`), giúp bên tiêu thụ hiểu định dạng nội dung (text, JSON, markdown...).
- **Nội dung**: văn bản thực tế được trả về khi resource được đọc.
- **Trạng thái bật/tắt**: resource tắt sẽ không xuất hiện và không đọc được qua MCP, nhưng vẫn còn trong hệ thống quản trị.
- **Loại (`static`/`safety`)**: phân loại nghiệp vụ, `safety` dùng cho nội dung quy tắc an toàn.
- **Cờ nhạy cảm (`sensitive`)**: đánh dấu nội dung cần ẩn khỏi user thường trên dashboard.

## 5. Quy tắc nghiệp vụ

- URI là bắt buộc, duy nhất trên toàn hệ thống, và không thể thay đổi sau khi tạo.
- Nội dung là bắt buộc khi tạo mới.
- MIME type mặc định là `text/plain` nếu không nhập.
- `type` chỉ nhận hai giá trị `static` hoặc `safety`, mặc định `static`.
- Resource mới tạo mặc định ở trạng thái bật (enabled).
- Cờ `sensitive` mặc định là false, do admin tự đánh dấu khi tạo hoặc sửa.
- Chỉ admin được tạo, sửa, xoá resource; user thường chỉ có quyền xem.
- Không được tắt một resource đang được ít nhất một skill **đang bật** tham chiếu tới — phải gỡ tham chiếu khỏi skill hoặc tắt skill đó trước.
- Có thể xoá một resource đang được skill tham chiếu, nhưng phải xác nhận xoá cưỡng bức; sau khi xoá, skill liên quan mất liên kết tới resource nhưng bản thân skill không bị xoá.
- Resource builtin không gắn với group hay MCP server cụ thể nào: một khi đã bật, resource xuất hiện trong danh sách resource MCP của mọi group, không bị lọc theo cấu hình group như resource của các MCP server ngoài.
- Resource bị tắt sẽ không xuất hiện và không đọc được qua giao thức MCP, kể cả khi được một skill tham chiếu (nội dung sẽ không được nạp vào lúc chạy thử skill).

## 6. Quyền hạn và bảo mật

- **Tạo/sửa/xoá**: chỉ admin. User thường gọi các thao tác này sẽ bị từ chối.
- **Xem danh sách/chi tiết trên dashboard**: mọi user đã đăng nhập đều xem được các trường mô tả (URI, tên, mô tả, MIME type, trạng thái, loại). Riêng trường nội dung của resource có cờ `sensitive = true` **bị ẩn (redact) khỏi phản hồi** trả về cho user không phải admin — chỉ admin mới nhận được nội dung thật. Cùng một cơ chế áp dụng cho chức năng đọc thử nội dung trên dashboard: user thường bị từ chối nếu cố đọc nội dung của resource nhạy cảm.
- **Giới hạn quan trọng của cờ `sensitive`**: cờ này chỉ có tác dụng ở **tầng quản trị/dashboard** (các API quản lý resource dùng để hiển thị cho người dùng dashboard). Khi resource được tiêu thụ qua **đúng giao thức MCP** (agent/AI client liệt kê và đọc resource) hoặc khi một skill có đính kèm resource được **chạy kiểm thử**, nội dung đầy đủ luôn được trả về/nạp vào ngữ cảnh, không phân biệt resource có đánh dấu nhạy cảm hay không. Nói cách khác, `sensitive` là cơ chế "ẩn khỏi mắt người dùng thường trên dashboard", không phải cơ chế mã hoá hay kiểm soát truy cập ở tầng giao thức/agent.
- Nội dung resource được lưu ở dạng văn bản thuần, không mã hoá.
- Không có audit log riêng ghi nhận ai đã xem, sửa hay xoá resource, hoặc ai đã đọc nội dung resource nhạy cảm.
- **Thao tác cần xác nhận**: xoá một resource đang bị skill tham chiếu bắt buộc phải xác nhận "xoá cưỡng bức" kèm hiển thị rõ danh sách các skill sẽ bị ảnh hưởng trước khi cho phép xoá; mọi thao tác xoá trên dashboard đều có hộp thoại xác nhận trước khi thực hiện.

## 7. Tích hợp/phụ thuộc

- Phụ thuộc dữ liệu vào Skill (Builtin Prompt) để biết một resource có đang "được dùng" hay không, phục vụ quy tắc chặn tắt/xoá resource.
- Được expose ra ngoài cho mọi agent/AI client kết nối tới hub qua giao thức MCP (liệt kê resource, đọc nội dung resource); không phụ thuộc vào group đang kết nối.
- Được tính năng kiểm thử skill (Test Session) sử dụng: khi chạy thử một skill có resource đính kèm, nội dung resource được nạp trực tiếp vào ngữ cảnh gửi cho model thử nghiệm.
- Không phụ thuộc vào bất kỳ MCP server ngoài nào — nội dung hoàn toàn tĩnh, do admin nhập tay, không có cơ chế đồng bộ tự động từ nguồn dữ liệu bên ngoài.
- Khi resource bị tắt: biến mất khỏi danh sách MCP, không đọc được qua MCP và không được nạp khi chạy thử skill, nhưng vẫn hiển thị bình thường trong khu vực quản trị.
- Nếu tầng lưu trữ dữ liệu (file cấu hình hoặc cơ sở dữ liệu) gặp sự cố, các thao tác đọc/ghi resource sẽ lỗi theo cơ chế lỗi chung của toàn hệ thống lưu trữ; không có cơ chế dự phòng riêng cho resource.

## 8. Tiêu chí chấp nhận

- Admin tạo được resource mới với URI duy nhất và nội dung bắt buộc; hệ thống từ chối rõ ràng khi thiếu dữ liệu bắt buộc hoặc URI trùng.
- Admin sửa được mọi trường trừ URI; yêu cầu đổi URI bị từ chối rõ ràng.
- User không phải admin không thể tạo, sửa, xoá resource.
- Danh sách/chi tiết resource trả về cho user thường không lộ nội dung thật của resource được đánh dấu nhạy cảm; admin luôn xem được nội dung đầy đủ.
- Resource đang bật xuất hiện đúng và đọc được nội dung qua giao thức MCP; resource đang tắt không xuất hiện và không đọc được.
- Không thể tắt một resource đang được skill đang bật tham chiếu; hệ thống báo lỗi kèm danh sách skill liên quan.
- Xoá resource đang được tham chiếu yêu cầu xác nhận xoá cưỡng bức; sau khi xoá cưỡng bức, các skill liên quan vẫn còn nhưng mất liên kết tới resource đã xoá.
- Khi một skill có đính kèm resource được chạy kiểm thử, nội dung đầy đủ của resource đó được đưa vào ngữ cảnh gửi cho model, bất kể resource có đánh dấu nhạy cảm hay không.
