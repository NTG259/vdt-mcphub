# Testing Sessions & Sandbox

## Overview

MCPHub hỗ trợ chạy thử nghiệm skill tự động thông qua **Testing Sessions**. Một session sẽ:

1. Khởi tạo một AI model được cấu hình sẵn
2. Giao task (skill + group) cho model
3. Model gọi tool (`bash`, `write_file`, `read_file`) trong **sandbox cô lập**
4. Ghi lại logs và kết quả

Sandbox dùng **LXD containers** — mỗi session nhận một container riêng, bị huỷ sau khi session kết thúc.

## Yêu cầu

- `SANDBOX_ENABLED=true` (biến môi trường) — nếu không bật, tool calls vẫn được ghi nhận nhưng không thực thi.
- LXD được cài đặt và cấu hình (xem [Cấu hình Sandbox](#cấu-hình-sandbox)).
- PostgreSQL (`USE_DB=true`) — TestSession được lưu vào DB.

## API Endpoints

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/testing/models` | Danh sách AI models có thể dùng |
| `GET` | `/api/testing/sessions` | Liệt kê tất cả test sessions |
| `POST` | `/api/testing/sessions` | Tạo và chạy session mới |
| `GET` | `/api/testing/sessions/:id` | Lấy trạng thái của một session |
| `POST` | `/api/testing/sessions/:id/cancel` | Huỷ session đang chạy |

Tất cả yêu cầu xác thực. Admin thấy tất cả models (kể cả disabled); non-admin chỉ thấy models có `enabled: true`.

## Tạo Test Session

```bash
curl -X POST http://localhost:3000/api/testing/sessions \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "modelId": "claude-sonnet-4-6",
    "skillName": "code-review-skill",
    "groupId": "<group-uuid>"
  }'
```

### Request body

| Field | Type | Bắt buộc | Mô tả |
|-------|------|----------|--------|
| `modelId` | string | ✓ | ID model từ `/api/testing/models` |
| `skillName` | string | ✓ | Tên built-in prompt (type=skill) |
| `groupId` | string | ✓ | UUID của group chứa MCP tools |

Session được tạo với status `queued` và chạy ngay lập tức trong background. Response trả về ngay với session object.

### Response

```json
{
  "success": true,
  "data": {
    "id": "session-uuid",
    "modelId": "claude-sonnet-4-6",
    "skillName": "code-review-skill",
    "groupId": "group-uuid",
    "status": "queued",
    "startedAt": null,
    "finishedAt": null,
    "result": null,
    "logs": null,
    "sandboxLeaseId": null,
    "sandboxProvider": null
  }
}
```

## Trạng thái Session

| Status | Mô tả |
|--------|--------|
| `queued` | Vừa tạo, chưa bắt đầu |
| `running` | Đang chạy |
| `passed` | Hoàn thành thành công |
| `error` | Lỗi trong quá trình chạy |
| `cancelled` | Bị huỷ thủ công |

## Lấy kết quả Session

```bash
curl http://localhost:3000/api/testing/sessions/<id> \
  -H "x-auth-token: <jwt>"
```

```json
{
  "success": true,
  "data": {
    "id": "session-uuid",
    "status": "passed",
    "result": "Code review hoàn thành. Phát hiện 2 vấn đề...",
    "logs": "[sandbox] acquired container: mcphub-abc123\n[tool] calling: bash\n[tool] ok: ...\n[model] final answer after 3 tool round(s)\n[sandbox] released",
    "startedAt": "2026-06-27T10:00:00.000Z",
    "finishedAt": "2026-06-27T10:00:45.000Z",
    "sandboxProvider": "lxd"
  }
}
```

## Huỷ Session

```bash
curl -X POST http://localhost:3000/api/testing/sessions/<id>/cancel \
  -H "x-auth-token: <jwt>"
```

## Built-in Tools trong Sandbox

Model có thể gọi 3 tool tích hợp sẵn trong mỗi session:

| Tool | Mô tả |
|------|--------|
| `bash` | Chạy shell command trong container LXD |
| `write_file` | Ghi file vào `/workspace/` trong container |
| `read_file` | Đọc file từ `/workspace/` trong container |

Model tối đa gọi **10 vòng tool** (`MAX_TOOL_ROUNDS = 10`). Sau 10 vòng mà chưa có kết quả text, session kết thúc với output cuối cùng.

## Cấu hình Sandbox

### Biến môi trường

| Biến | Mặc định | Mô tả |
|------|----------|--------|
| `SANDBOX_ENABLED` | `false` | Bật/tắt tính năng sandbox |
| `LXD_PROJECT` | `mcphub-sandbox` | LXD project name |
| `LXD_BASE_INSTANCE` | `mcphub-base` | Base container để clone |
| `LXD_BASE_SNAPSHOT` | `clean` | Snapshot của base container |
| `SANDBOX_DEFAULT_TIMEOUT_SEC` | `120` | Timeout mặc định mỗi command (giây) |
| `SANDBOX_MAX_OUTPUT_BYTES` | `1048576` | Giới hạn output (1 MB) |

### Kết nối LXD qua SSH (LXD chạy trên máy khác)

Nếu MCPHub và LXD chạy trên hai máy khác nhau (ví dụ MCPHub trên Windows, LXD trên Linux):

| Biến | Mô tả |
|------|--------|
| `LXD_SSH_HOST` | IP hoặc hostname máy chạy LXD |
| `LXD_SSH_USER` | SSH user (mặc định: `ubuntu`) |
| `LXD_SSH_KEY_PATH` | Đường dẫn SSH private key |
| `LXD_SSH_PORT` | SSH port (mặc định: `22`) |

Khi `LXD_SSH_HOST` có giá trị, MCPHub sẽ wrap tất cả lệnh `lxc` qua `ssh`.

### Thiết lập LXD cơ bản

```bash
# Tạo project
lxc project create mcphub-sandbox

# Tạo base container
lxc --project mcphub-sandbox launch ubuntu:22.04 mcphub-base

# Cài đặt dependencies trong container
lxc --project mcphub-sandbox exec mcphub-base -- apt-get install -y nodejs npm

# Tạo snapshot
lxc --project mcphub-sandbox snapshot mcphub-base clean
```

## Chế độ không có Sandbox

Khi `SANDBOX_ENABLED=false` (mặc định), session vẫn chạy và model vẫn tạo tool calls, nhưng tool output sẽ là:

```
Sandbox is disabled — tool not executed.
```

Hữu ích để kiểm tra flow của model mà không cần môi trường LXD.

## Danh sách Models

```bash
curl http://localhost:3000/api/testing/models \
  -H "x-auth-token: <jwt>"
```

Model catalog được cấu hình trong `src/config/modelCatalog.ts`. Admin thấy tất cả models, non-admin chỉ thấy models có `enabled: true`.

## Xem thêm

- [Built-in Prompts & Skills](./builtin-prompts.md) — tạo skill để test
- [Group Management](./group-management.md) — cấu hình group chứa tools cho session
