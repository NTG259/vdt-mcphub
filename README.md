# vdt-skill-agent
Đề tài viettel

# Dự án: Module Quản lý Skills cho AI Agent Vận hành Viễn thông

## 1. Tổng quan dự án

Trong hệ thống AI Agent phục vụ vận hành mạng viễn thông, **Skills** là các kỹ năng hoặc công cụ giúp Agent tương tác với hệ thống bên ngoài để thực hiện tác vụ thực tế như:

- Kiểm tra trạng thái thiết bị mạng
- Truy vấn cơ sở dữ liệu cấu hình
- Gọi API nội bộ
- Thực thi script healthcheck
- Kiểm tra alarm mạng
- Truy vấn topology hệ thống

Dự án này xây dựng một **Module Quản lý Skills** cho phép kỹ sư vận hành:

- Tự định nghĩa Skill mới
- Cấu hình chuẩn giao tiếp
- Kiểm thử độc lập trước khi sử dụng
- Quản lý và tích hợp Skills vào AI Agent

Mục tiêu là đảm bảo tính:
- An toàn
- Chuẩn hóa
- Dễ mở rộng
- Dễ kiểm thử
- Phù hợp môi trường vận hành thực tế

---

# 2. Mục tiêu dự án

## 2.1 Khai báo Skill theo chuẩn OpenAI Function Calling

Hệ thống cho phép người dùng định nghĩa Skill với các thông tin:

| Thành phần | Mô tả |
|---|---|
| Tên Skill | Định danh duy nhất |
| Mô tả chức năng | Giải thích nhiệm vụ của Skill |
| Input Schema | JSON Schema mô tả tham số đầu vào |
| Output Schema | JSON Schema mô tả dữ liệu trả về |
| HTTP Endpoint | API thực thi Skill |
| HTTP Method | GET / POST / PUT / DELETE |
| Authentication | API Key / Bearer Token / Basic Auth |
| Timeout | Giới hạn thời gian thực thi |

Ví dụ cấu hình:

```json
{
  "name": "ping_device",
  "description": "Kiểm tra kết nối tới thiết bị mạng",
  "parameters": {
    "type": "object",
    "properties": {
      "ip_address": {
        "type": "string",
        "description": "Địa chỉ IP thiết bị"
      }
    },
    "required": ["ip_address"]
  }
}