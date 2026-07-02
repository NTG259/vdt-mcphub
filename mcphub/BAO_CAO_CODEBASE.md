# Báo cáo codebase MCPHub

Tài liệu này được viết như một bản handoff kỹ thuật cho một AI hoặc kỹ sư khác đọc vào để hiểu nhanh toàn bộ dự án: MCPHub làm gì, dùng công nghệ nào, các module chính nằm ở đâu, dữ liệu đi qua hệ thống như thế nào, và khi sửa code cần chú ý những điểm nào.

## 1. Tóm tắt dự án

MCPHub là một hub trung gian cho Model Context Protocol (MCP). Thay vì để mỗi AI client kết nối trực tiếp tới nhiều MCP server riêng lẻ, MCPHub gom các server đó lại, quản lý chúng tập trung, rồi expose ra các endpoint thống nhất như:

- `/mcp`: endpoint MCP dạng Streamable HTTP.
- `/mcp/:group`: endpoint MCP theo group hoặc server.
- `/sse/:group`: endpoint SSE tương thích client cũ hơn.
- `/:user/mcp/:group` và `/:user/sse/:group`: endpoint có ngữ cảnh user.
- `/api/...`: REST API cho dashboard, CLI và tích hợp ngoài.

Vai trò chính của MCPHub:

- Quản lý nhiều MCP server upstream.
- Gom server thành group để giới hạn tool/prompt/resource mà agent nhìn thấy.
- Xác thực client bằng JWT hoặc bearer key.
- Cung cấp dashboard web để vận hành.
- Cung cấp CLI `mcphub` để thao tác từ terminal.
- Chuyển OpenAPI/REST API thành tool tương thích MCP.
- Theo dõi activity, log, context cost và test session.
- Hỗ trợ built-in prompt/resource/skill do chính hub quản lý.

Về bản chất, MCPHub không thay thế MCP server upstream và không tự triển khai nghiệp vụ của từng tool. Nó là lớp điều phối, proxy, quản trị, phân quyền, quan sát và kiểm thử ở giữa AI client và nhiều nguồn tool khác nhau.

## 2. Công nghệ áp dụng

### 2.1. Ngôn ngữ và runtime

- TypeScript là ngôn ngữ chính cho cả backend và frontend.
- Node.js chạy backend, yêu cầu `^18.0.0 || >=20.0.0`.
- Project dùng ESM (`"type": "module"` trong `package.json`).
- `tsx` dùng cho dev server backend.
- `tsc` dùng build backend ra `dist/`.

### 2.2. Backend

- Express 4 làm HTTP server chính.
- `@modelcontextprotocol/sdk` dùng để kết nối và expose MCP.
- `cors` bật CORS với credential cho dashboard/API.
- `express-rate-limit` dùng rate limit cho route xác thực, MCP connection, template và hosted event.
- `express-validator` dùng validate một số request auth.
- `jsonwebtoken` dùng JWT dashboard.
- `bcrypt`/`bcryptjs` dùng hash và verify mật khẩu.
- `@node-oauth/oauth2-server`, `openid-client`, `better-auth` liên quan OAuth/server auth/social login.
- `axios`, `undici` dùng gọi HTTP upstream/OpenAPI/proxy.
- `tree-kill` dùng dọn tiến trình con của server dạng `stdio`.
- `dotenv` và `dotenv-expand` dùng nạp biến môi trường.

### 2.3. Frontend

- React 19.
- Vite 6.
- React Router 7.
- Tailwind CSS 4.
- `react-i18next` và `i18next-browser-languagedetector` cho đa ngôn ngữ.
- `lucide-react` cho icon.
- Radix Slot/Accordion và một số component UI tự xây.
- Context API quản lý auth, server, settings, toast và theme.

### 2.4. Lưu trữ dữ liệu

Hệ thống có hai chế độ lưu trữ:

- File mode mặc định: dữ liệu nằm trong `mcp_settings.json` và các DAO file-based.
- Database mode: PostgreSQL qua TypeORM, bật bằng `USE_DB=true` hoặc `DB_URL`.

Công nghệ dữ liệu:

- TypeORM 0.3 cho entity/repository.
- PostgreSQL là database production chính.
- `pgvector` và custom vector type dùng cho smart routing/vector search.
- `uuid-ossp` extension được tạo nếu dùng PostgreSQL.
- `better-sqlite3`, `kysely`, `postgres`, `redis` có trong dependency để phục vụ một số tích hợp/hosted/auth liên quan, nhưng dòng chính của app hiện là file mode hoặc PostgreSQL/TypeORM.

Lưu ý quan trọng: database connection đang bật `synchronize: true`, phù hợp dev hoặc môi trường kiểm soát tốt, nhưng production cần backup và quy trình migration riêng.

### 2.5. OpenAPI và tích hợp ngoài

- `@apidevtools/swagger-parser` parse/validate OpenAPI.
- `openapi-types` cung cấp type.
- OpenAPI schema có thể được biến thành tool MCP.
- Hệ thống cũng sinh OpenAPI spec của chính MCPHub để client không nói MCP vẫn có thể gọi tool qua HTTP.

### 2.6. AI, agent và testing

- Model catalog hiện có Goose Agent và một số model Ollama.
- `openai`, `@google/genai`, `gpt-tokenizer`, `@huggingface/tokenizers` phục vụ phần LLM/token/embedding/tính context.
- Goose path chạy tiến trình `goose.exe` hoặc binary cấu hình qua `GOOSE_BIN`.
- Ollama/model path chạy qua `ModelCaller`.
- Sandbox testing dùng LXD provider khi `SANDBOX_ENABLED=true`.

### 2.7. Tooling

- pnpm 10 là package manager.
- Jest 30 dùng test.
- SWC/Jest, ts-jest hỗ trợ TypeScript test.
- ESLint 9 và Prettier.
- Dockerfile và `docker-compose.db.yml` phục vụ triển khai container/database.

## 3. Cấu trúc thư mục quan trọng

```text
.
├─ src/
│  ├─ clients/              # OpenAPI client và test liên quan
│  ├─ config/               # Cấu hình app, JWT, model catalog
│  ├─ controllers/          # REST controller cho dashboard/API
│  ├─ dao/                  # DAO file-based và DB-backed abstraction
│  ├─ db/                   # TypeORM connection, entities, repositories
│  ├─ middlewares/          # Auth, i18n, user context
│  ├─ models/               # Model tiện ích, default user
│  ├─ routes/               # Khai báo REST API
│  ├─ services/             # Logic nghiệp vụ chính
│  ├─ types/                # Type chung của server/group/tool/prompt/resource
│  └─ utils/                # Helper: auth, token cost, path, serialization...
├─ frontend/
│  ├─ src/
│  │  ├─ components/        # UI component
│  │  ├─ contexts/          # React context
│  │  ├─ hooks/             # Hook nạp dữ liệu
│  │  ├─ layouts/           # Layout dashboard
│  │  ├─ pages/             # Trang chính
│  │  ├─ services/          # API client frontend
│  │  ├─ types/             # Type frontend
│  │  └─ utils/             # Helper frontend
├─ tests/                   # Unit/integration/frontend utility tests
├─ docs/module/             # Tài liệu nghiệp vụ từng module
├─ docs/db/                 # Thiết kế và dữ liệu DB
├─ bin/cli.js               # Binary CLI mcphub
├─ mcp_settings.json        # Cấu hình file mode mặc định
└─ package.json             # Scripts, dependencies, bin, engines
```

## 4. Entry point và luồng khởi động

### 4.1. Backend

Entry point production là `dist/index.js`, build từ `src/index.ts`. Server chính nằm ở `src/server.ts`, class `AppServer`.

Luồng khởi động chính:

1. Tạo Express app.
2. Set `trust proxy` theo cấu hình.
3. Bật CORS.
4. Khởi tạo i18n.
5. Khởi tạo default admin user nếu chưa có user.
6. Gắn middleware chung.
7. Gắn REST routes qua `initRoutes`.
8. Nếu bật sandbox, start cleanup job của `SandboxLeasePool`.
9. Khởi tạo upstream MCP servers qua `initUpstreamServers`.
10. Sau khi MCP servers sẵn sàng, mount route `/sse`, `/messages`, `/mcp` và route theo user.
11. Serve frontend `frontend/dist` nếu không bật `DISABLE_WEB=true`.
12. Khi shutdown, đóng HTTP server, dọn sandbox job, cleanup MCP clients và đóng database nếu có.

### 4.2. REST API

Route REST tập trung trong `src/routes/index.ts`. Các route chính:

- `/api/servers`: quản lý MCP server.
- `/api/groups`: quản lý group.
- `/api/users`: quản lý user.
- `/api/auth/...`: login, register, current user, đổi mật khẩu, bearer key.
- `/api/prompts`: built-in prompt/skill.
- `/api/resources`: built-in resource.
- `/api/testing/...`: model test, test session, sandbox lease/pool.
- `/api/activities`: activity log, chỉ có ý nghĩa đầy đủ ở database mode.
- `/api/logs`: backend log, admin only.
- `/api/templates/...`: export/import template cấu hình.
- `/api/openapi.json`, `/api/:name/openapi.json`: sinh OpenAPI spec.
- `/api/tools/...`: gọi tool qua endpoint HTTP/OpenAPI-compatible.

### 4.3. MCP API

MCP route không nằm trong `routes/index.ts` mà được mount sau khi upstream server khởi tạo trong `src/server.ts`.

Các handler chính nằm trong `src/services/sseService.ts`:

- `handleSseConnection`
- `handleSseMessage`
- `handleMcpPostRequest`
- `handleMcpOtherRequest`

Các handler này đọc group/user context, xác thực bearer/JWT khi cần, lấy capability được phép, rồi chuyển lời gọi tới service MCP.

## 5. Kiến trúc backend

Backend theo mô hình phân lớp:

```text
HTTP request
  -> middleware
  -> route
  -> controller
  -> service
  -> DAO/repository
  -> file JSON hoặc PostgreSQL
```

### 5.1. Controller

Controller nằm trong `src/controllers/`. Vai trò:

- Nhận request từ Express.
- Validate dữ liệu ở mức HTTP.
- Gọi service/DAO phù hợp.
- Trả response chuẩn `{ success, message, data }` khi áp dụng.

Controller tiêu biểu:

- `serverController.ts`: CRUD server, toggle, reload, reinstall, tool/prompt/resource config.
- `groupController.ts`: CRUD group, cấu hình server trong group.
- `authController.ts`: login/register/current user/change password.
- `bearerKeyController.ts`: quản lý bearer key.
- `builtinPromptController.ts`: quản lý prompt/skill nội bộ.
- `builtinResourceController.ts`: quản lý resource nội bộ.
- `testingController.ts`: model catalog, test session, sandbox infra.
- `openApiController.ts`: sinh spec và execute tool qua HTTP.
- `activityController.ts`: truy vấn activity.
- `templateController.ts`: import/export cấu hình.

### 5.2. Service

Service nằm trong `src/services/`. Đây là lớp quan trọng nhất về nghiệp vụ.

Service tiêu biểu:

- `mcpService.ts`: lõi quản lý upstream MCP server, capability, tool call, group filtering.
- `sseService.ts`: xử lý MCP/SSE transport phía client.
- `groupService.ts`: nghiệp vụ group và quyền group.
- `dataService.ts`: đọc/ghi cấu hình chung.
- `userService.ts`: logic user.
- `activityLoggingService.ts`: ghi nhận tool call.
- `openApiGeneratorService.ts`: sinh OpenAPI spec từ tool/capability.
- `contextCostService.ts`: tính context footprint.
- `toolResultCompressionService.ts`: nén/giảm output tool lớn.
- `templateService.ts`: export/import cấu hình team.
- `testing/TestSessionService.ts`: chạy test session bằng agent/model.
- `testing/ToolRunner.ts`: gọi tool MCP hoặc tool sandbox trong phiên test.
- `testing/GooseCaller.ts`: chạy Goose CLI và parse stream-json.
- `sandbox/SandboxLeasePool.ts`: quản lý vòng đời lease sandbox.
- `sandbox/LxdSandboxProvider.ts`: thao tác LXD container.
- `hosted*`: các tích hợp hosted/runtime/control-plane.

### 5.3. DAO và repository

DAO nằm trong `src/dao/`. Mục tiêu là che giấu việc dữ liệu nằm trong file hay DB.

`DaoFactory.ts` quyết định implementation:

- Nếu `USE_DB=true` hoặc có `DB_URL`: dùng `DatabaseDaoFactory`.
- Ngược lại: dùng `JsonFileDaoFactory`.

File mode dùng các DAO như:

- `UserDao.ts`
- `ServerDao.ts`
- `GroupDao.ts`
- `BearerKeyDao.ts`
- `BuiltinPromptDao.ts`
- `BuiltinResourceDao.ts`

Database mode dùng các implementation `*DbImpl.ts` và repository trong `src/db/repositories/`.

Điểm cần nhớ:

- Một số DAO như `TestSessionDaoMemImpl` và `SandboxLeaseDaoMemImpl` có memory implementation trong file mode.
- Activity logging chỉ available đầy đủ khi DAO factory có `getActivityDao`.
- Khi sửa nghiệp vụ, ưu tiên gọi DAO abstraction thay vì truy cập trực tiếp entity.

## 6. Module chính

### 6.1. Module MCP Server

Mục tiêu: quản lý các MCP server upstream.

Khái niệm chính:

- `ServerConfig`: cấu hình khai báo server.
- `ServerInfo`: trạng thái runtime của server, gồm client, transport, tools, prompts, resources, status.
- `Tool`, `Prompt`, `Resource`: capability mà agent có thể thấy/call/read.

Loại server hỗ trợ:

- `stdio`: MCP server chạy như tiến trình con local, dùng command/args/env.
- `sse`: MCP server remote qua SSE.
- `streamable-http`: MCP server remote qua Streamable HTTP.
- `openapi`: REST/OpenAPI được wrap thành tool MCP.

Tính năng chính:

- Tạo/sửa/xóa server.
- Bật/tắt server.
- Reload server.
- Reinstall server có runner cache nếu phù hợp.
- Ghi đè mô tả tool/prompt/resource.
- Bật/tắt riêng từng tool/prompt/resource.
- OAuth/passthrough headers/keep-alive/request timeout/proxy.
- Theo dõi trạng thái `connecting`, `connected`, `disconnected`, `oauth_required`.

File liên quan:

- `src/services/mcpService.ts`
- `src/controllers/serverController.ts`
- `src/types/index.ts`
- `src/utils/serverConfigPersistence.ts`
- `frontend/src/pages/ServersPage.tsx`
- `frontend/src/components/ServerForm.tsx`
- `docs/module/mcp-server/mcp-server.md`

### 6.2. Module MCP Routing và transport

Mục tiêu: expose MCPHub như một MCP server/hub cho AI client.

Luồng cơ bản:

1. Client kết nối `/mcp/:group` hoặc `/sse/:group`.
2. Middleware xác định user context và bearer key/JWT.
3. Hệ thống resolve `:group` thành group thật, server thật, smart route hoặc global route.
4. Lọc server/capability theo group, visibility, enabled flag và quyền bearer key.
5. Khi client gọi tool, hub tìm đúng upstream server và forward request.
6. Kết quả trả về client, đồng thời activity có thể được ghi lại.

Điểm quan trọng:

- Group là cơ chế giới hạn capability chính.
- Nếu tool/prompt/resource bị disable ở server config thì không expose.
- Nếu group chỉ allow một subset capability thì phần còn lại không xuất hiện với agent.
- MCP endpoint có rate limit riêng.
- Bearer key scoped theo group được enforce ở MCP layer, không cho bypass dashboard API.

File liên quan:

- `src/server.ts`
- `src/services/sseService.ts`
- `src/services/mcpService.ts`
- `src/middlewares/userContext.ts`
- `src/utils/rateLimit.ts`

### 6.3. Module Group

Mục tiêu: gom nhiều server thành một endpoint logic và kiểm soát bề mặt capability.

Kiểu dữ liệu chính:

- `IGroup`: group có id, name, description, servers, owner.
- `IGroupServerConfig`: một server trong group, có `tools`, `prompts`, `resources`.

Quy tắc:

- Group name là duy nhất.
- Một group có thể chứa nhiều server.
- Mỗi server trong group có thể expose `all`, một danh sách cụ thể, hoặc danh sách rỗng.
- User thường chỉ sửa group của mình; admin sửa được tất cả.
- Bearer key có thể giới hạn chỉ được gọi một số group.

File liên quan:

- `src/controllers/groupController.ts`
- `src/services/groupService.ts`
- `src/dao/GroupDao.ts`
- `src/dao/GroupDaoDbImpl.ts`
- `frontend/src/pages/GroupsPage.tsx`
- `frontend/src/components/GroupCard.tsx`
- `docs/module/group/group.md`

### 6.4. Module Auth, User và Bearer Key

Mục tiêu: bảo vệ dashboard/API/MCP endpoint và phân quyền user/admin.

Các lớp xác thực:

- JWT dashboard: login bằng username/password.
- Bearer key: token tĩnh cho agent/script/CLI/service ngoài.
- Optional skip auth: dùng cho môi trường tin cậy.
- OAuth server/client support: phục vụ các luồng MCP/OAuth nâng cao.

User:

- Có username, password hash, `isAdmin`.
- Có thể sở hữu server và group.
- Admin có quyền rộng hơn trên user/server/group/log/sandbox.

Bearer key:

- `kind = system` hoặc `user`.
- `accessType = all` hoặc `groups`.
- Token chỉ hiển thị đầy đủ một lần khi tạo.
- Key system + all mới được dùng để auth dashboard API bằng bearer.
- Key scoped theo group chỉ có giá trị ở MCP endpoint tương ứng.
- Key user-level chỉ đại diện cho user owner.

File liên quan:

- `src/middlewares/auth.ts`
- `src/controllers/authController.ts`
- `src/controllers/userController.ts`
- `src/controllers/bearerKeyController.ts`
- `src/dao/UserDao.ts`
- `src/dao/BearerKeyDao.ts`
- `src/utils/bearerAuth.ts`
- `src/utils/safeCompare.ts`
- `docs/module/auth/auth.md`
- `docs/module/bearer-key/bearer-key.md`

### 6.5. Module Builtin Prompt và Skill

Mục tiêu: cho phép MCPHub tự sở hữu prompt/skill, không phụ thuộc upstream server.

Kiểu chính:

- `BuiltinPrompt`
- `PromptArgument`

Prompt có hai loại:

- `template`: prompt mẫu, thường bật mặc định.
- `skill`: kịch bản/hướng dẫn cho agent, dùng được trong Test Session.

Tính năng:

- Tạo/sửa/xóa prompt.
- Bật/tắt prompt.
- Template variable dạng `{{name}}`.
- Arguments mô tả tham số.
- Tags để phân loại.
- Gắn nhiều built-in resource.
- Skill đang bật mới dùng được để chạy test.
- Không bật skill nếu resource đính kèm đang tắt.

File liên quan:

- `src/controllers/builtinPromptController.ts`
- `src/dao/BuiltinPromptDao.ts`
- `src/dao/BuiltinPromptDaoDbImpl.ts`
- `frontend/src/pages/PromptsPage.tsx`
- `frontend/src/pages/SkillsPage.tsx`
- `docs/module/builtin-prompt/builtin-prompt.md`

### 6.6. Module Builtin Resource

Mục tiêu: quản lý tài liệu tĩnh, policy, dữ liệu tham khảo để agent đọc qua MCP hoặc dùng trong skill test.

Kiểu chính:

- `BuiltinResource`

Thuộc tính quan trọng:

- `uri`: định danh dạng `resource://...`, bất biến sau khi tạo.
- `content`: nội dung text.
- `mimeType`: mặc định text/plain.
- `type`: `static` hoặc `safety`.
- `enabled`: bật/tắt expose qua MCP.
- `sensitive`: chỉ che nội dung trên dashboard cho user thường, không phải mã hóa.

Điểm bảo mật rất quan trọng:

- `sensitive` không chặn agent đọc resource qua MCP nếu resource đang bật.
- Khi skill test nạp resource, nội dung đầy đủ được đưa vào context.
- Vì vậy không dùng built-in resource như secret vault.

File liên quan:

- `src/controllers/builtinResourceController.ts`
- `src/dao/BuiltinResourceDao.ts`
- `src/dao/BuiltinResourceDaoDbImpl.ts`
- `frontend/src/pages/ResourcesPage.tsx`
- `docs/module/builtin-resource/builtin-resource.md`

### 6.7. Module OpenAPI Integration

Mục tiêu: bridge REST/OpenAPI vào MCP.

Cách hoạt động:

1. Server config có `type: openapi`.
2. Config chứa `openapi.url` hoặc `openapi.schema`.
3. `OpenAPIClient` parse spec, map operation thành tool.
4. Tool có input schema sinh từ parameters/request body.
5. Khi tool được gọi, `OpenAPIClient` build HTTP request tương ứng.
6. Security scheme được áp dụng nếu có.

Security hỗ trợ:

- `none`
- `apiKey`
- `http`
- `oauth2`
- `openIdConnect`

Các endpoint phụ:

- `/api/openapi.json`
- `/api/:name/openapi.json`
- `/api/tools/:serverName/:toolName`
- `/api/:name/tools/:serverName/:toolName`

File liên quan:

- `src/clients/openapi.ts`
- `src/controllers/openApiController.ts`
- `src/services/openApiGeneratorService.ts`
- `src/controllers/serverController.ts`
- `frontend/src/components/ServerForm.tsx`
- `tests/clients/__tests__/openapi-*.test.ts`

### 6.8. Module Activity và Logs

Mục tiêu: giúp admin quan sát tool call và backend log.

Activity ghi:

- Server.
- Tool.
- Duration.
- Status success/error.
- Input/output JSON string.
- Group.
- Username.
- Bearer key id/name.
- Source IP.
- Error message.

Activity chủ yếu hữu ích ở database mode vì có repository/entity riêng.

Logs:

- `logService` gom log backend.
- Dashboard có trang Logs.
- Route logs yêu cầu admin.
- Có stream logs cho quan sát gần realtime.

File liên quan:

- `src/services/activityLoggingService.ts`
- `src/controllers/activityController.ts`
- `src/dao/ActivityDao.ts`
- `src/db/entities/Activity.ts`
- `src/services/logService.ts`
- `src/controllers/logController.ts`
- `frontend/src/pages/ActivityPage.tsx`
- `frontend/src/pages/LogsPage.tsx`

### 6.9. Module Context Cost, Smart Routing và Compression

Mục tiêu: giảm chi phí context và giúp agent chọn tool tốt hơn khi hệ thống có nhiều capability.

Context cost:

- Tính chi phí token ước lượng của tool/prompt/resource.
- Tổng hợp theo server và group.
- Giúp admin biết endpoint nào “nặng” context.

Smart routing:

- Hướng tới semantic search/vector search để tìm tool phù hợp thay vì expose mọi tool.
- Có test `smartRouting` và service liên quan.
- Phụ thuộc embedding/vector database khi cấu hình đầy đủ.

Tool result compression:

- Nén hoặc cắt giảm output tool lớn trước khi đưa về model/client.
- Có chiến lược auto/json/log/search/diff/text.

File liên quan:

- `src/services/contextCostService.ts`
- `src/utils/tokenCost.ts`
- `src/services/toolResultCompressionService.ts`
- `tests/utils/smartRouting.test.ts`
- `tests/services/toolResultCompressionService.test.ts`
- `docs/module/context-cost/context-cost.md`

### 6.10. Module Testing, Agent và Sandbox

Mục tiêu: cho admin/user được phép chạy thử skill với group cụ thể, dùng agent/model gọi tool thật và ghi lại kết quả.

Thực thể chính:

- `ITestSession`
- `ToolCallRecord`
- `TestModelOption`
- `ISandboxLease`

Luồng test session:

1. User chọn model, group, skill, arguments.
2. Backend kiểm tra model enabled, skill tồn tại/đang bật/đúng type, group tồn tại.
3. Tạo session trạng thái `queued`.
4. Khi chạy, render skill template với arguments.
5. Nạp resource đính kèm đang bật.
6. Thêm guardrail chống bịa dữ liệu.
7. Nếu model là `goose`, chạy Goose CLI với MCP extension trỏ vào `/mcp/:group?token=...`.
8. Nếu model khác, gọi `ModelCaller` và vòng lặp tool call tối đa `MAX_TOOL_ROUNDS`.
9. Tool call được thực thi qua `ToolRunner`.
10. Nếu sandbox enabled, thêm built-in tool `bash`, `write_file`, `read_file` trong container.
11. Session kết thúc `passed`, `failed`, `error` hoặc `cancelled`.

Guardrail hiện tại yêu cầu agent:

- Làm đúng skill instruction.
- Chỉ dùng dữ liệu từ tool call thành công, resource và argument.
- Không bịa command output, metric, trạng thái server, credential.
- Nếu tool bắt buộc lỗi hoặc thiếu bằng chứng, phải báo không thể hoàn thành.

Pass/fail:

- `passed`: có final answer và không có tool call lỗi.
- `failed`: thiếu final answer hoặc có tool call lỗi.
- `error`: lỗi hệ thống/model/sandbox ngoài dự kiến.
- `cancelled`: user hủy.

File liên quan:

- `src/services/testing/TestSessionService.ts`
- `src/services/testing/GooseCaller.ts`
- `src/services/testing/ModelCaller.ts`
- `src/services/testing/ToolRunner.ts`
- `src/config/modelCatalog.ts`
- `src/services/sandbox/SandboxLeasePool.ts`
- `src/services/sandbox/LxdSandboxProvider.ts`
- `docs/module/test-session/test-session.md`
- `docs/module/sandbox-lease/sandbox-lease.md`

### 6.11. Module Template Import/Export

Mục tiêu: chia sẻ cấu hình server/group giữa môi trường hoặc team.

Tính năng:

- Export toàn bộ hoặc một phần cấu hình thành template.
- Export một group thành template.
- Import template.
- Strip/placeholder secret hoặc env var cần người dùng điền.
- Rate limit route template.

File liên quan:

- `src/services/templateService.ts`
- `src/controllers/templateController.ts`
- `frontend/src/components/TemplateExportForm.tsx`
- `frontend/src/components/TemplateImportForm.tsx`
- `frontend/src/components/GroupImportForm.tsx`

### 6.12. Module MCPB/DXT Upload

Mục tiêu: upload package/plugin/server bundle dạng file để thêm server hoặc app capability.

File liên quan:

- `src/controllers/mcpbController.ts`
- `frontend/src/components/McpbUploadForm.tsx`
- `frontend/src/components/DxtUploadForm.tsx`
- `tests/controllers/mcpbController.test.ts`

### 6.13. Module Hosted/Internal

Mục tiêu: phục vụ chế độ hosted hoặc control-plane/data-plane nội bộ.

Thành phần:

- Hosted auth service.
- Hosted event subscriber.
- Hosted control plane client.
- Hosted runtime catalog.
- Internal event endpoint `/internal/v1/events`.

File liên quan:

- `src/controllers/hostedInternalController.ts`
- `src/services/hostedAuthService.ts`
- `src/services/hostedControlPlaneClient.ts`
- `src/services/hostedEventSubscriber.ts`
- `src/services/hostedRuntimeCatalogService.ts`
- `src/services/hostedMode.ts`

## 7. Frontend dashboard

Frontend là SPA React trong `frontend/src`.

### 7.1. Entry point

- `frontend/src/main.tsx`: mount React app.
- `frontend/src/App.tsx`: khai báo router, provider và lazy page.
- `frontend/src/layouts/MainLayout.tsx`: layout dashboard.

### 7.2. Provider chính

- `AuthProvider`: login state, token, current user.
- `ServerProvider`: server/group/capability state.
- `SettingsProvider`: system/runtime settings.
- `ToastProvider`: notification.
- `ThemeProvider`: dark/light theme.

### 7.3. Trang chính

- `Dashboard.tsx`: tổng quan.
- `ServersPage.tsx`: quản lý server.
- `GroupsPage.tsx`: quản lý group.
- `PromptsPage.tsx`: built-in prompt template.
- `SkillsPage.tsx`: skill cho agent/test.
- `ResourcesPage.tsx`: built-in resource.
- `TestingPage.tsx`: test session.
- `UsersPage.tsx`: user.
- `LogsPage.tsx`: log backend.
- `ActivityPage.tsx`: activity.
- `SettingsPage.tsx`: cấu hình hệ thống.

### 7.4. Utility và service frontend

- `frontend/src/services/*`: gọi REST API.
- `frontend/src/utils/setupInterceptors.ts`: cấu hình interceptor.
- `frontend/src/utils/serverFormPayload.ts`: chuyển form server thành payload backend.
- `frontend/src/utils/serverPermissions.ts`: quyền hiển thị/thao tác server.
- `frontend/src/utils/navigationPermissions.ts`: quyền menu.
- `frontend/src/utils/contextCost.ts`: format/tính cost hiển thị.
- `frontend/src/utils/runtime.ts`: base path/runtime config.

Khi sửa frontend, cần chú ý i18n key trong `locales/en.json` và các test frontend utility trong `tests/frontend/`.

## 8. Thiết kế dữ liệu

### 8.1. File mode

File mode dùng `mcp_settings.json` làm nguồn dữ liệu chính. Cấu trúc có:

- `users`
- `mcpServers`
- `groups`
- `systemConfig`
- `bearerKeys`
- `prompts`
- `resources`

Ưu điểm:

- Dễ chạy local.
- Không cần DB.
- Phù hợp dev/demo/single instance.

Hạn chế:

- Không tối ưu cho concurrency cao.
- Activity/test/sandbox history có giới hạn tùy implementation.
- Không phù hợp production nhiều instance nếu không có cơ chế đồng bộ file.

### 8.2. Database mode

Database mode dùng PostgreSQL/TypeORM. Entity chính nằm trong `src/db/entities/`.

Các bảng/thực thể chính:

- `User`: user dashboard.
- `Server`: cấu hình MCP server.
- `Group`: group logic.
- `GroupServer`: liên kết group-server và allowlist capability.
- `SystemConfig`: cấu hình runtime.
- `BearerKey`: token auth.
- `BearerKeyGroup`: liên kết bearer key với group.
- `Activity`: lịch sử gọi tool.
- `BuiltinPrompt`: prompt/skill nội bộ.
- `BuiltinResource`: resource nội bộ.
- `BuiltinPromptResource`: liên kết prompt-resource.
- `TestSession`: phiên kiểm thử.
- `SandboxLease`: lease sandbox.

Nhiều field cấu hình linh hoạt được lưu JSON/text:

- env
- headers
- oauth
- openapi
- proxy
- tools/prompts/resources config
- arguments
- tool calls

### 8.3. Migration và compatibility

`src/utils/migration.ts` hỗ trợ chuyển/cập nhật dữ liệu cấu hình. Khi thêm field mới vào type hoặc entity, nên kiểm tra cả:

- File DAO.
- DB DAO.
- Entity.
- Repository.
- Frontend form payload.
- Tests.
- Template import/export nếu field thuộc server/group config.

## 9. Bảo mật và phân quyền

### 9.1. Dashboard/API

- API dashboard dùng middleware `auth`.
- JWT lấy từ `x-auth-token` hoặc query `token`.
- Nếu `skipAuth` bật cho dashboard API, hệ thống tạo user `guest` admin-like.
- Readonly mode chặn method không phải GET, trừ allow path.
- Admin-only route dùng `requireAdmin`.

### 9.2. Bearer key

Bearer key là secret tương đương mật khẩu.

Quy tắc quan trọng:

- Token đầy đủ chỉ trả về một lần khi tạo.
- Token bị disable/xóa thì không còn auth được.
- System all-access key có thể auth dashboard API.
- Scoped key không được dùng để gọi dashboard API.
- MCP endpoint enforce scope theo group/user.
- Không có rotate token; cần tạo key mới rồi tắt/xóa key cũ.

### 9.3. Server visibility và ownership

- Server có `owner`.
- Server có `visibility`: `private` hoặc `public`.
- User thường chỉ thấy server của mình và server public.
- Admin thấy/sửa được tất cả.
- Group thuộc owner; user thường chỉ quản lý group của mình.

### 9.4. Secret và sensitive data

Dữ liệu nhạy cảm có thể xuất hiện trong:

- env của server `stdio`.
- HTTP headers.
- OAuth client secret/token.
- OpenAPI security config.
- Bearer key token.
- Built-in resource content.
- Tool input/output/activity log.
- Test session logs/tool calls.

Lưu ý:

- `sensitive` của built-in resource chỉ là redaction trên dashboard, không mã hóa.
- File mode có thể lưu secret trực tiếp trong JSON.
- Production nên dùng env placeholder, secret manager ngoài, backup được mã hóa và kiểm soát quyền file/DB.

## 10. Luồng nghiệp vụ quan trọng

### 10.1. Thêm MCP server

1. User/admin gửi payload tạo server qua dashboard/API/CLI.
2. Controller validate quyền và cấu hình.
3. DAO lưu server config.
4. `mcpService` khởi tạo kết nối hoặc đánh dấu trạng thái.
5. Server xuất hiện trên dashboard.
6. Capability được lấy từ upstream hoặc OpenAPI.
7. Group có thể tham chiếu server này để expose cho agent.

### 10.2. Agent gọi tool qua group

1. Agent kết nối `/mcp/my-group`.
2. Middleware đọc bearer/JWT/user context.
3. Group được resolve.
4. Hệ thống lọc server đang enabled/connected.
5. Hệ thống lọc tool theo server config và group config.
6. Agent nhận danh sách tool đã lọc.
7. Agent gọi tool.
8. Hub forward call tới upstream.
9. Kết quả trả về agent.
10. Activity/log được ghi nếu bật.

### 10.3. Chạy skill test

1. User chọn skill, model, group, arguments.
2. Tạo test session.
3. Render prompt và nạp resource.
4. Chạy Goose hoặc model caller.
5. Agent gọi tool trong group hoặc sandbox tool.
6. Ghi tool call record.
7. Tổng hợp final answer.
8. Đánh trạng thái passed/failed/error/cancelled.

### 10.4. OpenAPI tool call

1. Admin tạo server `type: openapi`.
2. Hệ thống parse schema URL hoặc schema tĩnh.
3. Operation được chuyển thành tool.
4. Agent gọi tool như MCP tool bình thường, hoặc client gọi `/api/tools/...`.
5. OpenAPI client build HTTP request tới service REST upstream.
6. Response được trả về như tool result.

## 11. Biến môi trường và cấu hình đáng chú ý

Các biến/cấu hình thường gặp:

- `PORT`: port backend.
- `BASE_PATH`: base path khi chạy sau reverse proxy/subpath.
- `DISABLE_WEB=true`: chạy API/MCP không serve dashboard.
- `USE_DB=true`: bật database DAO.
- `DB_URL`: PostgreSQL connection string.
- `DB_POOL_SIZE`, `DB_CONNECTION_TIMEOUT`, `DB_ENABLE_HEALTH_CHECK`: cấu hình DB pool/health.
- `JWT_SECRET`: secret ký JWT; nếu thiếu sẽ sinh ngẫu nhiên khi boot.
- `ADMIN_PASSWORD`: mật khẩu admin ban đầu.
- `SANDBOX_ENABLED=true`: bật sandbox testing.
- `GOOSE_BIN`: đường dẫn Goose binary.
- `MCPHUB_BASE_URL`: base URL cho Goose kết nối lại MCPHub.
- `MCPHUB_BEARER_KEY`: bearer key truyền cho Goose.
- `GOOSE_MAX_TURNS`: giới hạn turn Goose.

System config trong app gồm:

- routing: global route, group route, bearer auth, header bearer, JSON body limit, skip auth.
- install: npm registry, python index, base URL.
- tool result compression.
- name separator.
- OAuth server.
- session rebuild.

## 12. CLI

Binary CLI được khai báo trong `package.json`:

```json
"bin": {
  "mcphub": "bin/cli.js"
}
```

CLI phục vụ:

- Login.
- Quản lý server/group/key.
- List tools.
- Call tool.
- Export/import config.
- Discover/install server.
- Automation trong CI hoặc script vận hành.

Khi sửa API contract, cần kiểm tra CLI vì CLI thường gọi cùng REST API với dashboard.

## 13. Test suite

Test nằm chủ yếu trong `tests/` và một số test cạnh source.

Nhóm test:

- Controller tests: auth, server, group, bearer key, builtin prompt/resource, openapi, health.
- Service tests: mcpService, groupService, contextCost, testing, sandbox, hosted.
- DAO tests: user/server/bearer key/builtin config DB implementation.
- Utils tests: token cost, path logic, serialization, serverConfigPersistence, proxy trust.
- Frontend utility tests: server form payload, permissions, filters, navigation.
- Integration tests: server boot, SSE/MCP real client, smart routing, rate-limit routing.

Command chính:

```bash
pnpm test
pnpm test:ci
pnpm backend:build
pnpm frontend:build
pnpm build
```

Khi sửa code:

- Sửa backend shared behavior: chạy test service/controller liên quan.
- Sửa type config: chạy serverConfigPersistence, frontend serverFormPayload và DB DAO tests.
- Sửa route/auth: chạy route/auth/controller tests.
- Sửa frontend form: chạy tests/frontend tương ứng và frontend build.

## 14. Những điểm cần chú ý khi một AI khác sửa dự án

### 14.1. Không phá abstraction DAO

Đừng truy cập trực tiếp JSON file hoặc TypeORM entity từ controller/service nếu đã có DAO. Hệ thống hỗ trợ song song file mode và DB mode, nên sửa một nơi thường phải kiểm tra cả hai implementation.

### 14.2. Group filtering là invariant bảo mật

Agent chỉ được thấy capability đã được group/server/bearer key cho phép. Khi sửa `mcpService`, `sseService`, `groupService` hoặc bearer auth, phải đảm bảo không expose tool ngoài group.

### 14.3. Dashboard bearer auth khác MCP bearer auth

System all-access bearer key có thể gọi dashboard API. Scoped/user bearer key không được bypass dashboard API. Scope MCP được enforce riêng.

### 14.4. Built-in resource sensitive không phải access control

Không giả định `sensitive=true` sẽ chặn agent. Nó chỉ che nội dung ở dashboard/API quản trị cho user không đủ quyền.

### 14.5. OpenAPI server là server thật trong hệ thống

Khi thêm logic server, nhớ `openapi` cũng là một server type. Đừng chỉ xử lý `stdio/sse/streamable-http`.

### 14.6. Test session có thể gọi tool có tác động thật

Agent test chạy với tool thật của group. Nếu group chứa tool ghi dữ liệu/xóa dữ liệu/deploy, test cũng có thể gây tác động thật. Guardrail chỉ là prompt-level, không thay thế permission/tool sandbox.

### 14.7. Windows/Linux khác nhau ở server stdio/proxy/sandbox

Proxychains chỉ có ý nghĩa Linux/macOS. LXD sandbox cũng cần hạ tầng Linux. Code có nhánh Windows như `GOOSE_BIN` default trỏ `C:\Users\ADMIN\goose\goose.exe`.

### 14.8. i18n và encoding

Dashboard dùng i18n. Khi thêm text UI, cần thêm locale key. File tài liệu này dùng UTF-8 tiếng Việt; tránh ghi bằng encoding Windows ANSI làm lỗi dấu.

## 15. Phạm vi không thuộc trách nhiệm trực tiếp của MCPHub

MCPHub không làm các việc sau:

- Không tự triển khai nghiệp vụ của từng MCP tool upstream.
- Không thay thế AI model/LLM runtime.
- Không đảm bảo output của upstream tool luôn đúng/an toàn.
- Không thay thế secret manager production.
- Không vận hành PostgreSQL/LXD/reverse proxy/OAuth provider bên ngoài.
- Không thay thế observability stack như Prometheus/Grafana/OpenTelemetry/SIEM.
- Không đảm bảo mọi OpenAPI schema phức tạp đều map hoàn hảo thành tool.
- Không cung cấp rollback schema DB production đầy đủ.
- Không kiểm soát chi phí gọi API/LLM bên ngoài phát sinh từ upstream tool.

## 16. Bản đồ đọc nhanh cho AI mới

Nếu một AI khác cần hiểu dự án nhanh, nên đọc theo thứ tự:

1. `README.md`: hiểu sản phẩm và cách chạy.
2. `package.json`: nắm script, dependency, engine.
3. `src/types/index.ts`: hiểu type domain chính.
4. `src/server.ts`: hiểu boot flow và MCP route.
5. `src/routes/index.ts`: hiểu REST API surface.
6. `src/services/mcpService.ts`: hiểu lõi MCP server/capability/tool call.
7. `src/services/sseService.ts`: hiểu MCP client transport.
8. `src/dao/DaoFactory.ts`: hiểu file mode vs DB mode.
9. `src/db/entities/*`: hiểu schema DB.
10. `src/middlewares/auth.ts`: hiểu auth dashboard.
11. `src/services/testing/TestSessionService.ts`: hiểu agent test.
12. `frontend/src/App.tsx`: hiểu route dashboard.
13. `frontend/src/components/ServerForm.tsx`: hiểu form config server phức tạp nhất.
14. `docs/module/*`: đọc tài liệu nghiệp vụ chi tiết từng module.

## 17. Kết luận

MCPHub là một hệ thống full-stack TypeScript để quản lý và expose nhiều MCP server qua một hub thống nhất. Điểm mạnh của dự án là kết hợp nhiều lớp: MCP transport, quản trị server/group, phân quyền theo user/bearer key, dashboard, CLI, OpenAPI bridge, built-in prompt/resource, activity log, context cost và test session bằng agent.

Khi làm việc với codebase này, điều quan trọng nhất là giữ đúng các invariant: không expose capability ngoài group/quyền, không phá tương thích file mode và DB mode, không coi prompt guardrail là security boundary cứng, và luôn kiểm tra cả backend, frontend, type, DAO, test khi thay đổi schema hoặc config.
