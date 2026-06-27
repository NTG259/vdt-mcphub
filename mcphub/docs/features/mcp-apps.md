---
title: 'MCP Apps'
description: 'Proxy MCP Apps tương tác qua các route single-server của MCPHub'
---

## Tổng quan

MCPHub hỗ trợ [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) như một transparent proxy. MCPHub forward UI-linked tool metadata, app-only tools, `ui://` resources và upstream list-change notifications. MCPHub **không render** app UI trong dashboard của mình.

Không cần cấu hình switch nào trong MCPHub. Tính năng này được bật tự động khi downstream host khai báo extension `io.modelcontextprotocol/ui` với MIME type `text/html;profile=mcp-app`.

## Yêu cầu về route

MCP Apps passthrough chỉ được bật khi một request route resolve đến **đúng một** MCP upstream server đang kết nối:

- `/mcp/{server}`
- `/mcp/{group}` khi group chứa đúng một MCP server hiển thị với caller
- `/mcp` khi chỉ có một MCP server hiển thị với caller

Các aggregate route và `$smart` route tiếp tục hoạt động như MCP route thông thường. Trên những route đó, MCPHub sẽ:

- Ẩn các app-only tool (tool có `_meta.ui.visibility: ["app"]`)
- Loại bỏ các trường `_meta.ui` và `_meta["ui/resourceUri"]` đặc thù của Apps
- Từ chối các lời gọi trực tiếp đến app-only tool
- Từ chối đọc `ui://` resource chưa được liệt kê

## Tên tool

Các MCPHub route thông thường expose tên tool có qualifier như `weather::forecast`, dùng name separator đã cấu hình.

Với MCP Apps route đủ điều kiện, MCPHub expose tên tool của upstream nguyên bản, ví dụ `forecast`. Điều này cho phép lời gọi từ app iframe đi qua mà không cần rewrite. Qualified alias vẫn được chấp nhận để tương thích ngược.

## UI Resources

MCP Apps server có thể bỏ qua UI-only resources khỏi `resources/list`. Trên một Apps route đủ điều kiện, MCPHub forward trực tiếp các lời gọi `resources/read` cho `ui://` URI chưa được liệt kê đến upstream server duy nhất.

Các listed resource thông thường vẫn đọc được, nhưng Apps-specific metadata bị loại bỏ ngoài các Apps route đủ điều kiện.

## Dynamic Lists

MCPHub subscribe vào các notification upstream `tools/list_changed`, `resources/list_changed` và `prompts/list_changed`. MCPHub refresh cache, cập nhật Smart Routing embeddings cho các model-visible tool và thông báo đến các downstream client đang kết nối.
