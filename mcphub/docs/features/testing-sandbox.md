# Testing Sessions & Sandbox

## Tổng quan

MCPHub cho phép chạy thử nghiệm skill tự động qua **Testing Sessions**. Mỗi session:

1. Nhận một `BuiltinPrompt` có `type: 'skill'`, render template với arguments
2. Load các resource đính kèm vào context model
3. Giao task cho AI model trong vòng lặp tool-call (tối đa `MAX_TOOL_ROUNDS = 10`)
4. Ghi lại logs từng bước và kết quả cuối

Khi `SANDBOX_ENABLED=true`, mỗi session được cấp một LXD container riêng. Model gọi tool `bash`, `write_file`, `read_file` trực tiếp bên trong container đó. Container được reset về snapshot sạch sau mỗi session.

> **MVP:** Tính năng Testing hiện chỉ dành cho admin.

---

## Trạng thái session

| Status | Mô tả |
|--------|--------|
| `queued` | Vừa tạo, chưa bắt đầu chạy |
| `running` | Đang trong vòng lặp model/tool |
| `passed` | Model trả về kết quả text cuối |
| `failed` | Hết `MAX_TOOL_ROUNDS` mà không có kết quả text |
| `error` | Lỗi không mong đợi (network, LXD, v.v.) |
| `cancelled` | Admin cancel trong khi đang chạy |

---

## API Endpoints

Tất cả endpoint yêu cầu xác thực và quyền admin.

| Method | Path | Mô tả |
|--------|------|--------|
| `GET` | `/api/testing/models` | Danh sách AI models trong catalog |
| `GET` | `/api/testing/sessions` | Liệt kê tất cả test sessions |
| `POST` | `/api/testing/sessions` | Tạo và chạy session mới |
| `GET` | `/api/testing/sessions/:id` | Lấy trạng thái session |
| `POST` | `/api/testing/sessions/:id/cancel` | Huỷ session đang chạy |

---

## Tạo Test Session

```bash
curl -X POST http://localhost:3000/api/testing/sessions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <jwt>" \
  -d '{
    "modelId": "ollama/llama3.2",
    "skillName": "deploy-service",
    "groupId": "<group-uuid>",
    "arguments": { "service": "api-gateway", "env": "staging" },
    "notes": "Test deploy flow"
  }'
```

### Request body

| Field | Type | Bắt buộc | Mô tả |
|-------|------|----------|--------|
| `modelId` | string | ✓ | ID model từ `/api/testing/models` |
| `skillName` | string | ✓ | Tên built-in prompt có `type: 'skill'` và `enabled: true` |
| `groupId` | string | ✓ | UUID của group |
| `arguments` | object | — | Giá trị điền vào `{{placeholder}}` trong skill template |
| `notes` | string | — | Ghi chú tuỳ chọn |

Session được tạo với status `queued`, chạy ngay trong background. Response trả về ngay.

### Validation

Controller kiểm tra trước khi tạo:
- `modelId` phải tồn tại trong model catalog
- `skillName` phải là prompt có `type === 'skill'` và `enabled !== false`
- `groupId` phải tồn tại

---

## Flow thực thi

```
create() → status: queued
run()
  1. Lookup skill từ BuiltinPromptDao
  2. Render template với arguments
  3. Load resource content đính kèm
  4. status: running
  5. [nếu SANDBOX_ENABLED] Acquire LXD container từ pool
  6. Loop tối đa MAX_TOOL_ROUNDS:
       - Kiểm tra cancellation
       - Gọi model
       - Nếu model trả text → status: passed, thoát
       - Nếu model gọi tool → exec trong sandbox, append vào messages
  7. Nếu hết vòng mà không có text → status: failed
  8. [nếu SANDBOX_ENABLED] Release container về pool
  9. Lưu logs + result + finishedAt
```

---

## Logs

`session.logs` là chuỗi text, mỗi dòng có prefix tag:

| Prefix | Ý nghĩa |
|--------|---------|
| `[sandbox]` | Lifecycle container (acquired, released) |
| `[resource]` | Resource được load vào context |
| `[model]` | Model trả kết quả cuối |
| `[tool] calling:` | Model yêu cầu gọi tool |
| `[tool] ok:` | Tool thực thi thành công |
| `[tool] error:` | Tool thực thi thất bại |
| `[cancelled]` | Session bị huỷ giữa chừng |
| `[failed]` | Hết MAX_TOOL_ROUNDS |
| `[error]` | Exception không mong đợi |

Ví dụ:
```
[sandbox] acquired container: mcphub-sandbox-01
[resource] loaded: resource://agent/deploy-rules
[tool] calling: bash
[tool] ok: Deploying api-gateway to staging...
[model] final answer after 2 tool round(s)
[sandbox] released
```

---

## Built-in Tools trong Sandbox

| Tool | Mô tả | Giới hạn |
|------|--------|---------|
| `bash` | Chạy shell command | Timeout, max output bytes |
| `write_file` | Ghi file | Chỉ trong `/workspace/` |
| `read_file` | Đọc file | Chỉ trong `/workspace/` |

Khi `SANDBOX_ENABLED=false`, tool calls được ghi vào log nhưng trả về:
```
Sandbox is disabled — tool not executed.
```

---

## Cấu hình Sandbox (LXD)

> Xem hướng dẫn chi tiết từng lệnh tại [`docs/focus/sandbox-config.md`](../focus/sandbox-config.md).

### Env vars

| Biến | Mặc định | Mô tả |
|------|----------|--------|
| `SANDBOX_ENABLED` | `false` | Bật tính năng sandbox |
| `LXD_PROJECT` | `mcphub-sandbox` | LXD project |
| `LXD_BASE_INSTANCE` | `mcphub-base` | Base container để copy |
| `LXD_BASE_SNAPSHOT` | `clean` | Snapshot khôi phục sau mỗi session |
| `SANDBOX_POOL_SIZE` | `3` | Số container tối đa trong pool |
| `SANDBOX_DEFAULT_TIMEOUT_SEC` | `120` | Timeout mỗi command (giây) |
| `SANDBOX_MAX_OUTPUT_BYTES` | `1048576` | Giới hạn output (1 MB) |

### Kết nối LXD qua SSH

Khi MCPHub backend và LXD chạy trên hai máy khác nhau:

| Biến | Mô tả |
|------|--------|
| `LXD_SSH_HOST` | IP máy chạy LXD |
| `LXD_SSH_USER` | SSH user (mặc định: `ubuntu`) |
| `LXD_SSH_KEY_PATH` | Đường dẫn SSH private key |
| `LXD_SSH_PORT` | SSH port (mặc định: `22`) |

Khi có `LXD_SSH_HOST`, mọi lệnh `lxc` được wrap thành `ssh <host> lxc ...` tự động.

### Đăng ký container pool vào `mcp_settings.json`

MCPHub không tự tạo container. Sau khi tạo container thủ công trên Linux, đăng ký vào pool:

```json
"sandboxLeases": [
  {
    "id": "lease-01",
    "provider": "lxd",
    "containerName": "mcphub-sandbox-01",
    "status": "available",
    "createdAt": "2026-06-27T00:00:00.000Z",
    "updatedAt": "2026-06-27T00:00:00.000Z"
  }
]
```

> Mỗi container trong pool **phải có snapshot `clean` của riêng nó** (không dùng snapshot từ `mcphub-base`). `release()` sẽ chạy `lxc restore <container> clean` sau mỗi session.

---

## Lưu trữ

- **JSON mode** (mặc định): Test sessions và sandbox leases lưu trong `mcp_settings.json`
- **PostgreSQL** (`USE_DB=true`): Dùng TypeORM entities `TestSession` và `SandboxLease`

---

## Giới hạn hiện tại (MVP)

- Chỉ admin mới dùng được Testing.
- Tool model là sandbox built-ins (`bash`, `write_file`, `read_file`) — chưa bridge sang MCP group tools thực tế.
- Pool phải được tạo và đăng ký thủ công, chưa có API provision container.
- `lxc exec` chạy dưới quyền root trong container, chưa enforce user `agent`.
- Network policy chưa implement.
- Chưa có endpoint `GET /api/testing/sandbox/status` để xem pool.

---

## Xem thêm

- [`docs/focus/sandbox-config.md`](../focus/sandbox-config.md) — Hướng dẫn cài đặt LXD từng bước
- [Built-in Prompts & Skills](./builtin-prompts.md) — Tạo skill để test
- [Group Management](./group-management.md) — Cấu hình group chứa tools
