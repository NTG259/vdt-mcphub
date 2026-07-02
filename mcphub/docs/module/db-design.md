# Database Design

MCPHub hỗ trợ hai chế độ lưu trữ: JSON file (mặc định) và PostgreSQL (`USE_DB=true`). Tài liệu này mô tả thiết kế khi dùng PostgreSQL.

> **Schema nguồn**: `src/db/connection.ts` dùng `synchronize: true` — TypeORM tự sinh/đồng bộ schema trực tiếp từ entity (`src/db/entities/`) mỗi lần app khởi động. **Không còn migration file** (`src/db/migrations/` đã bị xóa). Entity là nguồn sự thật duy nhất cho schema; muốn đổi cột/bảng chỉ cần sửa entity, không cần viết migration.
>
> Toàn bộ FK/unique constraint mà các migration cũ (`AddForeignKeys`, `OwnerUuid`, `GroupServerFk`, `StrengthenRelationalIntegrity`, `BuiltinPromptResourcesJunction`) từng thêm bằng raw SQL đã được khôi phục lại **bằng decorator quan hệ trên entity** (`@ManyToOne`/`@OneToMany` + `onDelete`), không phải bằng migration. Ràng buộc mà TypeORM không thể diễn đạt qua decorator (index có hàm chuẩn hoá `lower()`/`btrim()`) chỉ được xấp xỉ — xem ghi chú ở bảng `bearer_keys`.

## Tổng quan

```
users ◄──────────────────── servers     (owner → users.id, SET NULL)
  │                         groups      (owner → users.id, SET NULL)
  │                         bearer_keys (owner → users.id, SET NULL)
  │
  └── user_configs (1-1 qua username, FK thật CASCADE/CASCADE)

groups ◄─────────────────── group_servers (group_id → groups.id, CASCADE)
  │                            server_id → servers.id (CASCADE)
  │                            lưu tools/prompts/resources được chọn
  │
  └──────────────────────── test_sessions (group_id → groups.id, CASCADE)

test_sessions ◄──────────── sandbox_leases (test_session_id → id, SET NULL)
      │
      └───────────────────► sandbox_leases (sandbox_lease_id → id, SET NULL)

system_config        (singleton, id = 'default')
activities           (append-only log, không có FK)
builtin_resources ◄──┐
                      │  builtin_prompt_resources (junction entity, FK CASCADE cả hai chiều)
builtin_prompts   ◄──┴────► test_sessions (builtin_prompt_id → id, SET NULL — kèm skill_name snapshot)
bearer_keys ◄─────────── bearer_key_groups (junction entity, FK CASCADE cả hai chiều)
groups ◄──────────────┘
```

> Toàn bộ bảng giờ có FK thật — không còn bảng nào dùng tham chiếu mềm.

## Bảng chi tiết

### `users`
Tài khoản đăng nhập vào dashboard.

> **DB mode**: dữ liệu user được quản lý hoàn toàn qua seed SQL hoặc API. Mảng `users` trong `mcp_settings.json` chỉ dùng ở chế độ JSON file, không được đọc khi `USE_DB=true`.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | auto-generate |
| `username` | varchar(255) UNIQUE NOT NULL | tên đăng nhập |
| `password` | varchar(255) NOT NULL | bcrypt hash |
| `isAdmin` | boolean DEFAULT false | quyền admin toàn hệ thống (tên cột giữ nguyên camelCase, không snake_case) |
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
| `owner` | uuid NULL | FK thật → `users.id`, `ON DELETE SET NULL` |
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
| `name` | varchar(255) UNIQUE NOT NULL | tên group, dùng trong URL `/sse/:group` |
| `description` | text NULL | |
| `owner` | uuid NULL | FK thật → `users.id`, `ON DELETE SET NULL` |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

> Danh sách server của một group được lưu trong bảng `group_servers` (xem bên dưới), không còn là cột JSON nội tuyến.

### `group_servers` (junction)
Quan hệ group ↔ server với cấu hình tool/prompt/resource được chọn.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `group_id` | uuid NOT NULL | FK thật → `groups.id`, `ON DELETE CASCADE` |
| `server_id` | uuid NOT NULL | FK thật → `servers.id`, `ON DELETE CASCADE` |
| `position` | int NOT NULL DEFAULT 0 | thứ tự server trong group |
| `tools` | text NULL | JSON array tool được chọn; **NULL = 'all'** |
| `prompts` | text NULL | JSON array prompt được chọn; **NULL = 'all'** |
| `resources` | text NULL | JSON array resource được chọn; **NULL = 'all'** |
| PK | `(group_id, server_id)` | |

Convention: `NULL` = cho phép tất cả; `[]` (mảng rỗng) = không cho phép gì.

> **Lưu server_id, không lưu server_name**: khác với thiết kế cũ (FK trên `servers.name`, một business key có thể đổi), FK giờ trỏ vào `servers.id` (bất biến). Đổi tên server không còn cần cascade-update `group_servers` — join tới `servers.name` tự phản ánh tên mới ở lần đọc kế tiếp, không cần ghi gì thêm. Xóa server vẫn tự xóa các dòng `group_servers` liên quan qua CASCADE.
>
> Contract bên ngoài (`GroupDao`, API, JSON-file mode) **vẫn nói bằng tên server** — vì JSON mode không có khái niệm id ổn định cho server. `GroupRepository` tự resolve tên ↔ id ở tầng DB, phần còn lại của hệ thống không thấy thay đổi này.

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
| `username` | varchar(255) UNIQUE NOT NULL | FK thật → `users.username`, `ON DELETE CASCADE`, `ON UPDATE CASCADE` |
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
| `token` | varchar(512) UNIQUE NOT NULL | bearer token thực tế |
| `enabled` | boolean DEFAULT true | |
| `kind` | varchar(20) DEFAULT 'system' | `system` / `user` |
| `owner` | uuid NULL | FK thật → `users.id`, `ON DELETE SET NULL` |
| `accessType` | varchar(20) DEFAULT 'all' | `all` / `groups` |
| `created_at` | timestamp | |
| `updated_at` | timestamp | |

Unique constraint: `(kind, owner, name)` — chống trùng tên key trong cùng phạm vi (loại key + chủ sở hữu).

> **Khác biệt nhỏ so với bản migration gốc**: bản gốc dùng index có hàm chuẩn hoá `(kind, COALESCE(owner::text,''), lower(btrim(name)))` — coi `"Cursor"` và `"cursor "` là trùng tên, và coi các row `owner IS NULL` cùng `kind`/tên là trùng nhau. TypeORM `synchronize` không thể sinh index có hàm, nên constraint hiện tại là composite unique thường trên `(kind, owner, name)`: phân biệt hoa/thường và khoảng trắng thừa, và (theo ngữ nghĩa SQL chuẩn) **không** chặn trùng tên giữa hai row cùng `owner IS NULL` vì `NULL <> NULL`. Rủi ro thấp, chỉ ảnh hưởng trường hợp tên gần giống nhau hoặc nhiều key hệ thống (`owner` rỗng) trùng tên.

Danh sách group được phép (`allowedGroups`) không phải cột JSON — được lưu qua bảng junction `bearer_key_groups` (xem bên dưới).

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
| `type` | varchar(32) NULL | phân loại (ví dụ: `system`, `skill`) |
| `resources` | _(xem junction table)_ | nhiều-nhiều qua `builtin_prompt_resources`; load eager; API trả về mảng resource URI |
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
Junction table nhiều-nhiều giữa prompt và resource. Được mô hình bằng entity riêng `BuiltinPromptResource` (không dùng `@ManyToMany`/`@JoinTable` ẩn), vì TypeORM chỉ cho khai báo `onDelete` trên quan hệ `@ManyToOne` tường minh.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `prompt_id` | uuid NOT NULL | FK → `builtin_prompts.id`, `ON DELETE CASCADE` |
| `resource_id` | uuid NOT NULL | FK → `builtin_resources.id`, `ON DELETE CASCADE` |
| PK | `(prompt_id, resource_id)` | |

Xóa một resource hoặc prompt sẽ tự xóa các hàng junction liên quan — phía còn lại tự "quên" tham chiếu đã mất, không cần xử lý ở tầng app.

### `bearer_key_groups` (junction)
Junction table nhiều-nhiều giữa bearer key và group được phép truy cập. Cũng là entity riêng (`BearerKeyGroup`) theo cùng lý do trên.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `bearer_key_id` | uuid NOT NULL | FK → `bearer_keys.id`, `ON DELETE CASCADE` |
| `group_id` | uuid NOT NULL | FK → `groups.id`, `ON DELETE CASCADE` |
| PK | `(bearer_key_id, group_id)` | |

Xóa bearer key hoặc group sẽ tự xóa các liên kết `accessType = 'groups'` liên quan.

### `sandbox_leases`
Quản lý vòng đời container sandbox (LXD) dùng cho test session.

| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | uuid PK | |
| `provider` | varchar(32) DEFAULT 'lxd' | nhà cung cấp sandbox |
| `container_name` | varchar(255) UNIQUE NOT NULL | tên container |
| `status` | varchar(32) DEFAULT 'available' | `available` / `leased` / `error` |
| `test_session_id` | uuid NULL | FK thật → `test_sessions.id`, `ON DELETE SET NULL` |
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
| `skill_name` | varchar(255) NOT NULL | snapshot tên skill tại thời điểm tạo — giữ nguyên dù skill bị đổi tên/xóa sau đó |
| `builtin_prompt_id` | uuid NULL | FK thật → `builtin_prompts.id`, `ON DELETE SET NULL` — dùng để lookup skill khi chạy (`run()`), ưu tiên hơn `skill_name` |
| `group_id` | uuid NOT NULL | FK thật → `groups.id`, `ON DELETE CASCADE` |
| `sandbox_lease_id` | uuid NULL | FK thật → `sandbox_leases.id`, `ON DELETE SET NULL` |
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

## Ràng buộc thực tế hiện tại

Ràng buộc DB **chỉ tồn tại nếu entity khai báo decorator quan hệ tương ứng** (`@ManyToOne` + `@JoinColumn`, với `onDelete`/`onUpdate` chỉ định rõ). TypeORM **không** hỗ trợ `onDelete` trên `@ManyToMany`/`@JoinTable` — vì vậy hai junction table nhiều-nhiều (`bearer_key_groups`, `builtin_prompt_resources`) được mô hình bằng entity junction riêng (`BearerKeyGroup`, `BuiltinPromptResource`) với hai `@ManyToOne` tường minh, thay vì dùng `@ManyToMany` ẩn.

Toàn bộ FK của các migration cũ đã được khôi phục lại theo cách này — không còn cột nào là tham chiếu mềm.

| Bảng | Cột | Tham chiếu | On Delete / Update |
|---|---|---|---|
| servers | owner | users.id | SET NULL |
| groups | owner | users.id | SET NULL |
| bearer_keys | owner | users.id | SET NULL |
| user_configs | username | users.username | CASCADE / CASCADE |
| group_servers | group_id | groups.id | CASCADE |
| group_servers | server_id | servers.id | CASCADE |
| builtin_prompt_resources | prompt_id | builtin_prompts.id | CASCADE |
| builtin_prompt_resources | resource_id | builtin_resources.id | CASCADE |
| bearer_key_groups | bearer_key_id | bearer_keys.id | CASCADE |
| bearer_key_groups | group_id | groups.id | CASCADE |
| test_sessions | group_id | groups.id | CASCADE |
| test_sessions | sandbox_lease_id | sandbox_leases.id | SET NULL |
| test_sessions | builtin_prompt_id | builtin_prompts.id | SET NULL |
| sandbox_leases | test_session_id | test_sessions.id | SET NULL |

TypeORM tự đặt tên constraint khi sinh bằng `synchronize`, không cố định như tên migration cũ (`FK_servers_owner`, ...) — không nên hard-code tên constraint trong code/tài liệu vận hành.

## Mô tả quan hệ

### users → servers / groups / bearer_keys (1-N, owner, SET NULL)
Mỗi server, group, bearer_key có thể thuộc về một user (cột `owner` lưu `users.id` UUID). Khi user bị xóa, `owner` được set NULL thay vì xóa theo — dữ liệu cấu hình không bao giờ mất chỉ vì người tạo ra nó rời khỏi hệ thống; admin có thể reassign tài nguyên mồ côi (`owner IS NULL`) sau đó.

### users → user_configs (1-1, FK thật CASCADE)
`UserConfig.user` là `@ManyToOne` thật trỏ `users.username`, `onDelete: 'CASCADE'`, `onUpdate: 'CASCADE'` — xóa user sẽ tự xóa `user_configs` tương ứng; đổi username sẽ tự cập nhật theo.

### groups → test_sessions (1-N, CASCADE)
Một test session chạy trong ngữ cảnh của một group cụ thể — group xác định tập MCP server và tool được dùng trong phiên test. Khi group bị xóa, tất cả test session của group đó cũng bị xóa theo (CASCADE) vì session không còn ý nghĩa nếu không có group.

### test_sessions ↔ sandbox_leases (1-1 tuỳ chọn, hai chiều, SET NULL)
Một test session có thể được cấp một sandbox (container LXD) để chạy. Quan hệ hai chiều (`test_sessions.sandbox_lease_id`, `sandbox_leases.test_session_id`), cả hai cột đều nullable và dùng SET NULL khi bên kia bị xóa — tránh mất thông tin khi lease hết hạn hoặc session bị huỷ trước khi bên kia kịp cập nhật.

### builtin_prompts → test_sessions (1-N, SET NULL, cùng với snapshot tên)
Mỗi test session chạy một "skill" (`BuiltinPrompt` với `type = 'skill'`). Khác với `owner`/`group_servers`, cột này **không chỉ lưu id** — `test_sessions` giữ cả `skill_name` (snapshot tên tại thời điểm tạo) lẫn `builtin_prompt_id` (FK sống): xóa skill không xóa lịch sử chạy test, chỉ set `builtin_prompt_id = NULL`, còn `skill_name` vẫn cho biết session đó từng chạy skill nào. Khi thực thi (`TestSessionService.run()`), hệ thống ưu tiên lookup qua `builtin_prompt_id` (không bị ảnh hưởng nếu skill đổi tên), chỉ fallback về tra theo `skill_name` cho các session cũ tạo trước khi có cột này.

### groups ↔ servers (N-N qua `group_servers`, FK cả hai chiều)
Junction table `group_servers` lưu cặp `(group_id, server_id)` cùng cấu hình tool/prompt/resource được phép dùng trong ngữ cảnh group đó.

- `group_id` → `groups.id` CASCADE: xóa group → tự xóa các hàng `group_servers` của group đó.
- `server_id` → `servers.id` CASCADE: xóa server tự xóa các dòng junction liên quan. FK trên id (bất biến) thay vì tên (mutable) nghĩa là đổi tên server không cần cascade-update gì — join tự phản ánh tên mới.
- `NULL` trong cột `tools`/`prompts`/`resources` = cho phép tất cả; mảng cụ thể = chỉ cho phép những item trong mảng.
- Cột `position` giữ thứ tự server trong group (0-indexed).

### builtin_prompts ↔ builtin_resources (N-N qua junction entity, CASCADE cả hai chiều)
Một prompt (type = `skill`) có thể tham chiếu nhiều resource. FK CASCADE cả hai phía: xóa prompt → tự xóa liên kết của prompt đó; xóa resource → tự xóa liên kết trỏ đến resource đó, prompt tự "quên" resource đã xóa.

### bearer_keys ↔ groups (N-N qua junction entity, CASCADE cả hai chiều)
`bearer_key_groups` lưu group nào được phép dùng khi `accessType = 'groups'`. FK CASCADE cả hai phía — xóa group hoặc bearer key tự dọn liên kết liên quan.

### activities (không FK, append-only)
Activity log không có FK để bảo toàn lịch sử ngay cả khi server, user, hay group bị xóa. Các cột `server`, `username`, `group_name` chỉ lưu tên tại thời điểm gọi — chúng là snapshot, không phải tham chiếu sống.

## Lưu ý thiết kế

- **Không còn migration file**: schema hoàn toàn do `src/db/entities/*.ts` + `synchronize: true` quyết định. Sửa cột/bảng chỉ cần sửa entity, restart app để TypeORM tự `ALTER`.
- **`synchronize: true` rủi ro trên DB có dữ liệu thật**: TypeORM có thể tự `DROP`/đổi kiểu cột khi entity thay đổi, không có rollback. Chỉ phù hợp giai đoạn dev/chưa có dữ liệu quan trọng cần giữ nguyên trạng.
- **Junction table nhiều-nhiều phải là entity riêng, không dùng `@ManyToMany`/`@JoinTable`**: TypeORM không hỗ trợ `onDelete` trên `@JoinTable`, nên muốn CASCADE phải mô hình quan hệ bằng entity trung gian với hai `@ManyToOne` tường minh (xem `BearerKeyGroup`, `BuiltinPromptResource`, và pattern gốc `GroupServer`). Repository quản lý các bảng này bằng transaction (xóa rồi chèn lại), không dựa vào cascade tự động của TypeORM khi thay đổi mảng liên kết.
- **`bearer_keys` unique constraint là xấp xỉ**: composite `(kind, owner, name)` thường, không chuẩn hoá hoa/thường hay khoảng trắng, không chặn trùng tên khi `owner IS NULL` — khác bản gốc dùng index có hàm.
- **`simple-json` = `text` trong PostgreSQL**: TypeORM serialize/deserialize tự động, nhưng không thể query bên trong.
- **system_config singleton**: chỉ có 1 bản ghi, dùng `UPSERT` để cập nhật.
- **`group_servers` FK trên `server_id`, không phải `server_name`**: contract bên ngoài (`GroupDao`, API, JSON-file mode) vẫn dùng tên server — `GroupRepository` tự resolve tên ↔ id ở tầng DB. `GroupRepository.updateServerName`/`deleteAllByServerName` giờ là no-op (trả về 0) vì FK trên id không còn cần cascade-fixup khi đổi tên/xóa server.
