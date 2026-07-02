# Module Logs (Nhật ký vận hành hệ thống)

## 1. Mục tiêu

Module Logs giúp người vận hành MCPHub quan sát "hộp đen" của tiến trình hub đang chạy: các dòng log kỹ thuật (info/warn/error/debug) do chính ứng dụng và các tiến trình MCP server con phát ra trong quá trình hoạt động. Mục đích là hỗ trợ debug sự cố, theo dõi tình trạng kết nối server theo thời gian thực, mà không cần SSH vào máy chủ để đọc console/terminal.

Kết quả mong muốn: khi hệ thống gặp lỗi hoặc hành vi bất thường (server không kết nối được, lỗi khởi tạo, cảnh báo cấu hình...), người vận hành có thể mở giao diện quản trị, xem ngay các dòng log gần nhất, lọc theo mức độ/nguồn, và theo dõi log mới phát sinh theo thời gian thực mà không cần reload trang.

Giá trị nghiệp vụ: rút ngắn thời gian chẩn đoán sự cố vận hành (MTTR), giảm phụ thuộc vào quyền truy cập hạ tầng (server, container) để xem log, tập trung hoá log của tiến trình chính và log lỗi (stderr) của các MCP server con vào một nơi duy nhất trên dashboard.

## 2. Phạm vi

### Có làm

- Thu thập log kỹ thuật phát sinh trong lúc tiến trình MCPHub đang chạy (console log của tiến trình chính, và log lỗi/stderr do các MCP server con — chạy qua STDIO — phát ra).
- Lưu tạm các log này trong bộ nhớ (RAM) của tiến trình, giữ tối đa **1000 dòng log gần nhất** (khi vượt quá, dòng cũ nhất bị loại bỏ theo cơ chế FIFO).
- Cho phép xem toàn bộ log đang lưu trong bộ nhớ qua giao diện dashboard.
- Cho phép xoá toàn bộ log đang lưu trong bộ nhớ.
- Phát log mới theo thời gian thực tới dashboard đang mở (qua kết nối stream một chiều từ server tới trình duyệt).
- Phân loại log theo mức độ (info, warn, error, debug) và theo nguồn phát sinh (tiến trình chính "main" hoặc tiến trình MCP server con "child").
- Cho phép lọc log trên giao diện theo từ khoá, mức độ, nguồn phát sinh; tự cuộn xuống dòng log mới nhất.

### Không làm

- **Không phải audit log nghiệp vụ**: module này không ghi nhận "ai đã gọi tool nào, khi nào, với tham số gì" theo góc độ nghiệp vụ/bảo mật. Việc đó thuộc về module Activity (nhật ký hoạt động), được lưu trữ lâu dài trong cơ sở dữ liệu, tách biệt hoàn toàn với module Logs.
- **Không lưu trữ lâu dài (không persist)**: log chỉ tồn tại trong bộ nhớ của tiến trình đang chạy. Khi tiến trình MCPHub khởi động lại (restart/deploy/crash), toàn bộ log hiện có sẽ mất, không có cơ chế ghi ra file hay cơ sở dữ liệu.
- **Có giới hạn dung lượng buffer**: tối đa 1000 dòng log được giữ trong bộ nhớ tại một thời điểm; log cũ hơn bị loại bỏ tự động khi vượt ngưỡng, không có cảnh báo khi log bị loại bỏ.
- Không hỗ trợ tìm kiếm/lọc trên toàn bộ lịch sử log về sau (vì không lưu trữ ngoài bộ nhớ, không có khả năng tra cứu log của các lần chạy trước).
- Không hỗ trợ xuất log ra file, không có API tải log dạng file.
- Không che (mask/redact) dữ liệu nhạy cảm có thể vô tình xuất hiện trong nội dung log (log là nguyên văn những gì `console.log/warn/error/debug` ghi ra).
- Không phân biệt log theo từng người dùng — đây là log kỹ thuật toàn cục của tiến trình, không gắn với một phiên làm việc hay tài khoản cụ thể.

## 3. Actor

- **Admin**: là actor chính được thiết kế để sử dụng module này. Trên giao diện, mục "Logs" trong menu điều hướng chỉ hiển thị cho tài khoản có quyền quản trị (`isAdmin`); admin có thể xem log, lọc log, xoá log và theo dõi log thời gian thực.
- **User (đăng nhập thường, không phải admin)**: menu "Logs" không hiển thị trên giao diện cho tài khoản này. Tuy nhiên cần lưu ý một điểm về mặt kỹ thuật/rủi ro: các API đọc log, xoá log và stream log ở phía máy chủ hiện chỉ yêu cầu **đã đăng nhập hợp lệ** (xác thực chung của toàn bộ API quản trị), chứ **không có bước kiểm tra riêng "phải là admin"** như một số API nhạy cảm khác trong hệ thống (ví dụ nhóm API Testing yêu cầu quyền admin tường minh). Vì vậy việc "chỉ admin xem/xoá log được" hiện chỉ được đảm bảo ở lớp giao diện (ẩn menu), chưa được chốt chặn ở lớp API.
- **Operator**: không có vai trò riêng biệt cho log trong hệ thống; nếu cần theo dõi vận hành ở tầng hạ tầng, vẫn phải dựa vào công cụ ngoài (log của process manager, container, v.v.) vì module này không thay thế các công cụ đó.
- **Agent / External system**: không tương tác trực tiếp với module Logs; các MCP server con chỉ là nguồn phát sinh dữ liệu log (thông qua log lỗi/stderr), không phải actor chủ động gọi API log.

## 4. Luồng nghiệp vụ

### Luồng chính — Xem log thời gian thực

1. Admin đăng nhập vào dashboard, mở trang "Logs" (chỉ hiển thị trong menu với tài khoản admin).
2. Hệ thống tải về toàn bộ log hiện đang có trong bộ nhớ tại thời điểm mở trang (danh sách log tối đa 1000 dòng gần nhất).
3. Song song, trình duyệt mở một kết nối theo thời gian thực tới máy chủ để nhận log mới phát sinh sau thời điểm tải trang.
4. Mỗi khi có dòng log mới (do tiến trình MCPHub hoặc một MCP server con phát sinh), hệ thống đẩy ngay dòng log đó tới các trình duyệt đang mở trang Logs; giao diện tự thêm vào danh sách và tự cuộn xuống dòng mới nhất (nếu bật chế độ tự cuộn).
5. Admin có thể lọc log hiển thị theo từ khoá trong nội dung, theo mức độ (info/warn/error/debug), theo nguồn (main/child) mà không cần gọi lại máy chủ — việc lọc diễn ra ngay trên dữ liệu đã tải về.

### Luồng chính — Xoá log

1. Admin bấm nút xoá log trên giao diện.
2. Hệ thống xoá toàn bộ log đang lưu trong bộ nhớ của tiến trình máy chủ.
3. Giao diện cập nhật lại danh sách log về rỗng.
4. Log mới phát sinh sau thời điểm xoá vẫn tiếp tục được thu thập bình thường (chỉ dữ liệu cũ bị xoá, việc thu thập log không bị tắt).

### Luồng lỗi/ngoại lệ

- Khi tải danh sách log ban đầu thất bại (lỗi mạng, lỗi máy chủ): giao diện hiển thị trạng thái lỗi kèm thông báo, không hiển thị danh sách log.
- Khi thao tác xoá log thất bại: giao diện giữ nguyên danh sách log hiện tại và hiển thị lỗi, không xoá dữ liệu trên giao diện.
- Khi kết nối theo thời gian thực bị ngắt (mất mạng, phiên hết hạn...): trình duyệt tự động thử kết nối lại theo cơ chế tăng dần thời gian chờ giữa các lần thử (tối đa vài giây mỗi lần), không cần người dùng thao tác lại.
- Khi chưa đăng nhập hoặc phiên đăng nhập không hợp lệ: yêu cầu xem/xoá/theo dõi log bị từ chối, người dùng cần đăng nhập lại.
- Khi số lượng log vượt quá giới hạn bộ nhớ cho phép (1000 dòng): các dòng log cũ nhất tự động bị loại bỏ để nhường chỗ cho log mới; đây không phải là lỗi, mà là hành vi giới hạn bộ nhớ theo thiết kế.
- Khi tiến trình MCPHub khởi động lại: toàn bộ log đang có trong bộ nhớ trước đó biến mất; trang Logs sau khi tải lại chỉ hiển thị log phát sinh từ thời điểm tiến trình khởi động lại.

## 5. Thực thể và dữ liệu

| Thực thể | Ý nghĩa | Trạng thái chính | Quan hệ |
| --- | --- | --- | --- |
| Dòng log (Log Entry) | Một bản ghi log kỹ thuật tại một thời điểm, gồm: thời gian phát sinh, mức độ (info/warn/error/debug), nguồn phát sinh (main/child), nội dung thông điệp, định danh tiến trình liên quan | Chỉ tồn tại "đang có trong bộ nhớ" hoặc "đã bị loại bỏ/xoá"; không có vòng đời lưu trữ dài hạn | Nhiều dòng log hợp thành bộ đệm log trong bộ nhớ của một tiến trình MCPHub |
| Bộ đệm log (Log Buffer) | Tập hợp tối đa 1000 dòng log gần nhất, tồn tại trong bộ nhớ của tiến trình MCPHub đang chạy | Được tạo mới khi tiến trình khởi động, tăng dần khi có log mới, bị cắt bớt khi vượt 1000 dòng, bị xoá sạch khi admin bấm "xoá log" hoặc khi tiến trình khởi động lại | Thuộc về một tiến trình MCPHub; không liên kết với người dùng, phiên làm việc hay cơ sở dữ liệu |
| Nguồn phát sinh log (main / child) | Phân loại dòng log theo nơi phát sinh: "main" là log của chính tiến trình MCPHub, "child" là log lỗi (stderr) do một MCP server con (chạy qua giao thức STDIO) phát ra | Là một thuộc tính phân loại của dòng log, không phải thực thể độc lập có vòng đời riêng | Gắn với dòng log; trường hợp "child" còn kèm tên server con liên quan |
| Kết nối theo dõi thời gian thực (Log Stream Subscriber) | Một phiên xem log trực tiếp đang mở từ dashboard | Tồn tại từ khi mở trang Logs đến khi đóng trang/mất kết nối | Một tiến trình MCPHub có thể phục vụ nhiều kết nối theo dõi đồng thời; mỗi kết nối nhận cùng một luồng dữ liệu log |

Ghi chú: đây là các thực thể ở mức khái niệm để mô tả dữ liệu vận hành trong bộ nhớ; module Logs không có bảng/schema cơ sở dữ liệu tương ứng vì không persist dữ liệu.

## 6. Quy tắc nghiệp vụ

- Log chỉ được giữ trong bộ nhớ của tiến trình đang chạy; không có bất kỳ hình thức ghi ra đĩa hay cơ sở dữ liệu nào trong phạm vi module này.
- Bộ đệm log giới hạn tối đa 1000 dòng; khi thêm dòng log thứ 1001 trở đi, dòng log cũ nhất (đứng đầu danh sách) bị loại bỏ để giữ tổng số luôn không vượt 1000.
- Log được phân thành 4 mức độ: info, warn, error, debug — tương ứng trực tiếp với các lệnh ghi log kỹ thuật của tiến trình (không có quy tắc phân loại nghiệp vụ nào khác được áp dụng thêm).
- Log được phân theo 2 nguồn: "main" (tiến trình MCPHub chính) và "child" (log lỗi/stderr từ một MCP server con chạy qua STDIO); nếu một dòng log không khớp định dạng nhận diện nguồn, nguồn mặc định là "main".
- Thao tác xoá log là xoá toàn bộ, không hỗ trợ xoá theo từng dòng, theo khoảng thời gian hay theo mức độ/nguồn.
- Việc lọc log theo từ khoá/mức độ/nguồn trên giao diện chỉ áp dụng cho log đã tải về trình duyệt, không làm thay đổi hay lọc dữ liệu trong bộ đệm log ở máy chủ.
- Quy tắc phân quyền dự kiến: chỉ admin được xem và xoá log. Trên thực tế, quy tắc này hiện được đảm bảo ở tầng giao diện (menu "Logs" chỉ hiện với tài khoản admin); tầng API chỉ yêu cầu người dùng đã đăng nhập hợp lệ, chưa có bước kiểm tra bắt buộc phải là admin. Đây là một khoảng hở cần lưu ý khi đánh giá rủi ro bảo mật của module.
- Không có invariant nào về tính toàn vẹn dữ liệu lâu dài (vì không persist); invariant duy nhất cần đảm bảo là số dòng log trong bộ đệm không vượt quá 1000 tại mọi thời điểm.
- Thao tác xoá log không yêu cầu xác nhận hai bước trên giao diện trước khi thực hiện (không có hộp thoại xác nhận riêng theo những gì quan sát được từ luồng thao tác).

## 7. Quyền hạn và bảo mật

- **Xem log**: theo thiết kế giao diện, chỉ admin nhìn thấy và truy cập trang Logs. Về API, chỉ cần một tài khoản đã đăng nhập hợp lệ (không nhất thiết là admin) là có thể gọi API lấy toàn bộ log hoặc mở kết nối theo dõi log thời gian thực.
- **Xoá log**: tương tự, chỉ admin thao tác qua giao diện, nhưng API xoá log cũng chỉ yêu cầu đăng nhập hợp lệ, không kiểm tra riêng quyền admin.
- **Dữ liệu nhạy cảm**: nội dung log là nguyên văn các thông điệp kỹ thuật do ứng dụng và MCP server con ghi ra trong quá trình chạy; log có thể vô tình chứa thông tin nhạy cảm (ví dụ chi tiết lỗi, đường dẫn nội bộ, một phần dữ liệu cấu hình...) tuỳ vào nội dung mà mã nguồn ghi log tại thời điểm đó. Module Logs không có cơ chế che (mask/redact) các thông tin này trước khi hiển thị hoặc phát qua kết nối thời gian thực.
- **Audit log**: module Logs không đóng vai trò audit log nghiệp vụ (không ghi nhận hành động người dùng theo chuẩn kiểm toán); nhu cầu audit log nghiệp vụ được đáp ứng bởi module Activity riêng biệt.
- **Thao tác nguy hiểm cần xác nhận**: thao tác xoá log là thao tác không thể hoàn tác (log đã xoá không thể khôi phục vì không có bản sao lưu), nhưng theo luồng hiện tại không có bước xác nhận bổ sung trước khi xoá — đây là điểm cần cân nhắc khi thiết kế trải nghiệm để tránh xoá nhầm.

## 8. Tích hợp/phụ thuộc

- Module Logs phụ thuộc vào chính tiến trình MCPHub đang chạy — nó thu thập lại các lệnh ghi log kỹ thuật (info/warn/error/debug) phát sinh trong toàn bộ ứng dụng backend, không giới hạn ở một tính năng cụ thể.
- Với các MCP server con được MCPHub khởi chạy qua giao thức STDIO (chạy như tiến trình con), log lỗi (stderr) của các tiến trình con này được gom về và hiển thị chung trong module Logs với nguồn "child", giúp admin thấy được cả lỗi phát sinh từ bên trong các server được MCPHub quản lý.
- Giao diện dashboard phụ thuộc vào một kết nối dữ liệu thời gian thực (một chiều, từ máy chủ đẩy về trình duyệt) để nhận log mới mà không cần tải lại trang; nếu kết nối này không thiết lập được (ví dụ do vấn đề xác thực), trang Logs vẫn hiển thị được log đã tải ban đầu nhưng sẽ không có log mới cho đến khi kết nối lại thành công.
- Không phụ thuộc vào cơ sở dữ liệu, không phụ thuộc vào hệ thống lưu trữ file, không phụ thuộc vào dịch vụ log tập trung bên ngoài (ví dụ ELK, Datadog...).
- Giới hạn tích hợp: vì log chỉ nằm trong bộ nhớ của một tiến trình, nếu MCPHub chạy nhiều instance/tiến trình song song (scale-out), mỗi instance sẽ có bộ đệm log riêng biệt — module này không tổng hợp log từ nhiều instance vào một nơi.

## 9. Tiêu chí chấp nhận

- Trang Logs hiển thị đúng danh sách log hiện có trong bộ nhớ tại thời điểm tải trang, tối đa 1000 dòng gần nhất.
- Log mới phát sinh trong lúc trang Logs đang mở phải xuất hiện tự động trên giao diện mà không cần người dùng tải lại trang.
- Khi số dòng log vượt quá 1000, hệ thống tự động loại bỏ dòng cũ nhất, không để bộ đệm log phình to không giới hạn.
- Chức năng lọc theo từ khoá, mức độ log, nguồn log hoạt động đúng trên tập log đã hiển thị.
- Thao tác xoá log phải làm sạch toàn bộ log đang hiển thị và log trong bộ nhớ máy chủ; log phát sinh sau đó vẫn tiếp tục được ghi nhận bình thường.
- Sau khi tiến trình MCPHub khởi động lại, log của các phiên chạy trước đó không còn xuất hiện (đúng theo đặc tính không persist).
- Menu "Logs" chỉ hiển thị với tài khoản admin trên giao diện; tài khoản không phải admin không nhìn thấy mục này trong điều hướng.
- Các trạng thái giao diện bắt buộc phải xử lý rõ ràng: đang tải (loading), lỗi khi tải/xoá log (error), danh sách rỗng do chưa có log hoặc do bộ lọc không khớp kết quả nào (empty), và trạng thái hiển thị log thành công.
- Khi kết nối theo dõi thời gian thực bị gián đoạn, hệ thống phải tự thử kết nối lại mà không yêu cầu người dùng thao tác thủ công.
- Giới hạn được chấp nhận trong phạm vi hiện tại: không lưu trữ log lâu dài, không có khả năng tra cứu log của các lần chạy trước, không che dữ liệu nhạy cảm trong nội dung log, và việc phân quyền admin cho API log hiện chỉ dừng ở tầng giao diện chứ chưa được chốt chặn bắt buộc ở tầng API backend.
