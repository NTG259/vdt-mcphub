# Phân tích chức năng Settings - MCPHub

## Tổng quan

File cấu hình chính: `mcp_settings.json`
Kiểu dữ liệu: `McpSettings` (`src/types/index.ts:348`)
Lưu trữ: file-based (`mcp_settings.json`) hoặc database (PostgreSQL khi `DB_URL` được set)

API endpoint:
- `GET /api/settings` — Lấy toàn bộ settings (yêu cầu auth)
- `PUT /api/system-config` — Cập nhật system config (yêu cầu auth)
- `GET /config` — Runtime config cho frontend (không cần auth)
- `GET /public-config` — Config công khai: skipAuth (không cần auth)

---

## 1. McpServers — Quản lý MCP Server

**Cấu trúc:** `mcpServers: Record<string, ServerConfig>`

Mỗi server có các thuộc tính:

| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `type` | `stdio \| sse \| streamable-http \| openapi` | Loại kết nối server |
| `command` | `string` | Lệnh chạy (cho stdio) |
| `args` | `string[]` | Tham số lệnh |
| `url` | `string` | URL server (cho sse/streamable-http) |
| `env` | `Record<string, string>` | Biến môi trường |
| `headers` | `Record<string, string>` | HTTP headers |
| `passthroughHeaders` | `string[]` | Headers truyền qua từ MCP request tới upstream |
| `enabled` | `boolean` | Bật/tắt server |
| `description` | `string` | Ghi chú mô tả |
| `owner` | `string` | Người sở hữu server |
| `visibility` | `private \| group \| public` | Phạm vi hiển thị cho user không phải admin |
| `enableKeepAlive` | `boolean` | Bật keep-alive |
| `keepAliveInterval` | `number` | Khoảng thời gian ping keep-alive (ms) |
| `tools` | `Record<string, {enabled, description}>` | Cấu hình bật/tắt và mô tả từng tool |
| `prompts` | `Record<string, {enabled, description}>` | Cấu hình bật/tắt và mô tả từng prompt |
| `resources` | `Record<string, {enabled, description}>` | Cấu hình bật/tắt và mô tả từng resource |
| `options` | `{timeout, resetTimeoutOnProgress, maxTotalTimeout}` | Cấu hình timeout cho MCP request |
| `proxy` | `ProxychainsConfig` | Proxy cho STDIO server (Linux/macOS only) |
| `oauth` | object | OAuth authentication cho upstream MCP server |
| `openapi` | object | Cấu hình OpenAPI (url, schema, security) |

**API Routes:**
- `GET /api/servers` — Danh sách tất cả server
- `GET /api/servers/:name` — Chi tiết 1 server
- `POST /api/servers` — Tạo server mới
- `POST /api/servers/batch` — Tạo nhiều server
- `PUT /api/servers/:name` — Cập nhật server
- `DELETE /api/servers/:name` — Xóa server
- `POST /api/servers/:name/toggle` — Bật/tắt server
- `POST /api/servers/:name/reload` — Reload server
- `POST /api/servers/:name/reinstall` — Cài lại server
- `POST /api/servers/:serverName/tools/:toolName/toggle` — Bật/tắt tool
- `PUT /api/servers/:serverName/tools/:toolName/description` — Sửa mô tả tool
- `DELETE /api/servers/:serverName/tools/:toolName/description` — Reset mô tả tool
- Tương tự cho prompts và resources

---

## 2. Users — Quản lý người dùng

**Cấu trúc:** `users: IUser[]`

| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `username` | `string` | Tên đăng nhập |
| `password` | `string` | Mật khẩu (bcrypt hash) |
| `isAdmin` | `boolean` | Quyền admin |
| `email` | `string \| null` | Email (tùy chọn) |
| `ssoUserId` | `string \| null` | ID SSO từ Better Auth |

**Khởi tạo mặc định:** Khi database trống, tự tạo user `admin` với password từ `ADMIN_PASSWORD` trong `.env` (hoặc random nếu không set).

**API Routes:**
- `GET /api/users` — Danh sách user (admin only)
- `GET /api/users/:username` — Chi tiết user
- `POST /api/users` — Tạo user
- `PUT /api/users/:username` — Cập nhật user
- `DELETE /api/users/:username` — Xóa user
- `GET /api/users-stats` — Thống kê user

**Auth Routes:**
- `POST /api/auth/login` — Đăng nhập (trả JWT token, hết hạn 24h)
- `POST /api/auth/register` — Đăng ký
- `GET /api/auth/user` — Lấy thông tin user hiện tại
- `POST /api/auth/change-password` — Đổi mật khẩu

---

## 3. Groups — Nhóm server

**Cấu trúc:** `groups: IGroup[]`

| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `id` | `string` | UUID duy nhất |
| `name` | `string` | Tên nhóm |
| `description` | `string` | Mô tả nhóm |
| `servers` | `string[] \| IGroupServerConfig[]` | Danh sách server trong nhóm |
| `owner` | `string` | Người sở hữu nhóm |

**IGroupServerConfig** cho phép chọn tool/prompt/resource cụ thể trong group:
- `name` — Tên server
- `tools` — `string[] | 'all'` — Chọn tool cụ thể hoặc tất cả
- `prompts` — `string[] | 'all'`
- `resources` — `string[] | 'all'`

**API Routes:**
- `GET /api/groups` — Danh sách nhóm
- `GET /api/groups/:id` — Chi tiết nhóm
- `POST /api/groups` — Tạo nhóm
- `POST /api/groups/batch` — Tạo nhiều nhóm
- `PUT /api/groups/:id` — Cập nhật nhóm
- `DELETE /api/groups/:id` — Xóa nhóm
- `POST /api/groups/:id/servers` — Thêm server vào nhóm
- `DELETE /api/groups/:id/servers/:serverName` — Xóa server khỏi nhóm
- `GET /api/groups/:id/servers` — Danh sách server trong nhóm
- `PUT /api/groups/:id/servers/batch` — Cập nhật batch server trong nhóm
- `GET /api/groups/:id/server-configs` — Cấu hình server trong nhóm
- `PUT /api/groups/:id/server-configs/:serverName/tools` — Cập nhật tool selection trong nhóm

---

## 4. SystemConfig — Cấu hình hệ thống

**Cấu trúc:** `systemConfig: SystemConfig`

### 4.1 Routing
| Thuộc tính | Kiểu | Mặc định | Mô tả |
|---|---|---|---|
| `enableGlobalRoute` | `boolean` | `true` | Bật endpoint `/sse` toàn cục |
| `enableGroupNameRoute` | `boolean` | `true` | Cho phép routing theo tên group |
| `enableBearerAuth` | `boolean` | `true` | Yêu cầu bearer token cho MCP endpoints |
| `bearerAuthKey` | `string` | `""` | Legacy bearer key (dùng cho migration 1 lần) |
| `bearerAuthHeaderName` | `string` | `"Authorization"` | Tên header chứa bearer token |
| `jsonBodyLimit` | `string` | `"1mb"` | Giới hạn kích thước JSON body |
| `skipAuth` | `boolean` | `false` | Bỏ qua đăng nhập dashboard |

### 4.2 Install
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `pythonIndexUrl` | `string` | URL Python package repository (UV_DEFAULT_INDEX) |
| `npmRegistry` | `string` | URL NPM registry |
| `baseUrl` | `string` | Base URL cho group card copy |

### 4.3 Tool Result Compression
| Thuộc tính | Kiểu | Mặc định | Mô tả |
|---|---|---|---|
| `enabled` | `boolean` | `false` | Bật nén kết quả tool |
| `minTokens` | `number` | `2000` | Ngưỡng token tối thiểu để kích hoạt nén |
| `maxOutputTokens` | `number` | `1200` | Số token output tối đa sau khi nén |
| `strategy` | `auto \| json \| log \| search \| diff \| text` | `"auto"` | Chiến lược nén |

### 4.4 MCP Router (đã bị comment out)
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `apiKey` | `string` | API key cho MCPRouter |
| `referer` | `string` | Referer header |
| `title` | `string` | Title header |
| `baseUrl` | `string` | Base URL MCPRouter API |

### 4.5 OAuth Server — MCPHub làm Authorization Server
| Thuộc tính | Kiểu | Mặc định | Mô tả |
|---|---|---|---|
| `enabled` | `boolean` | `true` | Bật/tắt OAuth server |
| `accessTokenLifetime` | `number` | `3600` (1h) | Thời gian sống access token (giây) |
| `refreshTokenLifetime` | `number` | `1209600` (14 ngày) | Thời gian sống refresh token |
| `authorizationCodeLifetime` | `number` | `300` (5 phút) | Thời gian sống authorization code |
| `requireClientSecret` | `boolean` | `false` | Yêu cầu client secret (false cho PKCE) |
| `allowedScopes` | `string[]` | `["read", "write"]` | Scope được phép |
| `requireState` | `boolean` | `false` | Yêu cầu state parameter |
| `dynamicRegistration.enabled` | `boolean` | `true` | Bật đăng ký client động (RFC 7591) |
| `dynamicRegistration.allowedGrantTypes` | `string[]` | `["authorization_code", "refresh_token"]` | Grant types cho đăng ký động |
| `dynamicRegistration.requiresAuthentication` | `boolean` | `false` | Yêu cầu auth khi đăng ký |

### 4.6 Better Auth — Đăng nhập mạng xã hội
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `enabled` | `boolean` | Bật/tắt Better Auth |
| `basePath` | `string` | Đường dẫn mount Better Auth handler |
| `trustedOrigins` | `string[]` | Origins tin cậy cho SSO login |
| `disableAutoCreate` | `boolean` | Tắt tự tạo user khi SSO login |
| `providers.google.enabled` | `boolean` | Bật đăng nhập Google |
| `providers.github.enabled` | `boolean` | Bật đăng nhập GitHub |
| `providers.oidc` | object | Cấu hình OIDC provider tùy chỉnh |

### 4.7 Các cấu hình khác
| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `nameSeparator` | `string` | Ký tự phân cách tên server-tool (mặc định `-`) |
| `enableSessionRebuild` | `boolean` | Bật rebuild session server |
| `discovery.enabled` | `boolean` | Bật API discovery công khai (mặc định tắt) |

---

## 5. Bearer Keys — Quản lý API Key

**Cấu trúc:** `bearerKeys: BearerKey[]`

| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `id` | `string` | UUID duy nhất |
| `name` | `string` | Tên key |
| `token` | `string` | Giá trị bearer token |
| `enabled` | `boolean` | Bật/tắt key |
| `kind` | `system \| user` | Loại key |
| `owner` | `string` | Người sở hữu (cho user-level key) |
| `accessType` | `all \| groups \| servers \| custom` | Phạm vi truy cập |
| `allowedGroups` | `string[]` | Nhóm được phép (khi accessType = groups/custom) |
| `allowedServers` | `string[]` | Server được phép (khi accessType = servers/custom) |

**API Routes:**
- `GET /api/auth/keys` — Danh sách key
- `POST /api/auth/keys` — Tạo key
- `PUT /api/auth/keys/:id` — Cập nhật key
- `DELETE /api/auth/keys/:id` — Xóa key

---

## 6. Built-in Prompts — Prompt tùy chỉnh

**Cấu trúc:** `prompts: BuiltinPrompt[]`

| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `id` | `string` | UUID |
| `name` | `string` | Tên prompt (dùng trong MCP protocol) |
| `title` | `string` | Tiêu đề hiển thị |
| `description` | `string` | Mô tả |
| `template` | `string` | Nội dung template với `{{parameter}}` placeholders |
| `arguments` | `PromptArgument[]` | Định nghĩa tham số |
| `enabled` | `boolean` | Bật/tắt |

**API Routes:**
- `GET /api/prompts` — Danh sách prompt
- `GET /api/prompts/:id` — Chi tiết prompt
- `POST /api/prompts` — Tạo prompt
- `PUT /api/prompts/:id` — Cập nhật
- `DELETE /api/prompts/:id` — Xóa

---

## 7. Built-in Resources — Resource tĩnh

**Cấu trúc:** `resources: BuiltinResource[]`

| Thuộc tính | Kiểu | Mô tả |
|---|---|---|
| `id` | `string` | UUID |
| `uri` | `string` | URI resource (vd: `resource://docs/guide`) |
| `name` | `string` | Tên hiển thị |
| `description` | `string` | Mô tả |
| `mimeType` | `string` | Loại MIME (mặc định `text/plain`) |
| `content` | `string` | Nội dung tĩnh |
| `enabled` | `boolean` | Bật/tắt |

**API Routes:**
- `GET /api/resources` — Danh sách resource
- `GET /api/resources/:id` — Chi tiết
- `POST /api/resources` — Tạo
- `PUT /api/resources/:id` — Cập nhật
- `DELETE /api/resources/:id` — Xóa
- `POST /api/resources/read` — Đọc nội dung resource

---

## 8. Các chức năng khác

### 8.1 Activity Tracking (chỉ database mode)
Theo dõi lịch sử gọi tool: server, tool, thời gian, trạng thái, input/output, user, IP.
- `GET /api/activities` — Danh sách hoạt động
- `GET /api/activities/stats` — Thống kê
- `DELETE /api/activities/cleanup` — Xóa hoạt động cũ

### 8.2 Context Footprint (Token Cost)
Tính toán chi phí token cho server và group.
- `GET /api/cost/servers` — Chi phí theo server
- `GET /api/cost/groups` — Chi phí theo group

### 8.3 Configuration Templates
Xuất/nhập cấu hình để chia sẻ giữa các team.
- `POST /api/templates/export` — Xuất template
- `GET /api/templates/export/groups/:id` — Xuất template theo group
- `POST /api/templates/import` — Nhập template

### 8.4 Log Management
- `GET /api/logs` — Xem log
- `DELETE /api/logs` — Xóa log
- `GET /api/logs/stream` — Stream log realtime (SSE)

### 8.5 OpenAPI Generation
Tự động tạo OpenAPI spec từ MCP tools.
- `GET /api/openapi.json` — OpenAPI spec toàn bộ
- `GET /api/:name/openapi.json` — OpenAPI spec theo group
- `GET /api/openapi/servers` — Danh sách server có OpenAPI
- `GET/POST /api/tools/:serverName/:toolName` — Gọi tool qua REST API

### 8.6 MCPB Upload
Upload file `.mcpb` để cài đặt server.
- `POST /api/mcpb/upload`

### 8.7 MCP Settings Export
- `GET /api/mcp-settings/export` — Xuất settings dạng JSON (admin only)

---

## 9. Luồng khởi tạo

```
boot() (src/index.ts)
  ├── setupGlobalProxyFetch()
  ├── initializeDatabaseMode() (nếu DB_URL set)
  │     ├── initializeDatabase() — kết nối PostgreSQL, synchronize bảng
  │     ├── setDaoFactory(DatabaseDaoFactory) — chuyển sang DB DAO
  │     └── migrateToDatabase() (nếu DB trống)
  │           ├── Migrate users (ưu tiên ADMIN_PASSWORD từ .env cho admin)
  │           ├── Migrate servers
  │           ├── Migrate groups
  │           ├── Migrate systemConfig
  │           ├── Migrate bearerKeys
  │           ├── Migrate prompts
  │           └── Migrate resources
  ├── hydrateSystemConfigCache()
  ├── startHostedEventSubscriber()
  ├── appServer.initialize() — setup Express, middlewares, routes
  └── appServer.start() — listen port 3000
```

---

## 10. Các chức năng đã vô hiệu hóa (commented out)

- **Market** (`/api/market/*`) — Marketplace MCP server
- **Cloud Market** (`/api/cloud/*`) — Cloud MCP server qua MCPRouter API
- **Registry** (`/api/registry/*`) — Proxy tới MCP registry chính thức
- **Changelog** (`/api/changelog/*`) — Thông tin cập nhật phiên bản
- **Discovery** (`/discovery/*`, `/.well-known/mcp-marketplace`) — API discovery công khai

---

## 11. Giao diện Settings (Frontend)

**File:** `frontend/src/pages/SettingsPage.tsx`
**Hook dữ liệu:** `frontend/src/hooks/useSettingsData.ts`
**Context:** `frontend/src/contexts/SettingsContext.tsx`

Trang Settings gồm 8 section có thể mở rộng/thu gọn (accordion), sắp xếp từ trên xuống:

### 11.1 Bearer Authentication Keys (Key icon)

**Permission:** Không yêu cầu permission đặc biệt (hiển thị cho tất cả user đã đăng nhập)
**Component:** `BearerKeyRow` (inline component)

Chức năng:
- Hiển thị danh sách bearer key dạng bảng (tên, token đã mask, trạng thái, phạm vi)
- **Tạo key mới:** Form với các trường:
  - `name` — Tên key
  - `enabled` — Bật/tắt (Switch)
  - `kind` — `system` hoặc `user` (chỉ admin mới thấy tùy chọn `user`)
  - `owner` — Chọn user sở hữu (khi kind = user)
  - `accessType` — `all | groups | servers | custom`
  - `allowedGroups` — MultiSelect chọn group (khi accessType = groups/custom)
  - `allowedServers` — MultiSelect chọn server (khi accessType = servers/custom)
- **Sửa key:** Inline edit trên mỗi row
- **Xóa key:** Nút xóa với xác nhận
- **Scope filter:** Dropdown lọc key theo phạm vi (all, system, theo user cụ thể)
- **Copy token:** Hiển thị token 1 lần sau khi tạo, có nút copy
- **Validation:** Kiểm tra phải chọn ít nhất 1 group/server khi accessType không phải `all`

### 11.2 Tool Result Compression (FileText icon)

**Permission:** `PERMISSIONS.SETTINGS_SMART_ROUTING`

Chức năng:
- **Enable/Disable:** Switch bật/tắt nén kết quả tool, kèm badge trạng thái (active/inactive)
- **Strategy:** Dropdown chọn chiến lược nén — `Auto | JSON | Log | Search | Diff | Text`
- **Minimum tokens:** Input số — ngưỡng token tối thiểu để kích hoạt nén (mặc định 2000)
- **Output token budget:** Input số — giới hạn token đầu ra sau nén (mặc định 1200)
- **Nút Save:** Lưu cả 3 trường cùng lúc (batch update), validate số dương

### 11.3 ~~MCPRouter Configuration~~ (đã vô hiệu hóa)

~~Cấu hình API key và base URL cho MCPRouter cloud market.~~
*Đã comment out — không hiển thị trên giao diện.*

### 11.4 System Settings (SlidersHorizontal icon)

**Permission:** `PERMISSIONS.SETTINGS_SYSTEM_CONFIG`

Chức năng:
- **Name Separator:** Input text (max 5 ký tự) — ký tự phân cách giữa tên server và tool (mặc định `-`). Ví dụ: `server-toolName` hoặc `server_toolName`
- **Enable Session Rebuild:** Switch — cho phép rebuild session khi server kết nối lại

### 11.5 Route Configuration (ShieldCheck icon)

**Permission:** `PERMISSIONS.SETTINGS_ROUTE_CONFIG`

Chức năng:
- **Enable Global Route:** Switch — bật/tắt endpoint `/sse` toàn cục (không qua group)
- **Enable Group Name Route:** Switch — cho phép routing MCP theo tên group
- **Skip Auth:** Switch — bỏ qua đăng nhập dashboard (chế độ guest)
- **JSON Body Limit:** Input text + nút Save — giới hạn kích thước JSON request (mặc định `1mb`)

### 11.6 Installation Configuration (Package icon)

**Permission:** `PERMISSIONS.SETTINGS_INSTALL_CONFIG`

Chức năng:
- **Base URL:** Input text + Save — URL cơ sở cho group card copy (mặc định `http://localhost:3000`)
- **Python Index URL:** Input text + Save — URL repository Python (UV_DEFAULT_INDEX) cho cài MCP server Python
- **NPM Registry:** Input text + Save — URL NPM registry cho cài MCP server Node.js
- **Clear Cache:** Nút xóa cache runner cài đặt, có dialog xác nhận

### 11.7 Change Password (KeyRound icon)

**Permission:** Không yêu cầu (tất cả user)
**Component:** `ChangePasswordForm`

Chức năng:
- Form đổi mật khẩu với 3 trường: mật khẩu hiện tại, mật khẩu mới, xác nhận
- Validate: mật khẩu mới tối thiểu 6 ký tự
- Sau khi đổi thành công, tự redirect về trang chủ sau 2 giây

### 11.8 Export MCP Settings (FileDown icon)

**Permission:** `PERMISSIONS.SETTINGS_EXPORT_CONFIG`

Chức năng:
- **Load Settings:** Nút tải cấu hình MCP settings từ server (GET `/api/mcp-settings/export`)
- **Copy:** Nút copy JSON settings vào clipboard
- **Download:** Nút tải xuống file `mcp_settings.json`
- Hiển thị JSON preview trong textarea readonly

---

## 12. Phân tích chi tiết vai trò & độ quan trọng từng section

### 12.1 Bearer Authentication Keys — **Quan trọng cao**

**Vai trò:** Quản lý API key để MCP client (Claude Desktop, Cursor, v.v.) xác thực khi kết nối tới MCPHub qua SSE/Streamable HTTP. Không có key → client không kết nối được (nếu bearer auth bật).

**Luồng hoạt động:**
```
MCP Client gửi request → Header "Authorization: Bearer <token>"
  → middlewares/auth.ts kiểm tra enableBearerAuth
  → utils/bearerAuth.ts trích xuất token từ header
  → So sánh với bảng bearer_keys trong DB
  → Nếu key hợp lệ → kiểm tra accessType (all/groups/servers/custom)
  → Cho phép/từ chối truy cập server/group tương ứng
```

**Ảnh hưởng khi thay đổi:**
- Tạo/xóa key → ảnh hưởng trực tiếp đến client đang dùng key đó
- Thay đổi `accessType` → giới hạn/mở rộng server mà client truy cập được
- Key bị disable → client mất kết nối ngay lập tức

**Ai dùng:** Admin tạo system key, user thường tạo user key (giới hạn quyền hơn).

**Độ quan trọng:** **Cao** — Đây là cơ chế xác thực chính cho MCP protocol. Nếu cấu hình sai, MCP client không thể gọi tool.

---

### 12.2 Tool Result Compression — **Quan trọng trung bình**

**Vai trò:** Nén kết quả trả về từ tool call khi output quá lớn, giúp tiết kiệm token cho LLM (Claude, GPT). Ví dụ: tool trả về 10,000 dòng log → nén còn 1,200 token.

**Luồng hoạt động:**
```
Tool call trả kết quả → toolResultCompressionService.ts
  → Đếm token bằng tokenizer (gpt-tokenizer)
  → Nếu token >= minTokens (2000) → kích hoạt nén
  → Chọn strategy (auto/json/log/search/diff/text)
  → Nén xuống còn maxOutputTokens (1200) token
  → Trả kết quả đã nén cho MCP client
```

**Ảnh hưởng khi thay đổi:**
- Bật → kết quả tool call nhỏ hơn, LLM xử lý nhanh hơn, tiết kiệm chi phí token
- Tắt → kết quả nguyên bản, LLM nhận đầy đủ nhưng tốn token
- `minTokens` quá thấp → nén cả kết quả nhỏ, mất thông tin
- `maxOutputTokens` quá thấp → nén quá mạnh, mất chi tiết quan trọng

**Ai dùng:** Admin cấu hình. Ảnh hưởng tới tất cả MCP client kết nối vào hub.

**Độ quan trọng:** **Trung bình** — Tối ưu hiệu suất, không ảnh hưởng tính đúng đắn. Mặc định tắt, hệ thống vẫn hoạt động bình thường.

---

### 12.3 ~~MCPRouter Configuration~~ — **Đã vô hiệu hóa**

**Vai trò gốc:** Cấu hình API key để kết nối MCPRouter cloud market — cho phép gọi tool trên cloud server mà không cần cài local.

**Trạng thái:** Comment out cả backend routes lẫn frontend UI. Không ảnh hưởng hệ thống.

---

### 12.4 System Settings — **Quan trọng trung bình**

**Vai trò:** Cấu hình hành vi hệ thống cốt lõi.

#### Name Separator
**Tác động:** Thay đổi cách đặt tên tool khi expose qua MCP protocol.
```
Separator = "-" → server-toolName (mặc định)
Separator = "_" → server_toolName
Separator = "/" → server/toolName
```
**Ảnh hưởng:** Thay đổi separator → tất cả MCP client phải cập nhật tên tool. Dùng ở 15 file: mcpService, contextCostService, openApiGeneratorService, toolController, v.v.

**Độ quan trọng:** **Trung bình** — Thường set 1 lần lúc đầu, ít thay đổi. Thay đổi giữa chừng sẽ break tất cả client đang dùng tên tool cũ.

#### Enable Session Rebuild
**Tác động:** Khi MCPHub restart, MCP client gửi request với sessionId cũ. Nếu bật → tự động tạo lại session, client không bị disconnect. Nếu tắt → client phải reconnect thủ công.

**Luồng:** `sseService.ts:834` — Kiểm tra `enableSessionRebuild`, nếu true → gọi `handleSseConnection()` tạo session mới với cùng sessionId.

**Độ quan trọng:** **Trung bình** — Quan trọng cho production (tránh downtime khi restart), không cần cho development.

---

### 12.5 Route Configuration — **Quan trọng cao**

**Vai trò:** Kiểm soát cách MCP client kết nối và xác thực. Đây là "cổng vào" của hệ thống.

#### Enable Global Route
**Tác động:** Bật/tắt endpoint `/sse` và `/mcp` không cần chỉ định group.
- Bật → Client kết nối `http://host:3000/sse` truy cập tất cả server
- Tắt → Client bắt buộc dùng `http://host:3000/sse/groupName`

**Code:** `sseService.ts:581` — Nếu `!group && !enableGlobalRoute` → trả 403.

#### Enable Group Name Route
**Tác động:** Cho phép routing MCP theo tên group (thay vì UUID).
- Bật → `http://host:3000/sse/my-group` hoạt động
- Tắt → Chỉ chấp nhận UUID group

**Code:** `sseService.ts`, `groupService.ts` — Tra cứu group theo name nếu bật.

#### Skip Auth
**Tác động:** Bỏ qua hoàn toàn xác thực dashboard.
- Bật → Mọi người truy cập dashboard không cần đăng nhập, quyền admin guest
- Tắt → Yêu cầu login bình thường

**Code:** `configController.ts:63` → trả `skipAuth: true` qua `/public-config` → frontend `AuthContext.tsx:40` set user là guest admin.

**Cảnh báo:** Bật skipAuth trong production = **lỗ hổng bảo mật nghiêm trọng**.

#### JSON Body Limit
**Tác động:** Giới hạn kích thước request body. Mặc định `1mb`, tăng nếu cần upload schema OpenAPI lớn.

**Độ quan trọng:** **Cao** — Cấu hình sai có thể khiến MCP client không kết nối được hoặc tạo lỗ hổng bảo mật (skipAuth).

---

### 12.6 Installation Configuration — **Quan trọng thấp-trung bình**

**Vai trò:** Cấu hình nguồn cài đặt cho MCP server và URL hiển thị.

#### Base URL
**Tác động:** URL hiển thị trên group card khi copy cấu hình cho client. Không ảnh hưởng logic.
- Mặc định: `http://localhost:3000`
- Production: nên đổi thành domain thật

#### Python Index URL
**Tác động:** Set biến `UV_DEFAULT_INDEX` khi khởi động MCP server dùng `uvx/uv/python`.
- Hữu ích khi ở mạng nội bộ hoặc cần dùng mirror PyPI
- **Code:** `mcpService.ts:984-987` — inject vào `env` khi tạo child process

#### NPM Registry
**Tác động:** Set biến `npm_config_registry` khi khởi động MCP server dùng `npm/npx/pnpm/yarn/node`.
- **Code:** `mcpService.ts:991-998` — inject vào `env` khi tạo child process

#### Clear Cache
**Tác động:** Xóa cache của runner cài đặt (npm cache, uv cache). Dùng khi cài đặt server bị lỗi do cache cũ.

**Độ quan trọng:** **Thấp-Trung bình** — Chỉ cần cấu hình khi deploy trong môi trường đặc biệt (mạng nội bộ, private registry). Mặc định hoạt động tốt.

---

### 12.7 Change Password — **Quan trọng cao**

**Vai trò:** Đổi mật khẩu tài khoản đang đăng nhập.

**Luồng:**
```
Nhập current password + new password
  → POST /api/auth/change-password
  → Verify current password (bcrypt.compare)
  → Validate new password >= 6 ký tự
  → Hash new password (bcrypt.hash)
  → Update DB
  → Redirect về trang chủ sau 2 giây
```

**Độ quan trọng:** **Cao** — Chức năng bảo mật cơ bản. Đặc biệt quan trọng vì password mặc định admin là `123456`.

---

### 12.8 Export MCP Settings — **Quan trọng thấp**

**Vai trò:** Xuất toàn bộ cấu hình MCPHub ra JSON để backup hoặc share.

**Luồng:**
```
Click "Load" → GET /api/mcp-settings/export (admin only)
  → Lấy tất cả: servers, users (ẩn password), groups, systemConfig, bearerKeys (mask token)
  → Hiển thị JSON trong textarea
  → Copy hoặc Download file mcp_settings.json
```

**Lưu ý:** Password user bị ẩn, token bearer key bị mask → file export **không chứa secrets**.

**Độ quan trọng:** **Thấp** — Tiện ích backup/share, không ảnh hưởng hoạt động hệ thống.

---

## 13. Tóm tắt mức độ quan trọng

| Section | Mức độ | Lý do |
|---|---|---|
| **Bearer Keys** | Cao | Cơ chế xác thực chính cho MCP client |
| **Route Configuration** | Cao | Cổng vào hệ thống, bật/tắt sai = mất kết nối hoặc lỗ hổng bảo mật |
| **Change Password** | Cao | Bảo mật cơ bản, đặc biệt với password mặc định |
| **Tool Result Compression** | Trung bình | Tối ưu token, không bắt buộc |
| **System Settings** | Trung bình | Name separator ảnh hưởng toàn bộ tool naming, session rebuild cho production |
| **Install Configuration** | Thấp-TB | Chỉ cần cho môi trường đặc biệt |
| **Export MCP Settings** | Thấp | Tiện ích backup |
| ~~MCPRouter Config~~ | — | Đã vô hiệu hóa |
