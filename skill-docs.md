# Báo cáo module Skill

## 1. Tổng quan

Module Skill dùng để quản lý các kỹ năng mà hệ thống MCPHub có thể dùng trong luồng testing agent/model. Một Skill mô tả **việc cần làm**, gồm tên kỹ thuật, tiêu đề hiển thị, instructions, input contract, danh sách Resource cần đọc và các tag phân loại.

Trong implementation hiện tại, Skill chưa được tách thành bảng/entity riêng mà **tái sử dụng BuiltinPrompt**. Skill được phân biệt với prompt/template cũ bằng field:

```text
type = 'skill'
```

Cách thiết kế này giúp tận dụng lại API `/prompts`, DAO, JSON storage và PostgreSQL storage hiện có, đồng thời vẫn mở rộng được metadata riêng cho Skill như `resources` và `tags`.

## 2. Phạm vi module

Module Skill bao gồm các phần chính:

- Quản lý CRUD Skill.
- Quản lý liên kết Skill với Resource.
- Validation dữ liệu Skill.
- Phân quyền admin cho thao tác ghi.
- Bảo vệ quan hệ Skill - Resource khi enable, disable hoặc delete.
- Hỗ trợ frontend SkillsPage để admin tạo, sửa, xóa, tìm kiếm và lọc Skill.

Module Skill không trực tiếp quản lý Agent, model runner, TestSession, timeline hoặc sandbox. Các phần đó thuộc các module/phase sau.

## 3. Thiết kế database

Hệ thống hỗ trợ hai chế độ lưu trữ:

1. JSON mode: lưu trong `mcp_settings.json`.
2. Database mode: lưu trong PostgreSQL qua TypeORM entity.

Về mặt logic, module Skill dùng hai nhóm dữ liệu chính:

- `builtin_prompts`: lưu Prompt/Template/Skill.
- `builtin_resources`: lưu Resource mà Skill tham chiếu.

Quan hệ giữa Skill và Resource hiện được thiết kế dạng **liên kết một chiều bằng URI**, không dùng foreign key hoặc join table.

```text
BuiltinPrompt(type='skill').resources[]  --->  BuiltinResource.uri
```

Lý do chọn cách này:

- Skill chỉ cần biết Resource URI để nạp context.
- Resource không cần lưu ngược danh sách Skill.
- Dễ tương thích với MCP resource URI.
- Phù hợp cả JSON storage và database storage.
- Tránh migration phức tạp khi chưa cần truy vấn quan hệ nhiều chiều.

## 4. Entity chính

### 4.1 BuiltinPrompt / Skill

File backend:

```text
mcphub/src/db/entities/BuiltinPrompt.ts
mcphub/src/types/index.ts
```

Entity database:

```typescript
@Entity({ name: 'builtin_prompts' })
export class BuiltinPrompt {
  id: string;
  name: string;
  title?: string;
  description?: string;
  template: string;
  arguments?: PromptArgument[];
  enabled: boolean;
  type?: string;
  resources?: string[];
  tags?: string[];
  createdAt: Date;
  updatedAt: Date;
}
```

Ý nghĩa các field:

| Field | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id` | UUID | Khóa chính nội bộ. |
| `name` | varchar unique | Tên kỹ thuật, dạng slug, không đổi sau khi tạo. |
| `title` | varchar nullable | Tên hiển thị cho admin/người dùng. Bắt buộc với Skill. |
| `description` | text nullable | Mô tả ngắn. |
| `template` | text | Instructions/nội dung chính của Skill. |
| `arguments` | simple-json | Input contract tương lai, gồm name/title/description/required. |
| `enabled` | boolean | Trạng thái bật/tắt Skill. Skill mới mặc định disabled. |
| `type` | varchar | Phân biệt `skill` và `template`. |
| `resources` | simple-json | Danh sách Resource URI mà Skill tham chiếu. |
| `tags` | simple-json | Tag phân loại, được trim/lowercase/deduplicate. |
| `createdAt` | timestamp | Thời điểm tạo. |
| `updatedAt` | timestamp | Thời điểm cập nhật. |

Với module Skill, bản ghi hợp lệ là bản ghi trong `builtin_prompts` có:

```text
type = 'skill'
```

### 4.2 PromptArgument

`PromptArgument` là schema input contract của Skill.

```typescript
export interface PromptArgument {
  name: string;
  title?: string;
  description?: string;
  required?: boolean;
}
```

Trong testing nội bộ hiện tại, admin không bắt buộc nhập arguments khi chạy thử. Arguments chủ yếu dùng để mô tả contract cho invocation chính thức trong tương lai.

### 4.3 BuiltinResource

File backend:

```text
mcphub/src/db/entities/BuiltinResource.ts
mcphub/src/types/index.ts
```

Entity database:

```typescript
@Entity({ name: 'builtin_resources' })
export class BuiltinResource {
  id: string;
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  content: string;
  enabled: boolean;
  type: string;
  sensitive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
```

Ý nghĩa các field:

| Field | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id` | UUID | Khóa chính nội bộ. |
| `uri` | varchar unique | Định danh kỹ thuật được Skill tham chiếu. Không đổi sau khi tạo. |
| `name` | varchar nullable | Tên hiển thị. |
| `description` | text nullable | Mô tả Resource. |
| `mimeType` | varchar nullable | Loại nội dung, mặc định `text/plain`. |
| `content` | text | Nội dung Resource để runner/model đọc. |
| `enabled` | boolean | Resource có đang được phép sử dụng hay không. |
| `type` | varchar | Loại Resource, hiện có `static` hoặc `safety`. |
| `sensitive` | boolean | Đánh dấu Resource có chứa password, token, key hoặc secret. |
| `createdAt` | timestamp | Thời điểm tạo. |
| `updatedAt` | timestamp | Thời điểm cập nhật. |

Resource là dữ liệu phụ trợ cho Skill. Skill không lưu content Resource mà chỉ lưu `uri`.

## 5. Quan hệ dữ liệu

### 5.1 Skill - Resource

Quan hệ hiện tại:

```text
Skill 1 --- n Resource
```

Nhưng quan hệ này không được biểu diễn bằng bảng trung gian. Thay vào đó:

```typescript
BuiltinPrompt.resources?: string[];
```

Mỗi phần tử trong `resources` là một `BuiltinResource.uri`.

Ví dụ:

```json
{
  "type": "skill",
  "name": "test-backend-service",
  "title": "Test Backend Service",
  "resources": [
    "resource://testing/backend-environment",
    "resource://testing/safety-rules"
  ]
}
```

Resource tương ứng:

```json
{
  "uri": "resource://testing/backend-environment",
  "name": "Backend Test Environment",
  "sensitive": true,
  "enabled": true
}
```

### 5.2 Ràng buộc quan hệ

Backend đang kiểm soát quan hệ bằng business logic trong controller:

- Khi tạo/cập nhật Skill, mọi Resource URI trong `resources` phải tồn tại.
- Resource URI trong Skill được trim và deduplicate.
- Skill draft có thể tham chiếu Resource disabled.
- Skill không được enable nếu có Resource tham chiếu đang disabled.
- Không được disable Resource nếu Resource đó đang được Skill enabled sử dụng.
- Không được xóa Resource nếu còn bất kỳ Skill nào tham chiếu, kể cả Skill disabled.
- Khi Resource đang được dùng, API trả lỗi `409 RESOURCE_IN_USE` kèm danh sách Skill liên quan.

## 6. DAO và storage layer

Module dùng DAO abstraction để chạy được trên cả JSON mode và database mode.

### 6.1 BuiltinPromptDao

Interface:

```typescript
interface BuiltinPromptDao {
  findAll(): Promise<BuiltinPrompt[]>;
  findEnabled(): Promise<BuiltinPrompt[]>;
  findById(id: string): Promise<BuiltinPrompt | null>;
  findByName(name: string): Promise<BuiltinPrompt | null>;
  create(data: Omit<BuiltinPrompt, 'id'>): Promise<BuiltinPrompt>;
  update(id: string, data: Partial<Omit<BuiltinPrompt, 'id'>>): Promise<BuiltinPrompt | null>;
  delete(id: string): Promise<boolean>;
}
```

Implementations:

- `BuiltinPromptDaoImpl`: lưu trong JSON `mcp_settings.json`, field top-level `prompts`.
- `BuiltinPromptDaoDbImpl`: lưu trong PostgreSQL qua `BuiltinPromptRepository`.

### 6.2 BuiltinResourceDao

Interface:

```typescript
interface BuiltinResourceDao {
  findAll(): Promise<BuiltinResource[]>;
  findEnabled(): Promise<BuiltinResource[]>;
  findById(id: string): Promise<BuiltinResource | null>;
  findByUri(uri: string): Promise<BuiltinResource | null>;
  create(data: Omit<BuiltinResource, 'id'>): Promise<BuiltinResource>;
  update(id: string, data: Partial<Omit<BuiltinResource, 'id'>>): Promise<BuiltinResource | null>;
  delete(id: string): Promise<boolean>;
}
```

Implementations:

- `BuiltinResourceDaoImpl`: lưu trong JSON `mcp_settings.json`, field top-level `resources`.
- `BuiltinResourceDaoDbImpl`: lưu trong PostgreSQL qua `BuiltinResourceRepository`.

## 7. API liên quan

### 7.1 Skill API

Skill dùng chung API built-in prompts:

| Method | Endpoint | Mục đích |
| --- | --- | --- |
| `GET` | `/api/prompts` | Lấy danh sách prompts/skills. |
| `GET` | `/api/prompts/:id` | Xem chi tiết một prompt/skill. |
| `POST` | `/api/prompts` | Tạo prompt/skill mới. |
| `PUT` | `/api/prompts/:id` | Cập nhật prompt/skill. |
| `DELETE` | `/api/prompts/:id` | Xóa prompt/skill. |

Frontend `SkillsPage` lọc:

```typescript
prompts.filter((p) => p.type === 'skill')
```

### 7.2 Resource API

| Method | Endpoint | Mục đích |
| --- | --- | --- |
| `GET` | `/api/resources` | Lấy danh sách Resource. Sensitive Resource bị loại `content`. |
| `GET` | `/api/resources/:id` | Xem chi tiết Resource. Non-admin không thấy content nếu sensitive. |
| `POST` | `/api/resources` | Tạo Resource. |
| `PUT` | `/api/resources/:id` | Cập nhật Resource. |
| `DELETE` | `/api/resources/:id` | Xóa Resource. |
| `POST` | `/api/resources/read` | Đọc Resource theo URI. Sensitive Resource yêu cầu admin. |

## 8. Validation chính

### 8.1 Validation Skill

Khi tạo Skill:

- `name` bắt buộc, phải là lowercase slug.
- `name` unique.
- `template` bắt buộc và không được rỗng.
- `type` chỉ nhận `skill` hoặc `template`.
- Với `type='skill'`, `title` bắt buộc.
- Skill mới mặc định `enabled=false`.
- `enabled` phải là boolean nếu gửi lên.
- `description` phải là string hoặc null.
- `arguments` phải là array object hợp lệ.
- Argument `name` không được rỗng và không được trùng.
- Argument `title`, `description` phải là string nếu có.
- Argument `required` phải là boolean nếu có.
- `resources` phải là array URI string.
- Resource URI được trim, không được rỗng và phải tồn tại.
- `tags` phải là array string; backend normalize bằng trim, lowercase và deduplicate.

Khi cập nhật Skill:

- `name` immutable, gửi giá trị khác sẽ trả `400 FIELD_IMMUTABLE`.
- Partial update giữ nguyên field không gửi.
- Có thể clear các field optional như `description`, `arguments`, `resources`, `tags`.
- Nếu bật `enabled=true`, backend kiểm tra tất cả Resource tham chiếu đang enabled.

### 8.2 Validation Resource

Khi tạo Resource:

- `uri` bắt buộc, unique.
- `content` bắt buộc.
- `type` mặc định `static`, chỉ nhận `static` hoặc `safety`.
- `enabled` phải là boolean nếu gửi lên.
- `sensitive` phải là boolean nếu gửi lên.
- `mimeType` mặc định `text/plain`.

Khi cập nhật Resource:

- `uri` immutable, gửi URI khác sẽ trả `400 FIELD_IMMUTABLE`.
- Không được disable Resource đang được Skill enabled tham chiếu.
- Không được delete Resource nếu còn Skill tham chiếu.

## 9. Phân quyền và bảo mật

### 9.1 Phân quyền

Các thao tác ghi yêu cầu admin:

- Tạo Skill.
- Sửa Skill.
- Xóa Skill.
- Tạo Resource.
- Sửa Resource.
- Xóa Resource.

Các endpoint đọc yêu cầu authenticated user, nhưng dữ liệu sensitive được xử lý riêng.

### 9.2 Sensitive Resource

Resource có:

```text
sensitive = true
```

được coi là có thể chứa credential hoặc secret.

Quy tắc hiện tại:

- `GET /api/resources` luôn loại bỏ `content` của sensitive Resource.
- `GET /api/resources/:id` chỉ admin mới thấy content sensitive.
- Non-admin xem sensitive Resource chỉ nhận metadata và `contentRedacted=true`.
- `POST /api/resources/read` từ chối non-admin khi Resource là sensitive.
- UI hiển thị cảnh báo khi admin đánh dấu Resource là sensitive.

## 10. Use case liên quan

### UC-01: Admin tạo Skill

Actor: Admin.

Luồng chính:

1. Admin mở SkillsPage.
2. Chọn Add Skill.
3. Nhập `title`, `instructions/template`, mô tả, input contract, tags.
4. Chọn Resource liên quan nếu cần.
5. Backend validate dữ liệu.
6. Backend lưu bản ghi vào `builtin_prompts` với `type='skill'`.
7. Skill mới mặc định disabled để admin review trước khi publish.

Kết quả: Skill được tạo và xuất hiện trong danh sách Skill.

### UC-02: Admin cập nhật Skill

Actor: Admin.

Luồng chính:

1. Admin chọn Skill cần sửa.
2. Cập nhật title, description, instructions, arguments, resources, tags hoặc enabled.
3. Backend kiểm tra `name` không bị đổi.
4. Backend kiểm tra Resource URI tồn tại.
5. Nếu bật Skill, backend kiểm tra Resource liên quan đều enabled.
6. Lưu thay đổi.

Kết quả: Skill được cập nhật nhưng technical name vẫn ổn định.

### UC-03: Admin xóa Skill

Actor: Admin.

Luồng chính:

1. Admin chọn Delete trên Skill.
2. UI hiển thị confirm dialog.
3. Admin xác nhận.
4. Backend xóa bản ghi theo `id`.

Kết quả: Skill bị xóa. Resource không bị xóa theo.

### UC-04: Admin tạo Resource cho Skill

Actor: Admin.

Luồng chính:

1. Admin mở ResourcesPage.
2. Chọn Add Resource.
3. Nhập name, content, sensitive.
4. URI được tự sinh từ name nhưng admin có thể chỉnh trước khi lưu.
5. Backend validate `uri`, `content`, `type`, `enabled`, `sensitive`.
6. Backend lưu Resource vào `builtin_resources`.

Kết quả: Resource có thể được Skill tham chiếu qua URI.

### UC-05: Admin gắn Resource vào Skill

Actor: Admin.

Luồng chính:

1. Admin mở form tạo/sửa Skill.
2. UI hiển thị danh sách Resource đang enabled.
3. Admin tick các Resource cần dùng.
4. UI gửi danh sách URI trong field `resources`.
5. Backend validate URI tồn tại, trim và deduplicate.
6. Backend lưu danh sách URI vào Skill.

Kết quả: Skill có danh sách Resource để runner/model đọc khi thực thi.

### UC-06: Admin bật Skill

Actor: Admin.

Luồng chính:

1. Admin bật checkbox enabled của Skill.
2. Backend lấy danh sách Resource URI mà Skill tham chiếu.
3. Backend kiểm tra từng Resource có tồn tại và đang enabled.
4. Nếu có Resource disabled, backend trả `409 RESOURCE_DISABLED`.
5. Nếu hợp lệ, Skill được bật.

Kết quả: Chỉ Skill có Resource hợp lệ mới được publish/enable.

### UC-07: Admin disable Resource đang được Skill sử dụng

Actor: Admin.

Luồng chính:

1. Admin sửa Resource và đặt `enabled=false`.
2. Backend tìm các Skill enabled đang tham chiếu URI của Resource.
3. Nếu có Skill đang dùng, backend trả `409 RESOURCE_IN_USE`.
4. Nếu không có Skill enabled nào dùng, Resource được disable.

Kết quả: Tránh làm hỏng Skill đang active.

### UC-08: Admin xóa Resource đang được Skill tham chiếu

Actor: Admin.

Luồng chính:

1. Admin chọn Delete Resource.
2. Backend tìm tất cả Skill đang tham chiếu Resource URI.
3. Nếu có bất kỳ Skill nào tham chiếu, kể cả disabled, backend trả `409 RESOURCE_IN_USE`.
4. Response trả kèm danh sách Skill liên quan.
5. Nếu không có tham chiếu, Resource được xóa.

Kết quả: Không làm mất liên kết âm thầm trong Skill.

### UC-09: Non-admin xem Resource nhạy cảm

Actor: User thường.

Luồng chính:

1. User gọi API danh sách hoặc detail Resource.
2. Nếu Resource là sensitive, backend loại bỏ `content`.
3. Response chỉ trả metadata và `contentRedacted=true`.
4. Nếu user gọi read endpoint cho sensitive Resource, backend trả `403 FORBIDDEN`.

Kết quả: Secret không bị lộ cho non-admin.

### UC-10: Runner/model dùng Skill trong tương lai

Actor: Managed Model Runner.

Luồng dự kiến:

1. Runner nhận `skillId` từ TestSession.
2. Runner load Skill từ `builtin_prompts`.
3. Runner đọc `template` làm instructions.
4. Runner đọc danh sách `resources` trong Skill.
5. Runner load Resource content theo URI qua internal service.
6. Runner gửi context gồm instructions + resources cho model.
7. Runner ghi lại kết quả execution.

Kết quả: Skill đóng vai trò contract thực thi, còn Resource đóng vai trò context/môi trường.

## 11. Frontend liên quan

### 11.1 SkillsPage

File:

```text
mcphub/frontend/src/pages/SkillsPage.tsx
```

Chức năng:

- Hiển thị danh sách Skill.
- Lọc theo tag.
- Tìm kiếm theo name/title/description.
- Tạo/sửa/xóa Skill nếu user là admin.
- Tự sinh technical name từ title khi tạo mới.
- Khóa technical name khi edit.
- Chọn Resource liên quan.
- Quản lý tags.
- Quản lý input contract/arguments.
- Hiển thị warning nếu placeholder trong instructions chưa khớp arguments.

### 11.2 ResourcesPage

File:

```text
mcphub/frontend/src/pages/ResourcesPage.tsx
```

Chức năng liên quan đến Skill:

- Tạo Resource để Skill tham chiếu.
- Tự sinh URI từ name khi tạo mới.
- Khóa URI khi edit.
- Đánh dấu Resource là sensitive.
- Hiển thị trạng thái enabled/disabled.
- Hiển thị badge type/sensitive/mimeType.
- Che content nếu API trả `contentRedacted=true`.

## 12. Luồng dữ liệu tổng quát

```text
Admin tạo Resource
  -> POST /api/resources
  -> builtin_resources

Admin tạo Skill
  -> chọn Resource URI
  -> POST /api/prompts với type='skill'
  -> builtin_prompts.resources = URI[]

Admin bật Skill
  -> backend kiểm tra Resource tồn tại và enabled
  -> update builtin_prompts.enabled = true

Runner chạy Skill
  -> load Skill
  -> đọc Skill.resources
  -> load Resource content theo URI
  -> gửi instructions + resource context cho model
```

## 13. Đánh giá thiết kế

Ưu điểm:

- Tận dụng được hệ thống Prompt có sẵn.
- Không cần tạo entity Skill riêng trong giai đoạn đầu.
- Tương thích cả JSON mode và PostgreSQL mode.
- Quan hệ bằng URI đơn giản, dễ hiểu, phù hợp MCP.
- Có kiểm soát business rule để tránh Skill trỏ tới Resource không hợp lệ.
- Sensitive Resource được bảo vệ ở API list/detail/read.

Hạn chế:

- Không có foreign key thật giữa Skill và Resource.
- Truy vấn Resource đang được Skill dùng phải scan toàn bộ prompts.
- Không có join table nên khó query/filter nâng cao theo Resource.
- `type`, `resources`, `tags`, `arguments` đang dùng JSON/simple-json nên database khó enforce constraint sâu.

Hướng nâng cấp sau:

- Tách entity `Skill` riêng nếu logic Skill lớn hơn Prompt.
- Thêm bảng liên kết `skill_resources` nếu cần truy vấn quan hệ nhiều chiều.
- Thêm TestSession entity để snapshot Skill/Resource khi chạy test.
- Thêm internal read service riêng cho runner đọc Sensitive Resource có kiểm soát.
- Thêm redaction thống nhất cho log, timeline, export và model errors.
