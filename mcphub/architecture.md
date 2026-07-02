# Kiến trúc tổng quát MCPHub

Tài liệu này mô tả kiến trúc ở mức tổng quát, tập trung vào các khối chính: **FE**, **Agent**, **Auth**, **Skill-Hub**, **Sandbox**, **Database** và **MCP Server**.

## 1. Sơ đồ tổng quát

```mermaid
flowchart LR
  FE["FE / Dashboard<br/>React, Vite, Tailwind<br/>Quản trị server, group, skill, resource, user, key, log"]

  Agent["Agent / AI Client<br/>Claude, IDE, Goose, CLI agent<br/>Gọi tool, đọc resource, chạy skill"]

  Auth["Auth<br/>JWT, Bearer Key, User/Admin, Group Scope<br/>Xác thực và phân quyền"]

  SkillHub["Skill-Hub / MCPHub Core<br/>REST API + MCP Gateway<br/>Quản lý skill, resource, group, routing, tool call"]

  Sandbox["Sandbox<br/>LXD / isolated workspace<br/>Chạy lệnh, đọc/ghi file khi test skill"]

  Database["Database / Storage<br/>mcp_settings.json hoặc PostgreSQL<br/>Lưu user, server, group, key, skill, resource, log"]

  MCPServer["MCP Server / External Tools<br/>stdio, SSE, Streamable HTTP, OpenAPI<br/>Cung cấp tool, prompt, resource thật"]

  FE -->|"REST API /api/*"| Auth
  Agent -->|"MCP /mcp, /sse"| Auth

  Auth --> SkillHub

  SkillHub -->|"Read / Write config"| Database
  SkillHub -->|"List/call tools, read prompts/resources"| MCPServer
  SkillHub -->|"Run test session"| Sandbox

  Sandbox -->|"Sandbox tool output"| SkillHub
  MCPServer -->|"Tool result / resource content"| SkillHub

  SkillHub -->|"API response"| FE
  SkillHub -->|"MCP result"| Agent
```

## 2. Trách nhiệm các khối

### FE / Dashboard

FE là giao diện quản trị của hệ thống.

Trách nhiệm chính:

- Hiển thị dashboard quản trị MCPHub.
- Quản lý MCP server, group, user, bearer key.
- Tạo và chỉnh sửa skill, prompt, resource.
- Theo dõi log, activity, context cost và test session.
- Gửi request tới backend qua REST API `/api/*`.

FE không trực tiếp gọi MCP server. Mọi thao tác đều đi qua Auth và Skill-Hub.

### Agent / AI Client

Agent là bên sử dụng năng lực MCPHub expose ra.

Ví dụ:

- Claude Desktop.
- IDE hoặc coding agent.
- Goose Agent trong Test Session.
- Script/CLI tương thích MCP.

Trách nhiệm chính:

- Kết nối vào MCPHub qua `/mcp`, `/mcp/:group`, `/sse/:group`.
- Nhận danh sách tool/prompt/resource đã được lọc theo group và quyền.
- Gọi tool, đọc resource, lấy prompt.
- Khi chạy test skill, agent đọc instruction và tự quyết định gọi tool phù hợp.

Agent không có quyền quản trị trực tiếp. Nó chỉ thấy những gì Auth và Group Scope cho phép.

### Auth

Auth là lớp xác thực và phân quyền.

Trách nhiệm chính:

- Xác thực người dùng dashboard bằng JWT.
- Xác thực agent hoặc hệ thống ngoài bằng bearer key.
- Phân biệt admin và user thường.
- Kiểm tra phạm vi bearer key: toàn quyền hoặc giới hạn theo group.
- Gắn user context vào request.
- Chặn request không đủ quyền trước khi vào Skill-Hub.

Auth là cổng bảo vệ chung cho cả REST API và MCP endpoint.

### Skill-Hub / MCPHub Core

Skill-Hub là lõi nghiệp vụ của hệ thống.

Trách nhiệm chính:

- Quản lý MCP server upstream.
- Quản lý group và lọc tool/prompt/resource theo group.
- Quản lý built-in skill, prompt và resource.
- Expose REST API cho FE/CLI.
- Expose MCP Gateway cho Agent.
- Điều phối lời gọi tool từ Agent tới đúng MCP Server.
- Wrap OpenAPI service thành MCP tool.
- Ghi log, activity và tính context cost.
- Tạo và chạy Test Session.
- Điều phối Sandbox khi test skill cần môi trường cô lập.

Đây là khối trung tâm nối FE, Agent, Database, Sandbox và MCP Server.

### Sandbox

Sandbox là môi trường thực thi cô lập cho Test Session.

Trách nhiệm chính:

- Cấp môi trường chạy tạm thời cho agent test.
- Cho phép chạy lệnh, đọc file, ghi file trong workspace cô lập.
- Trả kết quả thao tác sandbox về Skill-Hub.
- Thu hồi môi trường khi test kết thúc hoặc bị hủy.

Sandbox chỉ dùng khi bật cấu hình sandbox, ví dụ `SANDBOX_ENABLED=true`. Sandbox không thay thế phân quyền group/tool; nó chỉ cô lập thao tác phụ trợ khi kiểm thử.

### Database / Storage

Database/Storage là nơi lưu trạng thái cấu hình và dữ liệu hệ thống.

Hai chế độ chính:

- File mode: dùng `mcp_settings.json`.
- Database mode: dùng PostgreSQL qua TypeORM.

Trách nhiệm chính:

- Lưu user, mật khẩu hash, role admin/user.
- Lưu MCP server config.
- Lưu group và danh sách tool/prompt/resource được phép.
- Lưu bearer key và phạm vi truy cập.
- Lưu built-in skill, prompt, resource.
- Lưu activity, test session, sandbox lease nếu dùng database mode.
- Lưu system config.

Skill-Hub truy cập storage thông qua DAO/repository, không nên truy cập trực tiếp từ FE hoặc Agent.

### MCP Server / External Tools

MCP Server là nguồn cung cấp năng lực thật cho Agent.

Các loại server hỗ trợ:

- `stdio`: server chạy bằng command local.
- `sse`: server remote qua SSE.
- `streamable-http`: server remote qua Streamable HTTP.
- `openapi`: REST/OpenAPI service được MCPHub chuyển thành tool.

Trách nhiệm chính:

- Cung cấp tool.
- Cung cấp prompt.
- Cung cấp resource.
- Thực thi tool call thật.
- Trả kết quả hoặc lỗi về Skill-Hub.

MCPHub không tự triển khai nghiệp vụ bên trong các tool này; MCPHub chỉ quản lý, lọc, expose và forward lời gọi.

## 3. Luồng chính

### 3.1. Luồng quản trị từ FE

```mermaid
sequenceDiagram
  participant FE as FE / Dashboard
  participant Auth as Auth
  participant Hub as Skill-Hub
  participant DB as Database

  FE->>Auth: Login / gửi JWT
  Auth->>Hub: Request đã xác thực
  Hub->>DB: Đọc/ghi server, group, skill, key
  DB-->>Hub: Dữ liệu cấu hình
  Hub-->>FE: API response
```

### 3.2. Luồng Agent gọi tool

```mermaid
sequenceDiagram
  participant Agent as Agent
  participant Auth as Auth
  participant Hub as Skill-Hub
  participant MCP as MCP Server

  Agent->>Auth: Kết nối /mcp/:group với bearer key
  Auth->>Hub: Cho phép nếu đúng scope
  Hub-->>Agent: Danh sách tool/prompt/resource đã lọc
  Agent->>Hub: Gọi tool
  Hub->>MCP: Forward tool call
  MCP-->>Hub: Tool result
  Hub-->>Agent: Trả kết quả
```

### 3.3. Luồng chạy Skill Test với Sandbox

```mermaid
sequenceDiagram
  participant FE as FE / Dashboard
  participant Hub as Skill-Hub
  participant Agent as Test Agent
  participant Sandbox as Sandbox
  participant MCP as MCP Server
  participant DB as Database

  FE->>Hub: Tạo Test Session(skill, group, model)
  Hub->>DB: Lấy skill, resource, group config
  Hub->>Agent: Gửi instruction + resource
  Agent->>Hub: Gọi tool theo group
  Hub->>MCP: Forward tool call
  MCP-->>Hub: Tool result
  Agent->>Sandbox: Chạy lệnh / đọc ghi file nếu cần
  Sandbox-->>Agent: Kết quả sandbox
  Agent-->>Hub: Final answer
  Hub->>DB: Lưu log, tool calls, result
  Hub-->>FE: Trạng thái passed/failed/error
```

## 4. Tóm tắt vai trò

| Khối | Vai trò ngắn gọn |
| --- | --- |
| FE | Giao diện quản trị |
| Agent | Bên sử dụng tool/prompt/resource |
| Auth | Xác thực và phân quyền |
| Skill-Hub | Lõi điều phối, quản lý skill/group/server và routing MCP |
| Sandbox | Môi trường cô lập cho test skill |
| Database | Lưu cấu hình và dữ liệu vận hành |
| MCP Server | Nguồn tool/prompt/resource thật |

## 5. Ranh giới quan trọng

- Agent không gọi trực tiếp Database.
- FE không gọi trực tiếp MCP Server.
- MCP Server không quyết định quyền của Agent; quyền do Auth và Skill-Hub kiểm soát.
- Sandbox chỉ phục vụ kiểm thử/cô lập thao tác, không thay thế phân quyền.
- Database chỉ lưu trạng thái; nghiệp vụ nằm ở Skill-Hub.
- Skill-Hub là trung tâm điều phối toàn bộ luồng.
