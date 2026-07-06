# Kịch Bản Giới Thiệu Sơ Đồ Kiến Trúc

## 1. Mở đầu

Sơ đồ này mô tả kiến trúc tổng quan của hệ thống theo hướng phân lớp. Mục tiêu của sơ đồ là làm rõ các thành phần chính, ranh giới giữa backend và các hệ thống bên ngoài, đồng thời giải thích cách client, agent, MCP server và sandbox giao tiếp với nhau.

Điểm quan trọng là sơ đồ không đi vào chi tiết source code. Mỗi ô trong hình đại diện cho một nhóm chức năng ở mức kiến trúc, ví dụ HTTP Layer, Service Layer, MCP Gateway hay Sandbox Management.

## 2. Giới thiệu các thành phần

Thành phần đầu tiên là **Client**. Đây là nơi người dùng thao tác với hệ thống, ví dụ giao diện quản trị dùng để tạo skill, quản lý resource, server, sandbox và khởi tạo phiên kiểm thử.

Request từ Client đi vào **HTTP Layer**. Lớp này gồm ba phần chính:

- **Route**: định tuyến request đến đúng endpoint.
- **Middleware**: xử lý xác thực, phân quyền, rate limit và gắn context người dùng.
- **MCP endpoint**: điểm vào riêng cho agent giao tiếp bằng MCP API, ví dụ `/mcp/:group` hoặc `/sse/:group`.

Bên dưới HTTP Layer là **Controller Layer**. Controller nhận request từ các route REST thông thường, validate dữ liệu đầu vào và gọi xuống Service Layer. Controller không chứa logic nghiệp vụ chính.

**Service Layer** là trung tâm của hệ thống. Lớp này gồm các nhóm chức năng:

- **Resource Management**: quản lý tài nguyên tri thức.
- **Skill Management**: quản lý skill và nội dung hướng dẫn cho agent.
- **Testing Orchestration**: điều phối một phiên kiểm thử, khởi chạy agent và tổng hợp kết quả.
- **Sandbox Management**: cấp phát, thu hồi và điều phối môi trường sandbox.
- **MCP Gateway**: cổng trung gian để agent lấy danh sách tool và gọi tool.
- **Server Management**: quản lý cấu hình các MCP server thật.

Bên dưới Service Layer là **DAO Layer**. Lớp này tách logic nghiệp vụ khỏi chi tiết truy cập dữ liệu. Mọi thao tác lưu trữ như session, skill, resource, server, log hay sandbox lease đều đi qua DAO.

Cuối cùng là **Data Layer**, nơi lưu trữ dữ liệu thật của hệ thống, trong kiến trúc hiện tại là database.

Phía bên phải là **External Systems**, gồm:

- **Agent Process**: tiến trình agent chạy bên ngoài backend.
- **MCP Server**: các MCP server thật cung cấp tool thật.
- **Sandbox**: môi trường cô lập để agent hoặc hệ thống thực thi các thao tác cần tách biệt khỏi môi trường chính.

## 3. Luồng Client quản trị hệ thống

Luồng đầu tiên là luồng quản trị thông thường từ Client.

Client gửi request vào HTTP Layer. Route nhận request, Middleware xác thực và gắn context. Sau đó request đi xuống Controller Layer để validate input. Nếu hợp lệ, Controller gọi Service Layer tương ứng.

Ví dụ khi người dùng tạo skill, request sẽ đi theo luồng:

```text
Client
-> HTTP Layer
-> Controller Layer
-> Skill Management
-> DAO Layer
-> Database
```

Tương tự, khi quản lý resource, server hay sandbox, request cũng đi qua Controller rồi xuống các service tương ứng. Đây là luồng REST API thông thường của dashboard.

## 4. Luồng khởi tạo và điều phối Agent

Khi người dùng khởi tạo một phiên kiểm thử, request vẫn đi theo REST API vào Controller Layer. Sau khi validate, Controller giao việc cho **Testing Orchestration**.

Testing Orchestration là thành phần điều phối phiên kiểm thử. Nó có trách nhiệm chuẩn bị thông tin cần thiết, đọc skill/resource, tạo session và khởi chạy **Agent Process** bên ngoài.

Luồng này có thể tóm tắt như sau:

```text
Client
-> HTTP Layer
-> Controller Layer
-> Testing Orchestration
-> Agent Process
```

Điểm cần nhấn mạnh: Controller không trực tiếp điều khiển agent. Controller chỉ tiếp nhận request và chuyển việc cho Service Layer. Thành phần thực sự điều phối agent là Testing Orchestration.

## 5. Luồng Agent giao tiếp với hệ thống

Sau khi Agent Process được khởi chạy, agent không lấy tool bằng REST controller thông thường. Agent hoạt động như một MCP client bên ngoài và kết nối ngược lại hệ thống qua **MCP endpoint** trong HTTP Layer.

Đường nét đứt trong hình thể hiện việc Agent Process giao tiếp lại với backend bằng MCP API:

```text
Agent Process
-> MCP API
-> MCP endpoint
-> MCP Gateway
```

Tại đây, MCP Gateway đóng vai trò cổng điều phối tool cho agent.

Khi agent cần danh sách tool, agent gửi request `tools/list`. MCP Gateway sẽ lấy danh sách tool khả dụng, lọc theo group, quyền truy cập và cấu hình server, sau đó trả về cho agent.

```text
Agent Process
-> MCP endpoint
-> MCP Gateway
-> trả về danh sách tool
```

Khi agent muốn execute một tool, agent gửi request `tools/call`. MCP Gateway sẽ xác định tool đó thuộc MCP Server nào hoặc có cần đi qua sandbox hay không, sau đó forward request đến đúng thành phần.

## 6. Luồng Agent gọi MCP Server thật

Với các tool đến từ MCP Server thật, luồng giao tiếp là:

```text
Agent Process
-> MCP endpoint
-> MCP Gateway
-> MCP Server
-> MCP Gateway
-> Agent Process
```

MCP Gateway không tự thực hiện nghiệp vụ của tool. Nó chỉ đóng vai trò trung gian: nhận tool call từ agent, kiểm tra context/group/quyền truy cập, forward sang MCP Server thật, nhận kết quả và trả lại cho agent.

Vì vậy trong sơ đồ, mũi tên từ **MCP Gateway** sang **MCP Server** thể hiện việc backend forward tool call ra ngoài.

## 7. Luồng Agent và Sandbox

Sandbox là môi trường cô lập dùng cho các thao tác cần an toàn, ví dụ chạy lệnh, thao tác file hoặc kiểm thử hành vi của agent.

Về mặt kiến trúc, sandbox không nên được xem là database hay service nghiệp vụ thông thường. Nó là một external runtime được backend cấp phát và quản lý thông qua **Sandbox Management**.

Luồng quản lý sandbox là:

```text
Testing Orchestration
-> Sandbox Management
-> Sandbox
```

Sandbox Management chịu trách nhiệm cấp sandbox, gắn sandbox với phiên kiểm thử, theo dõi trạng thái, thu hồi và làm sạch sau khi kết thúc.

Nếu agent cần thực thi thao tác trong sandbox, có hai ý cần phân biệt:

- **Control plane** vẫn nên đi qua backend: backend biết phiên nào đang dùng sandbox nào, ai được phép dùng, khi nào cần thu hồi.
- **Execution/data plane** có thể được triển khai bằng kênh riêng như SSH tunnel nếu hệ thống thiết kế như vậy, nhưng kênh này nên do backend cấp phát và kiểm soát, không phải agent tùy ý truy cập sandbox ngoài tầm quản lý của backend.

Do đó, đường `ssh tunnel` trong hình nên được hiểu là kênh thực thi có kiểm soát giữa Agent Process và Sandbox. Kênh này không thay thế Sandbox Management. Sandbox Management vẫn là thành phần quản lý vòng đời, quyền truy cập và việc gắn sandbox với phiên kiểm thử.

Có thể diễn giải ngắn gọn:

```text
Testing Orchestration cấp sandbox qua Sandbox Management.
Agent có thể thao tác với sandbox qua kênh thực thi được cấp phát.
Sandbox Management vẫn quản lý vòng đời và quyền sử dụng sandbox.
```

## 8. Luồng lưu trữ dữ liệu

Mọi dữ liệu vận hành của hệ thống đều đi qua DAO Layer trước khi xuống database.

Ví dụ:

- Thông tin skill và resource.
- Cấu hình MCP server.
- Trạng thái phiên kiểm thử.
- Kết quả phiên kiểm thử.
- Thông tin sandbox.
- Log và metadata cần lưu.

Luồng tổng quát:

```text
Service Layer
-> DAO Layer
-> Data Layer
```

Cách tách lớp này giúp Service Layer không phụ thuộc trực tiếp vào chi tiết database.

## 9. Tổng kết cách các thành phần giao tiếp

Có thể tóm tắt hệ thống bằng ba luồng chính.

Luồng thứ nhất là luồng dashboard:

```text
Client
-> HTTP Layer
-> Controller Layer
-> Service Layer
-> DAO Layer
-> Database
```

Luồng thứ hai là luồng agent lấy và gọi tool:

```text
Agent Process
-> MCP endpoint
-> MCP Gateway
-> MCP Server
```

Luồng thứ ba là luồng sandbox:

```text
Testing Orchestration
-> Sandbox Management
-> Sandbox
```

Nếu cần agent thao tác trực tiếp với sandbox qua SSH tunnel, đây là kênh thực thi được backend cấp phát và kiểm soát. Về mặt kiến trúc, sandbox vẫn nằm dưới sự quản lý của Sandbox Management, không phải một tài nguyên agent tự do truy cập ngoài hệ thống.

## 10. Lời kết khi thuyết trình

Tóm lại, hệ thống được chia thành các layer rõ ràng. Dashboard đi theo REST API qua Controller vào Service Layer. Agent Process không giao tiếp với Controller REST để lấy tool, mà kết nối vào MCP endpoint và làm việc với MCP Gateway. MCP Gateway forward tool call sang MCP Server thật, trong khi Sandbox Management quản lý môi trường sandbox và vòng đời thực thi cô lập. Mọi dữ liệu cần lưu trữ đều đi qua DAO Layer xuống database.
