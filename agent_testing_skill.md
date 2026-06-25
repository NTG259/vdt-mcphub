# Agent Testing Skill - Phased Implementation Plan

## 1. Mục tiêu

Xây dựng chức năng cho phép quản trị viên:

1. Tạo và quản lý Skill.
2. Chọn Agent và Skill để chạy thử trong môi trường test.
3. Agent tự nạp tools từ group đã được cấu hình cho Agent.
4. Agent đọc instructions và resources của Skill.
5. Agent dùng MCP tools, bao gồm SSH tool, để thực thi trên test server.
6. MCPHub thu thập tool calls, lỗi, timeline, kết quả và số liệu phiên chạy.

Mục tiêu gần nhất chỉ là **hoàn thiện chức năng tạo và quản lý Skill**. TestSession, Agent Runner và sandbox được chia thành các phase sau, không triển khai đồng thời với Skill CRUD.

---

## 2. Quy ước kiến trúc

### 2.1 Trách nhiệm của từng thành phần

```text
Agent Profile  = Ai thực hiện + model/provider + group tools
Skill          = Cần làm gì + input contract + resources cần đọc
Group          = Agent được sử dụng những MCP servers/tools nào
Resource       = Môi trường test, dữ liệu, quy tắc và credentials
TestSession    = Một lần Agent thực hiện Skill và kết quả của lần chạy
```

### 2.2 Group không thuộc Skill

Group được cấu hình tại Agent Profile. Khi chạy:

```text
Chọn Agent
  -> lấy group của Agent
  -> nạp tool catalog từ group
  -> chọn Skill
  -> nạp Skill và resources vào context
```

Skill không lưu `group`. Nhờ vậy một Skill có thể được thử với nhiều Agent có capability khác nhau.

Agent tự đánh giá tool catalog có đủ để thực hiện Skill hay không. Nếu thiếu, Agent trả lỗi:

```json
{
  "status": "failed",
  "code": "INSUFFICIENT_CAPABILITY",
  "message": "Agent group does not provide the tools needed to execute this skill",
  "missingCapabilities": ["ssh-exec"]
}
```

Đây là kết quả test hợp lệ. Hệ thống không cần đoán trước Skill cần tool nào.

### 2.3 Arguments không bắt buộc trong testing nội bộ

`arguments` là input contract dành cho lúc Skill được gán chính thức cho Agent phục vụ người dùng cuối.

```text
Testing nội bộ:
  Chọn Agent + Skill
  -> Agent lấy execution context từ Resource
  -> không yêu cầu admin nhập arguments

Sử dụng chính thức:
  Người dùng gọi Skill
  -> hệ thống yêu cầu arguments
  -> validate input
  -> đưa arguments vào context của Agent
```

Testing UI có thể có mục `Override inputs` trong phần Advanced để debug, nhưng không phải luồng mặc định.

Nếu Resource không cung cấp đủ dữ liệu, Agent trả lỗi:

```json
{
  "status": "failed",
  "code": "MISSING_EXECUTION_CONTEXT",
  "message": "Execution context is incomplete",
  "missingFields": ["repository"]
}
```

### 2.4 Resource được phép chứa test credentials

Resource trong môi trường test được phép chứa trực tiếp:

- SSH username/password/private key.
- API key dành cho test.
- Database connection string.
- Repository và branch.
- Test server, workspace và environment.

Ví dụ:

```text
TEST ENVIRONMENT:
- SSH host: 10.10.0.25
- SSH username: test-agent
- SSH password: test-only-password
- Repository: git@example.internal/team/backend.git
- Branch: testing
- Database URL: postgresql://test:test@postgres:5432/test_db
```

Quy ước bắt buộc:

- Chỉ dùng credential dành riêng cho test.
- Không đặt production credential trong Resource.
- Resource chứa credential phải có `sensitive: true`.
- Sensitive Resource chỉ trả metadata trong API danh sách.
- Chỉ admin và internal Agent Runner được đọc content nhạy cảm.
- Không lưu content nhạy cảm vào timeline hoặc export.
- Redact password, token, API key, private key và connection string khỏi log/error.
- Reset sandbox phải xóa file hoặc biến môi trường tạm chứa credential.

### 2.5 SSH phải đi qua MCP tool

Agent phải SSH bằng tool thuộc group, ví dụ:

```text
ssh-exec
sandbox.run_command
```

Nếu Agent tự mở SSH ngoài MCPHub, hệ thống không quan sát được command, duration, output và lỗi của từng bước.

### 2.6 Managed Agent trước, External Agent sau

MVP sử dụng Agent Runner chạy ngầm trong MCPHub:

```text
Run Test
  -> tạo TestSession
  -> enqueue
  -> Managed Agent Runner gọi LLM
  -> thực hiện tool loop
  -> lưu kết quả
```

Execution layer cần abstraction để sau này thay bằng Agent bên ngoài:

```typescript
interface ExecutionDriver {
  start(context: ExecutionContext): Promise<ExecutionHandle>;
  cancel(executionId: string): Promise<void>;
  getStatus(executionId: string): Promise<ExecutionStatus>;
}
```

```text
Hiện tại: ManagedAgentDriver
Tương lai: ExternalAgentDriver
```

TestSession, Timeline, API và UI không phụ thuộc trực tiếp vào implementation của Agent.

---

## 3. Contract dữ liệu mục tiêu

### 3.1 Skill

Trong MVP, Skill tiếp tục tái sử dụng `BuiltinPrompt`.

```typescript
interface BuiltinPrompt {
  id: string;
  name: string;
  title?: string;
  description?: string;
  template: string; // UI hiển thị là "Instructions"
  arguments?: PromptArgument[]; // Input contract tương lai
  enabled?: boolean;

  type?: 'skill' | 'template';
  resources?: string[];
  tags?: string[];
}
```

Không thêm vào Skill:

- `group`
- Agent/model/provider
- Sandbox
- TestSession
- Credentials
- Execution status

### 3.2 Resource

```typescript
interface BuiltinResource {
  id: string;
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  content: string;
  enabled?: boolean;

  type?: 'static' | 'safety';
  sensitive?: boolean;
}
```

Không cần trong MVP:

- `scope`
- `linkedSkills`

Liên kết được lưu một chiều:

```text
Skill.resources -> Resource URI[]
```

### 3.3 Agent Profile

Codebase hiện chưa có Agent Profile. Schema MVP:

```typescript
interface AgentProfile {
  id: string;
  name: string;
  provider: 'openai' | 'anthropic';
  model: string;
  group: string;
  enabled: boolean;
}
```

Provider API key lấy từ environment trong MVP, chưa lưu trong Agent Profile.

### 3.4 TestSession

```typescript
type TestSessionStatus =
  | 'queued'
  | 'provisioning'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'timed_out';

interface TestSession {
  id: string;
  skillId: string;
  skillName: string;
  agentId: string;
  agentName: string;
  group: string;
  startedBy: string;
  startTime: Date;
  endTime?: Date;
  status: TestSessionStatus;
  notes?: string;
  arguments?: Record<string, unknown>;
  agentSnapshot: AgentSnapshot;
  skillSnapshot: SkillSnapshot;
  executionDriver: string;
  executionId?: string;
  finalResult?: unknown;
  error?: ExecutionError;
  stats?: TestSessionStats;
}
```

Snapshot bảo đảm lịch sử không thay đổi khi Agent, Skill hoặc Resource gốc bị sửa/xóa.

---

## 4. Các thiếu sót hiện tại

### 4.1 Backend Skill chưa lưu metadata mới

Backend `BuiltinPrompt` hiện chưa có:

- `type`
- `resources`
- `tags`

Controller create hiện bỏ qua các field này. PostgreSQL entity và DB DAO cũng chưa hỗ trợ.

### 4.2 Frontend vẫn còn schema cũ

Frontend hiện vẫn có:

- `BuiltinPrompt.group`
- `BuiltinResource.scope`
- `BuiltinResource.linkedSkills`
- Group selector trong form Skill

Các field này không còn phù hợp với quy ước mới.

### 4.3 Sensitive Resource có thể bị lộ

API Resource hiện trả toàn bộ entity, bao gồm `content`. Nếu content chứa password/key, endpoint danh sách có thể làm lộ credentials.

Chưa có:

- Metadata-only response cho sensitive Resource.
- Internal read path dành cho Agent Runner.
- Redaction utility.
- Kiểm thử chống lộ secret.

### 4.4 Chưa có Agent Profile

TestingPage đang hardcode danh sách tên Agent/model. Chưa có:

- Entity/DAO/API Agent.
- Mapping Agent -> group.
- Provider/model configuration.

### 4.5 TestingPage hoàn toàn dùng mock

Hiện tại:

- Skill là mock.
- Session và timeline là mock.
- Run Test chỉ `console.log`.

### 4.6 Activity chưa liên kết TestSession

Activity logging đã ghi tool calls toàn hệ thống nhưng chưa có `testSessionId`. Nếu tạo thêm TimelineEvent cho tool call mà không thiết kế rõ, dữ liệu có thể bị lưu trùng.

### 4.7 Chưa có redaction

Activity hiện stringify nguyên tool input/output. Điều này không phù hợp khi Resource chứa test credentials.

### 4.8 Sandbox và test server đang bị trộn

Luồng hiện tại yêu cầu Agent SSH vào test server đã được Resource mô tả. LXD/Incus container pool là bước nâng cấp sau, không nên triển khai đồng thời với Agent Runner MVP.

---

## 5. Roadmap coding theo phase

## Phase 0 - Chốt contract và API ✅

### Mục tiêu

Đóng băng contract Skill và Resource trước khi chỉnh code.

### Quyết định đã chốt

- Tiếp tục dùng API `/prompts` và entity `BuiltinPrompt`, chưa tạo entity `Skill` riêng.
- `type='skill'` phân biệt Skill với prompt/template thông thường.
- Skill không có `group`; group được lấy từ Agent Profile khi chạy.
- Skill liên kết Resource một chiều bằng `resources: string[]` chứa URI.
- `arguments` chỉ là input contract cho invocation chính thức; Testing UI không yêu cầu nhập.
- Skill mới mặc định `enabled=false` để admin review trước khi publish.
- `name` là mã kỹ thuật unique và không được đổi sau khi tạo.
- Với `type='skill'`, `title` là bắt buộc; với template legacy, `title` vẫn optional.
- Tags được trim, chuyển lowercase và loại trùng.
- Skill chỉ có thể tham chiếu Resource URI đang tồn tại.
- Draft Skill được phép tham chiếu Resource đang disabled.
- Khi bật Skill, tất cả Resource được tham chiếu phải đang enabled.
- Không cho xóa Resource đang được Skill tham chiếu; API trả `409 RESOURCE_IN_USE`.
- Không tự gỡ liên kết Resource khi xóa vì dễ làm thay đổi Skill âm thầm.

### Skill API contract

#### Create

```http
POST /api/prompts
```

```json
{
  "type": "skill",
  "name": "test-backend-service",
  "title": "Test Backend Service",
  "description": "Run automated checks on the backend test environment",
  "template": "Read the assigned resources, connect to the test server and run the test suite.",
  "arguments": [
    {
      "name": "repository",
      "description": "Repository supplied by an end user in official usage",
      "required": true
    }
  ],
  "resources": [
    "resource://testing/backend-environment",
    "resource://testing/safety-rules"
  ],
  "tags": ["testing", "backend"],
  "enabled": false
}
```

Validation:

- `name`: required, slug-like technical identifier, unique.
- `title`: required khi `type='skill'`.
- `template`: required, non-empty.
- `type`: `skill | template`; nếu client cũ không gửi thì mặc định `template`.
- `arguments`: optional array, argument name unique.
- `resources`: optional array of unique URI strings; URI phải tồn tại.
- `tags`: optional array of strings; normalize trước khi lưu.
- `enabled=true`: từ chối nếu có Resource bị disabled.
- Client không được gửi `id`, timestamps hoặc `group`.

Response:

```http
201 Created
```

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "type": "skill",
    "name": "test-backend-service",
    "title": "Test Backend Service",
    "description": "Run automated checks on the backend test environment",
    "template": "Read the assigned resources, connect to the test server and run the test suite.",
    "arguments": [
      {
        "name": "repository",
        "description": "Repository supplied by an end user in official usage",
        "required": true
      }
    ],
    "resources": [
      "resource://testing/backend-environment",
      "resource://testing/safety-rules"
    ],
    "tags": ["testing", "backend"],
    "enabled": false
  }
}
```

#### Update

```http
PUT /api/prompts/:id
```

Body là partial contract của create nhưng không nhận `id` và `name`.

```json
{
  "title": "Test Backend Application",
  "template": "Read all assigned resources and run the backend test suite.",
  "resources": ["resource://testing/backend-environment"],
  "enabled": true
}
```

Quy tắc update:

- Field không được gửi phải được giữ nguyên.
- Gửi `name` khác giá trị hiện tại trả `400 FIELD_IMMUTABLE`.
- Gửi `null` chỉ hợp lệ với field optional như `description`.
- Khi `enabled` chuyển thành `true`, validate lại toàn bộ Resource.

#### List và detail

```http
GET /api/prompts
GET /api/prompts/:id
```

- Admin thấy cả enabled và disabled.
- User thường chỉ thấy record enabled.
- Frontend lọc `type=skill` cho SkillsPage.
- Frontend lọc `type=template` hoặc record legacy chưa có type cho PromptsPage.
- Có thể bổ sung query `?type=skill` sau, nhưng không bắt buộc trong Phase 1.

#### Delete

```http
DELETE /api/prompts/:id
```

- Chỉ admin.
- Xóa theo `id`.
- Không xóa Resources được Skill tham chiếu.

### Resource API contract

#### Create

```http
POST /api/resources
```

```json
{
  "uri": "resource://testing/backend-environment",
  "name": "Backend Test Environment",
  "description": "Connection details for the isolated backend test server",
  "mimeType": "text/plain",
  "content": "SSH host: 10.10.0.25\nSSH username: test-agent\nSSH password: test-only-password",
  "type": "static",
  "sensitive": true,
  "enabled": true
}
```

Validation:

- `uri`: required, unique.
- `content`: required.
- `type`: `static | safety`, mặc định `static`.
- `sensitive`: boolean, mặc định `false`.
- `mimeType`: mặc định `text/plain`.
- Client không được gửi `scope` hoặc `linkedSkills`.

#### Update

```http
PUT /api/resources/:id
```

- Partial update.
- URI không được đổi sau khi tạo; gửi URI khác trả `400 FIELD_IMMUTABLE`.
- Disable Resource đang được enabled Skill sử dụng trả `409 RESOURCE_IN_USE`.

#### List response

```http
GET /api/resources
```

- Admin thấy cả enabled và disabled Resource.
- User thường chỉ thấy enabled Resource.
- Managed Agent Runner không dùng endpoint này; runner đọc theo URI qua internal service.

Resource không nhạy cảm:

```json
{
  "id": "uuid",
  "uri": "resource://testing/readme",
  "name": "Test README",
  "content": "Visible non-sensitive content",
  "type": "static",
  "sensitive": false,
  "enabled": true
}
```

Sensitive Resource:

```json
{
  "id": "uuid",
  "uri": "resource://testing/backend-environment",
  "name": "Backend Test Environment",
  "description": "Connection details for the isolated backend test server",
  "mimeType": "text/plain",
  "type": "static",
  "sensitive": true,
  "contentRedacted": true,
  "enabled": true
}
```

`content` phải bị loại hoàn toàn, không trả chuỗi mask giả.

#### Detail và internal read

```text
GET /api/resources/:id
  non-sensitive -> authenticated user được đọc
  sensitive     -> chỉ admin được đọc content

POST /api/resources/read
  sensitive     -> chỉ admin trong dashboard

MCP resources/list
  -> loại sensitive Resource khỏi danh sách thông thường

MCP resources/read
  -> từ chối sensitive Resource trong request thông thường

InternalResourceService.readForExecution(uri, executionContext)
  -> chỉ Managed Agent Runner có TestSession hợp lệ được đọc full content
```

Internal read không phải HTTP endpoint công khai.

#### Delete

```http
DELETE /api/resources/:id
```

- Chỉ admin.
- Nếu Resource đang được bất kỳ Skill nào tham chiếu, trả:

```http
409 Conflict
```

```json
{
  "success": false,
  "code": "RESOURCE_IN_USE",
  "message": "Resource is referenced by one or more skills",
  "details": {
    "skills": ["test-backend-service"]
  }
}
```

### Authorization contract

| Operation | Admin | User thường | Managed Agent Runner |
|---|---:|---:|---:|
| List enabled Skills | Có | Có | Có |
| List disabled Skills | Có | Không | Không |
| Create/update/delete Skill | Có | Không | Không |
| List Resource metadata | Có | Có | Nội bộ |
| Read non-sensitive content | Có | Có | Có |
| Read sensitive content | Có | Không | Có, khi có execution context |
| Create/update/delete Resource | Có | Không | Không |

Backend phải kiểm tra `req.user.isAdmin`; việc frontend ẩn nút không được xem là authorization.

### Error contract

Mọi validation/business error dùng cấu trúc:

```json
{
  "success": false,
  "code": "ERROR_CODE",
  "message": "Human-readable message",
  "details": {}
}
```

Các code cần dùng:

```text
VALIDATION_ERROR       400
FIELD_IMMUTABLE        400
UNAUTHORIZED           401
FORBIDDEN              403
NOT_FOUND              404
DUPLICATE_NAME         409
DUPLICATE_URI          409
RESOURCE_IN_USE        409
RESOURCE_DISABLED      409
```

### Tiêu chí hoàn thành

- [x] Có request/response mẫu thống nhất.
- [x] Đã chốt default, validation, authorization và error contract.
- [x] Đã chốt hành vi với Resource missing/disabled/in-use.
- [x] Không còn `group`, `scope`, `linkedSkills` trong contract mục tiêu.
- [x] Sensitive Resource có public/internal read boundary rõ ràng.

---

## Phase 1 - Backend Skill CRUD

### Mục tiêu

Hoàn thiện lưu trữ Skill ở cả JSON mode và PostgreSQL.

### Thiếu sót cần xử lý

- Backend type thiếu metadata Skill.
- Controller create bỏ qua field mới.
- DB entity và DB DAO thiếu mapping.
- Migration JSON -> DB có thể làm mất field.

### Công việc

- Thêm `type`, `resources`, `tags` vào backend `BuiltinPrompt`.
- Cập nhật `BuiltinPrompt` TypeORM entity.
- Cập nhật JSON DAO.
- Cập nhật DB DAO mapping create/read/update.
- Cập nhật migration utility.
- Sửa controller create/update.
- Thêm validation:
  - `name` và `template` bắt buộc.
  - `type` chỉ nhận `skill | template`.
  - `resources` là mảng URI string.
  - `tags` là mảng string, trim và loại trùng.
  - Resource URI được tham chiếu phải tồn tại.
- Chỉ admin được create/update/delete.
- Viết tests cho JSON mode và DB mapping.

### Files chính

```text
src/types/index.ts
src/controllers/builtinPromptController.ts
src/dao/BuiltinPromptDao.ts
src/dao/BuiltinPromptDaoDbImpl.ts
src/db/entities/BuiltinPrompt.ts
src/db/repositories/BuiltinPromptRepository.ts
src/utils/migration.ts
```

### Tiêu chí hoàn thành

- CRUD Skill hoạt động ở hai storage modes.
- Reload không mất metadata.
- Update partial không xóa field không được gửi.
- Không có `group` trong Skill backend.

---

## Phase 2 - Frontend Skill Management

### Mục tiêu

Hoàn thiện trải nghiệm tạo/sửa Skill thân thiện và đúng contract.

### Thiếu sót cần xử lý

- Form hiện yêu cầu Group.
- Type frontend còn field cũ.
- Prompts và Skills dùng chung API nhưng chưa lọc rõ theo `type`.

### Công việc

- Bỏ Group khỏi Skill type và form.
- Form Skill gồm:
  - Title.
  - Technical name.
  - Description.
  - Instructions.
  - Input contract/arguments.
  - Resources.
  - Tags.
  - Enabled.
- Tự sinh `name` từ title, cho phép sửa trong Advanced.
- UI gọi `template` là `Instructions`.
- Hiển thị Resource bằng name/title, URI là thông tin phụ.
- SkillsPage chỉ hiển thị `type=skill`.
- PromptsPage chỉ hiển thị `type=template` hoặc legacy record chưa có type.
- Validate placeholder và arguments:
  - Placeholder chưa có argument.
  - Argument không được dùng trong instructions.
  - Argument trùng tên.
- Cập nhật i18n.

### Files chính

```text
frontend/src/types/index.ts
frontend/src/pages/SkillsPage.tsx
frontend/src/pages/PromptsPage.tsx
frontend/src/services/builtinPromptService.ts
frontend/src/hooks/useBuiltinPromptData.ts
locales/*.json
```

### Tiêu chí hoàn thành

- Admin tạo/sửa/xóa Skill từ UI.
- Không còn Group trong form.
- Skill metadata được giữ sau reload.
- Prompt thường và Skill không hiển thị lẫn nhau.

### Điểm dừng review

Sau Phase 2 nên dừng để review chức năng quản lý Skill trước khi mở rộng sang testing.

---

## Phase 3 - Sensitive Resource

### Mục tiêu

Cho phép Resource chứa test credentials mà không làm lộ qua API, log hoặc export.

### Thiếu sót cần xử lý

- Resource backend chưa có `type`, `sensitive`.
- Endpoint danh sách trả cả content.
- Chưa có redaction.

### Công việc

- Thêm `type`, `sensitive` vào backend/frontend Resource.
- Bỏ `scope`, `linkedSkills`.
- Cập nhật entity, DAO, controller và migration.
- Thiết kế response:

```text
GET /resources
  -> sensitive=true: chỉ trả metadata, content bị loại bỏ

GET /resources/:id
  -> admin mới được xem sensitive content

Internal Resource Service
  -> Agent Runner đọc content đầy đủ
```

- Tạo redaction utility nhận:
  - Known secrets từ resources.
  - Pattern phổ biến: password, token, API key, private key, connection URL.
- Áp dụng redaction cho Activity, Timeline, model logs, errors và export.
- UI cảnh báo khi tạo sensitive Resource.
- Viết tests bảo đảm secret không xuất hiện trong API list/log/export.

### Tiêu chí hoàn thành

- Lưu được password/key test.
- API danh sách không trả secret.
- User không có quyền không đọc được content.
- Log và export không chứa giá trị secret.

---

## Phase 4 - Agent Profile MVP

### Mục tiêu

Thay danh sách Agent hardcode bằng cấu hình backend.

### Công việc

- Tạo AgentProfile type/entity/DAO/repository/controller.
- CRUD Agent Profile dành cho admin.
- Field MVP:
  - name.
  - provider.
  - model.
  - group.
  - enabled.
- Validate group tồn tại.
- Provider API key đọc từ environment.
- TestingPage lấy danh sách Agent thật.

### Tiêu chí hoàn thành

- Có thể tạo Agent và gán group.
- TestingPage chọn Agent từ backend.
- Skill vẫn hoàn toàn độc lập với Agent/group.

---

## Phase 5 - TestSession Persistence

### Mục tiêu

Tạo nền tảng lưu phiên test trước khi chạy Agent thật.

### Công việc

- Tạo TestSession entity.
- Tạo agent snapshot và skill/resource snapshot.
- Tạo API:

```text
POST   /api/test-sessions
GET    /api/test-sessions
GET    /api/test-sessions/:id
PATCH  /api/test-sessions/:id
DELETE /api/test-sessions/:id
```

- POST nhận `agentId`, `skillId`, `notes`, optional overrides.
- Trạng thái ban đầu `queued`.
- Chưa enqueue Agent thật trong phase này.
- Tạo API history/filter cơ bản.

### Tiêu chí hoàn thành

- Tạo và đọc lại session.
- Session giữ nguyên snapshot khi sửa Skill/Agent/Resource.
- TestingPage có thể hiển thị session thật dù chưa chạy LLM.

---

## Phase 6 - Managed Agent Runner cơ bản

### Mục tiêu

Chạy được một Agent trong background và nhận final response, chưa có tool loop.

### Công việc

- Tạo `ExecutionDriver`.
- Tạo `ManagedAgentDriver`.
- Tạo in-memory queue.
- Controller trả `202 Accepted`.
- Chọn một LLM provider để triển khai trước.
- Load Agent Profile.
- Load Skill và Resource content.
- Gửi context cho model.
- Lưu model/final/error events.
- Chuyển status:

```text
queued -> running -> completed | failed | timed_out
```

- Reconcile session `queued/running` khi process restart.

### Đề xuất

- Chưa làm streaming.
- Chưa làm approval.
- Chưa làm nhiều provider cùng lúc.
- Chưa triển khai LXD/Incus.

### Tiêu chí hoàn thành

- Run Test tạo background job.
- Agent đọc được Skill và Resources.
- Session nhận final result hoặc structured error.

---

## Phase 7 - MCP Tool Loop và SSH Execution

### Mục tiêu

Cho Agent thực thi Skill thật bằng tools trong group.

### Công việc

- Nạp tool catalog từ group của Agent.
- Gửi tool schema cho model.
- Parse model tool calls.
- Tạo `ToolExecutor`.
- Mỗi tool call phải kiểm tra:
  - Tool thuộc group của Agent.
  - Server/tool đang enabled.
  - Session chưa cancel/timeout.
  - Input/output không vượt giới hạn.
- Agent gọi SSH qua MCP tool.
- Ghi structured errors:
  - `INSUFFICIENT_CAPABILITY`.
  - `MISSING_EXECUTION_CONTEXT`.
  - `TOOL_EXECUTION_FAILED`.
- Gửi tool result trở lại model cho đến khi có final response.

### Tiêu chí hoàn thành

- Agent chạy được một Skill thực tế trên test server.
- Tool ngoài group bị từ chối.
- SSH command đi qua MCPHub.
- Secret được redact khỏi logs.

---

## Phase 8 - Observability và Testing UI

### Mục tiêu

Thay mock data bằng dữ liệu thực và hiển thị tiến trình chạy.

### Quyết định dữ liệu

`Activity` là global audit log. `TimelineEvent` là event riêng của TestSession.

Đề xuất:

- Thêm `testSessionId` vào Activity.
- Tool calls tiếp tục lưu tại Activity.
- TimelineEvent lưu session/model/resource/error/sandbox events.
- Timeline API merge hai nguồn theo timestamp.

Điều này tránh lưu cùng một tool call vào hai bảng.

### Công việc

- Thêm `testSessionId` vào Activity.
- Truyền execution context qua request/tool call.
- Tạo TimelineEvent cho non-tool events.
- Tạo SSE stream hoặc polling trước, SSE sau.
- TestingPage:
  - Chọn Agent.
  - Chọn Skill.
  - Không hiển thị arguments mặc định.
  - Hiển thị resources sẽ được dùng nhưng che sensitive content.
  - Run/cancel.
  - Timeline.
  - Final result.
  - History.

### Tiêu chí hoàn thành

- TestingPage không còn mock.
- Admin theo dõi được trạng thái và tool calls.
- Timeline không làm lộ credentials.

---

## Phase 9 - Sandbox Lifecycle

### Mục tiêu

Thay test server tĩnh bằng môi trường được cấp phát và reset tự động.

### Công việc

- Tạo `SandboxProvider`.
- Implementation LXD/Incus container pool.
- Acquire `SandboxLease`.
- Gắn lease với TestSession.
- ToolExecutor chỉ thao tác trên lease của session.
- Release và hard reset trong `finally`.
- Health check, timeout và pool recovery.

### Tiêu chí hoàn thành

- Mỗi test dùng môi trường sạch.
- Kết thúc/cancel/fail đều reset sandbox.
- Không cần đổi endpoint SSH giữa các phiên.

---

## Phase 10 - Review, Comparison và External Agent

### Mục tiêu

Hoàn thiện đánh giá và mở đường cho Agent bên ngoài.

### Công việc

- Rating, verdict, review notes.
- Comparison theo Skill/Agent.
- Export JSON/CSV đã redact.
- Approval workflow nếu cần.
- Thêm provider thứ hai.
- `ExternalAgentDriver`.

### Tiêu chí hoàn thành

- Có thể so sánh nhiều Agent trên cùng Skill.
- External Agent dùng lại TestSession, Timeline và UI hiện có.

---

## 6. Thứ tự triển khai đề xuất

```text
Mốc A - Skill Management
  Phase 0: Contract
  Phase 1: Backend Skill CRUD
  Phase 2: Frontend Skill Management
  -> Dừng review

Mốc B - Resource và Agent Configuration
  Phase 3: Sensitive Resource
  Phase 4: Agent Profile

Mốc C - Testing Foundation
  Phase 5: TestSession Persistence
  Phase 6: Managed Agent Runner cơ bản

Mốc D - Execution
  Phase 7: MCP Tool Loop + SSH
  Phase 8: Observability + Testing UI

Mốc E - Hardening
  Phase 9: Sandbox Lifecycle
  Phase 10: Review + Comparison + External Agent
```

Không bắt đầu Phase 5 trở đi trước khi Phase 0-3 ổn định, vì TestSession phải snapshot đúng contract Skill/Resource và sensitive data phải được bảo vệ trước khi Agent Runner đọc credentials.

---

## 7. Phase nên bắt đầu ngay

Phase 0 đã hoàn thành ở mức contract. Phạm vi coding tiếp theo:

```text
Phase 1 -> Phase 2
```

Kết quả cần đạt:

- Skill CRUD hoàn chỉnh.
- Không có group trong Skill.
- Skill liên kết Resources một chiều.
- Arguments chỉ là input contract.
- Form tạo Skill đơn giản, dễ hiểu.
- JSON mode và PostgreSQL hoạt động nhất quán.

Sau mốc này mới review và quyết định bắt đầu Sensitive Resource hoặc điều chỉnh thêm contract Skill.
