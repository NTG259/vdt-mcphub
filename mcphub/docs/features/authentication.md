---
title: 'Xác thực & Bảo mật'
description: 'Các phương thức client xác thực với MCPHub'
---

## Tổng quan

MCPHub hỗ trợ nhiều phương thức xác thực xếp chồng nhau. Cùng một middleware (`src/middlewares/auth.ts`) đánh giá chúng theo thứ tự sau trên mỗi request cần xác thực:

1. **Bearer key** — token tĩnh dài hạn, tạo từ dashboard hoặc `/api/auth/keys`.
2. **MCPHub OAuth access token** — do authorization server tích hợp của MCPHub cấp (tùy chọn).
3. **Better Auth session cookie** — do GitHub / Google login cấp (tùy chọn).
4. **JWT** — do `POST /api/auth/login` cấp, gửi qua header `x-auth-token` hoặc query `?token=`.
5. **`skipAuth` guest** — chỉ khi `systemConfig.routing.skipAuth` là `true`, API dashboard coi request chưa xác thực là admin `guest` tổng hợp.

Tất cả user record được lưu với shape `{ username, password, isAdmin }`. Không có role `manager` hay `viewer`; quyền là nhị phân (admin hoặc không). Social account đăng nhập qua Better Auth lưu trong bảng `mcphub_better_auth_*` riêng biệt nhưng được map về cùng shape `username`/`isAdmin` tại thời điểm request.

### Visibility per-server

Mỗi server có cột `visibility` (`private` / `public`, với `group` dành cho tương lai) kiểm soát non-admin user nào thấy server trong `tools/list` và dashboard. Admin luôn thấy mọi server bất kể setting này; trường chỉ ảnh hưởng đến filter của `dataService.filterData` cho non-admin request.

- `'private'` (mặc định): chỉ `owner` của server (và admin) mới thấy. Server seed từ `mcp_settings.json` được migrate với `'private'` để giữ nguyên hành vi admin-only.
- `'public'`: mọi authenticated user đều thấy và gọi được server. Dùng khi muốn chia sẻ server với tất cả user trên cùng instance MCPHub — kể cả social-login user tạo bởi Better Auth.
- `'group'`: dành riêng, chưa triển khai. Được lưu nếu set nhưng bộ filter xử lý như `'private'` cho đến khi tính năng user→group membership ra mắt.

Visibility có thể chỉnh từng server trên dashboard (Server form → Visibility).

## Đăng nhập (JWT)

Dashboard và bất kỳ script nào không dùng bearer key sẽ dùng JWT flow:

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{ "username": "admin", "password": "your-password" }'
```

Response trả về JWT. Gửi token này trong các request tiếp theo qua header `x-auth-token`:

```bash
curl http://localhost:3000/api/servers \
  -H "x-auth-token: <jwt>"
```

JWT được ký bằng `JWT_SECRET`. Nếu `JWT_SECRET` chưa được set, MCPHub tự sinh secret ngẫu nhiên mỗi lần khởi động — ổn cho development nhưng mỗi lần restart sẽ làm hết hạn token đang dùng. **Đặt `JWT_SECRET` tường minh trong production.**

Tài khoản admin đầu tiên được tạo lúc startup bởi `initializeDefaultUser()`. Nếu chưa có user nào, MCPHub tạo `admin` với `ADMIN_PASSWORD` nếu được set, ngược lại sinh password ngẫu nhiên và in ra server log.

## Bearer keys

Bearer key là token tĩnh dài hạn, quản lý tại `/api/auth/keys`. Token được backend sinh và trả về dạng plaintext **một lần duy nhất** trong response tạo mới. Các response list và update sau đó chứa giá trị đã mask.

| Trường | Mô tả |
|--------|--------|
| `name` | Nhãn dễ đọc cho con người. |
| `token` | Giá trị secret gửi trong header `Authorization: Bearer ...`. |
| `kind` | `system` cho key do operator quản lý có scope, hoặc `user` cho key kế thừa visibility của owner. |
| `owner` | Bắt buộc với user-level key. |
| `accessType` | `all` (dashboard + MCP), hoặc giá trị scoped được áp dụng trong `sseService.ts` chỉ cho MCP. |
| `enabled` | Key bị disable sẽ bị bỏ qua mà không cần xóa. |

Admin có thể tạo và quản lý tất cả key. User thường có thể tạo, đổi tên, bật/tắt và xóa user-level key của mình từ trang settings. User-level key chỉ là MCP transport credential: không bao giờ được chấp nhận bởi dashboard / management API. Khi dùng trên `/mcp`, `/mcp/$smart` hoặc endpoint group/server, MCPHub resolve owner record và áp dụng server visibility của user đó. Route `/:user/mcp/...` vẫn được hỗ trợ nhưng URL username phải khớp với key owner.

System-level key giữ nguyên behavior scoped-key gốc. Chỉ system-level key với `accessType === 'all'` mới được dashboard / management API middleware chấp nhận. Restricted system-level key được áp dụng ở MCP transport layer.

Tên header có thể tùy chỉnh qua `systemConfig.routing.bearerAuthHeaderName` (mặc định `Authorization`). Trường `systemConfig.routing.bearerAuthKey` cũ chỉ được giữ để migration một lần vào bearer key store.

Để tắt hoàn toàn bearer auth trên MCP endpoint, set `systemConfig.routing.enableBearerAuth` thành `false`.

## MCPHub OAuth authorization server

Khi `systemConfig.oauthServer.enabled` là `true`, MCPHub expose một OAuth 2.0 / OIDC-compatible server (`@node-oauth/oauth2-server`). Các endpoint:

| Method & Path | Mục đích |
|---------------|----------|
| `GET /oauth/authorize`, `POST /oauth/authorize` | Authorization endpoint (hỗ trợ PKCE). |
| `POST /oauth/token` | Token endpoint. |
| `GET /oauth/userinfo` | OIDC-style userinfo (cũng validate access token). |
| `GET /.well-known/oauth-authorization-server` | RFC 8414 metadata. |
| `GET /.well-known/oauth-protected-resource` | Protected resource metadata. |
| `POST /oauth/register`, `GET/PUT/DELETE /oauth/register/:clientId` | RFC 7591 dynamic client registration. |
| `GET/POST/PUT/DELETE /api/oauth/clients[...]` | Admin-only client CRUD. |

OAuth access token do server này cấp sẽ được `src/middlewares/auth.ts` chấp nhận.

## Better Auth (GitHub / Google / local OIDC)

Better Auth là tùy chọn và được khởi tạo một lần khi process khởi động. Điều đó có nghĩa là mọi thay đổi với biến môi trường `BETTER_AUTH_*` hoặc giá trị `systemConfig.auth.betterAuth` đều yêu cầu restart.

Các non-secret Better Auth setting có thể đặt trong biến môi trường hoặc trong `systemConfig.auth.betterAuth` (từ `mcp_settings.json` hoặc system config lưu trong DB). Thứ tự ưu tiên:

1. Biến môi trường `BETTER_AUTH_*`
2. `systemConfig.auth.betterAuth`
3. Giá trị mặc định tích hợp

Provider credentials chỉ được đặt qua biến môi trường. Các biến cần thiết (xem `.env.example`):

| Biến | Mô tả |
|------|--------|
| `BETTER_AUTH_ENABLED` | Master switch cho Better Auth. |
| `BETTER_AUTH_URL` | Base URL public của MCPHub (dùng để build redirect URI). |
| `BETTER_AUTH_BASE_PATH` | Override mount path cho Better Auth handler (tùy chọn). |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Trusted origins bổ sung (phân cách bằng dấu phẩy, khoảng trắng, hoặc JSON array). |
| `BETTER_AUTH_GOOGLE_ENABLED` | Bật/tắt Google login khi có credentials. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Cho Google login. |
| `BETTER_AUTH_GITHUB_ENABLED` | Bật/tắt GitHub login khi có credentials. |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | Cho GitHub login. |
| `BETTER_AUTH_OIDC_ENABLED` | Bật/tắt generic OIDC provider. |
| `BETTER_AUTH_OIDC_PROVIDER_ID` | OIDC provider identifier (mặc định `oidc`). |
| `BETTER_AUTH_OIDC_DISCOVERY_URL` | Discovery URL cho local issuer. |
| `BETTER_AUTH_OIDC_SCOPES` | Scopes yêu cầu cho OIDC login (tùy chọn). |
| `BETTER_AUTH_OIDC_PKCE` | PKCE toggle cho OIDC login (tùy chọn). |
| `BETTER_AUTH_OIDC_PROMPT` | Tham số `prompt` cho OIDC login (tùy chọn). |
| `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | Cho local OIDC provider. |

Với local issuer (Keycloak, Authentik, Dex...), bạn có thể cấu hình metadata qua biến môi trường hoặc giữ non-secret values trong `systemConfig.auth.betterAuth.providers.oidc` với các trường: `enabled`, `providerId`, `discoveryUrl`, tùy chọn `scopes`, `pkce`, `prompt`.

`discoveryUrl` nên trỏ đến endpoint `/.well-known/openid-configuration` của provider. `OIDC_DISCOVERY_URL` vẫn được hỗ trợ như legacy alias cho `BETTER_AUTH_OIDC_DISCOVERY_URL`. Trang login hiển thị nút **Continue with OIDC** khi provider này được bật.

Nếu dashboard chạy sau origin public khác nhau, set `BETTER_AUTH_TRUSTED_ORIGINS` (hoặc `systemConfig.auth.betterAuth.trustedOrigins`) để cho phép origin đó bắt đầu login flow. Nếu không có trusted origins tường minh, MCPHub tự động trust các origin từ `BETTER_AUTH_URL` và `systemConfig.install.baseUrl`.

> **Lưu ý:** Better Auth trong MCPHub hiện yêu cầu PostgreSQL (`DB_URL`). File-only mode không hỗ trợ Better Auth session, kể cả local OIDC login.

Khi bật, Better Auth mount tại `${BASE_PATH}${betterAuthConfig.basePath}` (mặc định `/api/auth/better`). Session cookie Better Auth hợp lệ được coi là xác thực cho dashboard API. MCPHub user được map là admin chỉ khi có local user cùng username và được đánh dấu admin.

OIDC login tuân theo quy tắc map giống GitHub/Google: MCPHub resolve local username từ Better Auth session (`email ?? name ?? id`). Nếu username đó chưa tồn tại, MCPHub tự tạo **non-admin** local user. OIDC login không bao giờ tự promote user lên admin.

## Chế độ read-only

Set `READONLY=true` để ngăn mọi mutating request thành công. Middleware cho phép:

- Tất cả `GET` request.
- Tất cả path bắt đầu bằng `${basePath}/tools/` (để OpenAPI tool execution vẫn hoạt động).

Các method khác nhận `403`.

## Chế độ skip-auth (chỉ dùng cho local development)

> **Cảnh báo:** `skipAuth` vô hiệu hóa hoàn toàn xác thực dashboard. Khi `systemConfig.routing.skipAuth = true`, mọi unauthenticated request đến `${basePath}/api/*` tự động được coi là admin user tổng hợp (`{ username: 'guest', isAdmin: true }`). Bất kỳ ai đến được API — kể cả reverse proxy cấu hình sai, port-forward bị quên, hay IP cloud public — đều có toàn quyền admin: đọc secret của mọi server, tạo/xóa user, tạo bearer key, và exfiltrate toàn bộ `mcp_settings.json`. **Không bao giờ bật trong staging, production, demo, hay bất kỳ deployment nào có thể truy cập ngoài `localhost`.** Bind MCPHub vào `127.0.0.1` khi dev, và kiểm tra `skipAuth` là `false` trước khi deploy. MCP transport routes (`/mcp/*`, `/sse/*`) không bị ảnh hưởng bởi `skipAuth` và vẫn yêu cầu credential riêng.

Flag này chỉ tồn tại để giúp iteration cục bộ thuận tiện hơn. Nếu cần API access từ automated tooling, dùng scoped bearer key (`/api/auth/keys`) thay vì `skipAuth`.

## Password policy

Password user cục bộ được validate bởi `src/utils/passwordValidation.ts` (quy tắc độ dài và character class). Validation thất bại trên `POST /api/users` hoặc `PUT /api/users/:username` trả về `400` với các check thất bại trong trường `errors`.

## Xem thêm

- [Users API](/api-reference/users) — CRUD local user.
- [OAuth API](/api-reference/auth) — endpoint quản lý OAuth client.
