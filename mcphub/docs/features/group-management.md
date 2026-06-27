---
title: 'Quản lý Group'
description: 'Tổ chức server thành nhóm để kiểm soát truy cập và phân nhóm công cụ'
---

## Tổng quan

Group Management cho phép tổ chức MCP server thành các collection logic dựa trên chức năng, use case, hoặc yêu cầu truy cập. Mỗi group có endpoint MCP riêng và có thể cấu hình danh sách tool được expose cho từng server trong group.

## Khái niệm cơ bản

Group là tập hợp có tên của các MCP server, truy cập qua endpoint riêng. Thay vì kết nối tới tất cả server, AI client có thể kết nối tới một group cụ thể để chỉ thấy các tool liên quan.

**Lợi ích:**
- Tập trung tool theo use case — AI client chỉ thấy tool phù hợp
- Giảm overhead tool discovery
- Cô lập môi trường (dev/staging/prod)
- Cấu hình tool riêng biệt per-group mà không ảnh hưởng cấu hình gốc

## API Endpoints

### CRUD Group

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/groups` | Liệt kê tất cả group |
| `GET` | `/api/groups/:id` | Lấy thông tin một group |
| `POST` | `/api/groups` | Tạo group mới |
| `POST` | `/api/groups/batch` | Tạo nhiều group cùng lúc |
| `PUT` | `/api/groups/:id` | Cập nhật thông tin group |
| `DELETE` | `/api/groups/:id` | Xóa group |

### Quản lý server trong group

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/groups/:id/servers` | Danh sách server trong group |
| `POST` | `/api/groups/:id/servers` | Thêm server vào group |
| `DELETE` | `/api/groups/:id/servers/:serverName` | Xóa server khỏi group |
| `PUT` | `/api/groups/:id/servers/batch` | Cập nhật danh sách server hàng loạt |

### Cấu hình tool per-group

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/groups/:id/server-configs` | Lấy config tool của tất cả server trong group |
| `GET` | `/api/groups/:id/server-configs/:serverName` | Lấy config tool của một server trong group |
| `PUT` | `/api/groups/:id/server-configs/:serverName/tools` | Cập nhật tool selection cho server trong group |

## Tạo Group

### Qua Dashboard

1. Điều hướng đến mục **Groups** trong navigation
2. Nhấn **"Create Group"**
3. Điền tên group (unique identifier)
4. Chọn servers để thêm vào group

### Qua API

```bash
curl -X POST http://localhost:3000/api/groups \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "name": "web-automation",
    "servers": ["playwright", "fetch"]
  }'
```

## Endpoint của Group

Mỗi group có endpoint MCP riêng:

| Transport | URL |
|-----------|-----|
| HTTP MCP | `http://localhost:3000/mcp/{group-name}` |
| SSE (legacy) | `http://localhost:3000/sse/{group-name}` |

Khi AI client kết nối vào group endpoint, nó chỉ thấy tool từ các server trong group đó.

## Cấu hình Tool Per-Group

Đây là tính năng cho phép chọn subset tool từ mỗi server cho group cụ thể, **độc lập** với cấu hình tool gốc của server. Hữu ích khi bạn muốn một group chỉ expose một số tool nhất định từ server có nhiều tool.

### Xem cấu hình tool hiện tại

```bash
# Xem config tool của tất cả server trong group
curl http://localhost:3000/api/groups/<group-id>/server-configs \
  -H "x-auth-token: <jwt>"

# Xem config tool của một server cụ thể trong group
curl http://localhost:3000/api/groups/<group-id>/server-configs/fetch \
  -H "x-auth-token: <jwt>"
```

### Cập nhật tool selection cho server trong group

```bash
# Chỉ expose một số tool cụ thể từ server "fetch" cho group này
curl -X PUT "http://localhost:3000/api/groups/<group-id>/server-configs/fetch/tools" \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "tools": ["fetch_url", "fetch_html"] }'

# Expose tất cả tool (bỏ restriction)
curl -X PUT "http://localhost:3000/api/groups/<group-id>/server-configs/fetch/tools" \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "tools": "all" }'
```

**Giá trị `tools`:**
- `"all"` — expose tất cả tool từ server đó (mặc định)
- `["tool1", "tool2", ...]` — chỉ expose các tool trong danh sách

> **Lưu ý:** Cấu hình per-group chỉ lọc tool ra. Tool phải đang enabled ở cấp server để có thể expose qua group. Tool bị tắt ở cấp server sẽ không xuất hiện dù group config có include tên đó.

### Ví dụ thực tế

Bạn có server `github` với 15 tool. Group `readonly-tools` chỉ nên cho phép read operations:

```bash
curl -X PUT "http://localhost:3000/api/groups/<group-id>/server-configs/github/tools" \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "tools": [
      "search_repositories",
      "get_file_contents",
      "list_issues",
      "get_issue"
    ]
  }'
```

## Thêm/xóa server khỏi group

### Qua Dashboard

1. Điều hướng tới group trong dashboard
2. Nhấn **"Manage Servers"**
3. Chọn/bỏ chọn server
4. Nhấn **"Save Changes"**

### Qua API

```bash
# Thêm server
curl -X POST http://localhost:3000/api/groups/<id>/servers \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "serverName": "new-server" }'

# Xóa server
curl -X DELETE http://localhost:3000/api/groups/<id>/servers/server-name \
  -H "x-auth-token: <jwt>"

# Cập nhật hàng loạt (thay thế toàn bộ danh sách)
curl -X PUT http://localhost:3000/api/groups/<id>/servers/batch \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "servers": ["fetch", "playwright"] }'
```

## Smart Routing với Group

Smart Routing hỗ trợ scope theo group — chỉ tìm kiếm tool trong group cụ thể:

```
http://localhost:3000/mcp/$smart/{group-name}
```

Kết hợp với per-group tool selection, đây là cách mạnh để phân vùng tool discovery theo môi trường hoặc team.

## Ví dụ use case

**Phân chia theo môi trường:**
```
/mcp/development  → server dev có full tools
/mcp/production   → cùng server nhưng giới hạn tool nguy hiểm
/mcp/$smart/production → tìm kiếm tool trong prod scope
```

**Phân chia theo team:**
```
/mcp/backend-team   → database, api-tools, github
/mcp/frontend-team  → playwright, fetch, figma
/mcp/devops-team    → kubernetes, docker, monitoring
```

## Xử lý sự cố

**Group không truy cập được:**
- Kiểm tra server trong group đang ở trạng thái connected
- Verify tên group trong URL (case-sensitive)
- Kiểm tra bearer key / JWT hợp lệ

**Tool không xuất hiện trong group:**
- Xác nhận server đã được thêm vào group
- Kiểm tra tool không bị tắt ở cấp server
- Kiểm tra per-group tool selection có include tool đó không (`"all"` hoặc tên cụ thể)
- Xem log server để tìm lỗi

## Xem thêm

- [Smart Routing](./smart-routing.mdx) — tìm kiếm tool trong scope group
- [Server Management](./server-management.mdx) — bật/tắt tool ở cấp server
- [Context Footprint](./context-cost.md) — đo token cost theo group
