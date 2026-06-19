# MCPHub Frontend - Tai lieu nghiep vu & ky thuat

## 1. Kien truc tong the

```
App.tsx (Root)
  |
  +-- ThemeProvider
      +-- AuthProvider         <-- JWT auth state
          +-- ServerProvider   <-- Server list + polling
              +-- ToastProvider
                  +-- SettingsProvider  <-- System config + Bearer keys
                      +-- EmbeddingSyncProvider
                          +-- React Router
                              +-- MainLayout (Sidebar + Header + Content)
                              |   +-- / .............. Dashboard
                              |   +-- /servers ....... ServersPage
                              |   +-- /groups ........ GroupsPage
                              |   +-- /prompts ....... PromptsPage
                              |   +-- /resources ..... ResourcesPage
                              |   +-- /users ......... UsersPage (admin)
                              |   +-- /market ........ MarketPage
                              |   +-- /market/:name .. MarketPage (detail)
                              |   +-- /logs .......... LogsPage
                              |   +-- /activity ...... ActivityPage
                              |   +-- /settings ...... SettingsPage
                              +-- /login ............. LoginPage (public)
```

---

## 2. API Client Layer

### HTTP Client (`utils/fetchInterceptor.ts`)

| Ham | Method | Mo ta |
|-----|--------|-------|
| `apiGet(endpoint)` | GET | Goi API voi JWT header |
| `apiPost(endpoint, data)` | POST | Gui JSON body |
| `apiPut(endpoint, data)` | PUT | Cap nhat resource |
| `apiDelete(endpoint)` | DELETE | Xoa resource |
| `apiPatch(endpoint, data)` | PATCH | Cap nhat 1 phan |
| `fetchWithInterceptors(url, config)` | any | Raw fetch (dung cho public endpoints) |

### Token Management (`utils/interceptors.ts`)

- **Luu tru**: `localStorage` key = `mcphub_token`
- **Header**: `x-auth-token: <jwt>`
- **Auto-clear**: Khi nhan 401, tu dong xoa token va redirect login
- **Language**: Gui `Accept-Language` header theo i18n setting

### Response format chuan

```typescript
interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}
```

---

## 3. Nhom chuc nang: Authentication

### Chuc nang: Dang nhap / Dang ky / Doi mat khau

**Page**: `LoginPage.tsx`
**Context**: `AuthContext.tsx`
**Service**: `services/authService.ts`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/auth/login` | POST | `{username, password}` | `{success, token, user, isUsingDefaultPassword?}` | Xac thuc user, tra ve JWT |
| `/api/auth/register` | POST | `{username, password, isAdmin?}` | `{success, token, user}` | Tao tai khoan moi |
| `/api/auth/user` | GET | - | `{success, user}` | Lay thong tin user hien tai |
| `/api/auth/change-password` | POST | `{currentPassword, newPassword}` | `{success, message}` | Doi mat khau |
| `/public-config` | GET | - | `{skipAuth, permissions}` | Kiem tra co can login khong |

#### Auth State

```typescript
interface AuthState {
  isAuthenticated: boolean;
  loading: boolean;
  user: {
    username: string;
    isAdmin?: boolean;
    permissions?: string[];
  } | null;
  error: string | null;
}
```

#### Flow dang nhap

```
App mount
  -> AuthContext loadUser()
  -> GET /public-config
     -> skipAuth = true? -> Set guest user (admin)
     -> skipAuth = false? -> Check localStorage token
        -> Co token? -> GET /api/auth/user -> Set user
        -> Khong co? -> Redirect /login

User nhap username/password -> POST /api/auth/login
  -> Thanh cong: luu token localStorage, set auth state
  -> That bai: hien thi loi
  -> isUsingDefaultPassword? -> Hien DefaultPasswordWarningModal
```

---

## 4. Nhom chuc nang: Quan ly MCP Servers

### Chuc nang: Xem, them, sua, xoa, bat/tat, reload, reinstall servers

**Page**: `ServersPage.tsx`, `Dashboard.tsx`
**Context**: `ServerContext.tsx`
**Hook**: `useServerData.ts`
**Components**: `ServerCard.tsx`, `AddServerForm.tsx`, `EditServerForm.tsx`, `ServerForm.tsx`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/servers` | GET | query: `page, limit` | `{data: Server[], pagination, allServers}` | Lay danh sach server (phan trang) |
| `/api/servers/{name}` | GET | - | `{data: ServerConfig}` | Chi tiet 1 server |
| `/api/servers` | POST | `{name, ...ServerConfig}` | `{data: Server}` | Them server moi |
| `/api/servers/{name}` | PUT | `{config, newName?}` | `{data: Server}` | Cap nhat server (ho tro doi ten) |
| `/api/servers/{name}` | DELETE | - | `{success}` | Xoa server |
| `/api/servers/{name}/toggle` | POST | `{enabled}` | `{success}` | Bat/tat server |
| `/api/servers/{name}/reload` | POST | - | `{success}` | Restart ket noi MCP |
| `/api/servers/{name}/reinstall` | POST | - | `{success}` | Xoa cache va cai lai |
| `/api/servers/batch` | POST | `{servers: [...]}` | `{success}` | Them nhieu servers |

#### Server Data Model

```typescript
type ServerStatus = 'connecting' | 'connected' | 'disconnected';

interface Server {
  name: string;
  status: ServerStatus;
  config: ServerConfig;
  tools: Tool[];
  prompts: Prompt[];
  resources: Resource[];
  error?: string;
}

interface ServerConfig {
  type?: 'stdio' | 'sse' | 'streamable-http' | 'openapi';
  description?: string;
  url?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  headers?: Record<string, string>;
  passthroughHeaders?: string[];
  enabled?: boolean;
  visibility?: 'private' | 'group' | 'public';
  enableKeepAlive?: boolean;
  keepAliveInterval?: number;
  owner?: string;
  tools?: Record<string, { enabled?: boolean; description?: string }>;
  prompts?: Record<string, { enabled?: boolean; description?: string }>;
  resources?: Record<string, { enabled?: boolean; description?: string }>;
  options?: {
    timeout?: number;
    resetTimeoutOnProgress?: boolean;
    maxTotalTimeout?: number;
  };
  openapi?: {
    url?: string;
    schema?: Record<string, any>;
    version?: string;
    security?: OpenAPISecurityConfig;
    passthroughHeaders?: string[];
  };
}
```

#### Tool / Prompt / Resource trong Server

```typescript
interface Tool {
  name: string;
  description: string;
  inputSchema: {
    type: string;
    properties?: Record<string, any>;
    required?: string[];
  };
  enabled?: boolean;
  annotations?: Record<string, unknown>;
}

interface Prompt {
  name: string;
  title?: string;
  description?: string;
  arguments?: Array<{
    name: string;
    title?: string;
    description?: string;
    required?: boolean;
  }>;
  enabled?: boolean;
}

interface Resource {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  enabled?: boolean;
  annotations?: Record<string, unknown>;
}
```

#### Polling Strategy (ServerContext)

```
Startup phase:
  - Interval: 3 giay
  - Max: 60 lan thu
  - Muc dich: doi servers khoi dong xong

Normal phase:
  - Interval: 30 giay
  - Muc dich: cap nhat trang thai dinh ky

Manual refresh:
  - Debounce: 5s (dev) / 3s (prod)
  - refreshIfNeeded() chi fetch neu du thoi gian
```

#### Pagination

```
- Luu tru: localStorage key = "mcphub_servers_per_page"
- Gia tri hop le: 5, 10, 20, 50
- Mac dinh: 5
- Kieu: offset-based (page + limit)
```

#### ServerCard - Hanh dong tren moi server

| Hanh dong | Component/Icon | API Call | Mo ta |
|-----------|---------------|----------|-------|
| Toggle bat/tat | Switch | POST `/servers/{name}/toggle` | Bat/tat server khong xoa config |
| Edit | Edit3 icon | PUT `/servers/{name}` | Mo form sua config |
| Reload | RefreshCw icon | POST `/servers/{name}/reload` | Restart ket noi |
| Reinstall | DownloadCloud icon | POST `/servers/{name}/reinstall` | Xoa cache, cai lai |
| Delete | Trash2 icon | DELETE `/servers/{name}` | Xoa server (co confirm) |
| Doi visibility | Dropdown | PUT `/servers/{name}` | private/group/public |
| Toggle tool | Switch trong tab | POST `/servers/{name}/tools/{tool}/toggle` | Bat/tat tool rieng le |
| Sua description tool | Inline edit | PUT `/servers/{name}/tools/{tool}/description` | Sua mo ta tool |
| Reset description | Button | DELETE `/servers/{name}/tools/{tool}/description` | Tra ve mo ta goc |

#### ServerForm - Cac truong nhap lieu

| Truong | Kieu | Ap dung cho | Mo ta |
|--------|------|-------------|-------|
| name | text | Tat ca | Ten server (unique) |
| type | select | Tat ca | stdio / sse / streamable-http / openapi |
| description | text | Tat ca | Mo ta server |
| command | text | stdio | Lenh chay (npx, uvx, node...) |
| args | text[] | stdio | Tham so dong lenh |
| url | text | sse, streamable-http, openapi | URL endpoint |
| env | key-value | Tat ca | Bien moi truong |
| headers | key-value | sse, streamable-http | HTTP headers |
| enabled | toggle | Tat ca | Bat/tat khi tao |
| visibility | select | Tat ca | private/group/public |
| enableKeepAlive | toggle | sse, streamable-http | Giu ket noi |
| keepAliveInterval | number | sse, streamable-http | Interval (ms) |
| timeout | number | Advanced | Timeout (ms) |
| openapi.schema | file/text | openapi | Upload OpenAPI spec |
| openapi.security | form | openapi | API key / HTTP auth config |

---

## 5. Nhom chuc nang: Quan ly Groups

### Chuc nang: Tao nhom server, phan quyen tool/prompt/resource theo nhom

**Page**: `GroupsPage.tsx`
**Hook**: `useGroupData.ts`
**Components**: `GroupCard.tsx`, `AddGroupForm.tsx`, `EditGroupForm.tsx`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/groups` | GET | - | `{data: Group[]}` | Lay danh sach groups |
| `/api/groups/{id}` | GET | - | `{data: Group}` | Chi tiet group |
| `/api/groups` | POST | `{name, description?, servers[]}` | `{data: Group}` | Tao group moi |
| `/api/groups/{id}` | PUT | `{name?, description?, servers?}` | `{data: Group}` | Cap nhat group |
| `/api/groups/{id}` | DELETE | - | `{success}` | Xoa group |
| `/api/groups/{id}/servers` | POST | `{serverName}` | `{data: Group}` | Them server vao group |
| `/api/groups/{id}/servers/{name}` | DELETE | - | `{data: Group}` | Xoa server khoi group |
| `/api/groups/{id}/servers/batch` | PUT | `{servers[]}` | `{data: Group}` | Cap nhat batch servers |
| `/api/groups/batch` | POST | `{groups: [...]}` | `{success}` | Tao nhieu groups |

#### Group Data Model

```typescript
interface Group {
  id: string;        // UUID
  name: string;      // Dung lam URL: /mcp/{group-name}
  description?: string;
  servers: string[] | IGroupServerConfig[];
  owner?: string;    // Mac dinh 'admin'
}

// Cau hinh chi tiet cho tung server trong group
interface IGroupServerConfig {
  name: string;
  tools?: string[] | 'all';      // Chi dinh tools duoc phep
  prompts?: string[] | 'all';    // Chi dinh prompts duoc phep
  resources?: string[] | 'all';  // Chi dinh resources duoc phep
}
```

#### GroupCard - Hanh dong

| Hanh dong | Mo ta |
|-----------|-------|
| Edit | Mo EditGroupForm |
| Delete | Xoa group (confirm dialog) |
| Copy endpoint | Copy `/mcp/{group-name}` |

---

## 6. Nhom chuc nang: Cai dat he thong (Settings)

### Chuc nang: Cau hinh routing, bearer keys, smart routing, compression, MCPRouter

**Page**: `SettingsPage.tsx`
**Context**: `SettingsContext.tsx`
**Hook**: `useSettingsData.ts`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/settings` | GET | - | `{data: {systemConfig, bearerKeys}}` | Lay tat ca settings |
| `/api/system-config` | PUT | `{routing?, install?, smartRouting?, ...}` | `{success}` | Cap nhat system config |
| `/api/mcp-settings/export` | GET | query: `serverName?` | JSON | Xuat config dang JSON |
| `/api/auth/keys` | GET | - | `{data: BearerKey[]}` | Lay danh sach API keys |
| `/api/auth/keys` | POST | `{name, accessType?, ...}` | `{data: BearerKey}` | Tao API key moi |
| `/api/auth/keys/{id}` | PUT | `{enabled?, name?, accessType?, ...}` | `{data: BearerKey}` | Cap nhat key |
| `/api/auth/keys/{id}` | DELETE | - | `{success}` | Xoa key |

#### Cac section trong SettingsPage

**1. Bearer Authentication Keys**

```typescript
interface BearerKey {
  id: string;
  name: string;
  token: string;           // Chi hien khi vua tao, sau do bi mask
  enabled: boolean;
  kind?: 'system' | 'user';
  owner?: string;
  accessType: 'all' | 'groups' | 'servers' | 'custom';
  allowedGroups?: string[];   // Khi accessType = 'groups' hoac 'custom'
  allowedServers?: string[];  // Khi accessType = 'servers' hoac 'custom'
}
```

- Tao key moi: nhap name, chon access type, chon groups/servers
- Token chi hien 1 lan sau khi tao (Copy ngay!)
- Bat/tat key bang toggle
- Xoa key (confirm dialog)

**2. Routing Configuration**

```typescript
interface RoutingConfig {
  enableGlobalRoute: boolean;      // Bat /mcp endpoint
  enableGroupNameRoute: boolean;   // Bat /mcp/{group} endpoint
  enableBearerAuth: boolean;       // Bat xac thuc bang API key
  bearerAuthKey: string;           // (legacy) key co dinh
  bearerAuthHeaderName: string;    // Header name (mac dinh: Authorization)
  jsonBodyLimit: string;           // Max body size (mac dinh: 1mb)
  skipAuth: boolean;               // Bo qua auth (chi dung local!)
}
```

**3. Smart Routing (AI-powered tool discovery)**

```typescript
interface SmartRoutingConfig {
  enabled: boolean;
  dbUrl: string;                          // PostgreSQL URL cho vector storage
  basePacingDelayMs?: number;             // Delay giua cac embedding calls
  embeddingProvider: 'openai' | 'azure_openai';
  embeddingEncodingFormat: 'auto' | 'base64' | 'float';
  openaiApiBaseUrl: string;               // OpenAI API base URL
  openaiApiKey: string;                   // OpenAI API key
  openaiApiEmbeddingModel: string;        // Model name
  azureOpenaiEndpoint?: string;           // Azure endpoint
  azureOpenaiApiKey?: string;
  azureOpenaiApiVersion?: string;
  azureOpenaiEmbeddingDeployment?: string;
  progressiveDisclosure: boolean;         // 2-buoc: search -> describe
  embeddingMaxTokens?: number;
}
```

**4. Tool Result Compression**

```typescript
interface ToolResultCompressionConfig {
  enabled: boolean;
  minTokens: number;        // Chi nen khi > N tokens (mac dinh: 2000)
  maxOutputTokens: number;  // Target size sau nen (mac dinh: 1200)
  strategy: 'auto' | 'json' | 'log' | 'search' | 'diff' | 'text';
}
```

**5. MCP Router (Cloud servers)**

```typescript
interface MCPRouterConfig {
  apiKey: string;
  referer: string;
  title: string;
  baseUrl: string;
}
```

**6. Install Config**

```typescript
interface InstallConfig {
  pythonIndexUrl: string;   // Custom PyPI mirror
  npmRegistry: string;      // Custom npm registry
  baseUrl: string;          // MCPHub base URL
}
```

**7. Khac**

| Config | Kieu | Mo ta |
|--------|------|-------|
| `nameSeparator` | string | Ky tu ngan cach ten server (mac dinh: `-`) |
| `enableSessionRebuild` | boolean | Tu dong rebuild session khi mat ket noi |

---

## 7. Nhom chuc nang: Quan ly Users

### Chuc nang: CRUD users (admin only)

**Page**: `UsersPage.tsx`
**Hook**: `useUserData.ts`
**Components**: `AddUserForm.tsx`, `EditUserForm.tsx`, `UserCard.tsx`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/users` | GET | - | `{data: User[]}` | Lay danh sach users |
| `/api/users` | POST | `{username, password, isAdmin?, email?}` | `{data: User}` | Tao user |
| `/api/users/{username}` | PUT | `{isAdmin?, newPassword?, email?}` | `{data: User}` | Cap nhat user |
| `/api/users/{username}` | DELETE | - | `{success}` | Xoa user |
| `/api/users-stats` | GET | - | `{data: stats}` | Thong ke users |

#### User Data Model

```typescript
interface User {
  username: string;
  isAdmin: boolean;
  email?: string;
}
```

---

## 8. Nhom chuc nang: Marketplace

### Chuc nang: Duyet va cai dat MCP servers tu 3 nguon

**Page**: `MarketPage.tsx`
**Hooks**: `useMarketData.ts`, `useCloudData.ts`, `useRegistryData.ts`

### Tab 1: Cloud Servers (MCPRouter)

#### API Calls

| Endpoint | Method | Query | Response | Nghiep vu |
|----------|--------|-------|----------|-----------|
| `/api/cloud/servers` | GET | - | `CloudServer[]` | Lay danh sach cloud servers |
| `/api/cloud/categories` | GET | - | `string[]` | Lay danh muc |
| `/api/cloud/tags` | GET | - | `string[]` | Lay tags |
| `/api/cloud/servers/{name}` | GET | - | `CloudServer` | Chi tiet cloud server |
| `/api/cloud/servers/search` | GET | `?query=` | `CloudServer[]` | Tim kiem |
| `/api/cloud/categories/{cat}` | GET | - | `CloudServer[]` | Loc theo category |
| `/api/cloud/tags/{tag}` | GET | - | `CloudServer[]` | Loc theo tag |
| `/api/cloud/servers/{name}/tools` | GET | - | `CloudServerTool[]` | Xem tools |
| `/api/cloud/servers/{name}/tools/{tool}/call` | POST | `{arguments}` | Tool result | Goi tool truc tiep |

```typescript
interface CloudServer {
  name: string;
  title: string;
  description: string;
  content: string;
  author_name: string;
  server_url: string;
  config_name: string;
  tools?: CloudServerTool[];
}
```

### Tab 2: Local Market (mcphub.app)

#### API Calls

| Endpoint | Method | Query | Response | Nghiep vu |
|----------|--------|-------|----------|-----------|
| `/api/market/servers` | GET | - | `MarketServer[]` | Tat ca servers |
| `/api/market/categories` | GET | - | `string[]` | Categories |
| `/api/market/tags` | GET | - | `string[]` | Tags |
| `/api/market/servers/{name}` | GET | - | `MarketServer` | Chi tiet |
| `/api/market/servers/search` | GET | `?query=` | `MarketServer[]` | Tim kiem |
| `/api/market/categories/{cat}` | GET | - | `MarketServer[]` | Loc category |
| `/api/market/tags/{tag}` | GET | - | `MarketServer[]` | Loc tag |

```typescript
interface MarketServer {
  name: string;
  display_name: string;
  description: string;
  repository: { type: string; url: string };
  homepage: string;
  author: { name: string };
  license: string;
  categories: string[];
  tags: string[];
  examples: Array<{ title: string; description: string; prompt: string }>;
  installations: Record<string, {
    type: string;
    command: string;
    args: string[];
    env?: Record<string, string>;
  }>;
  arguments: Record<string, {
    description: string;
    required: boolean;
    example: string;
  }>;
  tools: Array<{ name: string; description: string; inputSchema: any }>;
  is_official?: boolean;
}
```

Khi cai dat: POST `/api/servers` voi config tu `installations`

### Tab 3: Registry (Official MCP Registry)

#### API Calls

| Endpoint | Method | Query | Response | Nghiep vu |
|----------|--------|-------|----------|-----------|
| `/api/registry/servers` | GET | `?limit=&cursor=&search=` | `RegistryServersResponse` | Duyet registry |
| `/api/registry/servers/versions` | GET | `?serverName=` | Versions list | Xem versions |
| `/api/registry/servers/version` | GET | `?serverName=&version=` | Version detail | Chi tiet version |

```typescript
interface RegistryServersResponse {
  metadata: { count: number; nextCursor?: string };
  servers: Array<{
    server: {
      name: string;
      title: string;
      description: string;
      version: string;
      packages?: RegistryPackage[];
      remotes?: RegistryRemote[];
      repository?: { url?: string };
    };
  }>;
}
```

**Phan trang**: Cursor-based (khong phai offset)

---

## 9. Nhom chuc nang: Built-in Prompts & Resources

### Prompts - CRUD cac prompt template

**Page**: `PromptsPage.tsx`
**Hook**: `useBuiltinPromptData.ts`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/prompts` | GET | - | `BuiltinPrompt[]` | Lay danh sach |
| `/api/prompts` | POST | `{name, title?, description?, template, arguments?}` | `BuiltinPrompt` | Tao prompt |
| `/api/prompts/{id}` | PUT | `{...partial}` | `BuiltinPrompt` | Cap nhat |
| `/api/prompts/{id}` | DELETE | - | `{success}` | Xoa |

```typescript
interface BuiltinPrompt {
  id: string;
  name: string;
  title?: string;
  description?: string;
  template: string;            // Noi dung prompt voi {placeholder}
  arguments?: Array<{
    name: string;
    title?: string;
    description?: string;
    required?: boolean;
  }>;
  enabled?: boolean;
}
```

### Resources - CRUD cac resource tĩnh

**Page**: `ResourcesPage.tsx`
**Hook**: `useBuiltinResourceData.ts`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/resources` | GET | - | `BuiltinResource[]` | Lay danh sach |
| `/api/resources` | POST | `{uri, name?, description?, mimeType?, content}` | `BuiltinResource` | Tao resource |
| `/api/resources/{id}` | PUT | `{...partial}` | `BuiltinResource` | Cap nhat |
| `/api/resources/{id}` | DELETE | - | `{success}` | Xoa |

```typescript
interface BuiltinResource {
  id: string;
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  content: string;
  enabled?: boolean;
}
```

---

## 10. Nhom chuc nang: Logs & Activity

### Server Logs

**Page**: `LogsPage.tsx`
**Component**: `LogViewer.tsx`

- Xem log output tu cac MCP server
- Loc theo server name
- Stream logs real-time (SSE endpoint)
- Clear logs

| Endpoint | Method | Nghiep vu |
|----------|--------|-----------|
| `/api/logs` | GET | Lay tat ca logs |
| `/api/logs` | DELETE | Xoa logs |
| `/api/logs/stream` | GET (SSE) | Stream logs real-time |

### Activity History (Database mode only)

**Page**: `ActivityPage.tsx`

- Lich su cac tool call
- Loc theo: server, tool, status, group, username, key name
- Xem chi tiet input/output cua moi tool call
- Xoa activity cu

| Endpoint | Method | Query | Nghiep vu |
|----------|--------|-------|-----------|
| `/api/activities/available` | GET | - | Kiem tra co DB mode khong |
| `/api/activities` | GET | `page, limit, server, tool, status, group, username, keyName, search` | Lay danh sach activities |
| `/api/activities/stats` | GET | - | Thong ke (success/error counts) |
| `/api/activities/filters` | GET | - | Lay cac gia tri filter |
| `/api/activities/{id}` | GET | - | Chi tiet 1 activity |
| `/api/activities/cleanup` | DELETE | `?days=` | Xoa activities cu hon N ngay |

---

## 11. Nhom chuc nang: Template Import/Export

**Components**: `TemplateExportForm.tsx`, `TemplateImportForm.tsx`

#### API Calls

| Endpoint | Method | Request Body | Response | Nghiep vu |
|----------|--------|-------------|----------|-----------|
| `/api/templates/export` | POST | `{name, description, groupIds[], includeDisabled}` | JSON template | Xuat groups + servers thanh template |
| `/api/templates/export/groups/{id}` | GET | - | JSON | Xuat 1 group |
| `/api/templates/import` | POST | `{template JSON}` | `{success, summary}` | Nhap template |

---

## 12. Nhom chuc nang: Token Cost Tracking

**Hook**: `useCostData.ts`
**Hien thi tai**: Dashboard, ServersPage, GroupsPage

#### API Calls

| Endpoint | Method | Response | Nghiep vu |
|----------|--------|----------|-----------|
| `/api/cost/servers` | GET | `ServerCost[]` | Chi phi token moi server |
| `/api/cost/groups` | GET | `GroupCost[]` | Chi phi token moi group |

```typescript
interface ServerCost {
  name: string;
  connected: boolean;
  exposed: number;       // So token trong context window
  gross: number;         // Tong token
  items: Array<{
    kind: 'tool' | 'prompt' | 'resource';
    name: string;
    cost: number;        // So token
    enabled: boolean;
  }>;
}

interface GroupCost {
  id: string;
  name: string;
  connectedCount: number;
  totalCount: number;
  direct: { exposed: number; gross: number };
  smartRouting?: { base: number; progressiveDisclosure: number };
}
```

---

## 13. Nhom chuc nang: Misc

### Health Check (public, khong can auth)

| Endpoint | Method | Response |
|----------|--------|----------|
| `/health` | GET | `{status, servers: {total, connected, disconnected}}` |

### Changelog / Update Check

| Endpoint | Method | Response | Nghiep vu |
|----------|--------|----------|-----------|
| `/api/changelog/update-info` | GET | `{currentVersion, latestVersion, hasUpdate}` | Kiem tra phien ban moi |

### OpenAPI Spec Generation

| Endpoint | Method | Response | Nghiep vu |
|----------|--------|----------|-----------|
| `/api/openapi.json` | GET | OpenAPI JSON | Spec cho tat ca tools |
| `/api/{group}/openapi.json` | GET | OpenAPI JSON | Spec cho group |
| `/api/openapi/servers` | GET | Server list | Servers co OpenAPI |
| `/api/openapi/stats` | GET | Stats | Thong ke OpenAPI |
| `/api/tools/{server}/{tool}` | GET/POST | Tool result | Goi tool qua REST |

### MCPB Upload

| Endpoint | Method | Request | Nghiep vu |
|----------|--------|---------|-----------|
| `/api/mcpb/upload` | POST | multipart/form-data | Upload file .mcpb |

### Discovery (Public API)

| Endpoint | Method | Nghiep vu |
|----------|--------|-----------|
| `/.well-known/mcp-marketplace` | GET | Marketplace metadata |
| `/discovery/servers` | GET | Danh sach servers public |
| `/discovery/categories` | GET | Categories |
| `/discovery/tags` | GET | Tags |

---

## 14. Tong hop API Endpoints

### Public (khong can auth)

| # | Method | Path | Nhom |
|---|--------|------|------|
| 1 | GET | `/health` | System |
| 2 | GET | `/config` | System |
| 3 | GET | `/public-config` | Auth |
| 4 | POST | `/api/auth/login` | Auth |
| 5 | POST | `/api/auth/register` | Auth |
| 6 | GET | `/.well-known/mcp-marketplace` | Discovery |
| 7 | GET | `/discovery/servers` | Discovery |
| 8 | GET | `/discovery/categories` | Discovery |
| 9 | GET | `/discovery/tags` | Discovery |

### Authenticated (can JWT hoac Bearer Key)

| # | Method | Path | Nhom |
|---|--------|------|------|
| 10 | GET | `/api/auth/user` | Auth |
| 11 | POST | `/api/auth/change-password` | Auth |
| 12 | GET | `/api/servers` | Server |
| 13 | GET | `/api/servers/{name}` | Server |
| 14 | POST | `/api/servers` | Server |
| 15 | POST | `/api/servers/batch` | Server |
| 16 | PUT | `/api/servers/{name}` | Server |
| 17 | DELETE | `/api/servers/{name}` | Server |
| 18 | POST | `/api/servers/{name}/toggle` | Server |
| 19 | POST | `/api/servers/{name}/reload` | Server |
| 20 | POST | `/api/servers/{name}/reinstall` | Server |
| 21 | POST | `/api/servers/{name}/tools/{tool}/toggle` | Server |
| 22 | PUT | `/api/servers/{name}/tools/{tool}/description` | Server |
| 23 | DELETE | `/api/servers/{name}/tools/{tool}/description` | Server |
| 24 | GET | `/api/settings` | Settings |
| 25 | PUT | `/api/system-config` | Settings |
| 26 | GET | `/api/mcp-settings/export` | Settings |
| 27 | GET | `/api/auth/keys` | Bearer Keys |
| 28 | POST | `/api/auth/keys` | Bearer Keys |
| 29 | PUT | `/api/auth/keys/{id}` | Bearer Keys |
| 30 | DELETE | `/api/auth/keys/{id}` | Bearer Keys |
| 31 | GET | `/api/groups` | Group |
| 32 | GET | `/api/groups/{id}` | Group |
| 33 | POST | `/api/groups` | Group |
| 34 | POST | `/api/groups/batch` | Group |
| 35 | PUT | `/api/groups/{id}` | Group |
| 36 | DELETE | `/api/groups/{id}` | Group |
| 37 | POST | `/api/groups/{id}/servers` | Group |
| 38 | DELETE | `/api/groups/{id}/servers/{name}` | Group |
| 39 | PUT | `/api/groups/{id}/servers/batch` | Group |
| 40 | GET | `/api/users` | User |
| 41 | POST | `/api/users` | User |
| 42 | PUT | `/api/users/{username}` | User |
| 43 | DELETE | `/api/users/{username}` | User |
| 44 | GET | `/api/users-stats` | User |
| 45 | GET | `/api/cost/servers` | Cost |
| 46 | GET | `/api/cost/groups` | Cost |
| 47 | GET | `/api/market/servers` | Market |
| 48 | GET | `/api/market/servers/search` | Market |
| 49 | GET | `/api/market/servers/{name}` | Market |
| 50 | GET | `/api/market/categories` | Market |
| 51 | GET | `/api/market/tags` | Market |
| 52 | GET | `/api/cloud/servers` | Cloud |
| 53 | GET | `/api/cloud/servers/search` | Cloud |
| 54 | GET | `/api/cloud/servers/{name}` | Cloud |
| 55 | GET | `/api/cloud/categories` | Cloud |
| 56 | GET | `/api/cloud/tags` | Cloud |
| 57 | GET | `/api/cloud/servers/{name}/tools` | Cloud |
| 58 | POST | `/api/cloud/servers/{name}/tools/{tool}/call` | Cloud |
| 59 | GET | `/api/registry/servers` | Registry |
| 60 | GET | `/api/registry/servers/versions` | Registry |
| 61 | GET | `/api/registry/servers/version` | Registry |
| 62 | GET | `/api/prompts` | Prompt |
| 63 | POST | `/api/prompts` | Prompt |
| 64 | PUT | `/api/prompts/{id}` | Prompt |
| 65 | DELETE | `/api/prompts/{id}` | Prompt |
| 66 | GET | `/api/resources` | Resource |
| 67 | POST | `/api/resources` | Resource |
| 68 | PUT | `/api/resources/{id}` | Resource |
| 69 | DELETE | `/api/resources/{id}` | Resource |
| 70 | POST | `/api/resources/read` | Resource |
| 71 | GET | `/api/logs` | Log |
| 72 | DELETE | `/api/logs` | Log |
| 73 | GET | `/api/logs/stream` | Log |
| 74 | GET | `/api/activities/available` | Activity |
| 75 | GET | `/api/activities` | Activity |
| 76 | GET | `/api/activities/stats` | Activity |
| 77 | GET | `/api/activities/filters` | Activity |
| 78 | GET | `/api/activities/{id}` | Activity |
| 79 | DELETE | `/api/activities/cleanup` | Activity |
| 80 | POST | `/api/templates/export` | Template |
| 81 | GET | `/api/templates/export/groups/{id}` | Template |
| 82 | POST | `/api/templates/import` | Template |
| 83 | POST | `/api/tools/call/{server}` | Tool |
| 84 | POST | `/api/mcp/{server}/prompts/{prompt}` | Tool |
| 85 | POST | `/api/mcpb/upload` | Upload |
| 86 | GET | `/api/changelog/update-info` | System |
| 87 | GET | `/api/openapi.json` | OpenAPI |
| 88 | POST | `/api/cache/clear` | System |
