# Configuration Templates

## Overview

MCPHub hỗ trợ export/import cấu hình dưới dạng template JSON. Tính năng này giúp:

- Sao lưu cấu hình servers và groups
- Chia sẻ cấu hình giữa các instance MCPHub
- Di chuyển một group sang instance khác
- Bootstrap instance mới từ template có sẵn

## API Endpoints

Tất cả route yêu cầu xác thực admin và có rate limit riêng (`templateRateLimiter`).

| Method | Path | Mô tả |
|--------|------|--------|
| `POST` | `/api/templates/export` | Export toàn bộ hoặc một phần cấu hình |
| `GET` | `/api/templates/export/groups/:id` | Export một group dưới dạng template |
| `POST` | `/api/templates/import` | Import template vào instance hiện tại |

## Export cấu hình

### Export toàn bộ

```bash
curl -X POST http://localhost:3000/api/templates/export \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "name": "backup-2026-06",
    "description": "Monthly backup"
  }'
```

### Export có lọc theo group

```bash
curl -X POST http://localhost:3000/api/templates/export \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "name": "web-tools-template",
    "description": "Web automation servers",
    "groupIds": ["<group-uuid-1>", "<group-uuid-2>"],
    "includeDisabledServers": false
  }'
```

### Request body

| Field | Type | Bắt buộc | Mô tả |
|-------|------|----------|--------|
| `name` | string | ✓ | Tên template |
| `description` | string | | Mô tả |
| `groupIds` | string[] | | Chỉ export servers thuộc các group này; nếu bỏ qua = export tất cả |
| `includeDisabledServers` | boolean | mặc định `false` | Có bao gồm server đang disabled không |

### Response

```json
{
  "success": true,
  "data": {
    "name": "web-tools-template",
    "description": "Web automation servers",
    "version": "1.0",
    "exportedAt": "2026-06-27T10:00:00.000Z",
    "servers": { ... },
    "groups": { ... }
  }
}
```

## Export một group

```bash
curl "http://localhost:3000/api/templates/export/groups/<group-id>?name=my-group-template" \
  -H "x-auth-token: <jwt>"
```

- `:id` là UUID hoặc tên của group.
- Query param `name` là tên template (tuỳ chọn).
- Trả về `404` nếu group không tồn tại.

## Import template

```bash
curl -X POST http://localhost:3000/api/templates/import \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d @template.json
```

### Response

```json
{
  "success": true,
  "data": {
    "serversCreated": 3,
    "groupsCreated": 1,
    "serversSkipped": 0,
    "errors": []
  },
  "message": "Imported 3 servers and 1 groups"
}
```

- Servers đã tồn tại (cùng tên) sẽ bị bỏ qua, không ghi đè.
- Owner của servers được import sẽ là user đang thực hiện request.
- Trả về `400` nếu không có item nào được tạo.

## Workflow điển hình

```bash
# 1. Export từ instance nguồn
curl -X POST http://source-hub:3000/api/templates/export \
  -H "x-auth-token: <jwt-source>" \
  -d '{"name":"migrate","includeDisabledServers":true}' \
  > template.json

# 2. Import vào instance đích
curl -X POST http://target-hub:3000/api/templates/import \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt-target>" \
  -d @template.json
```

## Xem thêm

- [Server Management](./server-management.md) — quản lý server thủ công
- [Group Management](./group-management.md) — tổ chức server theo group
- [CLI](./cli.md) — lệnh `mcphub export` để download `mcp_settings.json`
