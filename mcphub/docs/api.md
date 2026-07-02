# 15 API quan trọng nhất của hệ thống MCPHub

Tài liệu này chỉ liệt kê các API chính, phục vụ phần mô tả tổng quan hệ thống. Nhóm `Auth` không được đưa vào danh sách này.

> Các API dưới `/api/*` yêu cầu xác thực dashboard/API, tùy theo cấu hình hệ thống.
> Nếu hệ thống cấu hình `BASE_PATH`, các route bên dưới sẽ được prefix thêm `BASE_PATH`.

| STT | Module | Method | Endpoint | Ý nghĩa chính |
| --- | --- | --- | --- | --- |
| 1 | Health | `GET` | `/health` | Kiểm tra backend còn hoạt động hay không. Dùng cho health check, monitoring hoặc kiểm tra trạng thái service. |
| 2 | MCP Gateway | `POST` | `/mcp/:group(.*)?` | Endpoint MCP Streamable HTTP để Agent kết nối vào Skill-Hub và gọi tools/prompts/resources theo group hoặc server. |
| 3 | Server Management | `GET` | `/api/servers` | Lấy danh sách MCP/OpenAPI server đang được quản lý trong hệ thống. |
| 4 | Server Management | `POST` | `/api/servers` | Thêm mới server, gồm các loại như `stdio`, `SSE`, `Streamable HTTP`, `OpenAPI`. |
| 5 | Server Management | `PUT` | `/api/servers/:name` | Cập nhật cấu hình một server đã tồn tại. |
| 6 | Server Management | `DELETE` | `/api/servers/:name` | Xóa server khỏi hệ thống quản lý. |
| 7 | Server Management | `POST` | `/api/servers/:name/toggle` | Bật hoặc tắt server, quyết định server có được expose cho Agent sử dụng hay không. |
| 8 | Group Management | `GET` | `/api/groups` | Lấy danh sách group, dùng để gom nhiều server vào một phạm vi sử dụng chung. |
| 9 | Group Management | `POST` | `/api/groups` | Tạo group mới để tổ chức server theo mục đích, người dùng hoặc phạm vi agent. |
| 10 | Group Management | `POST` | `/api/groups/:id/servers` | Thêm server vào group, giúp Agent có thể truy cập server thông qua group tương ứng. |
| 11 | Tool Execution | `POST` | `/api/tools/call/:server` | Gọi trực tiếp tool của một server thông qua REST API, phục vụ kiểm thử hoặc tích hợp ngoài MCP client. |
| 12 | Prompt/Skill | `GET` | `/api/prompts` | Lấy danh sách built-in prompts/skills được định nghĩa trong hệ thống. |
| 13 | Resource | `GET` | `/api/resources` | Lấy danh sách built-in resources mà Agent hoặc hệ thống có thể sử dụng. |
| 14 | Testing/Sandbox | `POST` | `/api/testing/sessions` | Tạo và chạy một phiên kiểm thử skill/server trong môi trường sandbox. |
| 15 | Logs | `GET` | `/api/logs` | Lấy log backend để phục vụ theo dõi, vận hành và xử lý sự cố hệ thống. |

## Tóm tắt theo module

- **MCP Gateway**: là cổng để Agent giao tiếp với Skill-Hub bằng MCP Streamable HTTP.
- **Server Management**: quản lý vòng đời MCP/OpenAPI server, gồm thêm, sửa, xóa, bật/tắt.
- **Group Management**: gom server theo nhóm để điều phối quyền truy cập và phạm vi tool cho Agent.
- **Tool Execution**: cho phép gọi tool trực tiếp qua REST API, hữu ích cho kiểm thử và tích hợp.
- **Prompt/Skill**: quản lý các prompt hoặc skill nội bộ của hệ thống.
- **Resource**: quản lý tài nguyên nội bộ mà Agent có thể đọc hoặc sử dụng.
- **Testing/Sandbox**: hỗ trợ kiểm thử server/skill trong môi trường cô lập.
- **Logs/Health**: phục vụ giám sát, vận hành và kiểm tra trạng thái backend.
