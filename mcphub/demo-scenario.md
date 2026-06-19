# MCPHub - Kich ban Demo

## Tong quan

Demo nay chung minh MCPHub la trung tam quan ly MCP servers, cho phep AI client
(Claude CLI) ket noi toi 1 endpoint duy nhat va su dung tools tu nhieu servers khac nhau.

**Trang thai hien tai:**
- amap: 12 tools (ban do, tim duong, POI...)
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
2. Chi ra 3 server dang connected (amap, playwright, slack)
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

**Test 2 - Amap (ban do):**
```
> Tim 5 quan ca phe gan Hoan Kiem, Ha Noi
```
Claude se dung tool `maps_search_poi` tu amap server.

**Test 3 - Cross-server (ket hop nhieu server):**
```
> Tim 3 nha hang pho co Ha Noi tren amap, sau do mo trang web cua nha hang dau tien bang playwright
```
Claude se dung `maps_search_poi` (amap) roi `browser_navigate` (playwright).

### 2.3 Test voi Group endpoint

```bash
# Them endpoint chi co group web-tools
claude mcp add mcphub-web --transport http http://localhost:3000/mcp/web-tools
```

```
> Hay mo trang github.com va chup screenshot, sau do gui screenshot len channel #general tren Slack
```
Claude chi thay tools cua playwright + slack (trong group web-tools), khong thay amap.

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
1. Tren Dashboard -> tat server `amap`
2. Quay lai Claude CLI:
```
> Tim nha hang gan day
```
Claude se bao khong co tool phu hop (amap da bi tat).
3. Bat lai amap -> tool hoat dong tro lai.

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
3. Thu truy cap amap -> bi tu choi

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
npx mcphub call maps_search_poi keywords="ca phe" city="Ha Noi" --json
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

## Cac buoc chuan bi truoc khi demo

### Checklist

1. [ ] MCPHub backend dang chay (`pnpm dev`)
2. [ ] PostgreSQL dang chay voi DB `mcphub`
3. [ ] Dang nhap duoc vao dashboard (`admin` / `123456`)
4. [ ] It nhat 2-3 MCP servers connected (amap, playwright, slack)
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
