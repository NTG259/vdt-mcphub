# MCPHub - Tài liệu nghiên cứu toàn diện

## 1. Tổng quan bài toán

**MCPHub** là một **hub server tập trung** để quản lý, điều phối và mở rộng nhiều **MCP (Model Context Protocol) servers**. MCP là giao thức chuẩn do Anthropic đề xuất, cho phép các AI client (Claude Desktop, Cursor, Windsurf...) giao tiếp với các "tool server" bên ngoài (đọc file, gọi API, truy vấn database...).

### Vấn đề MCPHub giải quyết

Không có MCPHub, mỗi AI client phải tự cấu hình từng MCP server riêng lẻ. Khi có 10+ server, việc quản lý trở nên phức tạp:
- Mỗi client cần file config riêng
- Không có dashboard giám sát
- Không phân quyền, không nhóm server
- Khó scale cho team/tổ chức

MCPHub giải quyết bằng cách đặt một lớp **API gateway/proxy** ở giữa:

```
AI Clients (Claude, Cursor...)
        |
        v
   +-----------+
   |  MCPHub   |  <-- Dashboard web + REST API + MCP endpoints
   | (Gateway) |
   +-----+-----+
         |
   +-----+-----+-------+
   v     v     v       v
 Srv1  Srv2  Srv3    SrvN
(stdio)(SSE) (HTTP) (OpenAPI)
```

---

## 2. Tech Stack

### Backend

| Cong nghe | Vai tro |
|---|---|
| **TypeScript + Node.js** | Ngon ngu & runtime |
| **Express.js** | HTTP framework chinh |
| **@modelcontextprotocol/sdk** | SDK giao tiep MCP protocol |
| **TypeORM** | ORM cho PostgreSQL (database mode) |
| **Kysely** | Query builder bo sung |
| **PostgreSQL** + **pgvector** | Database production + vector search |
| **better-sqlite3** | Database nhe cho dev/single-node |
| **Redis** | Event pub/sub cho hosted mode multi-node |
| **better-auth** | Social login (GitHub, Google, OIDC) |
| **jsonwebtoken + bcryptjs** | JWT auth & password hashing |
| **openid-client** | OAuth 2.0 client |
| **@node-oauth/oauth2-server** | OAuth 2.0 server |
| **i18next** | Da ngon ngu (EN/CN) |
| **OpenAI SDK + Google GenAI** | Embedding cho smart routing |
| **gpt-tokenizer** | Dem token cho compression |
| **Axios / Undici** | HTTP client |
| **Zod** | Schema validation |

### Frontend

| Cong nghe | Vai tro |
|---|---|
| **React 19** | UI framework |
| **React Router v7** | Client-side routing |
| **Vite** | Build tool & dev server |
| **Tailwind CSS v4** | Styling (utility-first) |
| **Radix UI + shadcn/ui** | Component library |
| **Lucide React** | Icon library |
| **react-i18next** | Da ngon ngu frontend |

### CLI

| Cong nghe | Vai tro |
|---|---|
| **Built-in CLI** (`mcphub`) | Quan ly tu terminal |

### DevOps

| Cong nghe | Vai tro |
|---|---|
| **Jest + SWC** | Unit testing |
| **ESLint + Prettier** | Linting/formatting |
| **Docker** | Container deployment |
| **pnpm** | Package manager |
| **concurrently** | Chay backend+frontend song song |

---

## 3. Kien truc he thong

### 3.1 Cau truc thu muc

```
mcphub/
+-- src/                          # Backend source
|   +-- index.ts                  # Entry point - khoi tao AppServer
|   +-- server.ts                 # Express app, middleware, routes
|   +-- betterAuth.ts             # Better Auth (social login) setup
|   |
|   +-- config/                   # Cau hinh
|   |   +-- index.ts              # Load .env, doc/ghi mcp_settings.json
|   |   +-- configManager.ts      # Config manager cho DAO mode
|   |   +-- jwt.ts                # JWT secret management
|   |   +-- migrationUtils.ts     # File -> DB migration utilities
|   |
|   +-- routes/
|   |   +-- index.ts              # Dang ky tat ca routes (public + authenticated)
|   |
|   +-- controllers/              # ~25 controllers (REST API handlers)
|   |   +-- authController.ts     # Login, register, password change
|   |   +-- serverController.ts   # CRUD MCP servers
|   |   +-- groupController.ts    # CRUD groups
|   |   +-- toolController.ts     # Goi tool, toggle tool
|   |   +-- userController.ts     # Quan ly users (admin)
|   |   +-- configController.ts   # System config API
|   |   +-- bearerKeyController.ts # API key management
|   |   +-- marketController.ts   # Marketplace browsing
|   |   +-- cloudController.ts    # Cloud server (MCPRouter)
|   |   +-- registryController.ts # Official MCP registry
|   |   +-- oauthServerController.ts   # OAuth server endpoints
|   |   +-- oauthClientController.ts   # OAuth client management
|   |   +-- promptController.ts   # Built-in prompts
|   |   +-- templateController.ts # Import/export templates
|   |   +-- logController.ts      # Server logs
|   |   +-- activityController.ts # Activity logging
|   |   +-- healthController.ts   # Health check
|   |   +-- ...
|   |
|   +-- services/                 # ~30+ services (business logic)
|   |   +-- mcpService.ts         # Core: quan ly MCP server instances
|   |   +-- sseService.ts         # SSE/StreamableHTTP transport
|   |   +-- smartRoutingService.ts # AI-powered tool discovery
|   |   +-- vectorSearchService.ts # Vector embedding & search
|   |   +-- groupService.ts       # Group lifecycle
|   |   +-- userService.ts        # User management
|   |   +-- oauthService.ts       # OAuth client mode
|   |   +-- oauthServerService.ts # OAuth server mode
|   |   +-- toolResultCompressionService.ts # Nen ket qua tool
|   |   +-- marketService.ts      # Marketplace integration
|   |   +-- cloudService.ts       # MCPRouter cloud
|   |   +-- dataService.ts        # Data filtering/merging
|   |   +-- activityLoggingService.ts # Activity tracking
|   |   +-- changelogService.ts   # Version update check
|   |   +-- templateService.ts    # Template import/export
|   |   +-- ...
|   |
|   +-- middlewares/              # Express middlewares
|   |   +-- auth.ts               # Authentication (JWT/OAuth/Bearer/BetterAuth)
|   |   +-- userContext.ts        # Attach user context to requests
|   |   +-- index.ts              # Middleware initialization
|   |
|   +-- dao/                      # Data Access Objects
|   |   +-- DaoFactory.ts         # Factory pattern: file vs DB
|   |   +-- DatabaseDaoFactory.ts # Database DAO factory
|   |   +-- base/
|   |   |   +-- BaseDao.ts        # Abstract base DAO
|   |   |   +-- JsonFileBaseDao.ts # File-based implementation
|   |   +-- UserDao.ts            # User DAO interface
|   |   +-- UserDaoDbImpl.ts      # User DAO DB implementation
|   |   +-- ServerDao.ts / ServerDaoDbImpl.ts
|   |   +-- GroupDao.ts / GroupDaoDbImpl.ts
|   |   +-- BearerKeyDao.ts / BearerKeyDaoDbImpl.ts
|   |   +-- OAuthClientDao.ts / OAuthClientDaoDbImpl.ts
|   |   +-- ...
|   |
|   +-- db/                       # Database layer
|   |   +-- connection.ts         # TypeORM DataSource, pool, health check
|   |   +-- entities/             # TypeORM entities
|   |   |   +-- User.ts, Server.ts, Group.ts, Activity.ts
|   |   |   +-- BearerKey.ts, OAuthClient.ts, OAuthToken.ts
|   |   |   +-- SystemConfig.ts, BuiltinPrompt.ts, BuiltinResource.ts
|   |   +-- ...
|   |
|   +-- models/                   # Domain models
|   |   +-- User.ts               # User CRUD + initializeDefaultUser()
|   |   +-- OAuth.ts              # OAuth model logic
|   |
|   +-- types/
|   |   +-- index.ts              # Tat ca TypeScript interfaces
|   |
|   +-- utils/                    # Utilities
|   |   +-- i18n.ts, path.ts, rateLimit.ts, migration.ts, ...
|   |
|   +-- cli/                      # CLI tool
|       +-- main.ts               # CLI entry point
|       +-- commands/             # login, servers, tools, groups, call, keys...
|
+-- frontend/                     # Frontend source
|   +-- src/
|       +-- App.tsx               # Root: context providers + router
|       +-- main.tsx              # React entry point
|       +-- contexts/             # React Context (state management)
|       |   +-- AuthContext.tsx, ServerContext.tsx, ThemeContext.tsx
|       |   +-- ToastContext.tsx, SettingsContext.tsx
|       +-- hooks/                # Custom React hooks
|       |   +-- useServerData.ts, useGroupData.ts, useMarketData.ts, ...
|       +-- pages/                # Route pages
|       |   +-- Dashboard.tsx, ServersPage.tsx, GroupsPage.tsx
|       |   +-- MarketPage.tsx, SettingsPage.tsx, LoginPage.tsx, ...
|       +-- layouts/
|       |   +-- MainLayout.tsx    # Sidebar + Header + Content
|       +-- components/           # UI components
|           +-- ServerCard.tsx, GroupCard.tsx, AddServerForm.tsx, ...
|           +-- layout/ (Header, Sidebar, Content)
|           +-- ui/ (Button, Badge, ToolCard, Toast, ...)
|
+-- mcp_settings.json             # MCP server config (file mode)
+-- .env                          # Environment variables
+-- package.json
+-- tsconfig.json
+-- Dockerfile
```

### 3.2 Kien truc tong the

```
+---------------------------------------------------------------+
|                        AI Clients                              |
|     Claude Desktop  |  Cursor  |  Windsurf  |  Custom Client   |
+----------+----------+----+-----+-----+------+-----------------+
           |               |           |
           |  MCP Protocol (SSE / StreamableHTTP)
           |               |           |
+----------v---------------v-----------v-------------------------+
|                      MCPHub Server                             |
|                                                                |
|  +-----------+  +------------+  +---------------------------+  |
|  |   Auth    |  |  Routing   |  |   Dashboard (React)       |  |
|  | Middleware|  |  Layer     |  |   - Servers management    |  |
|  |  - JWT    |  | - /mcp     |  |   - Groups management     |  |
|  |  - OAuth  |  | - /mcp/{g} |  |   - Marketplace           |  |
|  |  - Bearer |  | - /mcp/{s} |  |   - Settings              |  |
|  |  - Better |  | - /mcp/$s  |  |   - Users                 |  |
|  |    Auth   |  |            |  |                           |  |
|  +-----+-----+  +-----+-----+  +---------------------------+  |
|        |              |                                        |
|  +-----v--------------v-------------------------------------+ |
|  |                    MCP Service (Core)                     | |
|  |  - Server lifecycle (start/stop/reload/reinstall)         | |
|  |  - Transport management (stdio/SSE/HTTP/OpenAPI)          | |
|  |  - Tool/Prompt/Resource registration & discovery          | |
|  |  - Session isolation (per client)                         | |
|  |  - Tool result compression                                | |
|  +-----+------------------+------------------+--------------+ |
|        |                  |                  |                 |
|  +-----v------+  +--------v-------+  +-------v-----------+   |
|  |Smart Routing|  |  Group         |  | Data Layer (DAO)  |   |
|  |- Embeddings |  |  Service       |  | +---------------+ |   |
|  |- Vector DB  |  |- Server groups |  | | File Mode     | |   |
|  |- Semantic   |  |- Permissions   |  | | (JSON files)  | |   |
|  |  search     |  |- Filtering     |  | +---------------+ |   |
|  +-------------+  +----------------+  | | DB Mode       | |   |
|                                       | | (PostgreSQL)  | |   |
|                                       | +---------------+ |   |
|                                       +-------------------+   |
+----------------------------------------------------------------+
           |               |           |
           v               v           v
+----------+--+ +----------+--+ +-----+--------+
|  MCP Server  | |  MCP Server  | |  MCP Server  |
|  (stdio)     | |  (SSE)       | |  (HTTP)      |
|  e.g. fetch  | |  e.g. remote | |  e.g. API    |
+--------------+ +--------------+ +--------------+
```

---

## 4. Cac thanh phan core va nghiep vu

### 4.1 MCP Service (`src/services/mcpService.ts`)

Day la **trai tim** cua he thong. Chiu trach nhiem:

**Quan ly vong doi server:**
- Khoi tao ket noi toi cac MCP server duoc cau hinh
- Ho tro 4 loai transport:
  - **stdio**: Chay command line process (vi du: `npx mcp-server-fetch`)
  - **SSE**: Server-Sent Events toi remote server
  - **StreamableHTTP**: Bidirectional HTTP (MCP spec moi)
  - **OpenAPI**: Chuyen doi OpenAPI spec thanh MCP tools
- Reload/reinstall server ma khong can restart toan bo

**Session isolation:**
- Moi AI client ket noi tao mot session rieng
- Session co transport, group context, auth context rieng
- Dam bao khong co data leakage giua cac client

**Tool/Prompt/Resource discovery:**
- Khi MCP server ket noi, tu dong liet ke tat ca tools, prompts, resources
- Cache metadata de phuc vu nhanh
- Ho tro toggle (bat/tat) tung tool

**Data Flow khi goi tool:**

```
1. Client gui request: POST /tools/call/:server
2. toolController nhan request, validate input
3. mcpService tim dung MCP server instance
4. Gui tool call qua transport (stdio/SSE/HTTP)
5. Nhan ket qua tu MCP server
6. (Optional) Compress ket qua neu qua lon
7. Log activity (neu DB mode)
8. Tra ket qua cho client
```

### 4.2 SSE Service (`src/services/sseService.ts`)

Quan ly transport layer giua MCPHub va AI clients:

```typescript
interface SessionContext {
  transport: Transport;          // Kenh truyen du lieu
  group: string;                 // Group ma session thuoc ve
  needsInitialization?: boolean; // Can khoi tao lai?
  keyId?: string;                // Bearer key ID (neu dung API key)
  keyName?: string;              // Bearer key name
  hostedAuth?: HostedAuthContext; // Hosted mode auth
}
```

**Session lifecycle:**
1. Client ket noi -> tao `SessionContext`
2. Authenticate (bearer token / OAuth / JWT)
3. Tao MCP server instance cho session
4. Xu ly requests qua session transport
5. Client ngat ket noi -> cleanup (dong transport, xoa server instance)

### 4.3 Smart Routing (`src/services/smartRoutingService.ts` + `vectorSearchService.ts`)

**Van de:** Khi co 100+ tools tu 20+ servers, AI client khong biet tool nao phu hop.

**Giai phap:** Dung vector embedding de tim tool theo ngu nghia.

```
User query: "Tim nha hang gan day"
    |
    v
Tao embedding vector cho query
    |
    v
So sanh voi embedding cua tat ca tool descriptions
    |
    v
Tra ve top-K tools phu hop nhat
    |   Vi du: amap.search_poi, amap.nearby_search
    v
```

**2 che do:**
- **Progressive disclosure**: `search_tools` tra ve thong tin toi gian -> `describe_tool` tra chi tiet
- **Direct mode**: Tra day du thong tin trong 1 request

**Cau hinh embedding:**
- OpenAI embeddings (standard hoac Azure)
- Custom embedding model (tu host)
- Luu vector trong PostgreSQL (pgvector extension)

### 4.4 Group Service (`src/services/groupService.ts`)

Groups cho phep to chuc servers thanh cac nhom logic:

```json
{
  "id": "uuid-xxx",
  "name": "data-team",
  "description": "Tools cho team data",
  "servers": [
    { "name": "postgres-mcp", "tools": "all" },
    { "name": "fetch", "tools": ["fetch_url"] },
    { "name": "slack", "tools": ["send_message"], "prompts": "all" }
  ],
  "owner": "admin"
}
```

**Tinh nang:**
- Moi server trong group co the filter tools/prompts/resources rieng
- AI client ket noi qua `/mcp/{group-name}` chi thay tools trong group do
- Permission: admin co the sua moi group, user thuong chi sua group minh so huu

### 4.5 Tool Result Compression (`src/services/toolResultCompressionService.ts`)

Khi tool tra ve ket qua qua lon (vi du: fetch mot trang web 50KB), compression service tu dong nen:

```typescript
const DEFAULT_CONFIG = {
  enabled: false,          // Tat mac dinh
  minTokens: 2000,         // Chi nen neu > 2000 tokens
  maxOutputTokens: 1200,   // Target size sau nen
  strategy: 'auto',        // Tu chon strategy
}
```

**Strategies:**
- **json**: Flatten/tom tat JSON structure
- **log**: Giu log quan trong, bo debug verbose
- **search**: Tom tat search results
- **diff**: Highlight key changes
- **text**: Generic text summarization
- **auto**: Tu detect content type va chon strategy

---

## 5. Data Layer (DAO Pattern)

### 5.1 Dual Storage Backend

MCPHub ho tro 2 che do luu tru, chuyen doi qua Factory pattern:

```
              DaoFactory (Interface)
                    |
        +-----------+-----------+
        v                       v
 JsonFileDaoFactory      DatabaseDaoFactory
 (File-based)            (PostgreSQL)
        |                       |
  +-----+                 +-----+
  v     v                 v     v
users.json  ...     User table  Activity table
servers.json        Server table  (DB only)
groups.json         Group table
bearerKeys.json     BearerKey table
```

**File Mode** (mac dinh):
- Dung JSON files + better-sqlite3
- Khong can cai database
- Phu hop dev/single-user

**Database Mode** (khi set `DB_URL`):
- PostgreSQL voi TypeORM
- Co them Activity logging
- Co vector search (pgvector)
- Phu hop production/multi-user

### 5.2 DAO Interfaces

```typescript
interface DaoFactory {
  getUserDao(): UserDao;
  getServerDao(): ServerDao;
  getGroupDao(): GroupDao;
  getSystemConfigDao(): SystemConfigDao;
  getUserConfigDao(): UserConfigDao;
  getOAuthClientDao(): OAuthClientDao;
  getOAuthTokenDao(): OAuthTokenDao;
  getBearerKeyDao(): BearerKeyDao;
  getBuiltinPromptDao(): BuiltinPromptDao;
  getBuiltinResourceDao(): BuiltinResourceDao;
  getActivityDao?(): ActivityDao;  // Chi co trong DB mode
}
```

### 5.3 Database Entities

| Entity | Mo ta |
|---|---|
| `User` | username, password (bcrypt hash), isAdmin, email, ssoUserId |
| `Server` | name, command, args, env, transport type, enabled, visibility |
| `Group` | name, description, servers (voi tool/prompt/resource filters), owner |
| `Activity` | server, tool, duration, status, input/output, username, source_ip |
| `BearerKey` | name, key (hash), enabled, accessType, allowedGroups/Servers |
| `OAuthClient` | client_id, client_secret, redirect_uris, grant_types |
| `OAuthToken` | access_token, refresh_token, user, client, expires_at |
| `SystemConfig` | key-value config (routing, smartRouting, compression...) |
| `BuiltinPrompt` | name, description, arguments, template |
| `BuiltinResource` | name, uri, description, mimeType |

---

## 6. Authentication & Authorization

### 6.1 Multi-layer Authentication

MCPHub ho tro nhieu phuong thuc auth dong thoi:

```
Request den
    |
    v
[1] Readonly check -> Neu READONLY=true, chi cho GET
    |
    v
[2] Bearer Key auth -> Header: Authorization: Bearer <key>
    |                  Dung cho API access (machine-to-machine)
    |                  Co access levels: system / groups / servers / custom
    v
[3] OAuth Token -> Header: Authorization: Bearer <oauth-token>
    |              Verify qua stored tokens hoac external endpoint
    v
[4] Better Auth (SSO) -> Session-based social login
    |                     GitHub / Google / OIDC provider
    v
[5] JWT Token -> Header: x-auth-token: <jwt>
    |            Hoac query param: ?token=<jwt>
    |            Dung cho dashboard login
    v
[6] Skip Auth fallback -> Neu skipAuth=true trong config
                          Tao guest user voi admin privileges
```

### 6.2 Bearer Key System

Bearer keys cho phep tao API keys voi quyen han cu the:

```typescript
interface BearerKey {
  name: string;
  key: string;           // bcrypt hash
  enabled: boolean;
  accessType: 'system' | 'groups' | 'servers' | 'custom';
  allowedGroups?: string[];  // Chi access cac groups nay
  allowedServers?: string[]; // Chi access cac servers nay
  kind: 'system' | 'user';
}
```

**Access types:**
- **system**: Full access moi thu (dashboard + MCP endpoints)
- **groups**: Chi access cac groups duoc chi dinh
- **servers**: Chi access cac servers duoc chi dinh
- **custom**: Ket hop groups + servers

### 6.3 OAuth 2.0

MCPHub ho tro OAuth o ca 2 vai tro:

**Client mode** (MCPHub la OAuth client):
- Ket noi toi upstream MCP servers yeu cau OAuth
- Tu dong phat hien OAuth requirement khi nhan 401
- Ho tro dynamic client registration (RFC 7591)

**Server mode** (MCPHub la OAuth server):
- Cap phat access tokens cho AI clients
- Authorization code flow + refresh tokens
- Dynamic client registration
- Configurable token lifetimes

---

## 7. API Endpoints

### 7.1 Public Endpoints (khong can auth)

| Method | Path | Mo ta |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/auth/login` | Dang nhap |
| POST | `/auth/register` | Dang ky |
| GET | `/config` | Runtime config |
| GET | `/public-config` | Public config (skip auth status...) |
| GET | `/oauth/authorize` | OAuth authorization |
| POST | `/oauth/token` | OAuth token endpoint |
| GET | `/.well-known/oauth-authorization-server` | OAuth metadata |
| POST | `/oauth/register` | Dynamic client registration |
| GET | `/discovery/servers` | Public server discovery |

### 7.2 Authenticated Endpoints

**Server Management:**

| Method | Path | Mo ta |
|---|---|---|
| GET | `/servers` | Liet ke servers (phan trang) |
| GET | `/servers/all` | Tat ca servers (khong phan trang) |
| GET | `/servers/:name` | Chi tiet server |
| POST | `/servers` | Them server moi |
| PUT | `/servers/:name` | Cap nhat server |
| DELETE | `/servers/:name` | Xoa server |
| POST | `/servers/:name/toggle` | Bat/tat server |
| POST | `/servers/:name/reload` | Reload server |
| POST | `/servers/:name/reinstall` | Reinstall server |

**Group Management:**

| Method | Path | Mo ta |
|---|---|---|
| GET | `/groups` | Liet ke groups |
| GET | `/groups/:id` | Chi tiet group |
| POST | `/groups` | Tao group |
| PUT | `/groups/:id` | Cap nhat group |
| DELETE | `/groups/:id` | Xoa group |

**Tool Operations:**

| Method | Path | Mo ta |
|---|---|---|
| POST | `/tools/call/:server` | Goi tool |
| GET | `/tools/descriptions` | Liet ke tool descriptions |
| PUT | `/tools/:server/:tool/toggle` | Toggle tool |

**User Management (admin only):**

| Method | Path | Mo ta |
|---|---|---|
| GET | `/users` | Liet ke users |
| POST | `/users` | Tao user |
| PUT | `/users/:username` | Cap nhat user |
| DELETE | `/users/:username` | Xoa user |
| POST | `/auth/change-password` | Doi password |

**Settings:**

| Method | Path | Mo ta |
|---|---|---|
| GET | `/api/settings` | Lay settings |
| PUT | `/api/settings` | Cap nhat settings |

**Bearer Keys (admin only):**

| Method | Path | Mo ta |
|---|---|---|
| GET | `/auth/keys` | Liet ke keys |
| POST | `/auth/keys` | Tao key moi |
| DELETE | `/auth/keys/:id` | Xoa key |

### 7.3 MCP Endpoints (cho AI clients)

| Path | Mo ta |
|---|---|
| `/mcp` | Tat ca servers |
| `/mcp/{group}` | Servers trong group |
| `/mcp/{server}` | Server cu the |
| `/mcp/$smart` | Smart routing (tat ca) |
| `/mcp/$smart/{group}` | Smart routing trong group |

---

## 8. Frontend Architecture

### 8.1 Context Hierarchy (State Management)

Frontend dung React Context thay vi Redux:

```
ThemeProvider            <-- Dark/Light theme
  +-- AuthProvider       <-- User auth state, login/logout
      +-- ServerProvider <-- Server list, polling, pagination
          +-- ToastProvider <-- Toast notifications
              +-- SettingsProvider <-- App-wide settings
                  +-- EmbeddingSyncProvider <-- Embedding sync alerts
                      +-- Router (React Router v7)
```

### 8.2 Auth Flow (Frontend)

```
App mount
    |
    v
AuthContext khoi tao
    |
    +-- Check public-config: skipAuth enabled?
    |   +-- Yes -> Set guest user (admin privileges)
    |
    +-- Check localStorage: co token?
    |   +-- Yes -> Verify token via API -> Set authenticated user
    |
    +-- Check BetterAuth: co SSO session?
    |   +-- Yes -> Get user info -> Set authenticated user
    |
    +-- Khong co auth -> Redirect to /login
```

### 8.3 Server Polling

```typescript
// ServerContext polling config:
const STARTUP_POLLING = {
  maxAttempts: 60,      // Toi da 60 lan
  interval: 3000,       // 3 giay/lan (khi server dang khoi dong)
};

const NORMAL_POLLING = {
  interval: 30000,      // 30 giay/lan (khi da on dinh)
};
```

### 8.4 Pages & Routes

| Route | Page | Mo ta |
|---|---|---|
| `/` | Dashboard | Tong quan: stats, server status, endpoint info |
| `/servers` | ServersPage | CRUD servers, toggle, reload, reinstall |
| `/groups` | GroupsPage | CRUD groups, import/export templates |
| `/prompts` | PromptsPage | Quan ly built-in prompts |
| `/resources` | ResourcesPage | Quan ly built-in resources |
| `/users` | UsersPage | Quan ly users (admin only) |
| `/market` | MarketPage | Marketplace (3 tabs: Cloud, Market, Registry) |
| `/market/:name` | MarketPage | Chi tiet server tu marketplace |
| `/logs` | LogsPage | Server logs |
| `/activity` | ActivityPage | Activity history (DB mode only) |
| `/settings` | SettingsPage | System settings, bearer keys, OAuth config |
| `/login` | LoginPage | Dang nhap |

---

## 9. Huong dan su dung

### 9.1 Quan ly MCP Servers

**Them server moi (qua Dashboard):**
1. Vao `Servers` -> nhan `Add Server`
2. Chon transport type:
   - **stdio**: Nhap command + args (vi du: `npx`, `["-y", "mcp-server-fetch"]`)
   - **SSE**: Nhap URL endpoint
   - **StreamableHTTP**: Nhap URL endpoint
3. (Optional) Them environment variables
4. Save -> Server tu dong ket noi

**Them server qua config file** (`mcp_settings.json`):
```json
{
  "mcpServers": {
    "my-server": {
      "command": "npx",
      "args": ["-y", "my-mcp-server"],
      "env": {
        "API_KEY": "${MY_API_KEY}"
      }
    }
  }
}
```

**Quan ly server:**
- **Toggle**: Bat/tat server ma khong xoa config
- **Reload**: Restart ket noi (khi server bi loi)
- **Reinstall**: Xoa cache va cai lai (cho npx/uvx servers)

### 9.2 Quan ly Groups

Groups giup to chuc servers cho cac use case khac nhau:

```
Vi du:
- Group "dev-tools": fetch + playwright + github
- Group "data-team": postgres + bigquery + slack
- Group "content": fetch + notion + google-drive
```

**Tao group:**
1. Vao `Groups` -> `Add Group`
2. Dat ten + description
3. Chon servers va filter tools/prompts/resources cho moi server
4. Save

**Ket noi AI client qua group:**
```
http://localhost:3000/mcp/dev-tools
```

### 9.3 Ket noi AI Client

**Claude Desktop** (`claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "mcphub": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer <your-api-key>"
      }
    }
  }
}
```

**Cursor** (Settings -> MCP):
```
URL: http://localhost:3000/mcp
```

**Cac endpoint patterns:**

| Endpoint | Khi nao dung |
|---|---|
| `/mcp` | Truy cap tat ca tools tu moi server |
| `/mcp/{group}` | Chi tools trong group cu the |
| `/mcp/{server}` | Chi tools tu 1 server |
| `/mcp/$smart` | AI tu tim tool phu hop (can cau hinh embedding) |

### 9.4 Bearer Keys (API Keys)

Tao API key de AI client xac thuc:

1. Vao `Settings` -> `Keys`
2. Bat `Enable Bearer Authentication`
3. Nhan `Add Key`
4. Chon access type:
   - **System**: Full access
   - **Groups**: Chi access groups chi dinh
   - **Servers**: Chi access servers chi dinh
5. Copy key (chi hien 1 lan!)
6. Dung trong header: `Authorization: Bearer <key>`

### 9.5 Smart Routing

Cho phep AI client tim tool phu hop bang semantic search:

**Cau hinh (Settings):**
1. Bat Smart Routing
2. Chon embedding provider:
   - **OpenAI**: Can API key
   - **Azure OpenAI**: Can endpoint + API key
   - **Custom**: Tu host embedding model
3. Cho system tao embeddings cho tat ca tool descriptions
4. AI client ket noi qua `/mcp/$smart`

**Cach hoat dong:**
- AI client chi thay 2 meta-tools: `search_tools` va `describe_tool`
- Khi can tool, AI goi `search_tools("tim nha hang")` -> nhan top-K tools phu hop
- AI chon tool va goi `describe_tool("amap.search_poi")` -> nhan full schema
- AI goi tool that

### 9.6 Marketplace

3 nguon cai dat MCP servers:

| Tab | Nguon | Mo ta |
|---|---|---|
| Cloud | MCPRouter | Cloud-hosted servers (khong can cai local) |
| Market | mcphub.app | Community-curated servers |
| Registry | Official MCP Registry | Registry chinh thuc |

**Cai tu Marketplace:**
1. Vao `Market` -> Tim server
2. Nhan `Install`
3. Dien config (API keys, args...)
4. Server tu dong them vao he thong

### 9.7 CLI

```bash
# Dang nhap
mcphub login --url http://localhost:3000 --username admin

# Liet ke servers
mcphub servers list

# Them server
mcphub servers add my-fetch --type stdio --command uvx --arg mcp-server-fetch

# Liet ke tools
mcphub tools list

# Xem chi tiet tool
mcphub tools get fetch_url

# Goi tool
mcphub call fetch_url url=https://example.com --json

# Quan ly groups
mcphub groups list

# Quan ly API keys
mcphub keys list
mcphub keys create --name "ci-key" --access-type system

# Quan ly cache
mcphub cache list
mcphub cache clear my-server
```

---

## 10. Cau hinh Environment Variables

### Bat buoc

| Bien | Mac dinh | Mo ta |
|---|---|---|
| `PORT` | `3000` | Port server |
| `NODE_ENV` | - | `development` hoac `production` |

### Database (Optional)

| Bien | Mac dinh | Mo ta |
|---|---|---|
| `DB_URL` | - | PostgreSQL connection string. Khi set = bat DB mode |
| `USE_DB` | auto | `true`/`false` - override auto-detection |
| `DB_POOL_SIZE` | `10` | Connection pool size |
| `DB_POOL_IDLE_TIMEOUT` | `30000` | Idle timeout (ms) |
| `DB_CONNECTION_TIMEOUT` | `60000` | Connection timeout (ms) |
| `DB_MAX_CONNECTION_RETRIES` | `5` | Max retry khi connect |
| `DB_HEALTH_CHECK_INTERVAL` | `30000` | Health check interval (ms) |

### Authentication

| Bien | Mac dinh | Mo ta |
|---|---|---|
| `ADMIN_PASSWORD` | random | Password admin (chi dung khi tao user lan dau) |
| `JWT_SECRET` | auto-generated | Secret cho JWT token |

### Better Auth (Social Login)

| Bien | Mo ta |
|---|---|
| `BETTER_AUTH_URL` | Base URL cho Better Auth |
| `BETTER_AUTH_ENABLED` | Bat/tat Better Auth |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | GitHub OAuth |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth |
| `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` | Generic OIDC provider |
| `OIDC_DISCOVERY_URL` | OIDC discovery endpoint |

### Khac

| Bien | Mac dinh | Mo ta |
|---|---|---|
| `READONLY` | `false` | Che do chi doc |
| `DISABLE_WEB` | `false` | Tat dashboard, chi chay API |
| `BASE_PATH` | `""` | URL prefix (vi du: `/mcphub`) |
| `INIT_TIMEOUT` | `300000` | Timeout khoi tao MCP servers (ms) |
| `DEBUG` | `false` | Bat debug logging |
| `DISABLE_UPDATE_CHECK` | `false` | Tat kiem tra update |

---

## 11. Luong du lieu chinh

### 11.1 Khoi dong he thong

```
1. Load .env (dotenv)
2. Check DB_URL -> Neu co: khoi tao DB mode
   +-- Connect PostgreSQL
   +-- Create extensions (uuid-ossp, vector)
   +-- Synchronize schema (auto-create tables)
   +-- Migrate data tu mcp_settings.json -> DB (lan dau)
   +-- Switch sang Database DAO
3. Initialize i18n
4. Initialize default admin user (neu chua co)
5. Initialize OAuth provider (neu configured)
6. Initialize OAuth server
7. Setup Express middleware (CORS, auth, rate limiting)
8. Register routes (public + authenticated)
9. Start HTTP server
10. Initialize MCP server connections
    +-- Cho moi server trong config:
    |   +-- Tao transport (stdio/SSE/HTTP)
    |   +-- Connect toi MCP server
    |   +-- List tools/prompts/resources
    |   +-- Cache metadata
    +-- Initialize smart routing (neu enabled)
11. Serve frontend static files (neu co build)
```

### 11.2 AI Client ket noi va goi tool

```
1. Client mo SSE connection: GET /mcp
2. Auth middleware xac thuc (bearer key / OAuth / JWT)
3. sseService tao SessionContext
   +-- Tao transport
   +-- Gan group context
   +-- Tao MCP server instance cho session
4. Client gui tool call request
5. mcpService xu ly:
   +-- Tim server chua tool
   +-- Check tool enabled & group permission
   +-- Forward request qua server transport
   +-- Nhan response tu MCP server
   +-- Compress neu can
   +-- Log activity
6. Tra ket qua cho client qua SSE
```

### 11.3 Dashboard them server moi

```
1. User nhan "Add Server" tren Dashboard
2. Frontend POST /servers voi config
3. authController verify JWT token
4. serverController validate input
5. ServerDao save config (file hoac DB)
6. mcpService khoi tao ket noi moi
   +-- Tao transport
   +-- Connect toi MCP server
   +-- Discover tools/prompts/resources
7. Tra ve server info cho frontend
8. ServerContext trigger refresh -> UI cap nhat
```

---

## 12. Deployment

### Docker

```bash
# Basic
docker run -p 3000:3000 -v ./data:/app/data samanhappy/mcphub

# Voi custom config
docker run -p 3000:3000 \
  -v ./mcp_settings.json:/app/mcp_settings.json \
  -v ./data:/app/data \
  -e ADMIN_PASSWORD=secure-password \
  samanhappy/mcphub

# Voi PostgreSQL
docker run -p 3000:3000 \
  -e DB_URL=postgresql://user:pass@host:5432/mcphub \
  -e ADMIN_PASSWORD=secure-password \
  samanhappy/mcphub
```

### Development

```bash
# Cai dependencies
pnpm install

# Tao .env
cp .env.example .env
# Sua DB_URL neu dung PostgreSQL

# Chay dev (backend + frontend hot-reload)
pnpm dev

# Hoac chay rieng
pnpm backend:dev    # Backend tren port 3000
pnpm frontend:dev   # Frontend tren port 5173

# Build production
pnpm build
pnpm start

# Test
pnpm test
pnpm test:coverage
```
