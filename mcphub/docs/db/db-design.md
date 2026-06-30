# Database Design

MCPHub hỗ trợ hai chế độ lưu trữ: JSON file (mặc định) và PostgreSQL (`USE_DB=true`). Tài liệu này mô tả thiết kế khi dùng PostgreSQL.

## Tổng quan

```
users ◄──────────────────── servers     (owner → users.id, SET NULL)
  │                         groups      (owner → users.id, SET NULL)
  │                         bearer_keys (owner → users.id, SET NULL)
  │
  └── user_configs (1-1 qua username, soft ref)

groups ◄─────────────────── group_servers (group_id → id, CASCADE)
  │                            server_name → servers.name (CASCADE DELETE/UPDATE)
  │                            lưu tools/prompts/resources được chọn
  │
  └──────────────────────── test_sessions (group_id → id, CASCADE)

test_sessions ◄──────────── sandbox_leases (test_session_id → id, SET NULL)
      │
      └────────────────────► sandbox_leases (sandbox_lease_id → id, SET NULL)

system_config        (singleton, id = 'default')
activities           (append-only log, không có FK)
builtin_resources ◄──┐
                      │  builtin_prompt_resources (junction table)
builtin_prompts   ◄──┘  FK prompt_id → builtin_prompts.id  CASCADE
                         FK resource_id → builtin_resources.id  CASCADE
                         xóa resource → tự xóa hàng junction → prompt không còn tham chiếu
```

## Bảng chi tiết

### `users`
Tài khoản đăng nhập vào dashboard.

> **DB mode**: dữ liệu user được quản lý hoàn toàn qua seed SQL hoặc API. Mảng `users` trong `mcp_settings.json` chỉ dùng ở chế độ JSON file, không được đọc khi `USE_DB=true`.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | auto-generate |
| `username` | varchar(255) UNIQUE NOT NULL | dùng làm soft-ref owner ở các bảng khác |
| `password` | varchar(255) NOT NULL | bcrypt hash |
| `isAdmin` | boolean DEFAULT false | quyền admin toàn hệ thống |
| `email` | varchar(255) UNIQUE NULL | tuỳ chọn |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

### `servers`
Cấu hình kết nối đến từng MCP server.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `name` | varchar(255) UNIQUE NOT NULL | định danh dùng trong group |
| `type` | varchar(50) NULL | `stdio` / `sse` / `streamable-http` / `openapi` |
| `description` | text NULL | |
| `url` | text NULL | cho SSE / streamable-http / openapi |
| `command` | varchar(500) NULL | cho stdio |
| `args` | text (JSON) NULL | mảng args cho stdio |
| `env` | text (JSON) NULL | biến môi trường |
| `headers` | text (JSON) NULL | HTTP headers tuỳ chỉnh |
| `enabled` | boolean DEFAULT true | bật/tắt kết nối |
| `owner` | uuid NULL | FK → users.id, SET NULL |
| `visibility` | varchar(16) DEFAULT 'private' | `private` / `public` |
| `enableKeepAlive` | boolean DEFAULT false | giữ kết nối SSE liên tục |
| `keepAliveInterval` | int NULL | ms giữa các ping |
| `tools` | text (JSON) NULL | map tên tool → {enabled, description} |
| `prompts` | text (JSON) NULL | map tên prompt → {enabled, description} |
| `resources` | text (JSON) NULL | map uri resource → {enabled, description} |
| `options` | text (JSON) NULL | tuỳ chọn thêm |
| `oauth` | text (JSON) NULL | config OAuth của server |
| `proxy` | text (JSON) NULL | config proxy |
| `openapi` | text (JSON) NULL | config OpenAPI |
| `passthroughHeaders` | text (JSON) NULL | danh sách header pass-through |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

> `simple-json` trong TypeORM map sang kiểu `text` ở PostgreSQL (lưu dạng chuỗi JSON).

### `groups`
Nhóm server để cấp quyền truy cập. Một group là một "endpoint" MCP độc lập.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `name` | varchar(255) NOT NULL | tên group, dùng trong URL `/sse/:group` |
| `description` | text NULL | |
| `owner` | uuid NULL | FK → users.id, SET NULL |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

> Danh sách server của một group được lưu trong bảng `group_servers` (xem bên dưới), không còn là cột JSON nội tuyến.

### `group_servers` (junction)
Quan hệ group ↔ server với cấu hình tool/prompt/resource được chọn.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `group_id` | uuid NOT NULL | FK → groups.id, CASCADE |
| `server_name` | varchar(255) NOT NULL | soft ref → servers.name (không FK) |
| `position` | int NOT NULL DEFAULT 0 | thứ tự server trong group |
| `tools` | text NULL | JSON array tool được chọn; **NULL = 'all'** |
| `prompts` | text NULL | JSON array prompt được chọn; **NULL = 'all'** |
| `resources` | text NULL | JSON array resource được chọn; **NULL = 'all'** |
| PK | `(group_id, server_name)` | |

Convention: `NULL` = cho phép tất cả; `[]` (mảng rỗng) = không cho phép gì.

`server_name` là **soft ref** (không có FK đến `servers.name`). Thiết kế cố ý: xóa server không làm mất cấu hình group, group chỉ bỏ qua server không còn tồn tại.

### `system_config`
Cấu hình toàn hệ thống. Singleton — luôn có đúng 1 bản ghi với `id = 'default'`.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | varchar(50) PK DEFAULT 'default' | |
| `routing` | text (JSON) NULL | bật/tắt các route, auth, rate limit |
| `install` | text (JSON) NULL | URL registry Python/NPM |
| `toolResultCompression` | text (JSON) NULL | nén output tool |
| `nameSeparator` | varchar(10) NULL | ký tự ngăn cách giữa server name và tool name |
| `oauthServer` | text (JSON) NULL | cấu hình OAuth authorization server |
| `enableSessionRebuild` | boolean NULL | tự rebuild session khi server thay đổi |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

### `user_configs`
Cấu hình routing riêng cho từng user (1-1 với users qua username).

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `username` | varchar(255) UNIQUE NOT NULL | soft ref → users.username |
| `routing` | text (JSON) NULL | routing config của user này |
| `additionalConfig` | text (JSON) NULL | config mở rộng |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

### `bearer_keys`
Token xác thực khi gọi MCP endpoint. Hỗ trợ scoped access theo group.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `name` | varchar(100) NOT NULL | nhãn hiển thị |
| `token` | varchar(512) NOT NULL | bearer token thực tế |
| `enabled` | boolean DEFAULT true | |
| `kind` | varchar(20) DEFAULT 'system' | `system` / `user` |
| `owner` | uuid NULL | FK → users.id, SET NULL |
| `accessType` | varchar(20) DEFAULT 'all' | `all` / `groups` |
| `allowedGroups` | text (JSON) NULL | mảng tên group được phép (khi accessType = 'groups') |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

### `activities`
Log lịch sử mọi lần tool được gọi qua hub. Append-only, không có FK constraint để tránh mất log khi xóa server/user.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `timestamp` | timestamp DEFAULT now() | thời điểm gọi |
| `server` | varchar(255) NOT NULL | tên server |
| `tool` | varchar(255) NOT NULL | tên tool |
| `duration` | int NOT NULL | thời gian xử lý (ms) |
| `status` | varchar(20) NOT NULL | `success` / `error` |
| `input` | text NULL | input JSON (có thể lớn) |
| `output` | text NULL | output JSON (có thể lớn) |
| `group_name` | varchar(255) NULL | group context |
| `username` | varchar(255) NULL | user đã gọi |
| `key_id` | varchar(255) NULL | bearer key id |
| `key_name` | varchar(255) NULL | bearer key name |
| `source_ip` | varchar(255) NULL | IP nguồn |
| `error_message` | text NULL | thông báo lỗi nếu có |

Index: `server`, `tool`, `status`, `group_name`, `username`, `key_id`, `timestamp`.

### `builtin_prompts`
Prompt có sẵn do admin tạo, expose qua MCP protocol.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `name` | varchar(255) UNIQUE NOT NULL | tên prompt |
| `title` | varchar(255) NULL | tiêu đề hiển thị |
| `description` | text NULL | |
| `template` | text NOT NULL | nội dung prompt (có thể có {{variable}}) |
| `arguments` | text (JSON) NULL | mảng `{name, title?, description?, required?}` |
| `enabled` | boolean DEFAULT true | |
| `type` | varchar(32) NULL | phân loại (ví dụ: `system`, `user`) |
| `resources` | _(xem junction table)_ | nhiều-nhiều qua `builtin_prompt_resources`; load eager; API trả về mảng resource UUID |
| `tags` | text (JSON) NULL | mảng tag |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

### `builtin_resources`
Resource tĩnh hoặc động do admin định nghĩa, expose qua MCP protocol.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `uri` | varchar(1024) UNIQUE NOT NULL | URI định danh resource |
| `name` | varchar(255) NULL | tên hiển thị |
| `description` | text NULL | |
| `mimeType` | varchar(255) NULL | ví dụ: `text/plain`, `application/json` |
| `content` | text NOT NULL | nội dung resource |
| `enabled` | boolean DEFAULT true | |
| `type` | varchar(32) DEFAULT 'static' | `static` hoặc loại khác |
| `sensitive` | boolean DEFAULT false | ẩn content với user thường |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

### `builtin_prompt_resources` (junction)
Junction table nhiều-nhiều giữa prompt và resource.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `prompt_id` | uuid NOT NULL | FK → builtin_prompts.id, CASCADE |
| `resource_id` | uuid NOT NULL | FK → builtin_resources.id, CASCADE |
| PK | `(prompt_id, resource_id)` | |

Khi xóa một resource, tất cả hàng trong bảng này với `resource_id` đó bị tự xóa — prompt sẽ không còn tham chiếu đến resource đó nữa.

### `sandbox_leases`
Quản lý vòng đời container sandbox (LXD) dùng cho test session.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `provider` | varchar(32) DEFAULT 'lxd' | nhà cung cấp sandbox |
| `container_name` | varchar(255) UNIQUE NOT NULL | tên container |
| `status` | varchar(32) DEFAULT 'available' | `available` / `leased` / `error` |
| `test_session_id` | uuid NULL | FK → test_sessions.id, SET NULL |
| `leased_at` | timestamp NULL | thời điểm bắt đầu thuê |
| `expires_at` | timestamp NULL | thời điểm hết hạn |
| `last_reset_at` | timestamp NULL | lần reset cuối |
| `error_message` | text NULL | |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

Index: `status`, `test_session_id`.

### `test_sessions`
Phiên chạy test tự động dùng LLM + sandbox.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `model_id` | varchar(255) NOT NULL | ID model LLM |
| `skill_name` | varchar(255) NOT NULL | tên skill/scenario test |
| `group_id` | uuid NOT NULL | FK → groups.id, CASCADE |
| `sandbox_lease_id` | uuid NULL | FK → sandbox_leases.id, SET NULL |
| `sandbox_provider` | varchar(32) NULL | nhà cung cấp sandbox |
| `status` | varchar(32) DEFAULT 'queued' | `queued` / `running` / `passed` / `failed` / `cancelled` |
| `logs` | text NULL | log streaming |
| `result` | text NULL | kết quả cuối cùng (JSON) |
| `tool_calls` | text NULL | danh sách tool calls đã thực hiện (JSON) |
| `started_at` | timestamp NULL | |
| `finished_at` | timestamp NULL | |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

Index: `status`, `group_id`.

## Mô tả quan hệ

### users → servers / groups / bearer_keys (1-N, owner)
Mỗi server, group, bearer_key có thể thuộc về một user (cột `owner` lưu `users.id` UUID). Quan hệ này mang ý nghĩa "ai tạo ra / chịu trách nhiệm".

**Quyết định thiết kế quan trọng — SET NULL thay vì CASCADE:**
Khi một user bị xóa, cột `owner` trên server/group/bearer_key được set NULL thay vì xóa theo. Điều này đảm bảo:
- Dữ liệu cấu hình server và group **không bao giờ bị mất** chỉ vì người tạo ra nó rời khỏi hệ thống.
- Admin có thể tiếp quản hoặc reassign các tài nguyên mồ côi (`owner IS NULL`) mà không bị gián đoạn dịch vụ.
- Các MCP client đang kết nối qua group tiếp tục hoạt động bình thường.

Cột `owner` lưu `users.id` (UUID) — FK thật sự. JWT payload chứa cả `id` lẫn `username`; controllers dùng `user.id` khi set/so sánh owner. API vẫn nhận username ở body (ví dụ khi admin tạo bearer key cho người khác), controller tự convert sang UUID trước khi lưu.

Trong DB mode, user được tạo qua seed SQL hoặc API (`POST /api/users`), không đọc từ `mcp_settings.json`.

### users → user_configs (1-1, soft ref)
Mỗi user có tối đa một bản ghi `user_configs` chứa routing config riêng. Quan hệ qua `username` (soft ref, không FK) để tránh constraint khi tạo config trước khi user được tạo trong một số luồng init.

### groups → test_sessions (1-N)
Một test session chạy trong ngữ cảnh của một group cụ thể — group xác định tập MCP server và tool được dùng trong phiên test. Khi group bị xóa, tất cả test session của group đó cũng bị xóa theo (CASCADE) vì session không còn ý nghĩa nếu không có group.

### test_sessions ↔ sandbox_leases (1-1 tuỳ chọn, hai chiều)
Một test session có thể được cấp một sandbox (container LXD) để chạy. Quan hệ là hai chiều:
- `test_sessions.sandbox_lease_id` → lease đang được dùng cho session này
- `sandbox_leases.test_session_id` → session đang giữ lease này

Cả hai cột đều nullable và dùng SET NULL khi bên kia bị xóa, tránh mất thông tin khi lease hết hạn hoặc session bị huỷ trước khi bên kia kịp cập nhật. Việc dùng hai FK thay vì một là để tiện query theo cả hai chiều mà không cần JOIN.

### groups ↔ servers (N-N qua `group_servers`)
Một group chứa nhiều server; một server có thể xuất hiện trong nhiều group. Junction table `group_servers` lưu cặp `(group_id, server_name)` cùng cấu hình tool/prompt/resource được phép dùng trong ngữ cảnh group đó.

- `group_id` có FK thật → `groups.id` CASCADE: xóa group → tất cả hàng group_servers của group đó tự xóa
- `server_name` là **soft ref** (không FK): xóa server không xóa cấu hình group, group chỉ bỏ qua server không tồn tại
- `NULL` trong cột `tools`/`prompts`/`resources` = cho phép tất cả; mảng cụ thể = chỉ cho phép những item trong mảng
- Cột `position` giữ thứ tự server trong group (0-indexed)

### builtin_prompts ↔ builtin_resources (N-N qua junction table)
Một prompt (type = `skill`) có thể tham chiếu nhiều resource (ví dụ: file hướng dẫn, safety policy). Một resource có thể được dùng bởi nhiều prompt. Junction table `builtin_prompt_resources` lưu cặp `(prompt_id, resource_id)`.

FK CASCADE cả hai phía đảm bảo:
- Xóa prompt → tự xóa tất cả liên kết của prompt đó trong junction
- Xóa resource → tự xóa tất cả liên kết trỏ đến resource đó → prompt tự động "quên" resource đã xóa, không cần xử lý ở tầng app

### activities (không FK, append-only)
Activity log không có FK để bảo toàn lịch sử ngay cả khi server, user, hay group bị xóa. Các cột `server`, `username`, `group_name` chỉ lưu tên tại thời điểm gọi — chúng là snapshot, không phải tham chiếu sống.

## Foreign Keys

| Constraint | Bảng | Cột | Tham chiếu | On Delete |
|---|---|---|---|---|
| FK_servers_owner | servers | owner | users.id | SET NULL |
| FK_groups_owner | groups | owner | users.id | SET NULL |
| FK_bearer_keys_owner | bearer_keys | owner | users.id | SET NULL |
| FK_group_servers_group | group_servers | group_id | groups.id | CASCADE |
| FK_group_servers_server | group_servers | server_name | servers.name | CASCADE DELETE / CASCADE UPDATE |
| FK_bpr_prompt | builtin_prompt_resources | prompt_id | builtin_prompts.id | CASCADE |
| FK_bpr_resource | builtin_prompt_resources | resource_id | builtin_resources.id | CASCADE |
| FK_test_sessions_group_id | test_sessions | group_id | groups.id | CASCADE |
| FK_test_sessions_sandbox_lease_id | test_sessions | sandbox_lease_id | sandbox_leases.id | SET NULL |
| FK_sandbox_leases_test_session_id | sandbox_leases | test_session_id | test_sessions.id | SET NULL |

## Lưu ý thiết kế

- **Xóa user không xóa server/group**: FK owner dùng `SET NULL` — dữ liệu cấu hình được bảo toàn, chỉ mất thông tin "ai sở hữu". Admin có thể reassign tài nguyên mồ côi (`owner IS NULL`) sau đó.
- **Owner dùng `users.id` (UUID)**: quan hệ thật sự với FK; dữ liệu được seed qua SQL hoặc API, không phụ thuộc mcp_settings.json.
- **Group ↔ Server qua junction table `group_servers`**: FK từ group_id → groups.id (CASCADE), nhưng server_name là soft ref (không FK). Xóa group xóa hết config server của group đó; xóa server không xóa group. Query "server X thuộc group nào" là SQL thuần không cần load toàn bộ bảng.
- **`simple-json` = `text` trong PostgreSQL**: TypeORM serialize/deserialize tự động, nhưng không thể query bên trong.
- **activities không có FK**: log lịch sử cần bảo toàn ngay cả khi server/user bị xóa.
- **system_config singleton**: chỉ có 1 bản ghi, dùng `UPSERT` để cập nhật.
- **Migrations tắt `synchronize`**: production dùng migration file, không tự sửa schema.
- **Prompt ↔ Resource là nhiều-nhiều qua junction table**: `builtin_prompt_resources` dùng UUID thật, có FK CASCADE cả hai chiều. Xóa resource → junction rows tự xóa → prompt không còn tham chiếu. API trả về mảng resource ID (UUID).
