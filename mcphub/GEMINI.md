# GEMINI.md - TAI LIEU KHAO SAT & KIEM THU HE THONG MCPHUB

---

## 1. KIEN TRUC LUONG DU LIEU COT LOI (CORE DATA FLOW)

### Tong quan kien truc

```
                                      MCPHub (Express.js + MCP SDK)
                                     ┌──────────────────────────────────────────┐
                                     │                                          │
  AI Client (Claude Desktop,         │   ┌─────────┐   ┌────────────┐          │   ┌─ MCP Server 1 (stdio/npx)
  Cursor, etc.)                      │   │ Routes   │──>│ Controllers│          │   │
  ─────────────────────────>         │   │ index.ts │   │ *.ts       │          │   │
  SSE / Streamable HTTP / Bearer     │   └─────────┘   └─────┬──────┘          │   ├─ MCP Server 2 (SSE remote)
                                     │                       │                  │   │
                                     │                 ┌─────▼──────┐          │   ├─ MCP Server 3 (Streamable HTTP)
                                     │                 │  Services   │──────────┼──>│
                                     │                 │  mcpService │          │   ├─ MCP Server 4 (OpenAPI)
                                     │                 │  sseService │          │   │
                                     │                 └─────┬──────┘          │   └─ MCP Server N
                                     │                       │                  │
                                     │                 ┌─────▼──────┐          │
                                     │                 │ DAO / DB    │          │
                                     │                 │ TypeORM+PG  │          │
                                     │                 └─────────────┘          │
                                     └──────────────────────────────────────────┘
```

---

### Luong 1: Khoi tao MCP Server con (Loai STDIO va SSE)

**Entry Point:** `src/server.ts:93` -> `initUpstreamServers()` -> `src/services/mcpService.ts:242`

**Chuoi goi:**

```
AppServer.initialize()                               // src/server.ts:67
  └─> initUpstreamServers()                          // src/services/mcpService.ts:242
       ├─> initializeAllOAuthClients()               // Khoi tao OAuth cho cac server can
       ├─> registerAllTools(isInit=true)              // src/services/mcpService.ts:1530
       │    └─> initializeClientsFromSettings()       // src/services/mcpService.ts:1192
       │         │
       │         │  [Voi moi server trong DB/config:]
       │         │
       │         ├─ (1) Load config tu ServerDao.findAll()
       │         ├─ (2) Expand bien moi truong: replaceEnvVars(conf.env)
       │         ├─ (3) Kiem tra enabled === false -> skip, danh dau 'disconnected'
       │         ├─ (4) Tao transport theo loai:
       │         │
       │         │   ┌─ STDIO (conf.command + conf.args):
       │         │   │   env['PATH'] = expandEnvVars(PATH)
       │         │   │   Inject UV_DEFAULT_INDEX / npm_config_registry tu systemConfig
       │         │   │   resolvedArgs = replaceEnvVars(conf.args)
       │         │   │   Inject --refresh flag cho uvx neu pendingReinstalls.has(name)
       │         │   │   Wrap voi proxychains4 (Linux/macOS) neu co proxy config
       │         │   │   transport = new StdioClientTransport({
       │         │   │     cwd: process.cwd(),
       │         │   │     command: finalCommand,   // vd: "npx", "uvx", "node"
       │         │   │     args: finalArgs,          // vd: ["-y", "@anthropic/mcp-server-fetch"]
       │         │   │     env: env,
       │         │   │     stderr: 'pipe'
       │         │   │   })
       │         │   │   transport.stderr.on('data', ...) // Log output cua child process
       │         │   │
       │         │   ├─ SSE (conf.url, type != 'streamable-http'):
       │         │   │   options.eventSourceInit = { headers, fetch: proxyFetch }
       │         │   │   options.authProvider = createOAuthProvider(name, conf)  // neu co
       │         │   │   transport = new SSEClientTransport(new URL(conf.url), options)
       │         │   │
       │         │   └─ StreamableHTTP (conf.type === 'streamable-http'):
       │         │       options = { requestInit: { headers }, authProvider, fetch }
       │         │       transport = new StreamableHTTPClientTransport(new URL(conf.url), options)
       │         │
       │         ├─ (5) Tao MCP Client:
       │         │   client = new Client({ name: `mcp-client-${name}`, version: '1.0.0' }, {
       │         │     capabilities: MCP_APPS_CAPABILITIES,
       │         │     listChanged: { tools: { onChanged }, prompts: { onChanged }, resources: { onChanged } }
       │         │   })
       │         │
       │         ├─ (6) Ket noi: client.connect(transport, requestOptions)
       │         │   requestOptions = { timeout: 60000, resetTimeoutOnProgress: true }
       │         │
       │         └─ (7) Sau khi connect thanh cong:
       │              ├─ client.getServerCapabilities()
       │              ├─ Neu co capabilities.tools  -> client.listTools()   -> updateServerToolsCache()
       │              ├─ Neu co capabilities.prompts -> client.listPrompts() -> updateServerPromptsCache()
       │              ├─ Neu co capabilities.resources -> client.listResources() -> updateServerResourcesCache()
       │              ├─ setupClientKeepAlive() cho SSE/HTTP (neu enableKeepAlive=true)
       │              └─ serverInfo.status = 'connected'
       │
       └─> initSmartRoutingService()                  // Khoi tao vector search
```

**Metadata Cache:**

- **In-memory:** Bien global `serverInfos: ServerInfo[]` (`src/services/mcpService.ts:492`) luu tru tools, prompts, resources cho moi server.
- **Vector DB:** Tool embeddings luu vao bang `vector_embeddings` (pgvector) qua `saveToolsAsVectorEmbeddings()` de phuc vu smart routing/search.
- **Tu dong cap nhat:** Khi upstream server gui thong bao `listChanged`, callback trong `createUpstreamMcpClient()` (line 544-587) se tu dong refresh cache va broadcast cho tat ca session.

---

### Luong 2: AI Client thiet lap Session SSE

**Entry Point:** Client gui GET request den `GET /{basePath}/sse/:group?`

**Chuoi goi:**

```
GET /sse/:group?                                           // src/server.ts:98-103
  │
  ├─ mcpConnectionRateLimiter                              // Rate limit
  ├─ sseUserContextMiddleware                              // Thiet lap user context tu request
  └─> handleSseConnection(req, res)                        // src/services/sseService.ts:554
       │
       ├─ (1) validateBearerAuth(req)                      // line 559
       │   ├─ Doc header: Authorization: Bearer <token>
       │   ├─ getBearerKeyDao().findEnabled()              // Lay tat ca key dang bat
       │   ├─ safeCompare(key.token, presentedToken)       // So sanh timing-safe
       │   ├─ isBearerKeyAllowedForRequest(req, key)       // Kiem tra scope (all/groups/servers/custom)
       │   ├─ Hoac: resolveOAuthUserFromToken(token)       // Thu OAuth token
       │   └─ Return { valid, user, keyId, keyName }
       │
       ├─ (2) attachUserContextFromBearer()                // Gan user vao UserContextService
       │
       ├─ (3) Kiem tra routing config:
       │   ├─ Neu !group && !enableGlobalRoute -> 403
       │   └─ Log user + group access
       │
       ├─ (4) Tao SSE transport:
       │   transport = new SSEServerTransport(messagesPath, res)
       │   // messagesPath = "/{basePath}/messages" hoac "/{basePath}/{user}/messages"
       │
       ├─ (5) Luu session:
       │   transports[transport.sessionId] = {
       │     transport,
       │     group: group,                   // Group name hoac undefined (global)
       │     keyId, keyName, hostedAuth
       │   }
       │
       ├─ (6) Dang ky cleanup khi close:
       │   res.on('close', () => {
       │     delete transports[transport.sessionId]
       │     deleteMcpServer(transport.sessionId)
       │   })
       │
       └─ (7) Tao va ket noi MCP Server cho session:
            server = await getMcpServer(transport.sessionId, group)
            // Tao Server instance moi voi sessionId, dang ky handlers:
            //   ListToolsRequestSchema  -> handleListToolsRequest (filter theo group)
            //   CallToolRequestSchema   -> handleCallToolRequest (dinh tuyen tool call)
            //   GetPromptRequestSchema  -> handleGetPromptRequest
            //   ListResourcesRequestSchema -> handleListResourcesRequest
            //   ReadResourceRequestSchema  -> handleReadResourceRequest
            await server.connect(transport)
```

**Keep-alive va co lap session:**

- **Co lap:** Moi client co `sessionId` rieng (UUID), luu trong `transports` map. Moi session co `transport`, `group`, `keyId` doc lap.
- **Keep-alive cho upstream:** `setupClientKeepAlive()` (`src/services/keepAliveService.ts:14`) gui ping dinh ky (mac dinh 60s) cho SSE/HTTP upstream server, chi khi `enableKeepAlive=true` tren config server.
- **SSE connection:** Ket noi SSE toi client duoc duy tri boi Express response stream. Khi client ngat, event `close` tren `res` tu dong cleanup session.
- **Session Rebuild (Streamable HTTP):** Neu server restart, client gui request voi `mcp-session-id` cu nhung session khong ton tai, he thong co the tu dong rebuild session (neu `enableSessionRebuild=true`).

---

### Luong 3: Thuc thi Tool Call (Gateway Routing)

**Entry Point (qua MCP Protocol):** Client gui JSON-RPC `tools/call` qua SSE message hoac HTTP POST

**Entry Point (qua REST API):** `POST /api/tools/call/:server` (Dashboard/API direct call)

**Chuoi goi chi tiet (MCP Protocol path):**

```
Client gui JSON-RPC:
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": { "name": "fetch-fetch", "arguments": { "url": "https://example.com" } }
}

POST /messages?sessionId=<uuid>                            // src/server.ts:108
  └─> handleSseMessage(req, res)                           // src/services/sseService.ts:622
       ├─ validateBearerAuth(req)                          // Xac thuc lai
       ├─ Lay sessionId tu query, tim transports[sessionId]
       ├─ Gan group context tu session
       └─ transport.handlePostMessage(req, res)
            │
            └─ MCP Server nhan va dispatch:
                 CallToolRequestSchema matched
                 └─> handleCallToolRequest(request, extra)  // src/services/mcpService.ts:2159
                      │
                      ├─ (1) Parse tool name:
                      │   toolName = "fetch-fetch"
                      │   Tach: serverName = "fetch", localToolName = "fetch"
                      │   (separator mac dinh la "-", cau hinh qua systemConfig.nameSeparator)
                      │
                      ├─ (2) Tim server:
                      │   ├─ Neu co extra.server (REST API) -> getServerByName(extra.server)
                      │   ├─ Neu co appsRouteContext -> dung server tu context
                      │   └─ Mac dinh: tim trong serverInfos server nao co tool voi ten nay
                      │
                      ├─ (3) Kiem tra tool ton tai va enabled:
                      │   findToolOnServer(targetServerInfo, toolName)
                      │   assertToolAvailableForRoute(tool, appsRouteContext)
                      │
                      ├─ (4) Thuc thi tool call:
                      │   ┌─ MCP Server (co client):
                      │   │   callToolWithReconnect(serverInfo, { name: localToolName, arguments }, options)
                      │   │     └─ serverInfo.client.callTool(toolParams, undefined, options)
                      │   │        // SDK forward request den upstream server qua transport
                      │   │        // Neu gap loi HTTP 40x (SSE/HTTP) -> thu reconnect 1 lan:
                      │   │        //   1. Close transport cu
                      │   │        //   2. createTransportFromConfig() tao transport moi
                      │   │        //   3. client.connect(newTransport)
                      │   │        //   4. Retry tool call
                      │   │
                      │   └─ OpenAPI Server (co openApiClient):
                      │       openApiClient.callTool(cleanToolName, finalArgs, passthroughHeaders)
                      │
                      ├─ (5) Xu ly ket qua:
                      │   ├─ checkAuthError(result)          // Kiem tra loi xac thuc
                      │   ├─ maybeCompressToolResult(result)  // Nen ket qua neu cau hinh
                      │   └─ Return { content: [...], isError }
                      │
                      └─ (6) Ghi log activity:
                           activityLogger.logToolCall({
                             server, tool, duration, status,
                             input, output, group, username,
                             keyId, keyName, sourceIp
                           })
```

**REST API path (Dashboard test):**

```
POST /api/tools/call/:server                           // src/routes/index.ts:336
  └─> callTool(req, res)                               // src/controllers/toolController.ts:39
       ├─ Extract { server } tu req.params
       ├─ Extract { toolName, arguments } tu req.body
       ├─ Tim tool schema tu serverInfo.tools
       ├─ convertParametersToTypes(toolArgs, inputSchema) // Chuyen doi kieu du lieu
       ├─ Tao mock request: { params: { name: 'call_tool', arguments: { toolName, arguments } } }
       └─> handleCallToolRequest(mockRequest, { sessionId: 'api-session', server })
            // Cung luong xu ly nhu tren
```

---

## 2. BAN DO PHU THUOC SOURCE CODE (CODE MAPPING FOR TESTING)

### Logic bam mat khau va verify JWT/Bearer Token

| Chuc nang | File | Chi tiet |
|-----------|------|----------|
| Hash mat khau (bcryptjs) | `src/models/User.ts:97-102` | `verifyPassword()` dung `bcrypt.compare(plain, hash)` |
| Tao user voi hash | `src/dao/index.ts` -> cac impl Dao | `userDao.createWithHashedPassword()` dung bcryptjs salt rounds |
| Khoi tao admin mac dinh | `src/models/User.ts:127-144` | `initializeDefaultUser()` - tao user 'admin' voi `ADMIN_PASSWORD` env hoac random password |
| JWT secret | `src/config/jwt.ts:1-13` | Doc `process.env.JWT_SECRET`, neu khong co thi generate random 32 bytes |
| JWT sign (login) | `src/controllers/authController.ts:62-87` | `jwt.sign(payload, JWT_SECRET, { expiresIn: '24h' })` |
| JWT verify (middleware) | `src/middlewares/auth.ts:187-195` | `jwt.verify(token, JWT_SECRET)` tu header `x-auth-token` |
| Bearer key tao | `src/controllers/bearerKeyController.ts:99-101` | Token format: `mcphub_${randomBytes(32).toString('hex')}` |
| Bearer key verify (MCP) | `src/services/sseService.ts:289-431` | `validateBearerAuth()` - so sanh timing-safe voi `safeCompare()` |
| Bearer key verify (Dashboard) | `src/middlewares/auth.ts:27-66` | `validateBearerAuth()` - chi chap nhan system-level all-access key |
| OAuth token verify | `src/middlewares/auth.ts:136-154` | Kiem tra `getToken(accessToken)` tu OAuthToken table |
| Better Auth session | `src/services/betterAuthSession.ts` | `resolveBetterAuthUser(req)` - doc session tu cookie |
| Auth middleware tong | `src/middlewares/auth.ts:101-196` | Thu tu: Bearer key -> OAuth -> Better Auth -> JWT -> skipAuth |
| Safe compare | `src/utils/safeCompare.ts` | `safeCompare()` chong timing attack |
| Bearer token extract | `src/utils/bearerAuth.ts` | `getBearerTokenFromHeaders()` - ho tro custom header name |
| Password validation | `src/utils/passwordValidation.ts` | `validatePasswordStrength()`, `isDefaultPassword()` |

### Logic quan ly vong doi Server (Start, Stop, Reload)

| Chuc nang | File | Chi tiet |
|-----------|------|----------|
| Khoi tao tat ca | `src/services/mcpService.ts:242-251` | `initUpstreamServers()` |
| Dang ky tat ca tools | `src/services/mcpService.ts:1530-1536` | `registerAllTools()` -> `initializeClientsFromSettings()` |
| Tao transport | `src/services/mcpService.ts:971-1090` | `createTransportFromConfig()` - STDIO/SSE/StreamableHTTP |
| Tao upstream client | `src/services/mcpService.ts:533-590` | `createUpstreamMcpClient()` - voi listChanged callbacks |
| Them server moi | `src/services/mcpService.ts:1797-1808` | `addServer()` -> `serverDao.create()` |
| Xoa server | `src/services/mcpService.ts:1811-1833` | `removeServer()` -> `closeServer()` + `serverDao.delete()` |
| Dong server | `src/services/mcpService.ts:1891-1922` | `closeServer()` - clear keepAlive, close client/transport, kill process |
| Kill process tree | `src/services/mcpService.ts` | `killStdioProcessTree()` - dung `tree-kill`, grace period 2s |
| Reconnect/Reload | `src/services/mcpService.ts:1688-1728` | `reconnectServer()` - close cu, reinitialize |
| Reinstall (cache) | `src/services/mcpService.ts:1733-1774` | `reinstallServer()` - clear npx cache hoac inject `--refresh` cho uvx |
| Cache utils | `src/utils/cacheUtils.ts` | `clearRunnerCache()` xoa `~/.npm/_npx`, `injectRefreshFlag()` them `--refresh` |
| Toggle enable/disable | `src/controllers/serverController.ts` | `toggleServer` -> update config + reconnect |
| Keep-alive | `src/services/keepAliveService.ts:14-65` | `setupClientKeepAlive()` - ping dinh ky, mac dinh 60s |
| Health check | `src/controllers/healthController.ts:14-54` | `healthCheck` -> `getServerConnectionStats()` |
| Cleanup tat ca | `src/services/mcpService.ts:657-676` | `cleanupAllServers()` - shutdown graceful |

### Logic filter Tool/Prompt theo tung Group

| Chuc nang | File | Chi tiet |
|-----------|------|----------|
| Dinh nghia Group (DB) | `src/db/entities/Group.ts` | `servers: JSON` - mang `{name, tools: 'all'\|string[], prompts, resources}` |
| Normalize group servers | `src/services/groupService.ts:9-23` | `normalizeGroupServers()` - chuyen string -> `{name, tools:'all', ...}` |
| Lay servers trong group | `src/services/mcpService.ts:2955-3009` | `getFilteredServerInfosForGroup()` - tim group theo name/id, loc server |
| Filter tools theo group | `src/services/mcpService.ts:3024-3047` | `filterToolsByGroup()` - neu `tools` la mang thi chi giu cac tool trong mang |
| Filter tools theo config | `src/services/mcpService.ts:1777-1789` | `filterToolsByConfig()` - loc theo `server.tools[name].enabled` |
| Filter prompts theo group | `src/services/mcpService.ts:3054-3074` | `filterPromptsByGroup()` - tuong tu tool |
| Pipeline filter tong | `src/services/mcpService.ts:2118-2157` | `handleListToolsRequest()` -> `filterToolsByConfig()` -> `filterToolsByGroup()` |
| Smart routing ($smart) | `src/services/smartRoutingService.ts` | `isSmartRoutingGroup()`, `getSmartRoutingTools()`, `handleSearchToolsRequest()` |
| Group CRUD | `src/services/groupService.ts` | `createGroup()`, `updateGroup()`, `deleteGroup()` |
| Group controller | `src/controllers/groupController.ts` | REST API cho group management |
| Group DAO (DB impl) | `src/dao/GroupDaoDbImpl.ts` | TypeORM implementation |

---

## 3. THIET LAP MOI TRUONG TEST NHANH (QUICK-START TESTBED)

### 3.1. Cau hinh file `.env` toi thieu (Database Mode voi PostgreSQL)

Tao file `.env` tai thu muc goc cua du an:

```env
PORT=3000
NODE_ENV=development

# Mat khau admin mac dinh (bat buoc thay doi sau khi login)
ADMIN_PASSWORD=Test@12345

# Ket noi PostgreSQL (bat database mode tu dong)
DB_URL=postgresql://mcphub:mcphub_password@localhost:5432/mcphub

# JWT secret (quan trong cho production, co dinh de debug)
JWT_SECRET=my-test-jwt-secret-key-for-development-only
```

**Khoi dong PostgreSQL voi Docker (nhanh nhat):**

```bash
# Chay PostgreSQL voi pgvector (can cho smart routing)
docker run -d \
  --name mcphub-postgres \
  -e POSTGRES_DB=mcphub \
  -e POSTGRES_USER=mcphub \
  -e POSTGRES_PASSWORD=mcphub_password \
  -p 5432:5432 \
  pgvector/pgvector:pg17
```

Hoac dung file `docker-compose.db.yml` co san:

```bash
docker compose -f docker-compose.db.yml up -d postgres
```

**Khoi dong MCPHub:**

```bash
# Cai dependencies
pnpm install

# Chay development mode (backend + frontend)
pnpm dev

# Hoac chi backend (khong can frontend)
pnpm backend:dev
```

Server se chay tai `http://localhost:3000`. Lan dau tien, he thong tu tao user `admin` voi mat khau tu `ADMIN_PASSWORD` env.

### 3.2. Cach tao nhanh User Admin trong DB (khong qua giao dien)

**Cach 1: Dung bien moi truong (khuyen nghi)**

Dat `ADMIN_PASSWORD` trong `.env` truoc khi khoi dong lan dau. He thong tu dong tao user `admin` voi mat khau nay.

**Cach 2: Dung API Register + SQL cap quyen**

```bash
# Buoc 1: Dang ky user moi qua API
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"username": "tester", "password": "Test@12345"}'

# Buoc 2: Cap quyen admin bang SQL
docker exec -it mcphub-postgres psql -U mcphub -d mcphub -c \
  "UPDATE users SET \"isAdmin\" = true WHERE username = 'tester';"
```

**Cach 3: Insert truc tiep vao DB**

```bash
# Generate bcrypt hash cho mat khau "Test@12345"
# bcrypt hash: $2a$10$... (10 rounds mac dinh)

docker exec -it mcphub-postgres psql -U mcphub -d mcphub -c "
INSERT INTO users (id, username, password, \"isAdmin\", \"createdAt\", \"updatedAt\")
VALUES (
  gen_random_uuid(),
  'tester',
  '\$2a\$10\$HASH_CUA_BAN',
  true,
  NOW(),
  NOW()
);"
```

> **Luu y:** Cach de nhat la dung Cach 1. Neu DB da co data, xoa ban `users` roi restart de he thong tao lai admin.

### 3.3. Cau hinh mau `claude_desktop_config.json` de ket noi Claude Desktop qua Bearer Token

**Buoc 1: Tao Bearer Key qua API**

```bash
# Login lay JWT token truoc
TOKEN=$(curl -s -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "Test@12345"}' | jq -r '.token')

# Tao Bearer Key (API Key) loai system, quyen all
BEARER_RESPONSE=$(curl -s -X POST http://localhost:3000/api/auth/keys \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $TOKEN" \
  -d '{"name": "claude-desktop-test", "accessType": "all", "kind": "system", "enabled": true}')

echo $BEARER_RESPONSE | jq .
# Ghi lai gia tri "token" (chi hien 1 lan), format: mcphub_<hex>
```

**Buoc 2: Cau hinh Claude Desktop**

File cau hinh nam tai:
- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "mcphub": {
      "url": "http://localhost:3000/sse",
      "headers": {
        "Authorization": "Bearer mcphub_YOUR_BEARER_TOKEN_HERE"
      }
    }
  }
}
```

**Ket noi voi Group cu the (khuyen nghi cho production):**

```json
{
  "mcpServers": {
    "mcphub-mygroup": {
      "url": "http://localhost:3000/sse/my-group-name",
      "headers": {
        "Authorization": "Bearer mcphub_YOUR_BEARER_TOKEN_HERE"
      }
    }
  }
}
```

**Ket noi qua Streamable HTTP (MCP spec moi hon):**

```json
{
  "mcpServers": {
    "mcphub": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer mcphub_YOUR_BEARER_TOKEN_HERE"
      }
    }
  }
}
```

---

## 4. KICH BAN KIEM THU TOAN DIEN (SYSTEM TEST CASES)

> **Luu y:** Tat ca cac test case ben duoi gia dinh MCPHub chay tai `http://localhost:3000` voi `BASE_PATH=""` (mac dinh).

### Test Case 1: Dang nhap Dashboard -> Lay JWT Token

**Muc dich:** Xac thuc user va nhan JWT token de goi cac API protected.

```bash
# Request
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "admin",
    "password": "Test@12345"
  }'
```

**Expected Response (200 OK):**

```json
{
  "success": true,
  "message": "Login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "username": "admin",
    "isAdmin": true,
    "permissions": { ... }
  },
  "isUsingDefaultPassword": false
}
```

**Luu lai token cho cac test case sau:**

```bash
export JWT_TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**Test login sai mat khau (Expected 401):**

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "wrong-password"}'
```

```json
{
  "success": false,
  "message": "Invalid credentials"
}
```

---

### Test Case 2: Tao moi mot Bearer Key (API Key) quyen Admin

**Muc dich:** Tao API key de AI client (Claude Desktop, Cursor) su dung ket noi MCP endpoint.

```bash
# Request - Tao system key voi quyen truy cap toan bo
curl -X POST http://localhost:3000/api/auth/keys \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $JWT_TOKEN" \
  -d '{
    "name": "test-full-access-key",
    "kind": "system",
    "accessType": "all",
    "enabled": true
  }'
```

**Expected Response (201 Created):**

```json
{
  "success": true,
  "data": {
    "id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
    "name": "test-full-access-key",
    "token": "mcphub_a1b2c3d4e5f6...",
    "enabled": true,
    "kind": "system",
    "accessType": "all",
    "allowedGroups": [],
    "allowedServers": [],
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  },
  "message": "Bearer key created. The token is only shown once."
}
```

**QUAN TRONG:** Luu lai gia tri `token` (mcphub_...). No chi hien thi 1 lan duy nhat.

```bash
export BEARER_KEY="mcphub_a1b2c3d4e5f6..."
```

**Test tao key voi quyen gioi han (chi 1 group):**

```bash
curl -X POST http://localhost:3000/api/auth/keys \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $JWT_TOKEN" \
  -d '{
    "name": "limited-group-key",
    "kind": "system",
    "accessType": "groups",
    "allowedGroups": ["my-test-group"],
    "enabled": true
  }'
```

**Xem danh sach keys (token bi mask):**

```bash
curl -X GET http://localhost:3000/api/auth/keys \
  -H "x-auth-token: $JWT_TOKEN"
```

---

### Test Case 3: Dang ky mot MCP Server (stdio) chay fetch

**Muc dich:** Them mot MCP server moi (loai stdio) su dung npx de chay `@anthropic/mcp-server-fetch`.

```bash
# Request - Them server "fetch" loai stdio
curl -X POST http://localhost:3000/api/servers \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $JWT_TOKEN" \
  -d '{
    "name": "fetch",
    "command": "npx",
    "args": ["-y", "@anthropic/mcp-server-fetch"],
    "enabled": true
  }'
```

**Expected Response (200 OK):**

```json
{
  "success": true,
  "message": "Server added successfully"
}
```

**Kiem tra trang thai server (cho khoang 5-10s de server khoi dong):**

```bash
curl -X GET http://localhost:3000/api/servers/fetch \
  -H "x-auth-token: $JWT_TOKEN"
```

**Expected Response khi da ket noi:**

```json
{
  "success": true,
  "data": {
    "name": "fetch",
    "status": "connected",
    "enabled": true,
    "tools": [
      {
        "name": "fetch-fetch",
        "description": "Fetches a URL from the internet and optionally extracts its contents as markdown.",
        "inputSchema": {
          "type": "object",
          "properties": {
            "url": { "type": "string", "description": "URL to fetch" },
            "max_length": { "type": "integer", "description": "Maximum number of characters..." },
            "start_index": { "type": "integer", "description": "Start index..." },
            "raw": { "type": "boolean", "description": "..." }
          },
          "required": ["url"]
        }
      }
    ],
    "prompts": [],
    "resources": [],
    "error": null,
    "createTime": 1234567890
  }
}
```

**Them server sqlite (vi du khac):**

```bash
curl -X POST http://localhost:3000/api/servers \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $JWT_TOKEN" \
  -d '{
    "name": "sqlite",
    "command": "uvx",
    "args": ["mcp-server-sqlite", "--db-path", "/tmp/test.db"],
    "enabled": true
  }'
```

**Xem tat ca servers:**

```bash
curl -X GET http://localhost:3000/api/servers \
  -H "x-auth-token: $JWT_TOKEN"
```

---

### Test Case 4: Goi endpoint `/mcp` su dung Bearer Key de list danh sach cong cu (Discover Tools)

**Muc dich:** Gia lap AI client gui MCP protocol request `tools/list` qua Streamable HTTP endpoint.

```bash
# Request - JSON-RPC initialize (bat buoc truoc khi goi tools/list)
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $BEARER_KEY" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-03-26",
      "capabilities": {},
      "clientInfo": {
        "name": "test-client",
        "version": "1.0.0"
      }
    }
  }'
```

**Expected Response (200 OK):**

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "protocolVersion": "2025-03-26",
    "capabilities": {
      "tools": { "listChanged": true },
      "prompts": { "listChanged": true },
      "resources": {}
    },
    "serverInfo": {
      "name": "mcphub",
      "version": "dev"
    }
  }
}
```

**Lay `mcp-session-id` tu response header va goi tools/list:**

```bash
# Luu session ID tu header response cua lenh tren
export MCP_SESSION_ID="<gia-tri-tu-header-mcp-session-id>"

# Request - List tools
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $BEARER_KEY" \
  -H "mcp-session-id: $MCP_SESSION_ID" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/list",
    "params": {}
  }'
```

**Expected Response (200 OK):**

```json
{
  "jsonrpc": "2.0",
  "id": 2,
  "result": {
    "tools": [
      {
        "name": "fetch-fetch",
        "description": "Fetches a URL from the internet...",
        "inputSchema": {
          "type": "object",
          "properties": {
            "url": { "type": "string" },
            "max_length": { "type": "integer" },
            "start_index": { "type": "integer" },
            "raw": { "type": "boolean" }
          },
          "required": ["url"]
        }
      }
    ]
  }
}
```

**Test voi group cu the (chi thay tools cua servers trong group):**

```bash
# Tao group truoc
curl -X POST http://localhost:3000/api/groups \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $JWT_TOKEN" \
  -d '{
    "name": "test-group",
    "description": "Group de test",
    "servers": [{"name": "fetch", "tools": "all"}]
  }'

# Goi /mcp voi group
curl -X POST http://localhost:3000/mcp/test-group \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $BEARER_KEY" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-03-26",
      "capabilities": {},
      "clientInfo": {"name": "test", "version": "1.0"}
    }
  }'
```

---

### Test Case 5: Gia lap AI Client goi Tool Call cu the qua endpoint `/tools/call/:server`

**Muc dich:** Goi truc tiep mot tool tren server cu the qua REST API (khong can MCP protocol).

**Cach 1: Qua REST API (Don gian, dung cho Dashboard test)**

```bash
# Request - Goi tool "fetch" tren server "fetch"
curl -X POST http://localhost:3000/api/tools/call/fetch \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $JWT_TOKEN" \
  -d '{
    "toolName": "fetch",
    "arguments": {
      "url": "https://example.com",
      "max_length": 5000
    }
  }'
```

**Expected Response (200 OK):**

```json
{
  "success": true,
  "data": {
    "content": [
      {
        "type": "text",
        "text": "<!doctype html>\n<html>\n<head>\n    <title>Example Domain</title>..."
      }
    ],
    "toolName": "fetch",
    "arguments": {
      "url": "https://example.com",
      "max_length": 5000
    }
  }
}
```

**Cach 2: Qua MCP Protocol (Gia lap AI client chinh xac)**

```bash
# Buoc 1: Initialize (neu chua co session)
INIT_RESPONSE=$(curl -s -D - -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $BEARER_KEY" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-03-26",
      "capabilities": {},
      "clientInfo": {"name": "curl-test", "version": "1.0"}
    }
  }')

# Lay session ID tu header
MCP_SESSION_ID=$(echo "$INIT_RESPONSE" | grep -i "mcp-session-id" | cut -d' ' -f2 | tr -d '\r')

# Buoc 2: Gui initialized notification
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $BEARER_KEY" \
  -H "mcp-session-id: $MCP_SESSION_ID" \
  -d '{
    "jsonrpc": "2.0",
    "method": "notifications/initialized",
    "params": {}
  }'

# Buoc 3: Goi tool call
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $BEARER_KEY" \
  -H "mcp-session-id: $MCP_SESSION_ID" \
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": {
      "name": "fetch-fetch",
      "arguments": {
        "url": "https://httpbin.org/get",
        "max_length": 2000
      }
    }
  }'
```

**Expected Response (200 OK):**

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "result": {
    "content": [
      {
        "type": "text",
        "text": "Contents of https://httpbin.org/get:\n\n{\n  \"args\": {}, \n  \"headers\": {...}, \n  \"origin\": \"...\"\n}"
      }
    ]
  }
}
```

**Test loi: Goi tool khong ton tai (Expected error):**

```bash
curl -X POST http://localhost:3000/api/tools/call/fetch \
  -H "Content-Type: application/json" \
  -H "x-auth-token: $JWT_TOKEN" \
  -d '{
    "toolName": "non-existent-tool",
    "arguments": {}
  }'
```

```json
{
  "success": false,
  "message": "Failed to call tool",
  "error": "Tool 'non-existent-tool' not found on server 'fetch'"
}
```

**Test loi: Goi khong co Bearer key (Expected 401):**

```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
      "protocolVersion": "2025-03-26",
      "capabilities": {},
      "clientInfo": {"name": "no-auth", "version": "1.0"}
    }
  }'
```

```json
{
  "error": "invalid_token",
  "error_description": "No authorization provided"
}
```

---

### Bang tom tat Endpoint chinh cho Tester

| # | Method | Endpoint | Auth | Muc dich |
|---|--------|----------|------|----------|
| 1 | POST | `/api/auth/login` | None | Dang nhap, lay JWT |
| 2 | POST | `/api/auth/keys` | JWT | Tao Bearer Key |
| 3 | GET | `/api/auth/keys` | JWT | Xem danh sach keys |
| 4 | POST | `/api/servers` | JWT | Them MCP server |
| 5 | GET | `/api/servers` | JWT | Xem tat ca servers |
| 6 | GET | `/api/servers/:name` | JWT | Xem chi tiet 1 server |
| 7 | POST | `/api/servers/:name/reload` | JWT | Reload server |
| 8 | POST | `/api/servers/:name/toggle` | JWT | Bat/tat server |
| 9 | POST | `/api/groups` | JWT | Tao group |
| 10 | GET | `/api/groups` | JWT | Xem tat ca groups |
| 11 | POST | `/api/tools/call/:server` | JWT | Goi tool (REST) |
| 12 | POST | `/mcp` | Bearer | MCP protocol (Streamable HTTP) |
| 13 | GET | `/sse/:group?` | Bearer | MCP protocol (SSE) |
| 14 | POST | `/messages?sessionId=` | Bearer | SSE message handler |
| 15 | GET | `/health` | None | Health check |
| 16 | GET | `/api/activities` | JWT | Xem audit log |
