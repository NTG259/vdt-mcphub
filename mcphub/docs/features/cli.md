---
title: 'CLI'
description: 'Quản lý instance MCPHub đang chạy và gọi MCP tool từ terminal'
---

## Tổng quan

Binary `mcphub` vừa là server vừa là CLI cho hub đang chạy. Gọi `mcphub` không có tham số để khởi động server (hành vi gốc); truyền subcommand để điều khiển hub từ xa (hoặc cục bộ) qua HTTP API.

```bash
mcphub --help                    # liệt kê tất cả subcommand
mcphub <command> [options]       # chạy CLI command
mcphub                           # legacy: khởi động server (giữ nguyên)
```

CLI được ship cùng package npm với server — không cần cài thêm gì.

## Đăng nhập

```bash
mcphub login --url http://localhost:3000 --username admin --password ********
```

JWT được cache trong credentials file tuân theo XDG:

- macOS/Linux: `$XDG_DATA_HOME/mcphub/credentials.json` (mặc định `~/.local/share/mcphub/credentials.json`)
- Legacy: `~/.mcphub/credentials.json` vẫn được dùng nếu tồn tại

Hỗ trợ nhiều **profile** để cùng một shell có thể target `staging`, `prod`... song song:

```bash
mcphub login --profile staging --url https://staging.hub.example
mcphub config use prod
mcphub config list
```

Bạn cũng có thể bypass credentials file hoàn toàn:

| Override | Nguồn |
|----------|--------|
| Flag `--url`, `--token`, `--bearer` | Per-command |
| Env `MCPHUB_URL`, `MCPHUB_TOKEN`, `MCPHUB_TOKEN_KIND` | Shell session / CI |
| Active profile trong `credentials.json` | Mặc định |

Thứ tự ưu tiên: flag → biến môi trường → active profile.

## Global options

| Option | Mô tả |
|--------|--------|
| `--url <url>` | Override base URL của active profile |
| `--token <token>` | Override token của active profile |
| `--bearer` | Coi `--token` là bearer key (mặc định là JWT qua `x-auth-token`) |
| `--profile <name>` | Chọn profile đã lưu khác ngoài `current` |
| `--json` | In JSON thay vì bảng dễ đọc |
| `--debug` | In stack trace khi gặp lỗi |

## Các lệnh

### `servers`

```bash
mcphub servers list
mcphub servers get <name>

# Thêm từ file JSON:
mcphub servers add fetch --from-file ./fetch.json

# Hoặc inline (--arg / --env có thể lặp lại):
mcphub servers add fetch \
  --type stdio --command uvx \
  --arg mcp-server-fetch \
  --env USER_AGENT=mcphub

mcphub servers remove fetch
mcphub servers toggle fetch --on
mcphub servers reload fetch
```

### `groups`

```bash
mcphub groups list
mcphub groups add dev --description "developer tools"
mcphub groups add-server dev fetch
mcphub groups remove-server dev fetch
mcphub groups remove dev
```

`<group>` chấp nhận UUID hoặc tên dễ đọc; CLI tự resolve tên thành id bằng cách list groups trước.

### `keys`

Quản lý bearer key. Admin quản lý cả system-level và user-level key; user thường chỉ quản lý user-level key của mình.

```bash
mcphub keys list
mcphub keys create --name ci --access-type all
mcphub keys create --name dev-only --access-type groups --groups dev,staging
mcphub keys delete <id>
```

Token do hub sinh ra được in một lần khi `create` — copy ngay trước khi thoát.

### `tools` — khám phá tool trước khi gọi

`tools` là index dành cho agent để dùng với `call`: cho biết **tool nào tồn tại, nhận tham số gì, server nào host** mà không cần parse thủ công JSON của `servers list`.

```bash
# Danh sách phẳng tất cả tool trên mọi server đang kết nối
mcphub tools list
mcphub tools list --json                        # machine-readable, không có schema
mcphub tools list --schema --json               # kèm inputSchema của từng tool
mcphub tools list --server fetch                # giới hạn theo server
mcphub tools list --enabled-only

# Xem chi tiết một tool: description, bảng tham số, full input schema, ví dụ lệnh
mcphub tools get fetch_url
mcphub tools get fetch_url --server fetch       # định danh khi hai server có cùng tên tool
mcphub tools schema fetch_url                   # alias cho `get`
```

`tools get` in bảng tham số đánh dấu key nào là `required`, sau đó là JSON schema đầy đủ và ví dụ `mcphub call ...` sẵn sàng paste với required params đã điền.

### `call`

Gọi MCP tool trên hub của active profile. Mặc định dùng `/mcp/$smart` để smart routing chọn tool phù hợp. Workflow agent được khuyến nghị: **`tools list` → `tools get` → `call`**.

```bash
# 1. Tìm tool
mcphub tools list --json | jq '.[] | select(.name | contains("fetch"))'

# 2. Kiểm tra schema
mcphub tools get fetch_url --json | jq '.inputSchema'

# 3. Gọi tool
mcphub call fetch_url url=https://example.com timeout=30
mcphub call fetch_url url=https://example.com --server fetch   # pin vào server cụ thể
mcphub call my_tool --group dev nested='{"a":1}'
mcphub call my_tool --params-json '{"deep":{"v":1}}'
```

Thứ tự ưu tiên routing trong `call`: `--smart` > `--server <name>` > `--group <name>` > mặc định (`$smart`).

**Coerce kiểu tham số `key=value`:**

| Dạng | Kết quả |
|------|---------|
| `n=42`, `f=1.5` | number |
| `b=true`, `b=false` | boolean |
| `x=null` | `null` |
| `obj={"a":1}`, `arr=[1,2]` | parsed JSON |
| `payload=@./body.json` | JSON load từ file |
| `phone=0123` | giữ nguyên string `"0123"` (bảo vệ leading zero) |
| Mọi giá trị còn lại | string |

Dùng `--no-coerce` để coi mọi giá trị là string.

### `export`

Download `mcp_settings.json` từ hub đang chạy:

```bash
mcphub export --out backup.json
mcphub export > backup.json
```

### `discover` / `install` (marketplace)

Khi hub có `systemConfig.discovery.enabled = true`, CLI có thể duyệt marketplace công khai và cài server vào hub hoặc trực tiếp vào file config phía client.

```bash
# Duyệt hub của active profile
mcphub discover --search github --limit 10
mcphub discover info playwright
mcphub discover categories
mcphub discover tags

# Cài vào hub đang dùng (POST /api/servers)
mcphub install playwright

# Cài từ hub khác vào hub hiện tại
mcphub install some-server --remote https://hub.example.com --yes

# Dry-run: chỉ in mcpServers snippet
mcphub install playwright --dry-run

# Cài vào config file kiểu Claude Desktop
mcphub install playwright --to file --out ~/Library/Application\ Support/Claude/claude_desktop_config.json
```

**Lưu ý:**
- `--type` chọn phương thức cài (`npm`, `docker`, `uvx`, `pip`, `binary`). Nếu bỏ qua, hub chọn loại đầu tiên có sẵn.
- `--env KEY=VAL` (có thể lặp lại) inject biến môi trường vào block `env`.
- `--to file` ghi atomic (temp file + rename) để tránh corrupt config file khi crash.

## Exit codes

| Code | Ý nghĩa |
|------|---------|
| `0` | Thành công |
| `1` | Lỗi usage (flag sai, thiếu tham số, trạng thái không hợp lệ) |
| `2` | Lỗi API (response non-2xx từ hub) |

## Workflow agent tự động

Mọi command hỗ trợ `--json` và đọc `MCPHUB_URL` / `MCPHUB_TOKEN`, cho phép agent điều khiển toàn bộ vòng discover → call từ JSON:

```bash
export MCPHUB_URL=http://localhost:3000
export MCPHUB_TOKEN=$JWT

# 1. Liệt kê tool
mcphub tools list --json > tools.json

# 2. Đọc schema của tool cần dùng
mcphub tools get fetch_url --json > schema.json

# 3. Gọi tool
mcphub call fetch_url --params-json "$(jq -n '{url:"https://example.com"}')" --json
```

Output của `tools list --json` được thiết kế phẳng (`{server, serverStatus, name, description, enabled}`) để agent filter trong một pass mà không cần duyệt `servers[*].tools[*]`.

## Scripting và CI

```bash
export MCPHUB_URL=https://hub.example.com
export MCPHUB_TOKEN=$CI_HUB_TOKEN

# Liệt kê server đang không connected
mcphub servers list --json | jq '.[] | select(.status != "connected") | .name'
```

Với bearer-key auth trong CI, thêm `MCPHUB_TOKEN_KIND=bearer` (hoặc `--bearer`). Lưu ý chỉ system-level bearer key với `accessType=all` mới được authorized trên `/api/*` management surface. Scoped system key và user-level key chỉ dùng cho MCP transport.
