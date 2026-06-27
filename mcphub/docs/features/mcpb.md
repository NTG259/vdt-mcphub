# MCPB — MCP Bundle

## MCPB là gì?

**MCPB** viết tắt của **MCP Bundle** — định dạng file đóng gói một MCP server thành một file `.mcpb` duy nhất để phân phối và cài đặt dễ dàng. Về kỹ thuật, `.mcpb` là một **ZIP archive** chứa code/binary của server cùng với file `manifest.json` mô tả metadata và cách chạy server đó.

Mục tiêu: thay vì hướng dẫn người dùng tự cài `npm install`, cấu hình path, thiết lập env... — tác giả server đóng gói tất cả vào một file `.mcpb`, người dùng chỉ cần upload lên MCPHub là xong.

### Liên hệ với DXT

Concept này tương tự **DXT** (Desktop Extension) — định dạng đóng gói extension cho Claude Desktop của Anthropic — cũng là ZIP + `manifest.json` với cấu trúc gần giống nhau. MCPHub dùng chung một controller cho cả hai (`dxtController.ts` chỉ là re-export của `mcpbController.ts`), nên về lý thuyết có thể upload file `.dxt` của Anthropic lên MCPHub với cùng flow.

`.mcpb` là tên riêng của MCPHub cho định dạng này, không phải chuẩn chung của cộng đồng MCP.

## Workflow tổng quan

```
Tác giả server                    Người dùng MCPHub
──────────────────                ─────────────────────────────
Viết MCP server         →         Upload .mcpb lên dashboard
Tạo manifest.json       →         MCPHub extract vào data/uploads/mcpb/
Đóng gói thành .mcpb    →         Thêm server config trỏ vào thư mục extract
Phân phối file .mcpb    →         Server sẵn sàng dùng
```

## API Endpoint

| Method | Path | Mô tả |
|--------|------|--------|
| `POST` | `/api/mcpb/upload` | Upload và extract file `.mcpb` |

Endpoint yêu cầu xác thực. Request dùng `multipart/form-data`.

- Giới hạn file: **500 MB**
- Chỉ chấp nhận file có đuôi `.mcpb`
- Field name trong form: `mcpbFile`

## Cấu trúc file MCPB

```
my-server.mcpb  (đổi tên thành .zip để mở bằng tool thông thường)
├── manifest.json     ← bắt buộc, MCPHub đọc file này trước
├── server.js         ← entry point hoặc binary chính
└── node_modules/     ← dependencies đã bundle sẵn (không cần npm install)
    └── ...
```

### manifest.json

```json
{
  "manifest_version": "1",
  "name": "my-mcp-server",
  "version": "1.0.0",
  "description": "Mô tả ngắn gọn về server",
  "author": "Tên tác giả",
  "server": {
    "type": "stdio",
    "command": "node",
    "args": ["server.js"]
  }
}
```

**Các trường bắt buộc:**

| Field | Mô tả |
|-------|--------|
| `manifest_version` | Phiên bản định dạng, hiện tại là `"1"` |
| `name` | Tên server — chỉ `A-Za-z0-9._-`, không chứa `/` hay `..` (kiểm tra path traversal) |
| `version` | Phiên bản package (chuỗi tự do) |
| `server` | Cấu hình server, cùng shape với entry trong `mcp_settings.json` |

**Các trường tuỳ chọn** (hiển thị trên UI sau khi upload):

| Field | Mô tả |
|-------|--------|
| `description` | Mô tả ngắn |
| `author` | Tên tác giả |
| `tools` | Danh sách tools server expose (khai báo tĩnh để hiển thị trước khi kết nối) |

## Upload file

```bash
curl -X POST http://localhost:3000/api/mcpb/upload \
  -H "x-auth-token: <jwt>" \
  -F "mcpbFile=@./my-mcp-server.mcpb"
```

### Response thành công

```json
{
  "success": true,
  "data": {
    "manifest": {
      "manifest_version": "1",
      "name": "my-mcp-server",
      "version": "1.0.0",
      "description": "...",
      "server": { "type": "stdio", "command": "node", "args": ["server.js"] }
    },
    "extractDir": "/app/data/uploads/mcpb/server-my-mcp-server"
  }
}
```

MCPHub trả về `manifest` đã parse và `extractDir` — đường dẫn tuyệt đối đến thư mục chứa file sau khi extract. Dùng đường dẫn này để thêm server config ở bước tiếp theo.

## Quản lý phiên bản

MCPHub tự động xóa phiên bản cũ khi upload phiên bản mới của cùng một server (cùng `name` trong manifest). Thư mục extract có tên cố định `server-<name>` nên upload lần 2 sẽ ghi đè lần 1 — không cần xóa thủ công.

## Kích hoạt server sau khi upload

File `.mcpb` được extract vào `data/uploads/mcpb/server-<name>/` nhưng MCPHub **chưa tự động thêm server**. Cần thêm cấu hình thủ công trỏ vào thư mục extract:

### Qua API

```bash
curl -X POST http://localhost:3000/api/servers \
  -H "Content-Type: application/json" \
  -H "x-auth-token: <jwt>" \
  -d '{
    "name": "my-mcp-server",
    "config": {
      "type": "stdio",
      "command": "node",
      "args": ["/app/data/uploads/mcpb/server-my-mcp-server/server.js"]
    }
  }'
```

### Qua mcp_settings.json

```json
{
  "mcpServers": {
    "my-mcp-server": {
      "type": "stdio",
      "command": "node",
      "args": ["/app/data/uploads/mcpb/server-my-mcp-server/server.js"]
    }
  }
}
```

> **Lưu ý khi dùng Docker:** `extractDir` trả về là path trong container. Nếu MCPHub chạy trong Docker, đường dẫn này đã đúng. Nếu chạy bare-metal thì là path tuyệt đối trên máy host.

## Đóng gói server thành .mcpb (dành cho tác giả)

```bash
# Chuẩn bị thư mục
mkdir my-server-bundle
cp server.js my-server-bundle/
cp -r node_modules my-server-bundle/   # bundle sẵn dependencies
cat > my-server-bundle/manifest.json << 'EOF'
{
  "manifest_version": "1",
  "name": "my-mcp-server",
  "version": "1.0.0",
  "server": { "type": "stdio", "command": "node", "args": ["server.js"] }
}
EOF

# Đóng gói thành .mcpb (thực chất là ZIP)
cd my-server-bundle
zip -r ../my-mcp-server.mcpb .
```

## Xem thêm

- [Server Management](./server-management.md) — thêm và quản lý server sau khi upload
