# Nghiệm thu lại Phase 1–2

## Kết luận

Phase 1–2 **chưa đạt hoàn toàn**, nhưng các blocker chính của lần nghiệm thu trước đã được xử lý:

- Skill mới mặc định disabled.
- Có thể clear các field optional.
- Create/update dùng DTO whitelist.
- Backend validation và frontend UX đã được bổ sung đáng kể.
- PromptsPage đã khóa technical name khi edit.
- Backend build đã thành công.

Các hạng mục chưa đạt còn lại chủ yếu liên quan đến validation kiểu dữ liệu và độ phủ test.

---

## 1. Đã đạt: Skill mới mặc định ở trạng thái draft

### Kết quả

- Skill mới không truyền `enabled` được lưu với `enabled=false`.
- Template/prompt legacy vẫn mặc định `enabled=true`.
- Form tạo Skill mặc định bỏ chọn Enabled.
- Đã có controller và DAO tests.

### Trạng thái

```text
ĐẠT
```

---

## 2. Ngoài phạm vi: Phân quyền đọc Skill theo role

Hệ thống hiện hướng tới role admin, chưa phục vụ role user.

Trong Phase 1–2:

- API được phép trả cả enabled và disabled Skill cho admin.
- Chưa yêu cầu lọc draft Skill theo role user.

### Trạng thái

```text
KHÔNG CHẶN NGHIỆM THU
```

---

## 3. Đã đạt: Có thể xóa dữ liệu optional khi edit

### Kết quả

Frontend và backend đã có quy ước clear field:

- `description: null`
- `arguments: []` hoặc `null`
- `resources: []`
- `tags: []` hoặc `null`

JSON DAO xóa key khi nhận `null`. DB DAO truyền `null` xuống repository.

Đã có controller và DB DAO tests cho các trường hợp clear chính.

### Trạng thái

```text
ĐẠT
```

### Test còn nên bổ sung

- Test trực tiếp JSON DAO để xác nhận clear field trên file storage.

---

## 4. Đã đạt: Create/update dùng DTO whitelist

### Kết quả

Controller đã tạo DTO chỉ gồm các field được phép:

```text
title
description
template
arguments
enabled
type
resources
tags
```

Các field như `group`, `unknownField`, `createdAt` không được truyền xuống DAO.

Đã có controller tests cho create và update payload chứa field lạ.

### Trạng thái

```text
ĐẠT VỀ HÀNH VI LƯU TRỮ
```

### Điểm cần cải thiện

Controller vẫn thay đổi trực tiếp một số giá trị trong `req.body`:

```typescript
body.arguments = ...
body.resources = ...
body.tags = ...
```

Nên clone body trước khi normalize:

```typescript
const body = { ...req.body };
```

Đây là vấn đề code hygiene, hiện không còn làm JSON/PostgreSQL lưu khác contract.

---

## 5. Chưa đạt: Validation kiểu dữ liệu chưa đầy đủ

### 5.1 `enabled` chưa được kiểm tra boolean

Payload:

```json
{
  "enabled": "false"
}
```

có thể đi qua controller vì giá trị chỉ được ép kiểu TypeScript, không được kiểm tra runtime.

### Yêu cầu

Nếu `enabled` được gửi thì phải là boolean:

```typescript
if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
  return VALIDATION_ERROR;
}
```

---

### 5.2 Tags có phần tử sai kiểu bị bỏ qua

Payload:

```json
{
  "tags": ["testing", 123]
}
```

hiện được normalize thành:

```json
["testing"]
```

Theo contract, payload sai kiểu phải trả `400 VALIDATION_ERROR`, không âm thầm bỏ phần tử.

### Yêu cầu

- `tags` phải là array.
- Mọi phần tử phải là string.
- Sau đó mới trim, lowercase và deduplicate.

---

### 5.3 Description chưa được kiểm tra kiểu

Payload như:

```json
{
  "description": {
    "unexpected": true
  }
}
```

có thể đi qua update controller và tạo hành vi khác nhau giữa storage modes.

### Yêu cầu

`description` chỉ nhận:

```text
string | null
```

---

### 5.4 Argument fields chưa được kiểm tra kiểu chặt

Hiện các field sai kiểu có thể bị âm thầm bỏ qua:

```json
{
  "arguments": [
    {
      "name": "repository",
      "description": 123,
      "required": "yes"
    }
  ]
}
```

### Yêu cầu

- `name`: non-empty string.
- `title`: string nếu có.
- `description`: string nếu có.
- `required`: boolean nếu có.
- Argument names phải unique.

---

### 5.5 Resource URI chưa được normalize đầy đủ

Các giá trị sau chưa được từ chối hoặc normalize:

```json
{
  "resources": ["", "  resource://testing/env  "]
}
```

### Yêu cầu

- Mọi URI phải là non-empty string sau khi trim.
- Trim trước khi deduplicate và lookup.

### Trạng thái chung

```text
CHƯA ĐẠT
```

---

## 6. Đã đạt phần lớn: Frontend validation và UX

### Đã có

- Cảnh báo placeholder không có argument.
- Cảnh báo argument không được sử dụng.
- Cảnh báo argument trùng tên.
- Trim argument name trước khi gửi.
- Chặn submit khi argument trùng.
- Skill mới mặc định disabled.
- Technical name tự sinh và bị khóa khi edit.
- Chỉ hiển thị Resource enabled trong form.

### Còn thiếu

- Frontend automated tests cho Skill form.
- Test tự động cho placeholder/argument warnings.
- Test UI clear description/arguments/resources/tags.
- Có thể hiển thị thông báo chuyên biệt hơn khi API trả `RESOURCE_DISABLED`.

### Trạng thái

```text
ĐẠT VỀ CHỨC NĂNG, THIẾU TEST
```

---

## 7. Đã đạt: PromptsPage không cho đổi technical name

Name input đã bị disabled khi edit prompt, phù hợp với immutable contract của backend.

### Trạng thái

```text
ĐẠT
```

---

## 8. Đã đạt: Backend build

Kết quả:

```text
TypeScript backend typecheck: PASSED
ESLint các file liên quan: PASSED
Frontend production build: PASSED
```

Các lỗi `target is possibly undefined` tại `serverController.ts` đã được xử lý.

### Trạng thái

```text
ĐẠT
```

---

## 9. Kết quả kiểm thử

### Targeted tests

```text
Test suites: 2 passed
Tests: 45 passed
```

Bao gồm:

- Default enabled theo Skill/template.
- DTO whitelist.
- Slug validation.
- Whitespace-only template.
- Duplicate/empty argument name.
- Tags không phải array.
- Deduplicate Resource URI.
- Clear optional fields.
- Immutable name.
- DB mapping fields mới.

### Full test suite

Full suite không chạy sạch:

```text
77 suites passed
44 suites failed
522 tests passed
20 tests failed
```

Nguyên nhân quan sát được:

- Nhiều test tham chiếu các module OAuth/Better Auth không còn tồn tại trong worktree.
- Một số integration test timeout.
- Một số child process gặp `EACCES`.
- Jest còn open handles sau khi test kết thúc.

Các lỗi này không phải regression trực tiếp của Phase 1–2, nhưng hiện chưa thể xác nhận toàn bộ repository test suite xanh.

---

## 10. Tests còn thiếu

- [ ] Test `enabled` sai kiểu.
- [ ] Test tags chứa phần tử không phải string.
- [ ] Test description sai kiểu.
- [ ] Test argument field sai kiểu.
- [ ] Test Resource URI rỗng/có whitespace.
- [ ] Test trực tiếp JSON DAO clear field.
- [ ] Test JSON DAO không lưu field ngoài contract nếu bị gọi trực tiếp.
- [ ] Frontend test cho Skill form.
- [ ] Frontend test phân tách SkillsPage và PromptsPage theo `type`.

---

## Checklist nghiệm thu lại

- [x] Skill mới mặc định disabled.
- [x] Có thể clear field optional.
- [x] Create/update dùng DTO whitelist.
- [ ] Validation runtime đầy đủ cho mọi field.
- [x] Frontend placeholder/argument validation hoạt động.
- [x] PromptsPage tuân thủ immutable name.
- [x] Backend build thành công.
- [x] Frontend production build thành công.
- [x] Targeted tests thành công.
- [ ] Bổ sung tests validation còn thiếu.
- [ ] Bổ sung frontend tests.

## Điều kiện để nghiệm thu Phase 1–2

Để đánh dấu Phase 1–2 hoàn thành, cần tối thiểu:

1. Bổ sung runtime validation cho `enabled`, tags items, description, argument fields và Resource URI.
2. Bổ sung controller tests tương ứng.
3. Bổ sung ít nhất các frontend tests trọng yếu cho form tạo/sửa Skill.

