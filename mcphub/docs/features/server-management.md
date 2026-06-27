---
title: 'Quản lý MCP Server'
description: 'Cấu hình, giám sát và điều khiển nhiều MCP server từ một dashboard duy nhất'
---

## Tổng quan

Hệ thống quản lý server của MCPHub cho phép cấu hình, theo dõi và điều khiển nhiều MCP server từ một dashboard. Tất cả thay đổi được áp dụng ngay lập tức mà không cần restart.

## Thêm MCP Server

MCPHub hỗ trợ bốn loại upstream transport. Chọn loại phù hợp trước khi điền form dashboard hoặc JSON body.

| Transport (`type`) | Mô tả | Trường chính |
|--------------------|--------|--------------|
| `stdio` (mặc định) | MCPHub khởi chạy child process và giao tiếp MCP qua stdio. | `command`, `args`, `env` |
| `sse` | HTTP endpoint Server-Sent Events duy trì lâu dài. | `url`, `headers`, `enableKeepAlive`, `keepAliveInterval` |
| `streamable-http` | MCP Streamable HTTP transport. | `url`, `headers` |
| `openapi` | Wrap một OpenAPI service để các operation xuất hiện như MCP tool. | `openapi.url` hoặc `openapi.schema`, `headers` tùy chọn |

### Qua Dashboard

1. Truy cập `http://localhost:3000` và đăng nhập.
2. Nhấn **"Add Server"** và chọn transport type.
3. Điền các trường tương ứng. Các trường tùy chọn chung cho mọi transport: `enabled`, `owner`, `description`, `passthroughHeaders`, `oauth`, `proxy`.

### Qua file cấu hình

Chỉnh sửa `mcp_settings.json`:

```json
{
  "mcpServers": {
    "fetch": {
      "type": "stdio",
      "command": "uvx",
      "args": ["mcp-server-fetch"],
      "env": { "USER_AGENT": "MCPHub/1.0" }
    },
    "weather": {
      "type": "streamable-http",
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer ${WEATHER_TOKEN}" }
    },
    "stripe": {
      "type": "openapi",
      "openapi": { "url": "https://stripe.com/api/openapi.json" }
    }
  }
}
```

### Qua API

```bash
curl -X POST http://localhost:3000/api/servers \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "name": "fetch-server",
    "config": {
      "type": "stdio",
      "command": "uvx",
      "args": ["mcp-server-fetch"]
    }
  }'
```

## Vòng đời Server

### Các API endpoint vòng đời

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/servers` | Liệt kê tất cả server |
| `GET` | `/api/servers/:name` | Lấy config của một server |
| `POST` | `/api/servers` | Thêm server mới |
| `POST` | `/api/servers/batch` | Thêm nhiều server cùng lúc |
| `PUT` | `/api/servers/:name` | Cập nhật config server |
| `DELETE` | `/api/servers/:name` | Xóa server |
| `POST` | `/api/servers/:name/toggle` | Bật/tắt server |
| `POST` | `/api/servers/:name/reload` | Reload config và restart server |
| `POST` | `/api/servers/:name/reinstall` | Xóa package cache và cài lại dependencies |

### Bật/tắt server

```bash
# Tắt server
curl -X POST http://localhost:3000/api/servers/fetch/toggle \
  -H "x-auth-token: <jwt>" \
  -d '{ "enabled": false }'

# Bật lại
curl -X POST http://localhost:3000/api/servers/fetch/toggle \
  -H "x-auth-token: <jwt>" \
  -d '{ "enabled": true }'
```

### Reinstall server

Dùng khi server bị lỗi do package cache hỏng. Endpoint này xóa cache và tải lại dependencies:

```bash
curl -X POST http://localhost:3000/api/servers/fetch/reinstall \
  -H "x-auth-token: <jwt>"
```

> Tương đương với "xóa `node_modules` rồi `npm install` lại" — server sẽ restart sau khi hoàn thành.

## Quản lý Tool của Server

Mỗi tool trong một server có thể được bật/tắt riêng lẻ và tùy chỉnh description mà không ảnh hưởng đến cấu hình upstream.

### Bật/tắt tool

```bash
# Tắt một tool cụ thể
curl -X POST "http://localhost:3000/api/servers/fetch/tools/fetch_url/toggle" \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "enabled": false }'
```

Tool bị tắt sẽ không xuất hiện trong `tools/list` của MCP client và không tính vào [Context Footprint](./context-cost.md) phần `exposed`.

### Cập nhật description của tool

Override description gốc từ upstream bằng mô tả tùy chỉnh:

```bash
curl -X PUT "http://localhost:3000/api/servers/fetch/tools/fetch_url/description" \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "description": "Mô tả tùy chỉnh cho AI model hiểu rõ hơn" }'
```

### Reset description về mặc định

```bash
curl -X DELETE "http://localhost:3000/api/servers/fetch/tools/fetch_url/description" \
  -H "x-auth-token: <jwt>"
```

> **Lưu ý URL encoding:** Tên tool hoặc server có chứa `/` cần được URL-encode (`/` → `%2F`) trong path parameter.

## Quản lý Prompt của Server

Tương tự tool, các prompt từ upstream MCP server cũng có thể được quản lý riêng.

| Method | Path | Mô tả |
|--------|------|--------|
| `POST` | `/api/servers/:server/prompts/:prompt/toggle` | Bật/tắt prompt |
| `PUT` | `/api/servers/:server/prompts/:prompt/description` | Override description |
| `DELETE` | `/api/servers/:server/prompts/:prompt/description` | Reset về mặc định |

```bash
# Tắt một prompt
curl -X POST "http://localhost:3000/api/servers/myserver/prompts/my-prompt/toggle" \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "enabled": false }'
```

## Quản lý Resource của Server

| Method | Path | Mô tả |
|--------|------|--------|
| `POST` | `/api/servers/:server/resources/:uri/toggle` | Bật/tắt resource |
| `PUT` | `/api/servers/:server/resources/:uri/description` | Override description |
| `DELETE` | `/api/servers/:server/resources/:uri/description` | Reset về mặc định |

```bash
# Tắt một resource
curl -X POST "http://localhost:3000/api/servers/myserver/resources/file%3A%2F%2Fexample/toggle" \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "enabled": false }'
```

## Giám sát trạng thái

### Chỉ báo trạng thái

- 🟢 **Running**: Server đang hoạt động và phản hồi
- 🟡 **Starting**: Server đang khởi tạo
- 🔴 **Stopped**: Server không chạy
- ⚠️ **Error**: Server gặp lỗi

### Log theo thời gian thực

- **Dashboard Logs**: Nhấn vào server để xem log
- **API Logs**: Truy cập qua endpoint `/api/logs`
- **Streaming**: Subscribe log stream qua `GET /api/logs/stream` (SSE)

## Biến môi trường trong config

Server có thể dùng biến môi trường trong cấu hình:

```json
{
  "server-name": {
    "command": "python",
    "args": ["server.py"],
    "env": {
      "API_KEY": "${YOUR_API_KEY}",
      "BASE_URL": "${API_BASE:-https://api.example.com}"
    }
  }
}
```

Cú pháp expansion:
- `${VAR_NAME}` — expand thành giá trị biến môi trường
- `${VAR_NAME:-default}` — dùng default nếu biến chưa được set

## Xử lý sự cố

**Server không khởi động được:**
1. Kiểm tra log server trong dashboard
2. Xác nhận `command` có trong PATH
3. Kiểm tra tất cả biến môi trường bắt buộc đã được set
4. Thử lệnh thủ công trong terminal
5. Nếu lỗi do package cache: dùng `POST /api/servers/:name/reinstall`

**Tool không xuất hiện:**
1. Chờ server khởi tạo hoàn tất
2. Kiểm tra tool không bị tắt (toggle)
3. Xem log server để tìm lỗi tool registration
4. Verify MCP protocol compatibility

## Xem thêm

- [Group Management](./group-management.md) — tổ chức server theo nhóm, cấu hình tool per-group
- [Smart Routing](./smart-routing.mdx) — tìm kiếm tool tự động
- [Context Footprint](./context-cost.md) — đo lường token cost của từng server
- [OpenAPI Integration](./openapi-integration.md) — expose tool qua REST endpoint
