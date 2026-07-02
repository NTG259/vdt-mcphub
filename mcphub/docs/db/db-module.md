# Nhóm bảng database theo module

Tài liệu này nhóm các bảng PostgreSQL của MCPHub theo module nghiệp vụ. Mục tiêu là giúp đọc schema theo chức năng hệ thống, thay vì đọc từng bảng rời rạc.

> Nguồn schema: `src/db/entities/*`. Khi chạy DB mode, TypeORM `synchronize: true` sinh schema từ entity.

## 1. Tổng quan nhóm bảng

| Module | Bảng chính | Vai trò |
| --- | --- | --- |
| User & Auth | `users`, `bearer_keys`, `bearer_key_groups` | Tài khoản dashboard, bearer token, phạm vi truy cập group |
| MCP Server | `servers` | Cấu hình MCP server upstream và capability config |
| Group / Routing | `groups`, `group_servers` | Gom server thành endpoint logic, lọc tool/prompt/resource |
| Builtin Skill & Resource | `builtin_prompts`, `builtin_resources`, `builtin_prompt_resources` | Prompt/skill/resource nội bộ do MCPHub quản lý |
| Testing & Sandbox | `test_sessions`, `sandbox_leases` | Phiên kiểm thử skill bằng agent và môi trường sandbox |
| Activity / Observability | `activities` | Lịch sử gọi tool qua hub |
| System Config | `system_config` | Cấu hình toàn hệ thống |

## 2. Module User & Auth

Module này quản lý người dùng dashboard, quyền admin/user và token cho agent hoặc hệ thống ngoài.

### Bảng thuộc module

| Bảng | Mô tả |
| --- | --- |
| `users` | Tài khoản đăng nhập dashboard, gồm username, password hash, quyền admin |
| `bearer_keys` | Token tĩnh dùng để gọi MCPHub, có thể là system key hoặc user key |
| `bearer_key_groups` | Bảng nối giữa bearer key và group được phép truy cập khi key có `accessType = 'groups'` |

### Quan hệ chính

```text
users
  ├─< servers.owner
  ├─< groups.owner
  └─< bearer_keys.owner

bearer_keys >─< groups
  qua bearer_key_groups
```

### Trách nhiệm nghiệp vụ

- `users` xác định ai có thể đăng nhập dashboard.
- `users.isAdmin` quyết định quyền quản trị toàn hệ thống.
- `bearer_keys` dùng cho agent/script/CLI gọi MCPHub mà không cần login form.
- `bearer_key_groups` giới hạn bearer key chỉ được gọi vào một số group cụ thể.
- Khi xóa user, các tài nguyên do user sở hữu không bị xóa; `owner` được set `NULL`.

### Ghi chú

- Chỉ system bearer key có `accessType = 'all'` mới có thể dùng để gọi dashboard API.
- Scoped bearer key chủ yếu dùng cho MCP endpoint.
- Bearer token là dữ liệu nhạy cảm tương đương mật khẩu.

## 3. Module MCP Server

Module này lưu cấu hình các MCP server upstream mà MCPHub kết nối tới.

### Bảng thuộc module

| Bảng | Mô tả |
| --- | --- |
| `servers` | Cấu hình server upstream: stdio, SSE, Streamable HTTP hoặc OpenAPI |

### Các nhóm cột quan trọng

| Nhóm cột | Cột tiêu biểu | Ý nghĩa |
| --- | --- | --- |
| Định danh | `id`, `name`, `description` | Tên server dùng trong group và UI |
| Loại kết nối | `type`, `url`, `command`, `args` | Xác định server chạy local hay remote |
| Xác thực/kết nối | `env`, `headers`, `oauth`, `proxy`, `passthroughHeaders` | Secret, header, OAuth, proxy |
| Runtime config | `enabled`, `enableKeepAlive`, `keepAliveInterval`, `options` | Bật/tắt, keep-alive, timeout |
| Capability config | `tools`, `prompts`, `resources` | Bật/tắt hoặc ghi đè mô tả từng capability |
| Phân quyền | `owner`, `visibility` | Chủ sở hữu và public/private |
| OpenAPI | `openapi` | Config để wrap REST/OpenAPI thành MCP tool |

### Quan hệ chính

```text
users ──< servers
servers >─< groups
  qua group_servers
```

### Trách nhiệm nghiệp vụ

- Lưu thông tin để MCPHub khởi tạo kết nối tới upstream MCP server.
- Lưu trạng thái cấu hình bật/tắt server.
- Lưu override cho tool/prompt/resource.
- Là nguồn dữ liệu để group chọn server và capability được expose.

### Ghi chú

- Bảng `servers` chỉ lưu cấu hình bền vững. Trạng thái runtime như connected/disconnected nằm trong service runtime.
- `tools`, `prompts`, `resources` là JSON config, không phải bảng riêng.

## 4. Module Group / Routing

Module này định nghĩa các endpoint logic mà agent sẽ kết nối vào.

### Bảng thuộc module

| Bảng | Mô tả |
| --- | --- |
| `groups` | Nhóm server, tương ứng một endpoint MCP logic |
| `group_servers` | Bảng nối group-server, kèm allowlist tool/prompt/resource |

### Quan hệ chính

```text
users ──< groups

groups >─< servers
  qua group_servers
```

### Trách nhiệm nghiệp vụ

- `groups` lưu tên, mô tả và owner của group.
- `group_servers` xác định server nào nằm trong group.
- `group_servers.tools` xác định tool nào được expose trong group.
- `group_servers.prompts` xác định prompt nào được expose trong group.
- `group_servers.resources` xác định resource nào được expose trong group.
- `group_servers.position` giữ thứ tự server trong group.

### Quy ước allowlist

| Giá trị | Ý nghĩa |
| --- | --- |
| `NULL` | Cho phép tất cả capability loại đó |
| `[]` | Không cho phép capability nào |
| `["name1", "name2"]` | Chỉ cho phép các capability được liệt kê |

### Ghi chú

- Đây là module quan trọng nhất để giới hạn bề mặt tool mà agent nhìn thấy.
- Xóa group sẽ cascade xóa `group_servers` và các `test_sessions` thuộc group đó.
- Xóa server sẽ cascade xóa dòng liên quan trong `group_servers`.

## 5. Module Builtin Skill & Resource

Module này quản lý prompt, skill và resource do chính MCPHub sở hữu, không phụ thuộc upstream MCP server.

### Bảng thuộc module

| Bảng | Mô tả |
| --- | --- |
| `builtin_prompts` | Prompt/template/skill nội bộ |
| `builtin_resources` | Resource tĩnh hoặc safety resource nội bộ |
| `builtin_prompt_resources` | Bảng nối prompt-resource |

### Quan hệ chính

```text
builtin_prompts >─< builtin_resources
  qua builtin_prompt_resources

builtin_prompts ──< test_sessions
```

### Trách nhiệm nghiệp vụ

- `builtin_prompts` lưu template prompt hoặc skill instruction.
- `builtin_prompts.arguments` mô tả tham số `{{variable}}` trong template.
- `builtin_prompts.type` phân biệt `template` và `skill`.
- `builtin_prompts.tags` hỗ trợ phân loại/tìm kiếm.
- `builtin_resources` lưu nội dung tham khảo, safety rule hoặc dữ liệu mẫu.
- `builtin_prompt_resources` gắn resource vào prompt/skill.

### Ghi chú bảo mật

- `builtin_resources.sensitive = true` chỉ giúp che nội dung ở dashboard/API quản trị cho user không đủ quyền.
- Khi resource được expose qua MCP hoặc được nạp vào Test Session, nội dung vẫn có thể đi vào ngữ cảnh agent nếu resource đang bật.
- Không dùng `builtin_resources` như secret vault.

## 6. Module Testing & Sandbox

Module này lưu lịch sử và trạng thái chạy thử skill bằng agent.

### Bảng thuộc module

| Bảng | Mô tả |
| --- | --- |
| `test_sessions` | Một lần chạy test skill với model, group và arguments |
| `sandbox_leases` | Môi trường sandbox LXD được cấp phát tạm thời |

### Quan hệ chính

```text
groups ──< test_sessions
builtin_prompts ──< test_sessions

test_sessions ── sandbox_leases
```

### Trách nhiệm nghiệp vụ

- `test_sessions.model_id` lưu model/agent dùng để test, ví dụ Goose hoặc Ollama model.
- `test_sessions.skill_name` là snapshot tên skill tại thời điểm tạo session.
- `test_sessions.builtin_prompt_id` trỏ tới skill sống nếu còn tồn tại.
- `test_sessions.group_id` xác định group/tool surface được test.
- `test_sessions.logs`, `result`, `tool_calls` lưu bằng chứng chạy test.
- `test_sessions.status` lưu vòng đời: `queued`, `running`, `passed`, `failed`, `error`, `cancelled`.
- `sandbox_leases` lưu container sandbox, trạng thái thuê, thời điểm thuê/hết hạn/reset.

### Ghi chú

- Xóa group sẽ xóa test sessions thuộc group đó.
- Xóa skill không xóa test session; `builtin_prompt_id` set `NULL`, còn `skill_name` giữ snapshot.
- Sandbox là optional, chỉ dùng khi bật cấu hình sandbox.

## 7. Module Activity / Observability

Module này lưu lịch sử gọi tool để admin theo dõi hoạt động hệ thống.

### Bảng thuộc module

| Bảng | Mô tả |
| --- | --- |
| `activities` | Log append-only cho các lần gọi tool |

### Trách nhiệm nghiệp vụ

- Lưu server/tool đã được gọi.
- Lưu thời điểm, duration và trạng thái success/error.
- Lưu input/output hoặc error message.
- Lưu ngữ cảnh group, username, bearer key và source IP.
- Phục vụ dashboard Activity, filter, thống kê.

### Ghi chú

- `activities` không có FK tới `users`, `servers`, `groups` để giữ lịch sử ngay cả khi dữ liệu gốc bị xóa.
- Các cột như `server`, `group_name`, `username`, `key_name` là snapshot tại thời điểm gọi.

## 8. Module System Config

Module này lưu cấu hình toàn hệ thống.

### Bảng thuộc module

| Bảng | Mô tả |
| --- | --- |
| `system_config` | Singleton config của MCPHub |

### Nhóm cấu hình chính

| Cột | Ý nghĩa |
| --- | --- |
| `routing` | Bật/tắt global route, group route, bearer auth, skip auth |
| `install` | Registry npm/python, base URL |
| `toolResultCompression` | Cấu hình nén output tool |
| `nameSeparator` | Ký tự nối server name và tool name |
| `oauthServer` | Cấu hình OAuth authorization server của MCPHub |
| `enableSessionRebuild` | Bật/tắt rebuild session khi server thay đổi |

### Ghi chú

- Đây là bảng singleton, thường dùng id `default`.
- Các trường JSON null nghĩa là dùng default trong code.

## 9. Nhìn theo ranh giới module

```text
User & Auth
  users
  bearer_keys
  bearer_key_groups

MCP Server
  servers

Group / Routing
  groups
  group_servers

Builtin Skill & Resource
  builtin_prompts
  builtin_resources
  builtin_prompt_resources

Testing & Sandbox
  test_sessions
  sandbox_leases

Activity / Observability
  activities

System Config
  system_config
```

## 10. Luồng dữ liệu chính giữa các module

### Agent gọi tool qua group

```text
bearer_keys / bearer_key_groups
  -> groups / group_servers
  -> servers
  -> activities
```

Ý nghĩa:

- Bearer key xác định agent có được vào group hay không.
- Group xác định server và tool/prompt/resource nào được expose.
- Server config xác định upstream MCP server được gọi.
- Activity ghi lại kết quả gọi tool.

### Admin cấu hình server/group

```text
users
  -> servers
  -> groups / group_servers
  -> system_config
```

Ý nghĩa:

- User/admin tạo server.
- Server được đưa vào group.
- Group expose endpoint cho agent.
- System config điều chỉnh routing/auth chung.

### Chạy skill test

```text
builtin_prompts
  -> builtin_prompt_resources
  -> builtin_resources
  -> groups / group_servers
  -> test_sessions
  -> sandbox_leases
```

Ý nghĩa:

- Skill cung cấp instruction.
- Resource cung cấp ngữ cảnh.
- Group cung cấp tool surface.
- Test session lưu log/result/tool calls.
- Sandbox lease cấp môi trường cô lập nếu cần.

## 11. Bảng độc lập và bảng junction

### Bảng độc lập chính

| Bảng | Module |
| --- | --- |
| `users` | User & Auth |
| `servers` | MCP Server |
| `groups` | Group / Routing |
| `system_config` | System Config |
| `activities` | Activity / Observability |
| `builtin_prompts` | Builtin Skill & Resource |
| `builtin_resources` | Builtin Skill & Resource |
| `bearer_keys` | User & Auth |
| `test_sessions` | Testing & Sandbox |
| `sandbox_leases` | Testing & Sandbox |

### Bảng junction

| Bảng | Nối hai bên | Ghi chú |
| --- | --- | --- |
| `group_servers` | `groups` ↔ `servers` | Có thêm cấu hình allowlist capability |
| `bearer_key_groups` | `bearer_keys` ↔ `groups` | Scope group cho bearer key |
| `builtin_prompt_resources` | `builtin_prompts` ↔ `builtin_resources` | Resource đính kèm prompt/skill |

## 12. Ghi chú khi sửa schema theo module

- Sửa User/Auth: kiểm tra `users`, `bearer_keys`, `bearer_key_groups`, middleware auth và bearer key DAO.
- Sửa MCP Server: kiểm tra `servers`, `ServerConfig`, server form frontend, import/export template.
- Sửa Group: kiểm tra `groups`, `group_servers`, group DAO/repository và group filtering trong MCP route.
- Sửa Skill/Resource: kiểm tra `builtin_prompts`, `builtin_resources`, junction resource, Test Session.
- Sửa Testing/Sandbox: kiểm tra `test_sessions`, `sandbox_leases`, `TestSessionService`, `SandboxLeasePool`.
- Sửa Activity: nhớ bảng này cố ý không có FK để giữ lịch sử.
- Sửa System Config: giữ singleton `id = 'default'` và tương thích default config trong code.
