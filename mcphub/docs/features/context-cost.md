# Context Footprint (Cost)

## Overview

Context Footprint là tính năng đo lường "chi phí token" ước tính mà mỗi MCP server hoặc group đóng góp vào context window khi được inject vào AI model. Dashboard dùng dữ liệu này để hiển thị số lượng token mà tool, prompt, và resource của mỗi server tiêu thụ.

Đây là số liệu **live-only** — chỉ tính cho server đang ở trạng thái `connected`. Không có persistence; số liệu được tính lại mỗi lần request.

## API Endpoints

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/cost/servers` | Context footprint của từng server |
| `GET` | `/api/cost/groups` | Context footprint tổng hợp theo group |

Cả hai endpoint yêu cầu xác thực.

## Server Cost

```bash
curl http://localhost:3000/api/cost/servers \
  -H "x-auth-token: <jwt>"
```

### Response

```json
{
  "success": true,
  "data": [
    {
      "name": "fetch",
      "connected": true,
      "gross": 1240,
      "exposed": 980,
      "items": [
        {
          "kind": "tool",
          "name": "fetch__fetch_url",
          "cost": 480,
          "enabled": true
        },
        {
          "kind": "tool",
          "name": "fetch__fetch_html",
          "cost": 500,
          "enabled": false
        },
        {
          "kind": "prompt",
          "name": "fetch__default-prompt",
          "cost": 260,
          "enabled": true
        }
      ]
    },
    {
      "name": "offline-server",
      "connected": false,
      "gross": 0,
      "exposed": 0,
      "items": []
    }
  ]
}
```

### Giải thích các trường

| Field | Mô tả |
|-------|--------|
| `connected` | Server có đang ở trạng thái connected không |
| `gross` | Tổng token cost của tất cả items (tools + prompts + resources) |
| `exposed` | Token cost của các items đang được bật (`enabled: true`) |
| `items[].kind` | Loại item: `tool`, `prompt`, hoặc `resource` |
| `items[].cost` | Token count ước tính của item đó |
| `items[].enabled` | Item có đang được expose ra MCP client không |

`exposed ≤ gross` vì items bị disable không được inject vào context.

## Group Cost

```bash
curl http://localhost:3000/api/cost/groups \
  -H "x-auth-token: <jwt>"
```

Trả về tổng hợp footprint theo từng group, có tính đến per-group tool selection (nếu group có cấu hình override tool).

## Ý nghĩa thực tế

- **`exposed`** là số token thực tế bị tiêu thụ khi AI client kết nối vào endpoint của server/group đó.
- Nếu server có nhiều tool nhưng chỉ enable một phần, `exposed` sẽ thấp hơn `gross` đáng kể.
- Dùng tính năng toggle tool trong Server Management để giảm `exposed` và tiết kiệm context window.

## Xem thêm

- [Server Management](./server-management.md) — bật/tắt tool theo server
- [Group Management](./group-management.md) — cấu hình tool selection theo group
