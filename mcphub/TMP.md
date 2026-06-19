# MCPHub - Phan tich Auth & Tradeoff khi cat giam

## Tong quan: 5 he thong auth trong MCPHub

MCPHub co 5 lop auth doc lap, moi lop phuc vu 1 muc dich khac nhau:

```
+------------------------------------------------------------------+
|                     MCPHub Auth Layers                            |
+------------------------------------------------------------------+
|                                                                  |
|  [1] JWT Auth            - Dashboard login (username/password)   |
|  [2] Bearer Key Auth     - API key cho AI clients                |
|  [3] OAuth Server        - MCPHub cap token cho app ben thu 3    |
|  [4] OAuth Client        - MCPHub xin token tu MCP server khac   |
|  [5] Better Auth (SSO)   - Social login (GitHub/Google/OIDC)     |
|                                                                  |
+------------------------------------------------------------------+
```

---

## Chi tiet tung he thong

### [1] JWT Auth - CORE, KHONG THE XOA

**Vai tro:** Xac thuc user dang nhap dashboard va goi REST API.

**Flow:**
```
User nhap username/password
  -> POST /api/auth/login
  -> Server verify bcrypt hash
  -> Tra ve JWT token (het han 24h)
  -> Frontend luu token vao localStorage
  -> Moi request gui header: x-auth-token: <jwt>
```

**Files:**
- src/config/jwt.ts (JWT secret)
- src/controllers/authController.ts (login/register/change-password)
- src/middlewares/auth.ts (verify JWT trong middleware chain)
- src/models/User.ts (user CRUD, default admin)

**Neu xoa:** KHONG THE. Day la auth duy nhat cho dashboard. Xoa = khong ai dang nhap duoc.

---

### [2] Bearer Key Auth - QUAN TRONG cho AI clients

**Vai tro:** Tao API key de AI clients (Claude, Cursor...) xac thuc khi goi MCP endpoint.

**Flow:**
```
Admin tao key tren Settings
  -> Key duoc hash (bcrypt) va luu DB
  -> AI client gui header: Authorization: Bearer <key>
  -> Middleware verify key
  -> Check access level (system/groups/servers/custom)
  -> Cho phep hoac tu choi
```

**Phan quyen:**
- system: full access (moi endpoint)
- groups: chi access cac groups duoc chi dinh
- servers: chi access cac servers duoc chi dinh
- custom: ket hop groups + servers

**Files:**
- src/controllers/bearerKeyController.ts
- src/dao/BearerKeyDao.ts + BearerKeyDaoDbImpl.ts
- src/db/entities/BearerKey.ts
- src/middlewares/auth.ts (phan verify bearer key)

**Neu xoa:**
- AI clients khong co cach xac thuc khi goi /mcp endpoint
- Phai dung skipAuth=true (khong bao mat)
- Hoac phai dung OAuth token (phuc tap hon)
- Mat kha nang phan quyen theo group/server cho tung key

**Khi chay local:** Co the TAT bearer auth trong Settings thay vi xoa code.
Hoac set skipAuth=true trong systemConfig. Khong can xoa code.

---

### [3] OAuth Server - MCPHub cap token cho app thu 3 (CO THE XOA)

**Vai tro:** MCPHub dong vai tro OAuth 2.0 Authorization Server.
App ben thu 3 (khong phai Claude) co the xin token de goi MCPHub API.

**Flow:**
```
App thu 3 dang ky client (POST /oauth/register)
  -> User authorize (GET /oauth/authorize)
  -> App nhan authorization code
  -> Doi code lay token (POST /oauth/token)
  -> Dung token goi MCPHub API
```

**Ai dung:**
- Chi can khi co ung dung ben ngoai muon tich hop voi MCPHub API
- Tuan thu chuan OAuth 2.0 / RFC 7591
- KHONG lien quan den viec Claude CLI goi tools

**Files co the xoa:**
- src/services/oauthServerService.ts (~450 lines)
- src/controllers/oauthServerController.ts
- src/controllers/oauthClientController.ts
- src/controllers/oauthDynamicRegistrationController.ts
- src/constants/oauthServerDefaults.ts
- src/models/OAuth.ts
- src/dao/OAuthClientDao.ts + OAuthClientDaoDbImpl.ts
- src/dao/OAuthTokenDao.ts + OAuthTokenDaoDbImpl.ts
- src/db/entities/OAuthClient.ts
- src/db/entities/OAuthToken.ts
- Routes trong src/routes/index.ts (dong 209-221, 296-309)

**Tradeoff khi xoa:**
- Mat: App ben thu 3 khong the xin OAuth token
- Giu: JWT + Bearer Key van hoat dong binh thuong
- Giu: Claude CLI van ket noi duoc
- Giu: Dashboard van hoat dong
- Tiet kiem: ~1,500 lines code + 2 bang DB

**Ket luan:** AN TOAN DE XOA neu chi chay local/noi bo.

---

### [4] OAuth Client - MCPHub xin token tu upstream MCP server (XOA CO DIEU KIEN)

**Vai tro:** Khi 1 MCP server yeu cau OAuth de ket noi (vi du: GitHub MCP server,
Google Drive MCP server), MCPHub tu dong xu ly OAuth flow de lay access token.

**Flow:**
```
MCPHub connect toi MCP server
  -> Server tra 401 + WWW-Authenticate header
  -> MCPHub phat hien can OAuth
  -> Tu dong tim OAuth metadata (RFC 8414)
  -> Dang ky client (RFC 7591)
  -> Redirect user de authorize
  -> Nhan callback + doi code lay token
  -> Luu token, tu dong refresh khi het han
  -> Ket noi MCP server thanh cong
```

**Ai dung:**
- Chi can khi ket noi toi MCP servers yeu cau OAuth
- Vi du: GitHub MCP, Google Drive MCP, Notion MCP...
- KHONG can cho servers dung stdio (npx/uvx) voi API key

**Files co the xoa:**
- src/services/oauthService.ts (~270 lines)
- src/services/mcpOAuthProvider.ts (~500 lines)
- src/services/oauthClientRegistration.ts (~600 lines)
- src/services/oauthSettingsStore.ts (~160 lines)
- src/controllers/oauthCallbackController.ts
- References trong src/services/mcpService.ts (~34 dong)

**Tradeoff khi xoa:**
- Mat: Khong ket noi duoc MCP servers yeu cau OAuth
- Giu: Servers dung stdio (npx, uvx) van hoat dong
- Giu: Servers dung API key (env var) van hoat dong
- Giu: Servers dung SSE/HTTP khong can OAuth van hoat dong
- Tiet kiem: ~1,500 lines code

**Ket luan:**
- Neu chi dung stdio servers (fetch, playwright, slack, time...) -> AN TOAN XOA
- Neu can GitHub/Google/Notion MCP -> KHONG XOA

---

### [5] Better Auth (SSO) - Social Login (CO THE XOA)

**Vai tro:** Cho phep user dang nhap dashboard bang GitHub/Google/OIDC
thay vi username/password.

**Flow:**
```
User click "Login with GitHub"
  -> Redirect toi GitHub OAuth
  -> User authorize
  -> Callback ve MCPHub
  -> Better Auth tao session
  -> Tu dong tao user trong he thong (neu chua co)
```

**Ai dung:**
- Chi can khi deploy cho team/to chuc muon dung SSO
- KHONG can cho local development
- KHONG lien quan den MCP server connections

**Files co the xoa:**
- src/betterAuth.ts (~100 lines)
- src/services/betterAuthConfig.ts (~300 lines)
- src/services/betterAuthSession.ts
- src/controllers/betterAuthController.ts
- Dependencies: better-auth, openid-client

**Tradeoff khi xoa:**
- Mat: Khong co social login (GitHub/Google/OIDC)
- Giu: Login bang username/password van hoat dong
- Giu: Moi thu khac khong bi anh huong
- Tiet kiem: ~500 lines code + 2 npm packages

**Ket luan:** AN TOAN DE XOA neu chi chay local.

---

## Kich ban: Chi chay LOCAL

Neu MCPHub chi chay tren may local (localhost), khong expose ra internet:

### Cau hinh don gian nhat

```
.env:
PORT=3000
NODE_ENV=development
# KHONG set DB_URL -> dung file mode (SQLite + JSON)
# KHONG can bat gi them
```

### Co the TAT (khong can xoa code)

| Auth | Cach tat | Ghi chu |
|------|----------|---------|
| Bearer Key | Settings -> tat "Enable Bearer Auth" | AI clients truy cap tu do |
| OAuth Server | Da tat mac dinh khi khong co client nao dang ky | Khong can lam gi |
| OAuth Client | Khong dung MCP server yeu cau OAuth | Tu dong skip |
| Better Auth | Khong set GITHUB_CLIENT_ID/GOOGLE_CLIENT_ID | Tu dong tat |
| skipAuth | Set trong systemConfig | Bo qua auth hoan toan |

### Cau hinh skipAuth (khong can dang nhap)

Vao Settings -> System Config -> bat `Skip Authentication`
Hoac trong mcp_settings.json:
```json
{
  "systemConfig": {
    "routing": {
      "skipAuth": true
    }
  }
}
```

Khi bat skipAuth:
- Dashboard khong can dang nhap
- MCP endpoints khong can bearer key
- Moi user la "guest" voi quyen admin
- CHI DUNG CHO LOCAL, KHONG BAO GIO EXPOSE RA INTERNET

---

## Tom tat: Nen xoa gi?

### Neu chi chay local, khong can bao mat:

```
KHONG CAN XOA CODE - chi can cau hinh:
- skipAuth = true (bo qua moi auth)
- Hoac: tat bearer auth + dung JWT login binh thuong
```

### Neu muon cat giam code de don gian hoa:

| Module | Xoa? | Lines | Risk | Ly do |
|--------|------|-------|------|-------|
| OAuth Server | XOA | ~1,500 | Thap | Khong ai dung khi chay local |
| Better Auth | XOA | ~500 | Thap | Khong can social login local |
| OAuth Client | TUY | ~1,500 | Trung binh | Xoa neu khong dung OAuth MCP servers |
| Bearer Key | GIU | ~300 | - | Huu ich cho phan quyen |
| JWT Auth | GIU | ~200 | - | Bat buoc cho dashboard |

### Thu tu xoa an toan:

```
Buoc 1: Xoa OAuth Server (an toan nhat, khong anh huong gi)
         -> ~1,500 lines, 2 DB tables
         
Buoc 2: Xoa Better Auth (an toan, chi mat social login)
         -> ~500 lines, 2 npm packages
         
Buoc 3: (Tuy chon) Xoa OAuth Client (chi xoa neu khong dung OAuth MCP servers)
         -> ~1,500 lines
         
Tong: ~3,500 lines co the xoa
```

### Nhung thu KHONG DUOC XOA:

```
- JWT Auth: auth chinh cho dashboard
- Bearer Key: huu ich cho phan quyen AI clients (co the TAT thay vi xoa)
- Auth middleware (src/middlewares/auth.ts): xu ly toan bo auth chain
- User model (src/models/User.ts): quan ly users
```

---

## Ket luan

**Chay local don gian nhat:** Khong can xoa code. Set `skipAuth=true` hoac tat bearer auth.
Toan bo OAuth/BetterAuth tu dong khong hoat dong khi khong cau hinh.

**Muon cat code:** Xoa OAuth Server + Better Auth truoc (~2,000 lines).
An toan, khong anh huong core functionality.

**Muon cat manh:** Xoa them OAuth Client (~1,500 lines nua).
Chi xoa khi chac chan khong dung MCP servers yeu cau OAuth (GitHub, Google Drive, Notion...).
