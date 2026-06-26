# Nghiệm thu CRUD Skill và CRUD Resource

Ngày nghiệm thu: 25/06/2026

## Phạm vi

Đợt nghiệm thu này chỉ đánh giá:

- CRUD Skill.
- CRUD Resource.
- Validation, phân quyền và lưu trữ trực tiếp liên quan.
- Quan hệ tham chiếu giữa Skill và Resource.
- Phần Sensitive Resource thuộc Phase 3.

Không đánh giá Agent Runner, TestingPage, log, timeline, export hoặc các phase sau.

---

## Kết luận

| Hạng mục | Trạng thái |
| --- | --- |
| CRUD Skill | ĐẠT |
| CRUD Resource cơ bản | ĐẠT |
| Quan hệ Skill–Resource | ĐẠT |
| Phase 3 – Sensitive Resource trong phạm vi CRUD | ĐẠT VỀ CHỨC NĂNG |

Các blocker Sensitive Resource trong phạm vi CRUD đã được xử lý. Công việc còn lại chủ yếu là đơn giản hóa form Resource để dễ hiểu và dễ sử dụng hơn.

---

## 1. CRUD Skill

### Đã đạt

- Admin có thể tạo, xem, sửa và xóa Skill.
- Skill mới mặc định `enabled=false`.
- Technical name là immutable khi sửa.
- Không còn field Group trong Skill.
- Create/update sử dụng DTO whitelist.
- Có thể clear `description`, `arguments`, `resources` và `tags`.
- Validation runtime đã có cho:
  - `enabled`.
  - `description`.
  - `tags` và kiểu từng phần tử.
  - Argument name, title, description và required.
  - Resource URI rỗng hoặc chứa whitespace.
- Resource URI được trim và deduplicate trước khi lookup.
- Skill không thể được enable nếu tham chiếu Resource đang disabled.
- Skill và Prompt được phân biệt bằng field `type`.

### Trạng thái

```text
ĐẠT
```

---

## 2. CRUD Resource cơ bản

### Đã đạt

- Admin có thể tạo, xem, sửa và xóa Resource.
- Backend validation:
  - `uri` bắt buộc.
  - `content` bắt buộc.
  - `enabled` phải là boolean.
  - `sensitive` phải là boolean.
  - `type` chỉ nhận `static` hoặc `safety`.
- URI không được thay đổi sau khi tạo.
- Duplicate URI trả lỗi `409 DUPLICATE_URI`.
- Create/update sử dụng DTO whitelist.
- Backend, frontend types, DB entity, DB DAO và migration đã hỗ trợ:
  - `type`.
  - `sensitive`.
- JSON storage có thể lưu các field mới qua Resource model hiện tại.

### Điểm UX còn thiếu

- Form còn hiển thị nhiều field kỹ thuật cùng lúc, chưa ưu tiên luồng nhập liệu đơn giản.

### Trạng thái

```text
ĐẠT CRUD CƠ BẢN
```

Điểm UX trên cần cải thiện nhưng không chặn CRUD Resource cơ bản.

---

## 2.1. Đề xuất đơn giản hóa form Resource

### Field chính

Form mặc định chỉ nên tập trung vào:

- `name`: tên hiển thị, nên bắt buộc và có thể thay đổi.
- `description`: mô tả ngắn, không bắt buộc.
- `content`: nội dung Agent cần đọc, bắt buộc.
- `sensitive`: đánh dấu content có password, token hoặc key.

### Field nâng cao

Các field sau nên đặt trong phần Advanced settings:

- `uri`.
- `enabled`.
- `mimeType`.

Field `type` nên tạm ẩn khỏi form và mặc định là `static`, vì lựa chọn `static/safety` hiện chưa tạo khác biệt rõ ràng trong quá trình thực thi và dễ bị nhầm với `sensitive`.

### Quy ước Name và URI

- Name là tên thân thiện cho người dùng và được phép thay đổi.
- URI là định danh kỹ thuật được Skill dùng để tham chiếu.
- Khi tạo Resource, hệ thống tự sinh URI từ Name nhưng admin có thể sửa trước khi lưu.
- Sau khi tạo, URI không được tự động thay đổi khi Name thay đổi.
- Khi edit, URI phải bị khóa và hiển thị giải thích:

```text
Technical identifier used by Skills. Cannot be changed after creation.
```

Ví dụ:

```text
Name ban đầu: Docker Server
URI:          resource://testing/docker-server

Name sau sửa: Docker Staging Server
URI giữ nguyên: resource://testing/docker-server
```

Giữ URI ổn định giúp các Skill đang tham chiếu Resource không bị mất liên kết. Nếu cần URI mới, admin tạo Resource mới, chuyển các Skill sang Resource mới rồi xóa Resource cũ.

### Công việc cần thực hiện

- [x] Rút gọn form mặc định còn Name, Description, Content và Sensitive.
- [x] Tự sinh URI từ Name khi tạo Resource.
- [x] Cho phép chỉnh URI trước lần lưu đầu tiên.
- [x] Khóa URI khi edit Resource.
- [x] Hiển thị giải thích rõ vai trò của URI.
- [x] Chuyển Enabled và MIME Type vào Advanced settings.
- [x] Ẩn Type khỏi form và gửi mặc định `type=static`.

---

## 3. Quan hệ Skill–Resource

### Đã đạt

- Skill chỉ tham chiếu Resource URI tồn tại.
- Form Skill chỉ hiển thị Resource đang enabled.
- Không cho enable Skill nếu Resource liên quan đang disabled.
- Không cho disable Resource đang được một Skill enabled sử dụng.
- Không cho xóa Resource nếu còn bất kỳ Skill nào tham chiếu, kể cả Skill đang disabled.
- API trả danh sách Skill liên quan trong lỗi `RESOURCE_IN_USE`.

### Trạng thái

```text
ĐẠT
```

---

## 4. Phase 3 – Sensitive Resource

### Đã đạt

- Backend có field `sensitive`.
- Backend có field Resource `type`.
- Có thể lưu content chứa password hoặc key.
- Non-admin không nhận content của Sensitive Resource qua API list/detail.
- Non-admin bị từ chối khi gọi endpoint đọc Sensitive Resource.
- Admin có thể đọc content qua API detail/read.
- Có controller tests cho validation, phân quyền và redaction đối với non-admin.

### Đã đạt: Giao diện hỗ trợ `sensitive`

Form Resource đã có:

- Checkbox đánh dấu Resource là sensitive.
- Giá trị `sensitive` trong payload create/update.
- Cảnh báo cho admin khi Resource chứa credentials test.

Admin đã có thể tạo và sửa Sensitive Resource từ giao diện.

### Đã đạt: API danh sách không trả secret

API hiện thực hiện đúng quy ước:

```text
GET /resources
  -> Sensitive Resource chỉ trả metadata, không trả content.

GET /resources/:id
  -> Admin mới được xem sensitive content.
```

- `GET /resources` luôn loại `content` của Sensitive Resource với mọi role.
- Admin xem content qua API detail/read.
- Controller test đã xác nhận admin không nhận secret từ API list.

### Chưa đánh giá trong phạm vi hôm nay

- Redaction trong activity log.
- Redaction trong timeline/model log/error.
- Redaction khi export.
- Agent Runner đọc content qua internal service.

Các phần này thuộc luồng testing/agent, không dùng để chặn nghiệm thu CRUD Skill và CRUD Resource hôm nay.

### Trạng thái

```text
ĐẠT VỀ CHỨC NĂNG CRUD
```

---

## 5. Kết quả kiểm tra kỹ thuật

```text
Targeted test suites:       3 passed
Targeted tests:             95 passed
Backend TypeScript check:   PASSED
ESLint file liên quan:      PASSED
Frontend production build:  PASSED
```

Test mục tiêu bao gồm:

- CRUD và validation Skill.
- CRUD và validation Resource.
- Quyền admin.
- Immutable Skill name và Resource URI.
- Sensitive Resource redaction cho non-admin.
- Chặn disable/delete Resource đang được Skill sử dụng.
- DB DAO mapping cho Skill và Resource.

---

## 6. Checklist để đóng Phase 3

- [x] Backend/frontend type có `type` và `sensitive`.
- [x] DB entity, DAO và migration lưu được hai field mới.
- [x] Non-admin không đọc được sensitive content.
- [x] Quan hệ Skill–Resource được bảo vệ khi disable/delete.
- [x] Form Resource cho phép bật/tắt `sensitive`.
- [x] Form hiển thị cảnh báo khi Resource chứa credentials.
- [x] Payload create/update từ UI gửi đúng `sensitive`.
- [x] API danh sách luôn loại `content` của Sensitive Resource.
- [x] Controller test xác nhận admin không nhận secret từ API list.
- [x] Khóa URI trên form edit.
- [x] Cho phép clear `name` và `description` khi edit Resource.
- [x] Đơn giản hóa form Resource theo mục 2.1.

## Điều kiện nghiệm thu Phase 3 trong phạm vi CRUD

Phase 3 được đánh dấu hoàn thành khi:

1. Admin tạo và sửa được Sensitive Resource từ UI.
2. API danh sách không trả secret cho bất kỳ role nào.
3. Admin chỉ đọc secret qua API detail/read.
4. Các targeted tests, typecheck, lint và frontend build tiếp tục thành công.
