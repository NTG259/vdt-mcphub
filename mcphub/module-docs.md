# MCPHub — Tài liệu nghiệp vụ & thiết kế database

> Tài liệu này mô tả nghiệp vụ và thiết kế cơ sở dữ liệu của từng module trong hệ thống MCPHub.
> Không đề cập đến chi tiết triển khai code.

---

## Tổng quan hệ thống

MCPHub là một hub tập trung các MCP Server (Model Context Protocol Server) — tức là các nguồn cung cấp **tool** (công cụ) cho AI agent. Thay vì mỗi agent phải kết nối trực tiếp đến từng MCP Server, agent chỉ cần kết nối đến MCPHub thông qua một endpoint duy nhất.

Mô hình vận hành cốt lõi:

```
AI Agent  →  Bearer Key (xác thực)  →  Group (phân vùng tool)  →  Server (nguồn tool)
```

---

## Module 1 — User (Người dùng)

### Mục tiêu nghiệp vụ

Quản lý tài khoản người dùng đăng nhập vào giao diện quản trị MCPHub. Người dùng có thể là admin (toàn quyền) hoặc user thường (quyền hạn chế).

### Thiết kế bảng `users`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | Định danh duy nhất |
| `username` | varchar(255) | UNIQUE, NOT NULL | Tên đăng nhập |
| `password` | varchar(255) | NOT NULL | Mật khẩu đã hash (bcrypt) |
| `is_admin` | boolean | DEFAULT false | Phân quyền admin |
| `email` | varchar(255) | UNIQUE, nullable | Email liên lạc |
| `created_at` | timestamp | AUTO | Thời điểm tạo |
| `updated_at` | timestamp | AUTO | Thời điểm cập nhật |

### Ghi chú thiết kế

- Khóa chính là UUID để đảm bảo tính duy nhất toàn cục.
- `email` nullable vì không bắt buộc trong luồng đăng ký.

### Quan hệ với module khác

- `User.username` được tham chiếu bởi `bearer_keys.owner` (khóa ngoài mềm — không có foreign key constraint trong DB, nhưng là ràng buộc nghiệp vụ).
- `User.username` cũng được dùng trong `user_configs.username`.

---

## Module 2 — Bearer Key (Khóa xác thực API)

### Mục tiêu nghiệp vụ

Cấp token xác thực cho AI agent hoặc ứng dụng gọi vào MCP endpoint của MCPHub. Mỗi Bearer Key kiểm soát **phạm vi truy cập** (access scope) — agent chỉ được phép gọi tool trong phạm vi được phép. Hệ thống hỗ trợ nhiều key đồng thời, mỗi key có phạm vi độc lập.

### Thiết kế bảng `bearer_keys`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | Định danh duy nhất |
| `name` | varchar(100) | NOT NULL | Tên mô tả (dùng cho UI) |
| `token` | varchar(512) | NOT NULL | Token thực tế (format: `mcphub_<64 hex chars>`) |
| `enabled` | boolean | DEFAULT true | Bật/tắt key mà không xóa |
| `kind` | varchar(20) | DEFAULT 'system' | Phân loại: `system` hoặc `user` |
| `owner` | varchar(255) | nullable | Username sở hữu (chỉ dùng khi `kind = 'user'`) |
| `access_type` | varchar(20) | DEFAULT 'all' | Phạm vi: `all` hoặc `groups` |
| `allowed_groups` | JSON | nullable | Danh sách group được phép (khi `access_type = 'groups'`) |
| `created_at` | timestamp | AUTO | Thời điểm tạo |
| `updated_at` | timestamp | AUTO | Thời điểm cập nhật |

### Phân loại Bearer Key theo `kind`

| `kind` | Ý nghĩa | Ai tạo | Kiểm soát phạm vi |
|--------|---------|--------|-------------------|
| `system` | Key cấp hệ thống, dùng cho AI agent hoặc tích hợp tự động | Admin | Có — qua `access_type` và `allowed_groups` |
| `user` | Key cá nhân, đại diện cho một user cụ thể | Admin hoặc user tự tạo | Không — tự động kế thừa quyền của user đó |

### Phạm vi truy cập (`access_type`)

| Giá trị | Ý nghĩa |
|---------|---------|
| `all` | Key được phép gọi tool từ bất kỳ group nào |
| `groups` | Key chỉ được phép gọi tool trong các group liệt kê trong `allowed_groups` |

**Ví dụ nghiệp vụ:**
- Agent phụ trách tìm kiếm tài liệu → Bearer Key với `access_type = 'groups'`, `allowed_groups = ['search-tools']`
- Agent tổng hợp toàn năng → Bearer Key với `access_type = 'all'`
- Dev đăng nhập UI → Bearer Key `kind = 'user'`, tự động có quyền theo tài khoản

### Ghi chú thiết kế

- `allowed_groups` lưu tên hoặc UUID của group — hỗ trợ tra cứu theo cả hai để linh hoạt.

---

## Module 3 — Server (MCP Server)

### Mục tiêu nghiệp vụ

Quản lý cấu hình kết nối đến các MCP Server bên ngoài — nguồn cung cấp tool cho agent. Mỗi server có thể cung cấp một tập hợp tool, prompt, resource.

### Thiết kế bảng `servers`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | Định danh duy nhất |
| `name` | varchar(255) | UNIQUE, NOT NULL | Tên server (dùng để tham chiếu từ group) |
| `type` | varchar(50) | nullable | Transport: `stdio`, `sse`, `streamable-http`, `openapi` |
| `description` | text | nullable | Mô tả mục đích server |
| `url` | text | nullable | URL kết nối (dùng cho SSE / HTTP) |
| `command` | varchar(500) | nullable | Lệnh khởi động (dùng cho stdio) |
| `args` | JSON | nullable | Tham số dòng lệnh |
| `env` | JSON | nullable | Biến môi trường truyền vào process |
| `headers` | JSON | nullable | HTTP headers bổ sung |
| `enabled` | boolean | DEFAULT true | Bật/tắt server |
| `owner` | varchar(255) | nullable | Username sở hữu server |
| `visibility` | varchar(16) | DEFAULT 'private' | Khả năng hiển thị: `private`, `public`, `group` |
| `enable_keep_alive` | boolean | DEFAULT false | Tự động giữ kết nối |
| `keep_alive_interval` | int | nullable | Chu kỳ ping (giây) |
| `tools` | JSON | nullable | Cấu hình bật/tắt từng tool |
| `prompts` | JSON | nullable | Cấu hình bật/tắt từng prompt |
| `resources` | JSON | nullable | Cấu hình bật/tắt từng resource |
| `options` | JSON | nullable | Tùy chọn kết nối bổ sung |
| `oauth` | JSON | nullable | Cấu hình OAuth cho server |
| `openapi` | JSON | nullable | Cấu hình OpenAPI spec |
| `passthrough_headers` | JSON | nullable | Headers được chuyển tiếp từ request gốc |
| `created_at` | timestamp | AUTO | |
| `updated_at` | timestamp | AUTO | |

### Phân loại theo `type` (transport layer)

| `type` | Mô tả |
|--------|-------|
| `stdio` | Chạy process local, giao tiếp qua stdin/stdout |
| `sse` | Kết nối HTTP Server-Sent Events |
| `streamable-http` | HTTP có streaming (MCP chuẩn mới) |
| `openapi` | Tự động tạo tool từ OpenAPI spec |

### Phân quyền hiển thị (`visibility`)

| Giá trị | Ý nghĩa |
|---------|---------|
| `private` | Chỉ owner và admin thấy server này |
| `public` | Mọi user đăng nhập đều thấy |
| `group` | Dự phòng cho tương lai (phân quyền theo group membership) |

### Quan hệ với module khác

- `Server.name` được tham chiếu từ `Group.servers[]` (quan hệ mềm, không foreign key).
- Server độc lập với Group — một server có thể thuộc nhiều group, hoặc không thuộc group nào.

---

## Module 4 — Group (Nhóm tool / Agent context)

### Mục tiêu nghiệp vụ

Group là **đơn vị phân vùng tool** theo nghiệp vụ. Mỗi group tương ứng với một **agent context** — tập hợp các tool mà một AI agent cần để hoàn thành nhiệm vụ của nó.

Ví dụ: agent phụ trách tìm kiếm có group `search` chứa server Brave Search + server Arxiv. Agent phụ trách coding có group `dev` chứa server GitHub + server filesystem.

### Thiết kế bảng `groups`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | Định danh duy nhất |
| `name` | varchar(255) | NOT NULL | Tên group (dùng trong URL và Bearer Key) |
| `description` | text | nullable | Mô tả mục đích group |
| `servers` | JSON | NOT NULL | Danh sách server và cấu hình tool filter |
| `owner` | varchar(255) | nullable | Username tạo group |
| `created_at` | timestamp | AUTO | |
| `updated_at` | timestamp | AUTO | |

### Cấu trúc `servers` (JSON)

Mỗi phần tử trong mảng `servers` có thể là:

- **Tên server đơn giản** (string): bao gồm toàn bộ tool của server đó.
- **Đối tượng có filter**: `{ name: "tên-server", tools: ["tool1", "tool2"] }` — chỉ expose một số tool nhất định.

Thiết kế này cho phép một group chỉ lộ ra tập tool được chọn lọc từ một server có nhiều tool hơn.

### Quan hệ với module khác

- Group tham chiếu `Server.name` qua field `servers`.
- `Bearer Key` tham chiếu Group qua `allowed_groups` (theo tên hoặc UUID).
- `Test Session` tham chiếu Group qua `group_id`.
- Endpoint MCP của MCPHub định tuyến theo group — URL pattern: `/mcp/{group-name}` hoặc `/mcp/{group-id}`.

---

## Module 5 — System Config (Cấu hình hệ thống)

### Mục tiêu nghiệp vụ

Lưu trữ toàn bộ cấu hình vận hành của hệ thống MCPHub dưới dạng một bản ghi singleton — chỉ có một record duy nhất với `id = 'default'`.

### Thiết kế bảng `system_config`

| Cột | Kiểu | Mô tả |
|-----|------|-------|
| `id` | varchar(50) | PK = 'default' (singleton) |
| `routing` | JSON | Cấu hình routing: bật/tắt global route, group route, bearer auth, header name |
| `install` | JSON | Cấu hình cài đặt package: npm registry, Python index URL, base URL |
| `tool_result_compression` | JSON | Nén kết quả tool lớn trước khi trả về agent |
| `name_separator` | varchar(10) | Ký tự phân cách tên tool (mặc định `-`) |
| `oauth` | JSON | Cấu hình OAuth client |
| `oauth_server` | JSON | Cấu hình OAuth server |
| `auth` | JSON | Cấu hình xác thực chung |
| `enable_session_rebuild` | boolean | Tự động rebuild MCP session khi mất kết nối |
| `discovery` | JSON | Cấu hình tự động khám phá server |
| `created_at` | timestamp | AUTO |
| `updated_at` | timestamp | AUTO |

---

## Module 6 — User Config (Cấu hình theo người dùng)

### Mục tiêu nghiệp vụ

Lưu cấu hình riêng của từng user — override một số thiết lập hệ thống cho user cụ thể.

### Thiết kế bảng `user_configs`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | |
| `username` | varchar(255) | UNIQUE, NOT NULL | Tham chiếu đến user |
| `routing` | JSON | nullable | Cấu hình routing riêng của user |
| `additional_config` | JSON | nullable | Cấu hình bổ sung khác |
| `created_at` | timestamp | AUTO | |
| `updated_at` | timestamp | AUTO | |

---

## Module 7 — Builtin Prompt (Prompt tích hợp sẵn)

### Mục tiêu nghiệp vụ

Quản lý các prompt template được định nghĩa sẵn trong hệ thống, expose qua MCP Prompt endpoint cho agent sử dụng trực tiếp.

### Thiết kế bảng `builtin_prompts`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | |
| `name` | varchar(255) | UNIQUE, NOT NULL | Tên định danh prompt |
| `title` | varchar(255) | nullable | Tiêu đề hiển thị |
| `description` | text | nullable | Mô tả chức năng |
| `template` | text | NOT NULL | Nội dung prompt template |
| `arguments` | JSON | nullable | Danh sách tham số (name, description, required) |
| `enabled` | boolean | DEFAULT true | Bật/tắt prompt |
| `type` | varchar(32) | nullable | Phân loại prompt |
| `resources` | JSON | nullable | Resource liên kết |
| `tags` | JSON | nullable | Tags phân loại |
| `created_at` | timestamp | AUTO | |
| `updated_at` | timestamp | AUTO | |

---

## Module 8 — Builtin Resource (Resource tích hợp sẵn)

### Mục tiêu nghiệp vụ

Quản lý các resource tĩnh hoặc động được expose qua MCP Resource endpoint — agent có thể đọc nội dung resource này như một nguồn thông tin bổ sung.

### Thiết kế bảng `builtin_resources`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | |
| `uri` | varchar(1024) | UNIQUE, NOT NULL | URI định danh resource (theo chuẩn MCP) |
| `name` | varchar(255) | nullable | Tên hiển thị |
| `description` | text | nullable | Mô tả nội dung |
| `mime_type` | varchar(255) | nullable | Loại nội dung (text/plain, application/json, ...) |
| `content` | text | NOT NULL | Nội dung thực tế |
| `enabled` | boolean | DEFAULT true | Bật/tắt resource |
| `type` | varchar(32) | DEFAULT 'static' | Loại resource: `static` hoặc dynamic |
| `sensitive` | boolean | DEFAULT false | Đánh dấu thông tin nhạy cảm |
| `created_at` | timestamp | AUTO | |
| `updated_at` | timestamp | AUTO | |

---

## Module 9 — Test Session (Phiên kiểm thử)

### Mục tiêu nghiệp vụ

Theo dõi trạng thái của mỗi lần chạy kiểm thử (test run) — bao gồm AI model nào được dùng, skill nào đang test, group tool nào được cấp, và kết quả trả về.

### Thiết kế bảng `test_sessions`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | |
| `model_id` | varchar(255) | NOT NULL | AI model được dùng để test (ví dụ: `claude-sonnet-4-6`) |
| `skill_name` | varchar(255) | NOT NULL | Tên skill / kịch bản kiểm thử |
| `group_id` | varchar(36) | NOT NULL | Group cung cấp tool cho phiên test (INDEX) |
| `sandbox_lease_id` | varchar(36) | nullable | Sandbox được cấp cho phiên test này |
| `sandbox_provider` | varchar(32) | nullable | Nhà cung cấp sandbox: `lxd`, ... |
| `status` | varchar(32) | DEFAULT 'queued' | Trạng thái: `queued`, `running`, `passed`, `failed` |
| `logs` | text | nullable | Log output của phiên test |
| `result` | text | nullable | Kết quả đánh giá |
| `started_at` | timestamp | nullable | Thời điểm bắt đầu chạy |
| `finished_at` | timestamp | nullable | Thời điểm kết thúc |
| `created_at` | timestamp | AUTO | |
| `updated_at` | timestamp | AUTO | |

### Quan hệ với module khác

- Tham chiếu `Group.id` qua `group_id`.
- Tham chiếu `SandboxLease.id` qua `sandbox_lease_id`.

---

## Module 10 — Sandbox Lease (Thuê môi trường sandbox)

### Mục tiêu nghiệp vụ

Quản lý việc phân phối và thu hồi các container/sandbox dùng để chạy kiểm thử an toàn. Mỗi phiên test có thể được cấp một sandbox riêng biệt (isolated environment).

### Thiết kế bảng `sandbox_leases`

| Cột | Kiểu | Ràng buộc | Mô tả |
|-----|------|-----------|-------|
| `id` | UUID | PK | |
| `provider` | varchar(32) | DEFAULT 'lxd' | Công nghệ sandbox: `lxd`, ... |
| `container_name` | varchar(255) | UNIQUE, NOT NULL | Tên container (định danh tại provider) |
| `status` | varchar(32) | DEFAULT 'available' | Trạng thái: `available`, `leased`, `error` (INDEX) |
| `test_session_id` | varchar(36) | nullable | Phiên test đang dùng sandbox này (INDEX) |
| `leased_at` | timestamp | nullable | Thời điểm bắt đầu cho thuê |
| `expires_at` | timestamp | nullable | Thời điểm hết hạn thuê |
| `last_reset_at` | timestamp | nullable | Lần cuối container được reset |
| `error_message` | text | nullable | Thông báo lỗi nếu có |
| `created_at` | timestamp | AUTO | |
| `updated_at` | timestamp | AUTO | |

### Cơ chế thuê — pool model

- Pool sandbox được tạo sẵn với trạng thái `available`.
- Khi có phiên test mới, hệ thống lấy một sandbox từ pool (`available` → `leased`).
- Sau khi test xong, sandbox được reset và trả lại pool (`leased` → `available`).
- Sandbox `expired` hoặc `error` được đánh dấu và xử lý riêng.

---

## Sơ đồ quan hệ tổng quan

```
User ──────────────────────────── User Config
  │                                    (1:1 theo username)
  │ username
  ▼
Bearer Key
  │ allowed_groups[]
  ▼
Group ──────── servers[] ──────── Server
  │
  │ group_id
  ▼
Test Session ── sandbox_lease_id ── Sandbox Lease
```

**Ghi chú quan hệ:**
- Tất cả quan hệ giữa module đều là **soft reference** (tham chiếu mềm) qua tên hoặc UUID lưu trong JSON — không có foreign key constraint ở tầng database. Điều này cho phép hệ thống vận hành với cả hai datasource: file JSON và PostgreSQL.
- System Config và Builtin Prompt/Resource độc lập với các module khác.
