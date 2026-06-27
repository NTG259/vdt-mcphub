---
title: 'Giám sát & Quan sát hệ thống'
description: 'Các endpoint health check, log và activity tracking mà MCPHub cung cấp'
---

MCPHub cung cấp ba bề mặt quan sát. **Không có** Prometheus exporter, OpenTelemetry SDK hay pipeline cảnh báo tích hợp sẵn — bạn cần tự kết nối hạ tầng monitoring của mình vào các endpoint bên dưới.

## Endpoint health check

`GET /health` — public, không yêu cầu xác thực.

```bash
curl http://localhost:3000/health
```

Ví dụ response:

```json
{
  "status": "healthy",
  "message": "All enabled MCP servers are ready",
  "servers": { "connected": 3, "connecting": 0, "disconnected": 0, "total": 3 },
  "timestamp": "2026-05-18T12:34:56.789Z"
}
```

Các giá trị của `status`:

| Giá trị | HTTP code | Ý nghĩa |
|---------|-----------|---------|
| `healthy` | `200` | Tất cả MCP server đã kết nối; DB (nếu bật) hoạt động bình thường. |
| `degraded` | `200` | Một số MCP server chưa kết nối, nhưng MCPHub vẫn đang chạy. |
| `unhealthy` | `503` | DB health check thất bại (ở DB mode) hoặc có lỗi nội bộ. |

Endpoint `/health` phù hợp dùng làm liveness/readiness probe cho Kubernetes hay Docker healthcheck. Xem thêm tại `src/controllers/healthController.ts`.

## Log nội bộ (in-process)

MCPHub giữ một buffer log rolling trong bộ nhớ (`src/services/logService.ts`) để cung cấp dữ liệu cho log viewer trên dashboard.

| Method & Path | Mô tả |
|---------------|--------|
| `GET /api/logs` | Trả về các log entry đang được buffer dưới dạng JSON. |
| `DELETE /api/logs` | Xóa buffer log. |
| `GET /api/logs/stream` | SSE stream các log entry mới theo thời gian thực. |

Stream phát ra một dòng `data:` cho mỗi event, bao gồm snapshot ban đầu `{ "type": "initial", "logs": [...] }`. Cả ba endpoint đều yêu cầu xác thực admin (JWT dashboard, bearer key với `accessType: all`, OAuth token, hoặc Better Auth session).

Buffer chỉ tồn tại trong process hiện tại. Với triển khai nhiều instance, hãy ship `stdout` tới log aggregator thay vì dựa vào endpoint này.

## Activity log (chỉ có ở database mode)

Khi MCPHub chạy với PostgreSQL (xem [Cấu hình Database](/configuration/database-configuration)), mọi MCP request/response được ghi vào bảng `mcphub_activity` bởi `src/services/activityLoggingService.ts`. Dashboard expose dữ liệu này qua:

| Method & Path | Mô tả |
|---------------|--------|
| `GET /api/activities/available` | Trả về `{ available: true }` khi activity logging đang bật (DB mode). |
| `GET /api/activities` | Activities có phân trang. Query: `page`, `limit`, `server`, `tool`, `status` (`success`/`error`), `group`, `keyId`, `keyName`, `startDate`, `endDate`. |
| `GET /api/activities/stats` | Thống kê tổng hợp với cùng các filter trên. |
| `GET /api/activities/filters` | Các giá trị phân biệt dùng cho filter dropdown. |
| `GET /api/activities/:id` | Record đầy đủ bao gồm request input và response output. |
| `DELETE /api/activities/cleanup` | Xóa các activity cũ hơn ngưỡng retention được cấu hình. |

Ở file mode, các endpoint này trả về `404` và dashboard ẩn trang Activity.

## Metrics ở cấp process

Dashboard hiển thị thống kê kết nối server cơ bản từ `getServerConnectionStats()` (cũng được nhúng trong `/health`). Để export metrics phong phú hơn:

- Dùng bất kỳ Node.js APM agent nào tự động wrap `http`/`express`.
- Hoặc scrape `/health` và `/api/activities/stats` từ platform monitoring của bạn.

## Xem thêm

- [Cấu hình Database](/configuration/database-configuration) — bật PostgreSQL để mở khóa activity logging.
- [Xác thực & Bảo mật](/features/authentication) — cách management API và bearer-key authentication hoạt động.
