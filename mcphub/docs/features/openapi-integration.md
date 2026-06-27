# OpenAPI Integration

## Overview

MCPHub tự động sinh OpenAPI 3.0 specification từ tất cả MCP tools đang kết nối. Điều này cho phép tích hợp với các client hỗ trợ OpenAPI như **Open WebUI**, Swagger UI, hoặc bất kỳ HTTP client nào — mà không cần MCP protocol.

Ngoài ra, MCPHub cũng expose các endpoint HTTP để thực thi tool trực tiếp qua REST (không qua MCP transport).

## Endpoints

Tất cả OpenAPI endpoints **không yêu cầu xác thực** (public) và có CORS header mở để dễ tích hợp.

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/openapi.json` | OpenAPI spec của tất cả servers |
| `GET` | `/api/:groupName/openapi.json` | OpenAPI spec của một group cụ thể |
| `GET` | `/api/openapi/servers` | Danh sách servers có thể filter |
| `GET` | `/api/openapi/stats` | Thống kê số lượng tools |
| `GET/POST` | `/api/tools/:serverName/:toolName` | Thực thi tool của server cụ thể |
| `GET/POST` | `/api/:groupName/tools/:serverName/:toolName` | Thực thi tool trong scope của group |

## Lấy OpenAPI Spec

### Toàn bộ servers

```bash
curl http://localhost:3000/api/openapi.json
```

### Lọc theo group

```bash
curl http://localhost:3000/api/web-tools/openapi.json
```

### Lọc theo query params

```bash
# Chỉ lấy spec của một vài server
curl "http://localhost:3000/api/openapi.json?servers=fetch,playwright"

# Lọc theo group (query param thay cho path)
curl "http://localhost:3000/api/openapi.json?group=web-tools"

# Bao gồm cả tool đang disabled
curl "http://localhost:3000/api/openapi.json?includeDisabled=true"

# Tùy chỉnh metadata
curl "http://localhost:3000/api/openapi.json?title=My+Tools&version=2.0&serverUrl=https://hub.example.com"
```

### Query parameters

| Param | Mô tả |
|-------|--------|
| `title` | Tiêu đề spec (mặc định: `MCPHub Tools`) |
| `description` | Mô tả spec |
| `version` | Phiên bản spec |
| `serverUrl` | Base URL server trong spec |
| `includeDisabled` | `true` để bao gồm tool đang tắt |
| `group` | Lọc theo tên group |
| `servers` | Danh sách server cách nhau bằng dấu phẩy |

## Thực thi tool qua REST

Tool có thể được gọi trực tiếp qua HTTP mà không cần MCP transport.

### GET (tham số qua query string)

```bash
curl "http://localhost:3000/api/tools/fetch/fetch_url?url=https://example.com"
```

### POST (tham số qua JSON body)

```bash
curl -X POST http://localhost:3000/api/tools/fetch/fetch_url \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example.com", "timeout": 30 }'
```

### Trong scope của group

```bash
curl -X POST http://localhost:3000/api/web-tools/tools/fetch/fetch_url \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example.com" }'
```

## Tích hợp Open WebUI

Open WebUI hỗ trợ kết nối với OpenAPI endpoint. Cấu hình như sau:

1. Vào **Settings → Tools → Add Tool** trong Open WebUI.
2. Nhập URL: `http://localhost:3000/api/openapi.json`
3. Nếu cần xác thực, thêm bearer key vào header (Open WebUI hỗ trợ custom headers).

Để giới hạn tools hiển thị trong Open WebUI, dùng group-specific spec:

```
http://localhost:3000/api/web-tools/openapi.json
```

## Thống kê

```bash
curl http://localhost:3000/api/openapi/stats
```

```json
{
  "success": true,
  "data": {
    "totalTools": 42,
    "enabledTools": 38,
    "servers": 7
  }
}
```

## Lưu ý

- Tên operation trong spec được tạo từ tên tool có prefix server (`serverName__toolName`).
- Các tool dạng `stdio` server sẽ được proxy qua MCPHub — client REST không cần biết transport.
- Spec được sinh động mỗi request, không cache.

## Xem thêm

- [Server Management](./server-management.md) — bật/tắt tool ảnh hưởng đến spec
- [Group Management](./group-management.md) — tạo group để lọc spec
- [Smart Routing](./smart-routing.md) — tìm kiếm tool qua semantic search
