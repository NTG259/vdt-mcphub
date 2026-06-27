# Built-in Resources

## Overview

MCPHub lưu trữ và phục vụ resources của chính nó qua MCP — không cần upstream server. Resources này được expose qua `resources/list` và `resources/read`, đồng thời có thể đính kèm vào [Built-in Prompts](./builtin-prompts.md) (skills).

Có hai loại resource:

| Loại | `type` | Mô tả |
|------|--------|--------|
| **Static** | `static` | Nội dung tĩnh, dùng làm context hoặc dữ liệu tham chiếu |
| **Safety** | `safety` | Tài liệu hướng dẫn an toàn/chính sách, được xử lý ưu tiên trong MCP |

## API Endpoints

Tất cả các route yêu cầu xác thực. Các thao tác ghi yêu cầu quyền admin.

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/resources` | Liệt kê tất cả built-in resources |
| `GET` | `/api/resources/:id` | Lấy resource theo ID |
| `POST` | `/api/resources` | Tạo resource mới |
| `PUT` | `/api/resources/:id` | Cập nhật resource |
| `DELETE` | `/api/resources/:id` | Xóa resource |
| `POST` | `/api/resources/read` | Đọc nội dung resource theo URI |

## Schema

### BuiltinResource

| Field | Type | Bắt buộc | Mô tả |
|-------|------|----------|--------|
| `id` | string | auto | ID sinh tự động |
| `uri` | string | ✓ | URI định danh duy nhất, không thay đổi được sau khi tạo |
| `name` | string | | Tên hiển thị |
| `description` | string | | Mô tả ngắn |
| `mimeType` | string | mặc định `text/plain` | MIME type của nội dung |
| `content` | string | ✓ | Nội dung resource |
| `type` | `'static'` \| `'safety'` | mặc định `static` | Loại resource |
| `enabled` | boolean | mặc định `true` | `false` = ẩn khỏi MCP client |
| `sensitive` | boolean | mặc định `false` | `true` = ẩn `content` khỏi response với non-admin |

## Tạo resource

### Resource tĩnh

```bash
curl -X POST http://localhost:3000/api/resources \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "uri": "builtin://guidelines/coding-style",
    "name": "Coding Style Guide",
    "description": "Quy tắc viết code của dự án",
    "mimeType": "text/markdown",
    "content": "# Coding Style\n\n1. Dùng 2 spaces indent\n2. Single quotes...",
    "type": "static",
    "enabled": true
  }'
```

### Resource nhạy cảm (nội dung ẩn với non-admin)

```bash
curl -X POST http://localhost:3000/api/resources \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "uri": "builtin://secrets/api-guidelines",
    "name": "Internal API Guidelines",
    "content": "Nội dung bí mật...",
    "sensitive": true
  }'
```

Khi `sensitive: true`:
- `GET /api/resources` và `GET /api/resources/:id` trả về `{ contentRedacted: true }` thay vì `content` với non-admin.
- `POST /api/resources/read` với URI này trả về `403` với non-admin.

## Đọc nội dung resource

```bash
curl -X POST http://localhost:3000/api/resources/read \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{ "uri": "builtin://guidelines/coding-style" }'
```

## Cập nhật resource

```bash
curl -X PUT http://localhost:3000/api/resources/<id> \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "content": "Nội dung mới",
    "description": "Mô tả cập nhật"
  }'
```

**Lưu ý:** Trường `uri` là bất biến — không thể thay đổi sau khi tạo.

## Ràng buộc với Built-in Prompts

- Không thể **disable** resource nếu có skill (prompt type=skill) đang được bật (`enabled: true`) và đang tham chiếu resource đó.
- Không thể **xóa** resource nếu có bất kỳ prompt nào (dù enabled hay disabled) tham chiếu tới URI đó.

```bash
# Nếu skill "code-review-skill" đang enabled và dùng resource này:
curl -X PUT http://localhost:3000/api/resources/<id> \
  -H "x-auth-token: <jwt>" \
  -d '{ "enabled": false }'
# → 409 RESOURCE_IN_USE: Cannot disable resource that is referenced by enabled skills
```

## Xóa resource

```bash
curl -X DELETE http://localhost:3000/api/resources/<id> \
  -H "x-auth-token: <jwt>"
```

Trả về `409` nếu resource đang được prompt tham chiếu.

## Xem thêm

- [Built-in Prompts & Skills](./builtin-prompts.md) — đính kèm resource vào skill
