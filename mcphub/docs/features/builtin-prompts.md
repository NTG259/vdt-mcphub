# Built-in Prompts & Skills

## Overview

MCPHub có thể lưu trữ và phục vụ prompt của chính nó thông qua MCP — không cần upstream server bên ngoài. Có hai loại:

| Loại | `type` | Mô tả |
|------|--------|--------|
| **Template** | `template` | Prompt tĩnh, mặc định được bật, dùng làm boilerplate hoặc system prompt |
| **Skill** | `skill` | Prompt đặc biệt yêu cầu có `title`, mặc định bị tắt (`enabled: false`) cho đến khi admin bật |

Tất cả prompt đều được expose qua MCP endpoint chuẩn (`prompts/list`, `prompts/get`). Chỉ prompt có `enabled: true` mới xuất hiện với client thông thường.

## API Endpoints

Tất cả các route dưới đây đều yêu cầu xác thực. Các thao tác ghi (`POST`, `PUT`, `DELETE`) yêu cầu quyền admin.

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/prompts` | Liệt kê tất cả built-in prompts |
| `GET` | `/api/prompts/:id` | Lấy một prompt theo ID |
| `POST` | `/api/prompts` | Tạo prompt mới |
| `PUT` | `/api/prompts/:id` | Cập nhật prompt |
| `DELETE` | `/api/prompts/:id` | Xóa prompt |

## Schema

### BuiltinPrompt

| Field | Type | Bắt buộc | Mô tả |
|-------|------|----------|--------|
| `id` | string | auto | ID sinh tự động |
| `name` | string | ✓ | Slug định danh: `[a-z0-9]` và dấu `-`, không thay đổi được sau khi tạo |
| `type` | `'template'` \| `'skill'` | mặc định `template` | Loại prompt |
| `title` | string | ✓ khi `type=skill` | Tên hiển thị |
| `description` | string | | Mô tả ngắn |
| `template` | string | ✓ | Nội dung prompt, hỗ trợ biến `{{argument_name}}` |
| `arguments` | PromptArgument[] | | Danh sách tham số |
| `resources` | string[] | | Danh sách URI của built-in resources đính kèm |
| `tags` | string[] | | Tags phân loại (lowercase, tự deduplicate) |
| `enabled` | boolean | | `true` = hiển thị với MCP client |

### PromptArgument

| Field | Type | Mô tả |
|-------|------|--------|
| `name` | string | Tên tham số (duy nhất trong prompt) |
| `title` | string | Tên hiển thị |
| `description` | string | Mô tả tham số |
| `required` | boolean | Tham số có bắt buộc không |

## Tạo prompt

### Template đơn giản

```bash
curl -X POST http://localhost:3000/api/prompts \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "name": "summarize-text",
    "type": "template",
    "title": "Summarize Text",
    "description": "Tóm tắt đoạn văn bản",
    "template": "Tóm tắt đoạn văn sau trong 3 câu:\n\n{{text}}",
    "arguments": [
      { "name": "text", "description": "Đoạn văn cần tóm tắt", "required": true }
    ],
    "tags": ["summarization", "text"],
    "enabled": true
  }'
```

### Skill (yêu cầu `title`, mặc định disabled)

```bash
curl -X POST http://localhost:3000/api/prompts \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "name": "code-review-skill",
    "type": "skill",
    "title": "Code Review",
    "template": "Review đoạn code sau và chỉ ra các vấn đề:\n\n{{code}}",
    "arguments": [
      { "name": "code", "required": true }
    ]
  }'
```

Skill được tạo với `enabled: false`. Admin phải bật thủ công qua `PUT /api/prompts/:id`.

## Cập nhật prompt

```bash
curl -X PUT http://localhost:3000/api/prompts/<id> \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "enabled": true,
    "description": "Mô tả mới"
  }'
```

**Lưu ý:** Trường `name` là bất biến — không thể thay đổi sau khi tạo.

## Ràng buộc với Built-in Resources

Prompt có thể đính kèm built-in resources qua mảng `resources` (danh sách URI):

```json
{
  "name": "analyze-with-guidelines",
  "type": "skill",
  "title": "Analyze with Guidelines",
  "template": "Dựa vào hướng dẫn, phân tích: {{input}}",
  "resources": ["builtin://guidelines/safety", "builtin://guidelines/style"],
  "arguments": [{ "name": "input", "required": true }]
}
```

- Các URI phải tồn tại trong Built-in Resources trước khi tạo prompt.
- Không thể bật (`enabled: true`) một skill nếu có resource nào đang bị disable.
- Không thể xóa resource đang được bất kỳ prompt nào tham chiếu.

## Xóa prompt

```bash
curl -X DELETE http://localhost:3000/api/prompts/<id> \
  -H "x-auth-token: <jwt>"
```

## Xem thêm

- [Built-in Resources](./builtin-resources.md) — quản lý resources đính kèm vào prompt
- [Group Management](./group-management.md) — expose prompt theo group
