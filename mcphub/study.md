# MCPHub — tài liệu nghiên cứu dự án

> Tài liệu này mô tả **mã nguồn đang có trong repository hiện tại**, không mặc định rằng mọi tính năng xuất hiện trong tài liệu upstream đều đã được nối vào runtime của nhánh này. Nguồn đối chiếu chính là `src/`, `frontend/src/`, `package.json`, cấu hình mẫu và test.

## Mục lục

1. [MCPHub giải quyết bài toán gì?](#1-mcphub-giải-quyết-bài-toán-gì)
2. [Kết luận nhanh về nhánh hiện tại](#2-kết-luận-nhanh-về-nhánh-hiện-tại)
3. [Công nghệ và mô hình tiến trình](#3-công-nghệ-và-mô-hình-tiến-trình)
4. [Kiến trúc tổng thể](#4-kiến-trúc-tổng-thể)
5. [Cấu trúc repository](#5-cấu-trúc-repository)
6. [Luồng khởi động và dừng hệ thống](#6-luồng-khởi-động-và-dừng-hệ-thống)
7. [Cấu hình và mô hình dữ liệu](#7-cấu-hình-và-mô-hình-dữ-liệu)
8. [Data Access Layer: file mode và database mode](#8-data-access-layer-file-mode-và-database-mode)
9. [Kết nối upstream MCP server](#9-kết-nối-upstream-mcp-server)
10. [MCP gateway và quản lý session](#10-mcp-gateway-và-quản-lý-session)
11. [Tool, prompt, resource và group](#11-tool-prompt-resource-và-group)
12. [Xác thực, phân quyền và chế độ chỉ đọc](#12-xác-thực-phân-quyền-và-chế-độ-chỉ-đọc)
13. [Hosted mode](#13-hosted-mode)
14. [REST API và MCP endpoint](#14-rest-api-và-mcp-endpoint)
15. [OpenAPI adapter](#15-openapi-adapter)
16. [Frontend](#16-frontend)
17. [CLI](#17-cli)
18. [Logging, health check và activity](#18-logging-health-check-và-activity)
19. [Chạy local, build, test và deploy](#19-chạy-local-build-test-và-deploy)
20. [Các luồng nghiệp vụ quan trọng](#20-các-luồng-nghiệp-vụ-quan-trọng)
21. [Bảo mật và vận hành](#21-bảo-mật-và-vận-hành)
22. [Troubleshooting](#22-troubleshooting)
23. [Lộ trình đọc code](#23-lộ-trình-đọc-code)
24. [Thuật ngữ](#24-thuật-ngữ)

---

## 1. MCPHub giải quyết bài toán gì?

Model Context Protocol (MCP) chuẩn hóa cách ứng dụng AI khám phá và gọi các khả năng bên ngoài như tool, prompt và resource. Khi mỗi AI client phải tự kết nối với nhiều MCP server, việc cấu hình, phân quyền, theo dõi trạng thái và đồng bộ danh sách tool nhanh chóng trở nên khó quản lý.

MCPHub đứng giữa AI client và các upstream server:

```text
AI client / MCP client / CLI
              |
              | MCP qua Streamable HTTP hoặc SSE cũ
              v
        +-------------+
        |   MCPHub    |
        |-------------|
        | Auth        |
        | Routing     |
        | Session     |
        | REST API    |
        | Web UI      |
        +------+------+
               |
       +-------+--------+----------+
       |                |          |
       v                v          v
  stdio server      remote MCP   OpenAPI API
  (npx/uvx/...)     (SSE/HTTP)   -> MCP tools
```

Vai trò chính của MCPHub:

- Quản lý tập trung cấu hình và vòng đời nhiều upstream server.
- Gom tool, prompt và resource vào một MCP endpoint thống nhất.
- Giới hạn phạm vi bằng server, group, user visibility và bearer-key scope.
- Cho phép bật/tắt, reload, reinstall và sửa mô tả capability khi hệ thống đang chạy.
- Cung cấp dashboard, REST API, CLI và OpenAPI facade trên cùng backend.
- Hỗ trợ chạy độc lập hoặc làm data plane trong mô hình hosted.

## 2. Kết luận nhanh về nhánh hiện tại

Đây là các nhận định quan trọng nhất trước khi đọc sâu:

- Runtime là **một tiến trình Node.js + Express**, không phải microservice.
- Backend dùng TypeScript ESM; frontend dùng React 19, Vite 6 và Tailwind CSS 4.
- File mode lưu trạng thái trong một file `mcp_settings.json`; database mode dùng PostgreSQL + TypeORM.
- Upstream hỗ trợ bốn kiểu: `stdio`, `sse`, `streamable-http`, `openapi`.
- Downstream hỗ trợ Streamable HTTP ở `/mcp/...` và SSE kiểu cũ ở `/sse/...` + `/messages`.
- `mcpService.ts` là lõi quản lý upstream và xử lý capability; `sseService.ts` là lõi session/transport phía client.
- Redis chỉ được dùng cho subscriber sự kiện trong **hosted mode**, không phải cache chung của standalone mode.
- `better-sqlite3`, `pgvector`, các type OAuth/Better Auth và một số cấu hình smart routing vẫn còn trong dependency/type/schema, nhưng nhánh hiện tại **không có runtime service độc lập** cho Better Auth, OAuth authorization server hoặc vector smart routing.
- `src/utils/oauthBearer.ts` hiện trả `null` cho mọi phương thức resolve OAuth token. Không nên mô tả OAuth bearer downstream là đã hoạt động đầy đủ.
- CLI vẫn dùng `/mcp/$smart` làm route mặc định cho lệnh `call`, nhưng code backend hiện không có `search_tools`/`describe_tool` hay vector search service. Cần kiểm thử hoặc bổ sung implementation trước khi coi `$smart` là semantic routing hoàn chỉnh.
- Test là Jest + `ts-jest`; ngưỡng coverage toàn cục hiện để `0`, nên “test pass” không đồng nghĩa coverage cao.

## 3. Công nghệ và mô hình tiến trình

### 3.1 Backend

| Thành phần | Vai trò thực tế |
|---|---|
| Node.js | Runtime; `package.json` chấp nhận Node 18 hoặc từ 20 trở lên |
| TypeScript | Backend strict mode, module `NodeNext`, output vào `dist/` |
| Express 4 | HTTP server, middleware và routing |
| `@modelcontextprotocol/sdk` | MCP client/server, transport stdio/SSE/Streamable HTTP |
| TypeORM + `pg` | PostgreSQL data layer trong database mode |
| Kysely / `postgres` | Có trong dependency; không phải đường truy cập dữ liệu chính của phần CRUD hiện tại |
| Zod | Validation/schema ở một số luồng |
| `express-validator` | Validation endpoint đăng nhập/đăng ký |
| JWT + bcrypt/bcryptjs | Phiên dashboard và mật khẩu local |
| Redis client | Nhận event invalidation/update trong hosted mode |
| Axios/Undici/fetch | Gọi API ngoài, marketplace, control plane và upstream HTTP |

### 3.2 Frontend

| Thành phần | Vai trò |
|---|---|
| React 19 | Component UI |
| React Router 7 | Routing SPA |
| Vite 6 | Dev server và production build |
| Tailwind CSS 4 | Styling |
| Radix/shadcn utilities | UI primitive |
| i18next | Đa ngôn ngữ |

### 3.3 Công cụ phát triển

- Package manager: pnpm 10.12.4.
- Test: Jest 30, `ts-jest`, Supertest.
- Lint/format: ESLint 9, Prettier 3.
- Container: Docker image nền Python 3.13 slim, cài Node.js 22, pnpm và `uv/uvx`.
- Một package tạo cả server (`dist/index.js`) và CLI (`bin/cli.js`).

### 3.4 Mô hình tiến trình

Standalone MCPHub chạy trong một process:

```text
Node process
├─ Express HTTP server
├─ upstream MCP Client[]
│  ├─ child process cho mỗi server stdio
│  └─ HTTP connection cho server SSE/Streamable HTTP
├─ downstream MCP Server theo session
├─ in-memory server/capability/session/log cache
├─ optional PostgreSQL connection pool
└─ optional Redis subscriber trong hosted mode
```

Không có worker queue hoặc scheduler phân tán trong standalone path. Khi scale nhiều replica, các cache/session trong bộ nhớ không tự chia sẻ; hosted event subscriber chỉ giải quyết một số sự kiện đồng bộ được định nghĩa riêng.

## 4. Kiến trúc tổng thể

```text
                         Management plane
 Browser ──> React UI ──> /api/* ──> controller ──> service ──> DAO
                                          |                       |
 CLI ─────────────────────────────────────+                  JSON/Postgres

                           MCP data plane
 MCP client ──> /mcp/* hoặc /sse/* ──> sseService
                                          |
                                  downstream MCP Server
                                          |
                                      mcpService
                          +---------------+---------------+
                          |               |               |
                       stdio MCP       remote MCP       OpenAPI API
```

Phân lớp backend:

1. `routes`: ánh xạ method/path đến controller.
2. `middlewares`: parse body, i18n, auth, user context, rate limit.
3. `controllers`: validate request, trả HTTP response, gọi service/DAO.
4. `services`: nghiệp vụ, lifecycle upstream, MCP request handling, hosted integration.
5. `dao`: interface truy cập dữ liệu và implementation file/PostgreSQL.
6. `db`: TypeORM entities, repositories, connection và retry/health logic.
7. `utils`: helper dùng chung.

## 5. Cấu trúc repository

```text
mcphub/
├─ src/
│  ├─ index.ts                 # boot process, signal/error handler, DB/hosted init
│  ├─ server.ts                # AppServer, Express lifecycle, MCP routes, static UI
│  ├─ routes/index.ts          # toàn bộ REST route
│  ├─ controllers/             # HTTP handlers
│  ├─ services/                # MCP core, hosted, log, template, market...
│  ├─ clients/openapi.ts       # biến OpenAPI operation thành callable client
│  ├─ middlewares/             # auth, user context, i18n, JSON parser
│  ├─ config/                  # config file, JWT, DAO config
│  ├─ dao/                     # abstract/file/database DAO
│  ├─ db/
│  │  ├─ connection.ts         # TypeORM DataSource và retry
│  │  ├─ entities/             # database schema
│  │  └─ repositories/         # repository wrapper
│  ├─ models/User.ts           # bootstrap user và model helper
│  ├─ types/index.ts           # schema/type trung tâm
│  ├─ utils/                   # path, rate limit, proxy, serialization...
│  ├─ cli/                     # CLI dispatcher, profile, HTTP client, commands
│  └─ scripts/                 # migration/demo script
├─ frontend/
│  ├─ src/App.tsx              # provider tree và SPA routes
│  ├─ src/pages/               # màn hình nghiệp vụ
│  ├─ src/components/          # form, card, layout, UI primitives
│  ├─ src/contexts/            # auth/server/settings/theme/toast state
│  ├─ src/hooks/               # data-fetching hooks
│  ├─ src/services/            # API wrappers
│  └─ vite.config.ts           # build/proxy config
├─ tests/                      # controller/service/DAO/CLI/integration/frontend tests
├─ docs/                       # tài liệu Mintlify tiếng Anh/Trung
├─ bin/cli.js                  # executable package
├─ mcp_settings.json           # dữ liệu mặc định của file mode
├─ servers.json                # local marketplace catalog
├─ package.json
├─ Dockerfile
├─ docker-compose.db.yml
└─ nginx.conf.example
```

Các file nên đọc đầu tiên:

- `src/index.ts`: biết hệ thống boot ra sao.
- `src/server.ts`: biết route MCP được mount khi nào.
- `src/routes/index.ts`: bản đồ REST API.
- `src/types/index.ts`: hiểu cấu hình và domain object.
- `src/services/mcpService.ts`: lõi upstream/capability.
- `src/services/sseService.ts`: lõi downstream/session/auth scope.
- `src/dao/DaoFactory.ts`: biết dữ liệu đang đi vào file hay DB.

## 6. Luồng khởi động và dừng hệ thống

### 6.1 Entry point

`src/index.ts` thực hiện theo thứ tự:

1. Nạp `reflect-metadata` cho TypeORM.
2. Tạo `AppServer`.
3. Đăng ký handler cho `uncaughtException`, `unhandledRejection`, `SIGTERM`, `SIGINT`.
4. Nếu có `HTTP_PROXY`/`HTTPS_PROXY`, bọc global `fetch` bằng proxy-aware fetch và che credential khi log.
5. Quyết định database mode:

   ```ts
   useDatabase = USE_DB đã được đặt
     ? USE_DB === 'true'
     : Boolean(DB_URL)
   ```

6. Nếu dùng DB, gọi `initializeDatabaseMode()`; boot dừng với exit code 1 nếu thất bại.
7. Hydrate cache system config.
8. Khởi chạy hosted event subscriber ở background; lỗi subscriber chỉ warning, không làm standalone boot thất bại.
9. Gọi `appServer.initialize()`.
10. Gọi `appServer.start()` để listen trên `PORT`.

### 6.2 `AppServer.initialize()`

Trình tự chính:

1. Khởi tạo i18n.
2. Tạo user `admin` nếu chưa có user nào.
3. Mount middleware chung.
4. Mount REST routes.
5. Khởi tạo upstream server bất đồng bộ bằng `initUpstreamServers()`.
6. Sau khi upstream init thành công, mount route MCP/SSE.
7. Cuối promise, tìm `frontend/dist` và serve SPA; nếu `DISABLE_WEB=true` hoặc không có build thì chỉ chạy API.

Hệ quả quan trọng: process có thể đã listen nhưng route MCP và frontend được hoàn thiện theo lifecycle init upstream. Khi chẩn đoán “API sống nhưng `/mcp` chưa dùng được”, cần xem log khởi tạo upstream.

### 6.3 Global error handling

- Lỗi DB được nhận diện là retryable thì process cố tiếp tục.
- Lỗi fatal khác được đếm trong cửa sổ 60 giây.
- Từ 5 lỗi fatal liên tiếp trong cửa sổ này, process thoát code 1.
- Cơ chế này giảm crash vì lỗi rời rạc nhưng cũng có thể che lỗi lập trình đơn lẻ; production cần thu log đầy đủ.

### 6.4 Graceful shutdown

Khi nhận `SIGTERM` hoặc `SIGINT`:

1. Dừng Redis hosted subscriber.
2. Ngừng nhận HTTP connection mới.
3. Cleanup mọi upstream MCP client và child process.
4. Đóng PostgreSQL connection nếu database mode bật.
5. Thoát process.

## 7. Cấu hình và mô hình dữ liệu

### 7.1 File cấu hình

Mặc định MCPHub đọc `mcp_settings.json`; đổi đường dẫn bằng `MCPHUB_SETTING_PATH`. Trong file mode, đây không chỉ là server config mà là kho trạng thái tổng hợp:

```json
{
  "mcpServers": {},
  "users": [],
  "groups": [],
  "systemConfig": {},
  "userConfigs": {},
  "bearerKeys": [],
  "prompts": [],
  "resources": []
}
```

Type `McpSettings` còn có `oauthClients` và `oauthTokens` để tương thích schema cũ, nhưng runtime OAuth authorization server không được mount trong nhánh này.

### 7.2 Biến môi trường trong giá trị cấu hình

`replaceEnvVars()` thay cả hai dạng:

- `${VARIABLE}`
- `$VARIABLE`

Việc thay thế chạy đệ quy với object/array và trim chuỗi. Biến không tồn tại trở thành chuỗi rỗng, vì vậy typo secret có thể làm upstream auth lỗi mà không có lỗi parse config.

Ví dụ an toàn hơn việc ghi secret trực tiếp:

```json
{
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "${GITHUB_TOKEN}"
      }
    }
  }
}
```

### 7.3 `ServerConfig`

Các trường quan trọng:

| Trường | Ý nghĩa |
|---|---|
| `type` | `stdio`, `sse`, `streamable-http`, `openapi` |
| `command`, `args`, `env` | Cấu hình child process cho stdio |
| `url`, `headers` | Endpoint và header cho remote MCP |
| `passthroughHeaders` | Header lấy từ downstream request và chuyển tiếp lên upstream |
| `enabled` | Có khởi tạo server hay không |
| `owner` | Chủ sở hữu; mặc định thường là `admin` |
| `visibility` | `private`, `public`, hoặc `group`; `group` hiện được ghi chú là reserved |
| `tools`, `prompts`, `resources` | Enable state và description override theo capability |
| `options` | `timeout`, `resetTimeoutOnProgress`, `maxTotalTimeout` |
| `enableKeepAlive`, `keepAliveInterval` | Ping định kỳ cho remote connection |
| `proxy` | Bọc stdio bằng proxychains4 trên Linux/macOS |
| `openapi` | URL/schema/security/passthrough header của OpenAPI adapter |
| `oauth` | Schema tương thích cho upstream OAuth; cần kiểm tra integration trước khi dùng |

### 7.4 Ví dụ theo transport

STDIO:

```json
{
  "fetch": {
    "type": "stdio",
    "command": "uvx",
    "args": ["mcp-server-fetch"],
    "enabled": true,
    "options": { "timeout": 60000 }
  }
}
```

Streamable HTTP:

```json
{
  "remote": {
    "type": "streamable-http",
    "url": "https://example.com/mcp",
    "headers": { "Authorization": "Bearer ${UPSTREAM_TOKEN}" },
    "passthroughHeaders": ["x-request-id"]
  }
}
```

SSE cũ:

```json
{
  "legacy": {
    "type": "sse",
    "url": "https://example.com/sse",
    "enableKeepAlive": true,
    "keepAliveInterval": 60000
  }
}
```

OpenAPI inline schema:

```json
{
  "pet-api": {
    "type": "openapi",
    "openapi": {
      "schema": { "openapi": "3.0.3", "info": {}, "paths": {} },
      "security": { "type": "none" }
    }
  }
}
```

## 8. Data Access Layer: file mode và database mode

### 8.1 Factory pattern

`DaoFactory` cung cấp các DAO:

- User
- Server
- Group
- SystemConfig
- UserConfig
- BearerKey
- BuiltinPrompt
- BuiltinResource
- Activity (có ý nghĩa trong DB mode)

`initializeDaoFactory()` chọn:

- `JsonFileDaoFactory` trong file mode.
- `DatabaseDaoFactory` trong database mode.

Controller/service gọi accessor như `getServerDao()` thay vì biết storage cụ thể.

### 8.2 File mode

- Dữ liệu persist vào `mcp_settings.json` qua các DAO file và `JsonFileBaseDao`.
- `config/index.ts` có cache toàn bộ settings để tránh đọc file lặp lại.
- Save merge dữ liệu theo user context rồi ghi JSON format 2-space.
- Phù hợp local/single-node.
- Không có transaction thật; nhiều process cùng ghi một file có nguy cơ lost update.
- `better-sqlite3` là dependency nhưng không phải persistence backend chính của cấu hình trong nhánh này.

### 8.3 Database mode

Entity hiện có:

| Entity | Nội dung |
|---|---|
| `User` | tài khoản local và quyền admin |
| `UserConfig` | cấu hình riêng người dùng |
| `Server` | cấu hình MCP/OpenAPI server |
| `Group` | nhóm và filter capability |
| `SystemConfig` | cấu hình hệ thống |
| `BearerKey` | API key và scope |
| `BuiltinPrompt` | prompt do MCPHub định nghĩa |
| `BuiltinResource` | static resource do MCPHub định nghĩa |
| `Activity` | lịch sử gọi tool |

Khởi tạo DB:

- Chạy `CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`.
- TypeORM đang đặt `synchronize: true`.
- Có helper đăng ký PostgreSQL `vector` type, nhưng entity vector-search không tồn tại trong nhánh này.
- Có retry, connection timeout, pool size và health check cấu hình bằng env.

Lưu ý production: `synchronize: true` tiện cho phát triển nhưng thay schema tự động. Hệ thống quan trọng nên chuyển sang migration được version hóa trước khi scale dữ liệu.

### 8.4 Chuyển file sang DB

`src/utils/migration.ts` và `src/scripts/migrate-to-database.ts` thực hiện đường migration. Nên:

1. Backup `mcp_settings.json`.
2. Khởi tạo PostgreSQL sạch.
3. Đặt `DB_URL` và secret.
4. Chạy migration/boot một lần.
5. Kiểm tra số user, server, group, key và system config.
6. Kiểm thử login, route group và một tool call trước khi bỏ file cũ.

## 9. Kết nối upstream MCP server

### 9.1 Trạng thái runtime

Mỗi `ServerInfo` chứa:

- `name`, `version`, `instructions`.
- `status`: `connecting`, `connected`, `disconnected`, `oauth_required`.
- `error`, `createTime`, `enabled`.
- cache `tools`, `prompts`, `resources`.
- MCP `client`, `transport`, hoặc `openApiClient`.
- request options, timer keep-alive và config gốc.

### 9.2 Tạo transport

`createTransportFromConfig()` chọn theo thứ tự:

1. `type === 'streamable-http'` → `StreamableHTTPClientTransport`.
2. Có `url` → `SSEClientTransport`.
3. Có `command` và `args` → `StdioClientTransport`.
4. Không khớp → throw `Unable to create transport`.

Điểm cần nhớ: một config ghi `type: sse` nhưng thiếu `url`, hoặc `type: stdio` nhưng thiếu `args`, sẽ không tạo được transport.

### 9.3 STDIO

- Child process chạy với `cwd = process.cwd()`.
- Env là `process.env` merge với `conf.env` đã expand.
- `PATH` được giữ lại.
- `UV_DEFAULT_INDEX` và `npm_config_registry` có thể được inject từ system config.
- `stderr` child process được pipe vào log với prefix tên server.
- Reinstall `uvx` inject refresh flag; reinstall `npx` xóa cache trước khi reconnect.
- Cleanup dùng `tree-kill` và grace period để tránh child process mồ côi.

### 9.4 Remote HTTP/SSE

- Header tĩnh được expand từ env.
- Có thể dùng proxy từ `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`.
- `passthroughHeaders` cho phép truyền có chọn lọc header downstream lên upstream.
- Streamable HTTP gặp HTTP 4xx có thể recreate transport và retry một lần.
- SSE có cơ chế reconnect tương tự khi call lỗi.

### 9.5 Capability discovery và cache

Sau connect, MCPHub lấy danh sách tool/prompt/resource, chuẩn hóa schema và lưu trong `ServerInfo`. Tên tool downstream thường được namespace:

```text
<serverName><nameSeparator><upstreamToolName>
```

`nameSeparator` mặc định là `-`. Trường `$schema` bị bỏ khỏi input schema trước khi cache để đáp ứng schema downstream ổn định hơn.

Khi server hoặc capability thay đổi, MCPHub phát notification `listChanged` tới các downstream session đang mở.

## 10. MCP gateway và quản lý session

### 10.1 Hai transport downstream

Streamable HTTP:

```text
POST   /mcp/:group?
GET    /mcp/:group?
DELETE /mcp/:group?
```

Legacy SSE:

```text
GET  /sse/:group?
POST /messages
```

Cả hai có biến thể user-scoped:

```text
/:user/mcp/:group?
/:user/sse/:group?
/:user/messages
```

Tất cả route MCP đều qua rate limiter và `sseUserContextMiddleware`.

### 10.2 Session context

`sseService.ts` lưu session trong memory:

```ts
interface SessionContext {
  transport: SSEServerTransport | WebStandardStreamableHTTPServerTransport;
  group: string;
  needsInitialization?: boolean;
  hostedAuth?: HostedAuthContext;
}
```

Map session không persist qua restart và không dùng chung giữa replica. Load balancer nhiều replica phải sticky session hoặc có thiết kế session external riêng.

### 10.3 Streamable HTTP lifecycle

Luồng khái quát:

1. Client gửi initialize request.
2. Auth bearer được kiểm tra và route/group được suy ra.
3. MCPHub tạo session ID và transport nếu chưa có.
4. Tạo downstream `Server` bằng `createMcpServer()`.
5. Gắn handler list/call/read capability.
6. Các request sau dùng MCP session header để tìm transport cũ.
7. Session không tồn tại trả lỗi `-32001` và yêu cầu initialize lại.
8. `DELETE` đóng session/transport.

### 10.4 Downstream MCP Server

Mỗi session đăng ký handler cho:

- `tools/list`
- `tools/call`
- `prompts/list`
- `prompts/get`
- `resources/list`
- `resources/templates/list`
- `resources/read`

Server quảng bá capability `listChanged` cho tool, prompt và resource; đồng thời có capability liên quan MCP Apps.

## 11. Tool, prompt, resource và group

### 11.1 Tool list

Khi client gọi `tools/list`:

1. Xác định group của session.
2. Lọc server theo user visibility và group.
3. Bỏ server disabled/disconnected không phù hợp.
4. Lọc tool theo `ServerConfig.tools`.
5. Lọc tiếp theo cấu hình server trong group.
6. Áp dụng description override.
7. Project tên/schema cho downstream và MCP Apps.

### 11.2 Tool call

Khi gọi tool:

1. Lấy group, username, key và source IP từ request context.
2. Resolve tool tới server đích.
3. Kiểm tra tool có tồn tại, enabled và được phép trên route.
4. Trong hosted mode, kiểm tra entitlement và reserve credit.
5. Với OpenAPI server, gọi `openApiClient`; với MCP server, gọi `client.callTool`.
6. Nếu remote transport lỗi có thể reconnect/retry.
7. Ghi activity với input/output gốc nếu DB mode.
8. Nén text result nếu cấu hình bật.
9. Settle hosted credit theo success/latency.
10. Trả MCP result.

`call_tool` là meta-call đặc biệt: request chứa `toolName` và nested `arguments`, sau đó backend tìm server sở hữu tool.

### 11.3 Tool result compression

Mặc định:

```json
{
  "enabled": false,
  "minTokens": 2000,
  "maxOutputTokens": 1200,
  "strategy": "auto"
}
```

Strategy: `auto`, `json`, `log`, `search`, `diff`, `text`.

Chỉ text block của successful result được xét nén; non-text block và error result được giữ nguyên. Activity logger ghi kết quả upstream trước compression để operator vẫn xem được dữ liệu đầy đủ.

### 11.4 Prompt và resource

Có hai nguồn:

- Capability lấy từ upstream MCP server.
- Built-in prompt/resource lưu trong file hoặc DB.

Built-in prompt/resource có CRUD riêng trên `/api/prompts` và `/api/resources`. Group có thể giới hạn tool, prompt và resource độc lập theo từng server.

### 11.5 Group

`IGroup` có id, name, description, owner và danh sách server config. Mỗi server trong group có thể chỉ expose một tập capability.

Ví dụ ý tưởng:

```json
{
  "name": "dev-team",
  "description": "Công cụ phát triển",
  "servers": [
    {
      "name": "github",
      "tools": ["search_code", "get_file"]
    },
    {
      "name": "fetch",
      "tools": "all"
    }
  ]
}
```

Client nối `/mcp/dev-team` sẽ chỉ thấy dữ liệu sau toàn bộ lớp filter. Không nên coi group là auth boundary duy nhất; bearer scope và user visibility vẫn phải đúng.

### 11.6 Context footprint cost

`contextCostService.ts` tính cost định nghĩa capability theo server/group. Endpoint:

- `GET /api/cost/servers`
- `GET /api/cost/groups`

Mục tiêu là ước lượng lượng context mà tool definition tiêu thụ trước khi model thực sự gọi tool.

## 12. Xác thực, phân quyền và chế độ chỉ đọc

### 12.1 Dashboard API auth

Middleware `/api` bỏ qua auth chỉ cho `/auth/login`; các path khác đi qua `auth` và `userContextMiddleware`.

Thứ tự chính trong `auth`:

1. Kiểm tra `READONLY`.
2. Đọc system routing config.
3. Thử static bearer key.
4. Nếu bearer hợp lệ và là system key `accessType: all`, tạo admin context.
5. Nếu không, đọc JWT từ `x-auth-token` hoặc query `token`.
6. Nếu không có token và `skipAuth=true` trên dashboard API, tạo user giả `guest` có admin.
7. Verify JWT, gắn payload user vào request.

Bearer key scope hẹp hoặc user key **không được** dùng để bypass management API.

### 12.2 Local account

- `/api/auth/login` cấp JWT.
- `/api/auth/register` yêu cầu password tối thiểu 6 ký tự.
- `/api/auth/change-password` yêu cầu JWT và current password.
- Khi chưa có user, `initializeDefaultUser()` tạo `admin`.
- `ADMIN_PASSWORD` chỉ dùng lúc bootstrap; nếu không có, password ngẫu nhiên được log ra.
- Password lưu dạng hash bcrypt.

### 12.3 JWT

- Header chuẩn của dashboard trong code là `x-auth-token`, không phải `Authorization: Bearer JWT`.
- Có fallback query `?token=...`, hữu ích với một số stream nhưng dễ lộ qua access log/history.
- `JWT_SECRET` không đặt sẽ được sinh ngẫu nhiên; restart làm token cũ mất hiệu lực.
- Production phải dùng secret dài, ổn định và lưu trong secret manager.

### 12.4 Bearer key cho MCP

`BearerKeyAccessType`:

- `all`
- `groups`
- `servers`
- `custom`

Key có `kind: system | user`, owner và allow-list group/server. Scope MCP được enforce trong `sseService.ts`. Nếu không có enabled key và bearer auth không được cấu hình theo cách khác, static-key validation không chặn request theo đường đó; cần kiểm thử security config trước khi expose Internet.

Tên bearer header mặc định là `Authorization`, có thể đổi bằng `systemConfig.routing.bearerAuthHeaderName` để dành `Authorization` cho passthrough upstream.

### 12.5 `skipAuth` khác `enableBearerAuth`

- `routing.skipAuth`: bỏ login dashboard, tạo guest admin cho management API.
- `routing.enableBearerAuth`: bật việc kiểm tra static bearer key.

Hai cờ phục vụ hai lớp khác nhau. Bật `skipAuth` không phải cách đúng để mở MCP endpoint công khai.

### 12.6 READONLY

Khi `READONLY=true`:

- GET được phép.
- Path bắt đầu `/tools/` được phép để vẫn gọi tool.
- Mutation management khác trả 403.

Readonly là guard ứng dụng, không thay thế database permission hoặc network policy.

### 12.7 OAuth và Better Auth: trạng thái thực tế

Repository còn type, field cấu hình, dependency và tài liệu cho OAuth/Better Auth. Tuy nhiên trong nhánh hiện tại:

- Không có `oauthServerController`, `oauthService`, `oauthServerService` hay `betterAuth.ts` trong source tree.
- `routes/index.ts` không mount `/oauth/*`, metadata OAuth hoặc Better Auth handler.
- `resolveOAuthUserFromToken()` trong `oauthBearer.ts` luôn trả `null`.

Vì vậy không nên bật cấu hình rồi kỳ vọng flow hoạt động. Nếu cần các tính năng này, phải port implementation tương ứng hoặc checkout revision có runtime đầy đủ, sau đó thêm integration test.

## 13. Hosted mode

Hosted mode bật khi:

```env
HUB_MODE=hosted
```

Đây là lớp bổ sung để MCPHub làm data plane dưới một control plane.

### 13.1 Hosted API key

- Prefix key: `mcphub-sk`.
- `sseService` nhận bearer và gọi control plane để validate.
- Auth context chứa user ID, API-key ID/prefix, subscription projection và tool allowance.
- Cache auth mặc định TTL 30 giây, có stale window để giảm outage tức thời.

### 13.2 Credit lifecycle

Trước tool call:

1. `assertHostedToolAllowed()` kiểm tra entitlement.
2. `reserveHostedToolCall()` reserve credit ở control plane.

Sau tool call:

1. Gửi success/failure, latency và request/response summary.
2. `settleHostedToolCall()` hoàn tất accounting.

### 13.3 Control plane API

Data plane gọi các internal endpoint để:

- Validate API key.
- Lấy user state.
- Reserve credit.
- Settle credit.

Request nội bộ ký HMAC-SHA256 bằng `INTERNAL_API_SECRET`; secret phải ít nhất 32 ký tự. Signature bao gồm timestamp, method, path và body canonicalized; replay window là 5 phút.

### 13.4 Event subscriber

`startHostedEventSubscriber()` chỉ hoạt động theo cấu hình hosted transport và Redis URL. Kênh mặc định:

```text
mcphub:hosted-events
```

Event hợp lệ cập nhật/invalidate auth state cache. Redis lỗi lúc boot được chạy background và chỉ warning; cần monitoring riêng để phát hiện data plane đang dùng stale cache.

### 13.5 Internal endpoints

- `POST /internal/v1/events`: webhook event ingress, có HMAC và rate limit.
- `GET /internal/v1/hosted/runtime-catalog`: catalog server/tool runtime cho control plane.

Không expose các endpoint này trực tiếp ra Internet nếu không có reverse-proxy policy chặt.

## 14. REST API và MCP endpoint

Tất cả management path dưới đây thực tế có prefix `${BASE_PATH}/api`; bảng viết `/api` để dễ đọc.

### 14.1 Public/system

| Method | Path | Mô tả |
|---|---|---|
| GET | `/health` | Process, DB và upstream status |
| GET | `/config` | Runtime config cho frontend |
| GET | `/public-config` | Public bootstrap config |
| GET | `/.well-known/mcp-marketplace` | Marketplace metadata nếu discovery bật |
| GET | `/discovery/*` | Public catalog discovery; mặc định tắt |
| GET | `/api/openapi.json` | OpenAPI facade toàn hệ thống |
| GET | `/api/:name/openapi.json` | OpenAPI facade theo group/name |
| GET/POST | `/api/tools/:server/:tool` | Execute tool theo kiểu OpenAPI |

Lưu ý: OpenAPI generation/execution được mount trực tiếp trước router `/api`; hãy xem controller để biết auth expectation khi deploy.

### 14.2 Auth

| Method | Path |
|---|---|
| POST | `/api/auth/login` |
| POST | `/api/auth/register` |
| GET | `/api/auth/user` |
| POST | `/api/auth/change-password` |

### 14.3 Server và capability

| Method | Path | Mục đích |
|---|---|---|
| GET/POST | `/api/servers` | List/create |
| POST | `/api/servers/batch` | Tạo nhiều server |
| GET/PUT/DELETE | `/api/servers/:name` | Read/update/delete |
| POST | `/api/servers/:name/toggle` | Bật/tắt |
| POST | `/api/servers/:name/reload` | Reconnect |
| POST | `/api/servers/:name/reinstall` | Clear package cache + reconnect |
| POST | `/api/servers/:server/tools/:tool/toggle` | Bật/tắt tool |
| PUT/DELETE | `/api/servers/:server/tools/:tool/description` | Override/reset description |
| POST | `/api/servers/:server/prompts/:prompt/toggle` | Bật/tắt prompt |
| PUT/DELETE | `/api/servers/:server/prompts/:prompt/description` | Override/reset prompt description |
| POST | `/api/servers/:server/resources/:uri/toggle` | Bật/tắt resource |
| PUT/DELETE | `/api/servers/:server/resources/:uri/description` | Override/reset resource description |
| POST | `/api/tools/call/:server` | Gọi tool qua REST management API |

### 14.4 Group, user, key

| Nhóm | Endpoint chính |
|---|---|
| Group | `/api/groups`, batch create, add/remove server, batch server config, tool filter |
| User | `/api/users`, `/api/users/:username`, `/api/users-stats` |
| Bearer key | `/api/auth/keys`, `/api/auth/keys/:id` |

### 14.5 Khác

- Activity: `/api/activities*`.
- Logs: `/api/logs`, `/api/logs/stream`.
- Built-in prompt: `/api/prompts*`.
- Built-in resource: `/api/resources*`.
- Template import/export: `/api/templates/*`.
- MCPB upload: `/api/mcpb/upload`.
- Market/cloud/registry catalog: `/api/market/*`, `/api/cloud/*`, `/api/registry/*`.
- Cost: `/api/cost/servers`, `/api/cost/groups`.
- Settings: `/api/settings`, `/api/system-config`.
- Export: `/api/mcp-settings/export`.
- Cache: `/api/cache/clear`.
- Changelog: `/api/changelog/update-info`.

## 15. OpenAPI adapter

OpenAPI server không tạo MCP transport. MCPHub parse schema và biến operation thành tool.

Luồng:

```text
OpenAPI URL/schema
      |
      v
Swagger parser + operation normalization
      |
      v
MCP Tool(name, description, inputSchema)
      |
      v
tools/call -> OpenAPIClient -> HTTP API
```

Security được hỗ trợ trong type/client:

- None.
- API key trong header/query/cookie.
- HTTP basic/bearer/digest config.
- OAuth2 client credentials hoặc token có sẵn.
- OpenID Connect token có sẵn.

OAuth2 ở đây là auth để gọi **OpenAPI upstream**, khác với OAuth authorization server downstream đã nêu ở trên. Client credentials token có expiry và được refresh gần thời điểm hết hạn; token mới có thể được persist qua callback của OpenAPI client.

OpenAPI facade còn cho phép client không nói MCP gọi tool bằng GET/POST REST và tải schema tổng hợp.

## 16. Frontend

### 16.1 Provider tree

```text
ThemeProvider
└─ AuthProvider
   └─ ServerProvider
      └─ ToastProvider
         └─ SettingsProvider
            └─ BrowserRouter
```

Không có Redux. State chính được giữ trong Context và custom hook.

### 16.2 SPA routes

| Route | Page |
|---|---|
| `/login` | Login |
| `/` | Dashboard |
| `/servers` | Quản lý server/capability |
| `/groups` | Quản lý group |
| `/prompts` | Built-in prompt |
| `/resources` | Built-in resource |
| `/users` | User management |
| `/market`, `/market/:serverName` | Market/cloud/registry UI |
| `/logs` | In-memory logs |
| `/activity` | DB activity |
| `/settings` | System settings/key/config |

Các page sau login nằm dưới `ProtectedRoute` và `MainLayout`. `/cloud` là legacy redirect sang market tab cloud. Component được lazy-load bằng `React.lazy` + `Suspense`.

### 16.3 Permission UI

- Logs và activity/admin menu được ẩn theo `isAdmin` và availability.
- UI permission chỉ cải thiện UX; backend vẫn phải enforce quyền.
- Navigation permission utilities có test riêng trong `tests/frontend`.

### 16.4 API client

Frontend chia wrapper theo domain: auth, config, tool, prompt, resource, log, activity, changelog. Interceptor gắn token và xử lý lỗi phiên.

### 16.5 Dev và production

- Development frontend: `http://localhost:5173`.
- Vite proxy `/api`, `/auth`, `/config`, `/public-config` sang backend `:3000`.
- Production build nằm ở `frontend/dist` và Express serve dưới `BASE_PATH`.
- Asset dùng relative base `./` để có thể chạy dưới subpath.

Vite config không proxy trực tiếp `/mcp` hoặc `/sse`; kiểm thử MCP nên gọi backend port 3000.

## 17. CLI

CLI dùng profile và credential file cục bộ. Token cache được ghi với permission hạn chế trên hệ hỗ trợ.

Lệnh chính:

```text
mcphub login/logout
mcphub config show|list|use|set-url|set-token|remove
mcphub servers list|get|add|remove|toggle|reload|reinstall
mcphub groups list|get|add|remove|add-server|remove-server
mcphub keys list|create|delete
mcphub tools list|get|schema
mcphub call
mcphub export
mcphub cache clear
mcphub discover
mcphub install
```

Ví dụ:

```bash
pnpm cli -- login --url http://localhost:3000 --username admin
pnpm cli -- servers list
pnpm cli -- tools list --enabled-only
pnpm cli -- tools get fetch-url
pnpm cli -- call fetch-url url=https://example.com --server fetch --json
```

Biến môi trường CLI:

- `MCPHUB_URL`
- `MCPHUB_TOKEN`
- `MCPHUB_TOKEN_KIND`
- `XDG_CONFIG_HOME`, `XDG_DATA_HOME`
- `NO_COLOR`

`call` nhận `key=value`, tự convert number/boolean/null; `key=@path` đọc JSON file; `--params-json` thay toàn bộ params. Nên chỉ rõ `--server` hoặc `--group` trên nhánh này thay vì dựa vào default `$smart`.

## 18. Logging, health check và activity

### 18.1 In-memory log

`logService.ts` giữ log buffer trong process:

- `GET /api/logs`: đọc log.
- `DELETE /api/logs`: xóa buffer.
- `GET /api/logs/stream`: stream log qua SSE.

Restart làm mất log. Production nên thu stdout/stderr qua Docker logging, systemd, sidecar hoặc log agent.

### 18.2 Health

`GET /health` tổng hợp process, database mode và trạng thái upstream. Dùng endpoint này cho readiness/liveness cần cẩn thận: một upstream lỗi có thể không có nghĩa toàn hub phải restart.

### 18.3 Activity

Activity chỉ thực sự persist trong DB mode. Nội dung có server/tool, user/key context, source IP, duration, status và input/output. Cleanup endpoint xóa activity cũ.

Vì activity có thể chứa request/response nhạy cảm, cần retention policy, quyền truy cập admin và redaction ở môi trường thật.

### 18.4 Không có sẵn

Nhánh này không khởi tạo Prometheus exporter, OpenTelemetry SDK hoặc distributed tracing. Muốn quan sát production cần thêm instrumentation hoặc hạ tầng bên ngoài.

## 19. Chạy local, build, test và deploy

### 19.1 Yêu cầu

- Node.js 18 hoặc >= 20; Node 20/22 phù hợp hơn với dependency hiện tại.
- pnpm 10.
- `npx` cho Node-based MCP server.
- `uvx` cho Python-based MCP server nếu cấu hình dùng nó.
- PostgreSQL tùy chọn; Redis chỉ cần cho hosted event transport.

### 19.2 Local development

```bash
pnpm install
pnpm dev
```

Trên Windows nên chạy riêng:

```powershell
pnpm backend:dev
pnpm frontend:dev
```

Backend: `http://localhost:3000`; frontend: `http://localhost:5173`.

### 19.3 Build và start

```bash
pnpm build
pnpm start
```

`pnpm build` chạy TypeScript backend trước, rồi Vite frontend. `pnpm start` chạy `node dist/index.js`.

### 19.4 Test và lint

```bash
pnpm lint
pnpm test
pnpm test:coverage
pnpm test:ci
```

Phạm vi test hiện có:

- Controller/API với Supertest.
- Auth middleware và user context.
- DAO file/database.
- MCP service, SSE, reconnect, filtering, compression, MCP Apps.
- Hosted auth/control plane/event subscriber.
- CLI parser/profile/command.
- Frontend utility logic.
- Integration boot/headless/rate limit/smart-route expectations.

### 19.5 PostgreSQL bằng Docker Compose

```bash
docker compose -f docker-compose.db.yml up -d
```

Compose chạy image `pgvector/pgvector:pg17` và app image. Các env quan trọng:

```env
DB_URL=postgresql://mcphub:password@localhost:5432/mcphub
USE_DB=true
JWT_SECRET=<persistent-random-secret>
ADMIN_PASSWORD=<bootstrap-password>
```

### 19.6 Docker image

```bash
docker build -t mcphub-local .
docker run --rm -p 3000:3000 \
  -v ./mcp_settings.json:/app/mcp_settings.json \
  -e JWT_SECRET=... \
  -e ADMIN_PASSWORD=... \
  mcphub-local
```

Image chứa Python, Node, `uvx`, Git và build tools để chạy đa dạng stdio server. `INSTALL_EXT=true` còn cài browser và Docker daemon, làm image nặng hơn đáng kể.

### 19.7 Reverse proxy

Nginx phải:

- Tắt buffering/cache cho SSE.
- Tăng `proxy_read_timeout`/`proxy_send_timeout` cho connection dài.
- Forward `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`.
- Đồng bộ cách rewrite subpath với `BASE_PATH`.
- Cấu hình `TRUST_PROXY` đúng số hop để source IP/rate limit chính xác.

## 20. Các luồng nghiệp vụ quan trọng

### 20.1 Thêm server từ dashboard

```text
Form AddServer
  -> POST /api/servers
  -> auth + userContext
  -> serverController validate/normalize
  -> ServerDao persist
  -> mcpService add/connect
  -> discover capability
  -> notify downstream listChanged
  -> frontend refetch server list
```

Điểm lỗi thường gặp: executable không có trong PATH, env secret rỗng, command/args sai, upstream initialize timeout.

### 20.2 Client kết nối và gọi tool

```text
POST /mcp/<group> initialize
  -> rate limit
  -> bearer/user/hosted context
  -> create session transport
  -> create downstream MCP Server

tools/list
  -> server visibility
  -> group filter
  -> capability enabled filter
  -> namespace + description override

tools/call
  -> resolve upstream
  -> permission/hosted credit
  -> MCP/OpenAPI call
  -> reconnect if eligible
  -> activity log
  -> optional compression
  -> response
```

### 20.3 Reload và reinstall

- Reload: đóng client/transport cũ, đọc config mới, connect lại và refresh capability.
- Reinstall: ngoài reconnect còn clear package cache hoặc thêm refresh flag tùy runner.
- Không dùng reinstall cho mọi lỗi; với token/config sai, clear cache không giúp gì.

### 20.4 Thay description

Description override được persist trong `ServerConfig.tools/prompts/resources`. Khi list capability, backend giữ cả default description và override metadata. Reset sẽ xóa override để dùng lại mô tả upstream.

### 20.5 Import/export template

Template service export toàn config hoặc một group. Secret OAuth/OpenAPI được strip hoặc thay placeholder theo logic sanitization. Dù vậy luôn review file export trước khi chia sẻ vì env/config khác vẫn có thể chứa dữ liệu nội bộ.

## 21. Bảo mật và vận hành

Checklist production tối thiểu:

- Đặt `JWT_SECRET` ngẫu nhiên, ổn định, ít nhất 32 byte.
- Đặt `ADMIN_PASSWORD` khi bootstrap rồi đổi password.
- Không commit token thật trong `mcp_settings.json`; dùng env/secret mount.
- Tạo bearer key scope nhỏ nhất cho MCP client.
- Không bật `skipAuth` ngoài mạng tin cậy.
- Tắt public discovery nếu không cần.
- Bảo vệ OpenAPI tool-execution endpoints ở reverse proxy nếu deployment yêu cầu auth bắt buộc.
- Chỉ cho phép passthrough những header đã xét duyệt.
- Hạn chế filesystem/network permission của child process stdio.
- Đặt timeout hợp lý để tool treo không giữ tài nguyên vô hạn.
- Dùng `TRUST_PROXY` đúng; cấu hình sai có thể phá IP rate limiting/audit.
- Không expose `/internal/v1/*`; xoay `INTERNAL_API_SECRET` đúng quy trình nếu dùng hosted.
- Backup file config hoặc PostgreSQL trước migration/update.
- Thu stdout/stderr ra log bền vững.
- Đặt retention và redaction cho activity input/output.
- Xem xét thay TypeORM `synchronize` bằng migration production.

Các rủi ro thiết kế cần biết:

- Session/log/capability runtime nằm trong memory.
- File mode không phù hợp multi-writer.
- Child process MCP chạy cùng quyền OS với MCPHub container/user.
- `?token=` có thể bị ghi vào access log.
- Env var thiếu được thay thành chuỗi rỗng.
- Cấu hình/type còn lại từ tính năng chưa được wire có thể tạo cảm giác “bật cờ là chạy”.

## 22. Troubleshooting

### Backend chạy nhưng UI không mở

- Dev: mở `http://localhost:5173`, không phải 3000 nếu chưa build frontend.
- Production: chạy `pnpm build` và kiểm tra `frontend/dist/index.html`.
- Kiểm tra `DISABLE_WEB`.
- Nếu dùng subpath, kiểm tra `BASE_PATH` và Nginx rewrite.

### Upstream stdio disconnected

1. Copy `command + args` chạy trực tiếp trong đúng môi trường/container.
2. Kiểm tra `npx`/`uvx` có trong PATH.
3. Kiểm tra env expansion và secret.
4. Xem child stderr trong `/api/logs` hoặc container logs.
5. Tăng `INIT_TIMEOUT`/request timeout nếu server khởi động chậm.
6. Chỉ reinstall nếu nghi package cache/version.

### `/mcp` trả 401

- Header thường là `Authorization: Bearer <key>` hoặc custom bearer header.
- Kiểm tra key enabled và scope route/group/server.
- JWT dashboard trong code dùng `x-auth-token`; không nhầm JWT với MCP bearer key.
- Hosted key chỉ hợp lệ khi `HUB_MODE=hosted` và control plane khả dụng.

### Session not found (`-32001`)

- Client phải initialize lại.
- Server vừa restart làm mất session memory.
- Multi-replica không sticky session có thể đưa request sang node khác.
- Kiểm tra client có gửi đúng MCP session header.

### Group không thấy tool

Kiểm tra lần lượt:

1. Server connected và enabled.
2. User nhìn thấy server theo owner/visibility.
3. Server thuộc group đúng.
4. Tool enabled ở server config.
5. Tool được cho phép trong group server config.
6. Bearer key có quyền group/server.
7. Hosted entitlement cho phép tool.

### Database boot lỗi

- Kiểm tra `DB_URL`, DNS, port và TLS.
- Kiểm tra database/user tồn tại và có quyền tạo extension/table.
- Xem `DB_CONNECTION_TIMEOUT`, retry count/delay.
- Chạy health check PostgreSQL độc lập.
- Không đặt `USE_DB=false` nếu kỳ vọng app dùng `DB_URL`.

### CLI `call` không tìm được tool

- Chạy `mcphub tools list` và `tools get` trước.
- Chỉ rõ `--server` hoặc `--group`.
- Không dựa vào default `$smart` trong nhánh hiện tại.
- Kiểm tra name separator và tên namespaced mà hub expose.

### OAuth/SSO không có endpoint

Đây là giới hạn hiện tại của nhánh, không phải lỗi env đơn giản. Xem mục 12.7 và kiểm tra source tree/runtime route trước khi triển khai.

## 23. Lộ trình đọc code

### Mức 1 — hiểu bức tranh lớn

1. `package.json`
2. `src/index.ts`
3. `src/server.ts`
4. `src/routes/index.ts`
5. `src/types/index.ts`

### Mức 2 — hiểu một tool call

1. `src/services/sseService.ts`: session và incoming MCP request.
2. `src/services/mcpService.ts`: `handleListToolsRequest`, `handleCallToolRequest`.
3. `src/services/requestContextService.ts`: context per request.
4. `src/services/activityLoggingService.ts`.
5. `src/services/toolResultCompressionService.ts`.

### Mức 3 — hiểu persistence

1. `src/dao/DaoFactory.ts`
2. `src/dao/base/JsonFileBaseDao.ts`
3. một cặp `ServerDao.ts` và `ServerDaoDbImpl.ts`
4. `src/db/connection.ts`
5. `src/db/entities/*`
6. `src/utils/migration.ts`

### Mức 4 — hiểu frontend

1. `frontend/src/main.tsx`
2. `frontend/src/App.tsx`
3. `AuthContext.tsx`, `ServerContext.tsx`, `SettingsContext.tsx`
4. `ServersPage.tsx` + `ServerForm.tsx`
5. hook và service tương ứng

### Mức 5 — hiểu hosted mode

1. `hostedMode.ts`
2. `hostedInternalAuth.ts`
3. `hostedControlPlaneClient.ts`
4. `hostedAuthService.ts`
5. `hostedEventSubscriber.ts`
6. integration trong `sseService.ts` và `mcpService.ts`

Khi sửa code, nên bắt đầu từ test gần domain nhất rồi mới chạy full suite. `mcpService.ts` lớn và có nhiều state global; test targeted giúp tránh nhiễu và xác định cleanup thiếu.

## 24. Thuật ngữ

| Thuật ngữ | Nghĩa trong dự án |
|---|---|
| Downstream | AI/MCP client kết nối vào MCPHub |
| Upstream | MCP server hoặc OpenAPI API mà MCPHub gọi |
| MCP server | Tiến trình/dịch vụ cung cấp tool, prompt, resource |
| MCP client | Thành phần gọi capability của MCP server |
| Transport | Cách truyền MCP: stdio, SSE, Streamable HTTP |
| Streamable HTTP | Transport MCP HTTP hiện đại, hỗ trợ session/request-response stream |
| SSE | Server-Sent Events; transport HTTP cũ vẫn được hỗ trợ |
| Capability | Tool, prompt, resource hoặc resource template |
| Group | Tập server cùng filter capability cho một route |
| Visibility | Quyền nhìn thấy server theo owner/public/reserved group |
| Bearer scope | Phạm vi group/server mà API key được gọi |
| File mode | Persist vào `mcp_settings.json` |
| Database mode | Persist vào PostgreSQL qua TypeORM |
| Hosted mode | MCPHub data plane phối hợp với control plane, entitlement và credit |
| Context footprint | Token cost của định nghĩa capability gửi cho model |
| Description override | Mô tả capability do MCPHub thay cho mô tả upstream |
| Reinstall | Làm mới package cache/runner rồi reconnect |

---

## Tóm tắt một câu

MCPHub trong nhánh này là một gateway MCP đơn tiến trình có dashboard, REST API và CLI, quản lý upstream stdio/SSE/Streamable HTTP/OpenAPI, hỗ trợ file hoặc PostgreSQL persistence và có hosted data-plane integration; khi phát triển cần đặc biệt phân biệt capability đang chạy thật với các schema/tài liệu tương thích còn sót lại từ OAuth, Better Auth và smart routing.
