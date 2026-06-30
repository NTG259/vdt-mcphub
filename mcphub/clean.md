# Dọn tàn dư sau refactor (module user/bearer, gỡ oauth/better-auth/smart-routing/vector-search)

> Trạng thái: **đã dọn phần load-level + build break**, còn 16 suite fail cần xử lý tiếp.
> `pnpm test:ci` hiện **ĐỎ** (pre-commit gate chưa qua) — đây là trạng thái được chủ động giữ lại.

## Bối cảnh

Refactor đã gỡ **14 module backend** nhưng để lại test tham chiếu chúng → toàn bộ test backend trước đó vỡ ngay khi load.

- **Gỡ vĩnh viễn:** oauth (server+client), better-auth, cloudService, tokenTruncation
- **Sẽ quay lại:** smart routing, vector search

Module đã gỡ: `vectorSearchService`, `smartRoutingService`, `utils/smartRouting`, `oauthService`,
`oauthClientRegistration`, `oauthServerService`, `mcpOAuthProvider`, `betterAuth`, `betterAuthConfig`,
`betterAuthSession`, `betterAuthController`, `oauthCallbackController`, `cloudService`, `tokenTruncation`
(+ controllers oauth*, `models/OAuth`).

---

## Đã làm (sẵn sàng review/commit)

### 1. Fix build break + gỡ rác trong `src/` (8 file)
- `dao/BearerKeyDao.ts` — cast `routing as any` → **fix lỗi build** (`bearerAuthKey` đã xóa khỏi type `SystemConfig.routing`; migration JSON-mode vẫn cần đoạn này, KHÔNG xóa)
- Gỡ import/biến không dùng:
  - `services/sseService.ts` — `getServerDao`
  - `middlewares/auth.ts` — `isTestEnv`
  - `services/sandbox/SandboxLeasePool.ts` — `POOL_SIZE`
  - `services/mcpService.ts` — `filterModelVisibleTools`
  - `routes/index.ts` — `mcpConnectionRateLimiter`
  - `controllers/builtinResourceController.ts` — `ALLOWED_CREATE_FIELDS`
  - `services/templateService.ts` — `IGroupServerConfig`
- (Để nguyên có chủ đích: `logService.hostname`, `mcpService` param `options` — unused có sẵn, ngoài phạm vi)

### 2. Xóa 14 test mồ côi (chủ thể gỡ vĩnh viễn)
```
tests/controllers/oauthClientController.test.ts
tests/controllers/oauthDynamicRegistrationController.test.ts
tests/controllers/oauthServerController.test.ts
tests/controllers/oauthServerController.metadata.test.ts
tests/models/oauth.test.ts
tests/services/mcpOAuthProvider.test.ts
tests/services/oauthClientRegistration.test.ts
tests/services/oauthServerInit.test.ts
tests/services/oauthService.test.ts
tests/services/betterAuthSession.test.ts
tests/services/betterAuth.bootstrap.test.ts
tests/services/betterAuthConfig.test.ts
tests/frontend/betterAuthClient.test.ts
tests/utils/tokenTruncation.test.ts
```

### 3. Loại 4 suite khỏi CI (feature sẽ quay lại — giữ nguyên code)
Trong `jest.config.cjs` → `testPathIgnorePatterns`:
```
tests/services/vectorSearchService.test.ts
tests/services/smartRoutingService-metatools.test.ts
tests/services/mcpService-smart-routing-group.test.ts
tests/utils/smartRouting.test.ts
```

### 4. Gỡ 65 block `jest.mock(...)` chết trên ~20 file test còn sống
`auth.test.ts`, `mcpService-*` (nhiều), `keepalive`, `contextCostService`,
`configController.publicConfig`, `routes/index`, integration×3.

> Lưu ý: `tests/services/mcpService-null-tool-result.test.ts` và `tests/utils/parameterConversion.test.ts`
> xuất hiện trong diff nhưng **đã sửa từ trước phiên dọn này** (có trong git status ban đầu).

---

## Còn lại — 16 suite fail

### NHÓM A — residue feature đã gỡ (cần sửa từng case)

| File | Case fail | Đề xuất |
|---|---|---|
| `tests/controllers/serverController.test.ts` | `persists Better Auth settings via auth.betterAuth` | Xóa case (Better Auth gỡ vĩnh viễn) |
| `tests/controllers/configController.test.ts` | `getMcpSettingsJson` → `undefined.mockReturnValue` | Sửa/xóa mock export Better Auth đã mất |
| `tests/controllers/configController.publicConfig.test.ts` | field Better Auth trong public config | Xóa assertion Better Auth |
| `tests/services/mcpService-toggle.test.ts` | `remove tool embeddings when server disabled` | `it.skip` (vector search sẽ quay lại) |
| `tests/services/contextCostService.test.ts` | `smartRouting footprint…` (`reading 'base'`) | `it.skip` (smart routing sẽ quay lại) |
| `tests/routes/index.test.ts` | `Route.get() requires a callback` tại `/testing/models` | Bổ sung handler testing vào mock controller |
| `tests/integration/rate-limit-routing.test.ts` | sau gỡ mock `oauthService` | Cập nhật theo route hiện tại |
| `tests/integration/server-headless-mode.test.ts` | gỡ mock `oauthService` + `oauthServerService` | Cập nhật |
| `tests/integration/server-smart-routing.test.ts` | gỡ mock `oauthService` | Cập nhật |
| `tests/services/keepalive.test.ts` | `Cannot read … 'token'` | Sửa setup theo luồng kết nối mới |
| `src/utils/migration.test.ts` | `initializeDatabaseMode legacy bearer auth migration` | Xem lại (nhánh DB — có thể cần `USE_DB`) |

### NHÓM B — lỗi CÓ SẴN, ngoài phạm vi dọn residue
Không đụng các file/subject này; chúng không tham chiếu module đã gỡ — vỡ sẵn từ refactor đang dở hoặc cần môi trường:
```
tests/controllers/mcpbController.test.ts           (giải nén MCPB)
tests/frontend/serverVisibility.test.ts            (frontend logic)
tests/integration/sse-service-real-client.test.ts  (transport thật)
tests/services/sandbox/toolRunner.test.ts          (cần LXD sandbox thật)
```

### Đã xử lý thêm (sau phân tích form add server)
- ✅ `tests/frontend/serverFormPayload.test.ts` — **trước đây xếp nhầm vào Nhóm B.** Thực ra là
  residue oauth-upstream (Nhóm A): test kỳ vọng payload SSE có `oauth: {}`, nhưng `buildServerPayload`
  đã đúng khi không còn emit `oauth`. Đã gỡ block input `oauth` + kỳ vọng cũ ở cả 2 case,
  thêm `not.toHaveProperty('oauth')` → **2/2 pass**. Form add server cho SSE/streamable-http
  hoạt động đúng (URL + headers auth tĩnh + passthrough + env + keep-alive + timeout).

---

## Khi smart routing / vector search quay lại
1. Gỡ 4 dòng tương ứng trong `testPathIgnorePatterns` (`jest.config.cjs`).
2. Khôi phục các case `it.skip` ở `mcpService-toggle` và `contextCostService`.

## Module quản lý server — 4 giao thức kết nối (đã phân tích)

Cả 4 giao thức **hoạt động tốt**:

| Giao thức | Trạng thái | Cơ chế |
|---|---|---|
| **stdio** | ✅ Nguyên vẹn | command/args/env, proxychains, inject registry (UV/npm), cache-bust khi reinstall, pipe stderr |
| **sse** | ✅ Tốt | `SSEClientTransport` + header tĩnh + proxy fetch + passthroughHeaders; có retry/reconnect |
| **streamable-http** | ✅ Tốt | `StreamableHTTPClientTransport` + header tĩnh + proxy fetch + passthrough; retry-on-4xx |
| **openapi** | ✅ Tốt | `OpenAPIClient` (còn nguyên) tự xử lý oauth2 riêng qua `persistOAuth2Token` — code path độc lập |

### ⚠️ OAuth-upstream: VESTIGE — cố ý giữ, KHÔNG dùng (đừng tưởng là bug)

OAuth tự động cho upstream MCP server (sse/streamable-http) đã **chết** vì gỡ vĩnh viễn
`mcpOAuthProvider` + `oauthCallbackController` + route callback. Đây là **quyết định có chủ đích**, không phải lỗi:

- `createTransportFromConfig` **không gắn `authProvider`** → không khởi động được OAuth handshake.
- `mcpService.ts:1425–1451` chỉ set `oauth_required` khi error chứa `"OAuth authorization required"` —
  chuỗi này vốn do `mcpOAuthProvider` (đã gỡ) ném ra → nhánh không bao giờ chạy.
- `mcpService.ts:1616` `findServerByOAuthState` → **0 nơi gọi** (dead).
- `routes/index.ts` → không còn route oauth/callback.
- Còn rải rác (chưa dọn, không làm vỡ build): `ServerConfig.oauth` / `pendingAuthorization` /
  status `'oauth_required'` (types), `oauth` trong DAO/persistence/migration/templateService, `utils/oauthRedirectUri.ts`.

**Hệ quả:** server sse/streamable-http **yêu cầu OAuth** sẽ rơi về `disconnected`.
→ Workaround: dùng **bearer/header tĩnh** trong config. stdio & openapi không ảnh hưởng.

Nếu sau này muốn dọn cụm vestige này: gỡ `oauth` khỏi `ServerConfig` cần rà đủ các lớp
dual-datasource (types → DAO → entity → DaoDbImpl → repository → migration → example config) theo AGENTS.md §4.

## Kiểm chứng đã chạy
- `npx tsc --noEmit -p tsconfig.json` → **sạch** (build xanh)
- `npx jest` → **91 suite pass / 756 test pass**, 16 suite fail (Nhóm A+B ở trên)
- Đã xác nhận `mcpService.ts` không còn tham chiếu module nào bị gỡ (mock trong test thuần là rác)
- Đã xác nhận luồng **load MCP server qua HTTP stream không bị ảnh hưởng** (transport tự chứa: header tĩnh + proxy fetch, không dùng OAuthClientProvider)
