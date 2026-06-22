# MCPHub - Kich ban Demo

## Tong quan

Demo nay chung minh MCPHub la trung tam quan ly MCP servers, cho phep AI client
(Claude CLI) ket noi toi 1 endpoint duy nhat va su dung tools tu nhieu servers khac nhau.

**Trang thai hien tai:**
- playwright: 23 tools (dieu khien trinh duyet)
- slack: 8 tools (gui tin nhan, doc channel...)
- fetch: disconnected (can cai Python/uv)

---

## PHAN 1: Demo tren Dashboard (5 phut)

### 1.1 Dang nhap
1. Mo `http://localhost:5173`
2. Dang nhap: `admin` / `123456`
3. Gioi thieu Dashboard: so luong servers, tools, trang thai ket noi

### 1.2 Xem Servers
1. Click `Servers` tren sidebar
2. Chi ra 2 server dang connected (playwright, slack)
3. Click vao 1 server (vi du `playwright`) -> xem danh sach 23 tools
4. Demo toggle bat/tat 1 tool

### 1.3 Tao Group
1. Click `Groups` -> `Add Group`
2. Tao group ten `web-tools` voi description "Tools cho web automation"
3. Them 2 servers: `playwright` (all tools) + `slack` (chi chon `slack_post_message`)
4. Save -> group duoc tao thanh cong
5. Giai thich: AI client ket noi qua `/mcp/web-tools` chi thay tools trong group nay

---

## PHAN 2: Ket noi Claude CLI voi MCPHub (10 phut)

### 2.1 Cau hinh Claude CLI

Buoc 1 - Tat bearer auth (de demo don gian):
- Vao `Settings` tren dashboard
- Tim `Enable Bearer Authentication` -> TAT
- (Trong thuc te nen bat va tao API key)

Buoc 2 - Them MCPHub vao Claude CLI:

```bash
# Mo file config cua Claude CLI
claude mcp add mcphub --transport http http://localhost:3000/mcp
```

Hoac sua file `~/.claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "mcphub-all": {
      "type": "streamableHttp",
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

Buoc 3 - Xac nhan ket noi:
```bash
# Kiem tra MCP servers da ket noi
claude mcp list
```

### 2.2 Test goi tool qua Claude CLI

Mo Claude CLI va thu cac lenh:

**Test 1 - Playwright (dieu khien trinh duyet):**
```
> Hay mo trang google.com va chup screenshot
```
Claude se dung tool `browser_navigate` + `browser_screenshot` tu playwright server.

**Test 2 - Cross-server (ket hop nhieu server):**
```
> Hay mo trang github.com va chup screenshot, sau do gui ket qua len channel #general tren Slack
```
Claude se dung `browser_navigate` + `browser_screenshot` (playwright) roi `slack_post_message` (slack).

### 2.3 Test voi Group endpoint

```bash
# Them endpoint chi co group web-tools
claude mcp add mcphub-web --transport http http://localhost:3000/mcp/web-tools
```

```
> Hay mo trang github.com va chup screenshot, sau do gui screenshot len channel #general tren Slack
```
Claude chi thay tools cua playwright + slack (trong group web-tools).

### 2.4 Test voi Single server endpoint

```bash
# Chi ket noi toi playwright
claude mcp add mcphub-playwright --transport http http://localhost:3000/mcp/playwright
```

```
> Mo trang https://docs.mcphub.app va chup man hinh
```
Claude chi thay 23 tools cua playwright.

---

## PHAN 3: Demo quan ly dong (5 phut)

### 3.1 Them server moi khi dang chay
1. Tren Dashboard -> `Servers` -> `Add Server`
2. Them server moi:
   - Name: `time`
   - Command: `npx`
   - Args: `-y time-mcp`
3. Save -> server tu dong ket noi
4. Quay lai Claude CLI:
```
> May gio roi? (theo timezone Asia/Ho_Chi_Minh)
```
Claude tu dong thay tool moi tu `time` server ma KHONG can restart.

### 3.2 Toggle server
1. Tren Dashboard -> tat server `playwright`
2. Quay lai Claude CLI:
```
> Mo trang google.com
```
Claude se bao khong co tool phu hop (playwright da bi tat).
3. Bat lai playwright -> tool hoat dong tro lai.

### 3.3 Xem Activity Log
1. Vao `Activity` tren sidebar
2. Xem lich su cac tool call vua thuc hien
3. Chi ra: server name, tool name, duration, status, input/output

---

## PHAN 4: Demo Bearer Key (API Key) (5 phut)

### 4.1 Tao API Key
1. Vao `Settings` -> `Keys`
2. Bat `Enable Bearer Authentication`
3. Nhan `Add Key`:
   - Name: `claude-cli-key`
   - Access Type: `System` (full access)
4. Copy key (chi hien 1 lan!)

### 4.2 Ket noi Claude CLI voi API Key

```bash
# Xoa config cu
claude mcp remove mcphub

# Them lai voi API key
claude mcp add mcphub --transport http http://localhost:3000/mcp \
  --header "Authorization: Bearer YOUR_API_KEY_HERE"
```

Test lai:
```
> Mo trang google.com
```

### 4.3 Tao key gioi han quyen
1. Tao key moi:
   - Name: `limited-key`
   - Access Type: `Groups`
   - Allowed Groups: `web-tools`
2. Dung key nay -> chi truy cap duoc tools trong group `web-tools`
3. Thu truy cap server ngoai group -> bi tu choi

---

## PHAN 5: Demo Marketplace (3 phut)

1. Vao `Market` tren sidebar
2. Tab `Registry` -> tim "filesystem"
3. Nhan `Install` -> dien config
4. Server tu dong them va ket noi
5. Claude CLI tu dong thay tools moi

---

## PHAN 6: Demo CLI (3 phut)

```bash
# Dang nhap CLI
npx mcphub login --url http://localhost:3000 --username admin

# Liet ke servers
npx mcphub servers list

# Liet ke tools
npx mcphub tools list

# Xem chi tiet 1 tool
npx mcphub tools get browser_navigate

# Goi tool truc tiep tu CLI
npx mcphub call browser_navigate url="https://google.com" --json
```

---

## Tong ket demo

| Tinh nang | Da demo |
|---|---|
| Dashboard quan ly tap trung | V |
| Ket noi Claude CLI qua MCP endpoint | V |
| Goi tool tu nhieu servers | V |
| Group - phan nhom servers | V |
| Hot-swap - them/xoa server khong restart | V |
| Bearer Key - phan quyen API | V |
| Marketplace - cai server tu registry | V |
| CLI management | V |
| Activity logging | V |

---

## CHI TIET: Luong them moi Server

### Tong quan

Khi nguoi dung nhan **Add Server** tren trang Servers, he thong hien thi form dialog cho phep cau hinh va them 1 MCP server moi. Sau khi luu, backend tu dong ket noi server va broadcast trang thai toi tat ca client dang ket noi.

---

### Buoc 1: Mo form them server

1. Truy cap trang **Servers** (`/servers`)
2. Nhan nut **Add Server** (goc tren phai)
3. Form dialog hien thi voi cac truong nhap

---

### Buoc 2: Form nhap lieu chi tiet

#### 2.1 Cac truong chung (hien thi voi moi loai server)

| Truong | Kieu | Bat buoc | Gia tri mac dinh | Mo ta |
|--------|------|----------|-------------------|-------|
| **Name** | Text | Co | — | Ten dinh danh server (vd: `time`, `playwright`). Phai duy nhat |
| **Description** | Text | Khong | — | Mo ta chuc nang cua server |
| **Visibility** | Select | Khong | `private` | Pham vi hien thi: `private` (chi owner/admin), `public` (tat ca user da xac thuc) |
| **Type** | Radio | Co | — | Loai ket noi: `stdio`, `sse`, `streamable-http`, `openapi` |

#### 2.2 Truong rieng theo tung loai server

**Loai `stdio` (Command-based) — chay lenh local:**

| Truong | Kieu | Bat buoc | Mo ta |
|--------|------|----------|-------|
| **Command** | Text | Co | Lenh chay server (vd: `npx`, `python`, `node`) |
| **Arguments** | Text | Co | Tham so lenh, cach nhau boi dau cach (vd: `-y time-mcp`) |
| **Environment Variables** | Key-Value pairs | Khong | Bien moi truong truyen cho process (vd: `API_KEY=xxx`) |

> Luu y: Chi admin moi duoc tao server loai `stdio` (vi co the chay lenh tuy y tren he thong).

**Loai `sse` (Server-Sent Events) va `streamable-http`:**

| Truong | Kieu | Bat buoc | Mo ta |
|--------|------|----------|-------|
| **URL** | Text | Co | Dia chi endpoint cua MCP server (vd: `http://localhost:8080/sse`) |
| **Headers** | Key-Value pairs | Khong | HTTP headers gui kem request |
| **Environment Variables** | Key-Value pairs | Khong | Bien moi truong |
| **Passthrough Headers** | Text (cach boi dau phay) | Khong | Headers tu MCP client request se duoc truyen qua toi upstream server |

Phan mo rong **Keep-Alive** (chi co voi `sse` va `streamable-http`):

| Truong | Kieu | Mac dinh | Mo ta |
|--------|------|----------|-------|
| **Enable Keep-Alive** | Checkbox | Tat | Bat ping dinh ky de giu ket noi |
| **Keep-Alive Interval** | Number (ms) | 60000 | Khoang cach giua cac lan ping (min: 5000, max: 300000) |

**Loai `openapi` (OpenAPI Specification):**

| Truong | Kieu | Bat buoc | Mo ta |
|--------|------|----------|-------|
| **Input Mode** | Radio | Co | `url` (nhap URL spec) hoac `schema` (nhap JSON truc tiep) |
| **OpenAPI URL** | Text | Co (neu mode=url) | URL tro toi file OpenAPI spec |
| **OpenAPI Schema** | Textarea (JSON) | Co (neu mode=schema) | Noi dung JSON cua OpenAPI spec |
| **Version** | Text | Khong | Phien ban OpenAPI (mac dinh: `3.1.0`) |
| **Headers** | Key-Value pairs | Khong | HTTP headers gui kem request |
| **Passthrough Headers** | Text | Khong | Headers truyen qua tu client |

Phan **Security** cua OpenAPI (chon 1 trong 5 kieu):

| Kieu bao mat | Truong can nhap |
|--------------|-----------------|
| `none` | Khong can truong nao |
| `apiKey` | apiKeyName, apiKeyIn (`header`/`query`/`cookie`), apiKeyValue |
| `http` | httpScheme (`basic`/`bearer`/`digest`), httpCredentials |
| `oauth2` | tokenUrl, clientId, clientSecret, token |
| `openIdConnect` | openIdConnectUrl, openIdConnectToken |

#### 2.3 Phan mo rong Request Options (chung cho moi loai)

| Truong | Kieu | Mac dinh | Mo ta |
|--------|------|----------|-------|
| **Timeout** | Number (ms) | 60000 | Thoi gian cho toi da cho 1 request (min: 1000, max: 300000) |
| **Max Total Timeout** | Number (ms) | — | Tong thoi gian toi da cho 1 phien lam viec |
| **Reset Timeout on Progress** | Checkbox | Bat | Reset timeout khi nhan duoc du lieu (tranh timeout khi server tra cham) |

---

### Buoc 3: Xu ly truoc khi gui (Frontend)

1. **Validate form**: Kiem tra cac truong bat buoc da duoc dien
2. **Phat hien bien moi truong**: He thong quet payload tim cac pattern `${VARIABLE}` (vd: `${API_KEY}`, `${HOME}`). Neu tim thay, hien dialog xac nhan de nguoi dung biet rang cac bien nay can duoc dinh nghia
3. **Build payload**: Ham `buildServerPayload()` (`frontend/src/utils/serverFormPayload.ts`):
   - Chuyen EnvVar array thanh `Record<string, string>`
   - Parse chuoi passthrough headers (cach boi dau phay) thanh mang
   - Parse JSON schema (neu openapi mode=schema)
   - Chi gui cac truong lien quan toi loai server da chon
   - Loai bo cac truong rong/undefined

---

### Buoc 4: Gui request toi backend

**Request:**
```
POST /api/servers
Authorization: Bearer <token> (neu bat auth)
Content-Type: application/json

{
  "name": "ten-server",
  "config": {
    "type": "stdio",
    "description": "Mo ta",
    "command": "npx",
    "args": ["-y", "time-mcp"],
    "env": { "TZ": "Asia/Ho_Chi_Minh" },
    "visibility": "private",
    "options": {
      "timeout": 60000,
      "resetTimeoutOnProgress": true
    }
  }
}
```

---

### Buoc 5: Backend xu ly (serverController.createServer)

File: `src/controllers/serverController.ts`

**Quy trinh xu ly:**

1. **Validate co ban:**
   - `name`: bat buoc, kieu string, khong rong
   - `config`: bat buoc, phai la object
   - Kiem tra config co chua `url`, `openapi`, hoac `command` + `args`
   - Neu khong co gi → tra loi `400 Bad Request`

2. **Validate loai server:**
   - Neu `type` duoc chi dinh, phai la 1 trong: `stdio`, `sse`, `streamable-http`, `openapi`
   - `sse`/`streamable-http`: bat buoc co `url`
   - `openapi`: bat buoc co `url` hoac `schema`

3. **Kiem tra quyen:**
   - User khong phai admin → KHONG duoc tao server `stdio` (tra ve `403 Forbidden`)
   - User thuong chi duoc tao `sse`, `streamable-http`, `openapi`

4. **Normalize config** (`normalizeServerConfigForPersistence`):
   - Suy luan `type` tu config neu chua co (dua vao `url`, `command`, `openapi`)
   - Xoa cac truong khong lien quan (vd: server `stdio` thi xoa `url`, `keepAlive`)
   - Gan mac dinh: `enabled=true`, `visibility='private'`

5. **Gan owner:**
   - Admin: co the chi dinh `owner`, mac dinh la chinh minh
   - User thuong: luon la chinh minh

6. **Mac dinh Keep-Alive:**
   - Server loai `sse`: tu dong set `keepAliveInterval=60000` neu chua co

---

### Buoc 6: Luu tru du lieu

**Cach 1 — Database (PostgreSQL, khi co `DB_URL`):**

File: `src/dao/ServerDaoDbImpl.ts`

- Goi `ServerDao.create(server)` → TypeORM luu vao bang `servers`
- Cac cot chinh: `name` (unique), `type`, `url`, `command`, `args` (JSON), `env` (JSON), `headers` (JSON), `enabled`, `owner`, `visibility`, `tools` (JSON), `options` (JSON), `openapi` (JSON), `createdAt`, `updatedAt`

**Cach 2 — File JSON (khi khong co database):**

File: `src/dao/ServerDao.ts`

- Doc `mcp_settings.json` → them `mcpServers[name] = config` → ghi lai file

---

### Buoc 7: Ket noi server tu dong

Sau khi luu thanh cong, backend tu dong thuc hien:

1. **`notifyToolChanged(name)`** → kich hoat dang ky tools
2. **`registerAllTools()`** → goi `initializeClientsFromSettings()`
3. **Khoi tao ket noi** theo loai server:
   - `stdio`: spawn child process voi `command` + `args`
   - `sse`/`streamable-http`: tao HTTP client ket noi toi `url`
   - `openapi`: khoi tao OpenAPI client tu spec
4. **Kham pha tools**: goi `listTools()` qua MCP protocol de lay danh sach tools ma server cung cap
5. **Luu ServerInfo** vao memory: ten server, trang thai, danh sach tools/prompts/resources
6. **Thiet lap Keep-Alive** (neu bat): gui ping dinh ky de giu ket noi

---

### Buoc 8: Cap nhat giao dien realtime

1. Backend gui **WebSocket broadcast** `toolListChanged` toi tat ca frontend client
2. Frontend nhan event → goi lai API lay danh sach servers moi
3. Trang **Servers** tu dong cap nhat:
   - Server moi xuat hien trong danh sach
   - Trang thai ket noi: `connecting` → `online` (neu thanh cong) hoac `error` (neu loi)
   - Hien thi so luong tools da kham pha duoc

---

### So do luong tong the

```
Nguoi dung                  Frontend (React)                 Backend (Express)              MCP Server
    |                            |                                |                            |
    |-- Nhan "Add Server" ----->|                                |                            |
    |                            |-- Hien thi form dialog       |                            |
    |-- Dien form, nhan Save -->|                                |                            |
    |                            |-- Validate form              |                            |
    |                            |-- Phat hien ${VAR}           |                            |
    |                            |-- buildServerPayload()       |                            |
    |                            |-- POST /api/servers -------->|                            |
    |                            |                               |-- Validate request        |
    |                            |                               |-- Kiem tra quyen          |
    |                            |                               |-- Normalize config        |
    |                            |                               |-- Luu DB/File             |
    |                            |                               |-- notifyToolChanged()     |
    |                            |                               |-- Khoi tao transport ---->|
    |                            |                               |                           |-- Ket noi
    |                            |                               |<-- listTools() response --|
    |                            |                               |-- Luu ServerInfo          |
    |                            |<-- WebSocket broadcast ------|                            |
    |                            |-- Cap nhat UI               |                            |
    |<-- Thay server moi -------|                                |                            |
```

---

### Xu ly loi

| Loi | HTTP Code | Nguyen nhan |
|-----|-----------|-------------|
| `Name is required` | 400 | Chua nhap ten server |
| `Server configuration must include either a URL, OpenAPI specification URL or schema, or command with arguments` | 400 | Thieu thong tin ket noi |
| `Invalid server type` | 400 | Type khong hop le |
| `Non-admin users cannot create stdio servers` | 403 | User thuong tao server stdio |
| `Server already exists` | 409 | Ten server da ton tai |
| `Internal server error` | 500 | Loi he thong |

---

## Cac buoc chuan bi truoc khi demo

### Checklist

1. [ ] MCPHub backend dang chay (`pnpm dev`)
2. [ ] PostgreSQL dang chay voi DB `mcphub`
3. [ ] Dang nhap duoc vao dashboard (`admin` / `123456`)
4. [ ] It nhat 2-3 MCP servers connected (playwright, slack, fetch)
5. [ ] Claude CLI da cai (`npm install -g @anthropic-ai/claude-code`)
6. [ ] Claude CLI co API key Anthropic hop le
7. [ ] (Optional) Cai `uvx` de server `fetch` hoat dong: `pip install uv`

### Xu ly su co thuong gap

**Claude CLI khong thay tools:**
- Kiem tra bearer auth da tat hoac co API key dung
- Kiem tra endpoint URL dung (`http://localhost:3000/mcp`)
- Chay `claude mcp list` de xem trang thai ket noi

**Server khong ket noi:**
- Kiem tra command co ton tai (`npx`, `uvx`...)
- Xem logs tren dashboard (`Logs` page)
- Thu reload server

**Loi ECONNREFUSED:**
- Backend chua start -> chay `pnpm backend:dev`
- Sai port -> kiem tra `.env` PORT=3000
