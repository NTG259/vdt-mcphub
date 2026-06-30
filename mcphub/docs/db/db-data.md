# Default Seed Data

Dữ liệu mặc định khi khởi tạo MCPHub lần đầu.

> **Phân biệt chế độ lưu trữ**
> - **JSON file mode** (`USE_DB` không set): user đọc từ mảng `users` trong `mcp_settings.json`.
> - **DB mode** (`USE_DB=true`): `mcp_settings.json` không được dùng cho user. Toàn bộ user quản lý qua seed SQL hoặc API. Mảng `users` trong file JSON bị bỏ qua.

## Tài khoản mặc định (DB mode)

### Admin

Được tạo tự động khi không có user nào trong DB (logic trong `src/models/User.ts → initializeDefaultUser`). Không cần khai báo trong `mcp_settings.json`.

| Trường | Giá trị |
|---|---|
| `username` | `admin` |
| `password` | Lấy từ env `ADMIN_PASSWORD`; nếu không có thì **tự sinh ngẫu nhiên** (24 ký tự base64url, ~144 bit entropy) và in ra console lần đầu khởi động |
| `isAdmin` | `true` |
| `email` | _(trống)_ |

> Sau khi đăng nhập lần đầu, **bắt buộc đổi mật khẩu** nếu dùng mật khẩu tự sinh.

### User thường

Không có user thường nào được seed tự động. Admin tạo qua dashboard hoặc API sau khi hệ thống chạy:

```
POST /api/users
Authorization: Bearer <admin-token>

{
  "username": "alice",
  "password": "changeme123",
  "isAdmin": false,
  "email": "alice@example.com"
}
```

Ví dụ bản ghi sau khi tạo:

| Trường | Giá trị |
|---|---|
| `id` | `<uuid tự sinh>` |
| `username` | `alice` |
| `password` | bcrypt hash của `changeme123` |
| `isAdmin` | `false` |
| `email` | `alice@example.com` |

## Cấu hình hệ thống mặc định

`system_config` được tạo tự động với `id = 'default'` khi cần. Các trường đều `null` nếu chưa cấu hình, tức là dùng giá trị hardcode trong code:

| Trường | Giá trị mặc định (nếu null) |
|---|---|
| `routing.enableGlobalRoute` | `true` — `/sse` không cần group |
| `routing.enableGroupNameRoute` | `true` — route theo tên group |
| `routing.enableBearerAuth` | `false` — MCP endpoint không cần bearer token |
| `routing.skipAuth` | `false` — dashboard yêu cầu đăng nhập |
| `nameSeparator` | `-` — ví dụ: `playwright-screenshot` |
| `enableSessionRebuild` | `false` |

Để bật OAuth authorization server, upsert `system_config` với:

```json
{
  "id": "default",
  "oauthServer": {
    "enabled": true,
    "accessTokenLifetime": 3600,
    "refreshTokenLifetime": 1209600,
    "authorizationCodeLifetime": 300,
    "requireClientSecret": false,
    "allowedScopes": ["read", "write"],
    "requireState": false,
    "dynamicRegistration": {
      "enabled": true,
      "allowedGrantTypes": ["authorization_code", "refresh_token"],
      "requiresAuthentication": false
    }
  }
}
```

## MCP Servers mặc định

Ba server mẫu lấy từ `mcp_settings.json`. Insert sau bước `users` vì cột `owner` có FK → `users.id`.

```sql
-- playwright (headless browser automation)
INSERT INTO servers (id, name, type, command, args, enabled, visibility)
VALUES (
  gen_random_uuid(),
  'playwright',
  'stdio',
  'npx',
  '["@playwright/mcp@latest","--headless"]',
  true,
  'public'
)
ON CONFLICT (name) DO NOTHING;

-- fetch (HTTP fetch via uvx)
INSERT INTO servers (id, name, type, command, args, enabled, visibility)
VALUES (
  gen_random_uuid(),
  'fetch',
  'stdio',
  'uvx',
  '["mcp-server-fetch"]',
  true,
  'public'
)
ON CONFLICT (name) DO NOTHING;

-- slack (cần cập nhật env vars sau khi seed)
INSERT INTO servers (id, name, type, command, args, env, enabled, visibility)
VALUES (
  gen_random_uuid(),
  'slack',
  'stdio',
  'npx',
  '["-y","@modelcontextprotocol/server-slack"]',
  '{"SLACK_BOT_TOKEN":"your-bot-token","SLACK_TEAM_ID":"your-team-id"}',
  false,
  'private'
)
ON CONFLICT (name) DO NOTHING;
```

> **Lưu ý**: `args` và `env` lưu dưới dạng JSON text (cột `simple-json` của TypeORM). Giá trị truyền vào phải là chuỗi JSON hợp lệ.

## Sandbox Leases mặc định

```sql
INSERT INTO sandbox_leases (id, provider, "containerName", status, "updatedAt", "lastResetAt")
VALUES (
  'lease-01',
  'lxd',
  'mcphub-sandbox-01',
  'available',
  NOW(),
  NOW()
)
ON CONFLICT (id) DO NOTHING;
```

## SQL seed (PostgreSQL)

Dùng khi muốn seed thủ công thay vì để app tự init:

```sql
-- Admin với mật khẩu "admin" (chỉ dùng cho dev/test)
INSERT INTO users (id, username, password, "isAdmin", email)
VALUES (
  gen_random_uuid(),
  'admin',
  '$2b$10$Tk.OlVC6Ktyqd5rgZ2d4FeCJ8cYoAQBSVyaUZlSReSnnTGGoGfX1C', -- "admin"
  true,
  null
)
ON CONFLICT (username) DO NOTHING;

-- User thường "alice" với mật khẩu "changeme123"
INSERT INTO users (id, username, password, "isAdmin", email)
VALUES (
  gen_random_uuid(),
  'alice',
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LgIaK94Sqwq', -- "changeme123"
  false,
  'alice@example.com'
)
ON CONFLICT (username) DO NOTHING;

-- System config mặc định (bật OAuth)
INSERT INTO system_config (id, "oauthServer")
VALUES (
  'default',
  '{"enabled":true,"accessTokenLifetime":3600,"refreshTokenLifetime":1209600,"authorizationCodeLifetime":300,"requireClientSecret":false,"allowedScopes":["read","write"],"requireState":false,"dynamicRegistration":{"enabled":true,"allowedGrantTypes":["authorization_code","refresh_token"],"requiresAuthentication":false}}'
)
ON CONFLICT (id) DO NOTHING;
```

> **Lưu ý bảo mật**: Hash trên là ví dụ minh hoạ. Trong môi trường thực, luôn đặt `ADMIN_PASSWORD` qua biến môi trường và không commit hash vào codebase.

## Thứ tự insert khi seed thủ công

Do có FK constraint, cần insert theo thứ tự:

1. `users`
2. `system_config`
3. `servers`
4. `groups`
5. `group_servers` — cần `groups.id` và `servers.name` đều tồn tại trước (FK cả hai chiều)
6. `bearer_keys`
7. `user_configs`
8. `builtin_prompts`
9. `builtin_resources`
10. `builtin_prompt_resources` — cần `builtin_prompts.id` và `builtin_resources.id`
11. `sandbox_leases` (chưa có `test_session_id`)
12. `test_sessions`
13. Cập nhật `sandbox_leases.test_session_id` nếu cần liên kết ngược

`activities` không có FK, có thể insert bất kỳ lúc nào.
