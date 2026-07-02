# Lỗ hổng phân quyền phát hiện được (2026-07-02)

Phát hiện trong lúc viết tài liệu nghiệp vụ cho `docs/module/`, khi đọc kỹ luồng xử lý của các controller. Mục 1 và 2 là lỗi **broken access control** thật — thiếu kiểm tra quyền ở tầng backend, hiện chỉ được che bằng UI frontend (ẩn menu/nút), nên user thường vẫn gọi thẳng API để bypass. Cả hai đã được sửa (xem "Trạng thái" từng mục). Mục 3 sau khi truy vết kỹ hơn là **false positive** — xem ghi chú cuối file.

## 1. `PUT /api/system-config` không kiểm tra quyền admin — ĐÃ SỬA

- **File**: `src/controllers/serverController.ts:1306` — hàm `updateSystemConfig`.
- **Vấn đề**: Không có bất kỳ check `req.user.isAdmin` nào trước khi cho phép ghi đè `routing`, `install`, `toolResultCompression`, `nameSeparator`, `enableSessionRebuild`, `oauthServer`. Route chỉ yêu cầu đăng nhập (`authenticatedRouter`), không có `requireAdmin`.
- **Đối chiếu**: `clearCache` (cùng file, dòng 1094-1103) có mẫu check chuẩn:
  ```ts
  const user = (req as any).user;
  if (!user?.isAdmin) {
    res.status(403).json({ success: false, message: 'Only admins can clear runner caches' });
    return;
  }
  ```
  `updateSystemConfig` thiếu đoạn tương tự.
- **Tác động**: User thường đăng nhập được có thể tự bật/tắt bearer auth toàn hệ thống, bật/tắt route toàn cục, đổi cấu hình OAuth server, đổi cấu hình cài đặt registry — ảnh hưởng mọi user khác, không chỉ tài khoản của mình.
- **Hướng sửa**: Thêm check `isAdmin` giống `clearCache`, trả 403 nếu không phải admin.
- **Trạng thái**: Đã thêm check `!user?.isAdmin` → 403 ở đầu `updateSystemConfig` (`src/controllers/serverController.ts`), giống hệt pattern của `clearCache`.

## 2. `/api/logs`, `/api/logs/stream`, `DELETE /api/logs` không kiểm tra quyền admin — ĐÃ SỬA

- **File**: `src/routes/index.ts` — các route:
  ```
  authenticatedRouter.get('/logs', getAllLogs);
  authenticatedRouter.delete('/logs', clearLogs);
  authenticatedRouter.get('/logs/stream', streamLogs);
  ```
- **Vấn đề**: Chỉ nằm trong `authenticatedRouter` (yêu cầu đăng nhập), không có `requireAdmin` — khác với nhóm route `/testing/*` trong cùng file đều có `requireAdmin`. Việc "chỉ admin xem được log" hiện chỉ được enforce ở frontend: `canViewSystemLogs()` (`frontend/src/utils/navigationPermissions.ts`) ẩn menu "Logs" nếu `!user.isAdmin`, còn `ProtectedRoute` chỉ kiểm tra đã đăng nhập, không kiểm tra `isAdmin`.
- **Tác động**: User thường có thể đọc log tiến trình (có thể chứa thông tin nội bộ/nhạy cảm) và xóa sạch log của toàn hệ thống, ảnh hưởng khả năng debug/vận hành của admin.
- **Hướng sửa**: Thêm `requireAdmin` vào cả 3 route, theo đúng pattern đã dùng ở `/testing/*`.
- **Trạng thái**: Đã thêm `requireAdmin` vào cả 3 route trong `src/routes/index.ts`.

## 3. `/api/cost/servers`, `/api/cost/groups` không lọc theo visibility/owner — FALSE POSITIVE, KHÔNG SỬA

- **File**: `src/controllers/contextCostController.ts` (`getServerCostsHandler`, `getGroupCostsHandler`) gọi `getServersInfo()` / `getAllGroups()` không truyền `user`, khác với API server/group thông thường vốn lọc theo quyền sở hữu và visibility (`private`/`public`).
- **Route**: `src/routes/index.ts`:
  ```
  authenticatedRouter.get('/cost/servers', getServerCostsHandler);
  authenticatedRouter.get('/cost/groups', getGroupCostsHandler);
  ```
- **Tác động**: Bất kỳ user đăng nhập nào cũng xem được thông tin chi phí context (gián tiếp lộ tên tool, số lượng tool, độ dài mô tả) của server/group **private** thuộc về user khác — rò rỉ thông tin nội bộ không nên public.
- **Hướng sửa**: Áp cùng bộ lọc visibility/owner đang dùng ở `getAllServers`/`getGroups` trước khi tính cost, hoặc lọc kết quả cost theo danh sách server/group mà user hiện tại được phép thấy.

**Xác minh lại (2026-07-02, sau khi review kỹ hơn)**: Đây không phải lỗ hổng thật. `getServersInfo()`/`getAllGroups()` khi gọi không kèm tham số `user` sẽ fallback sang `UserContextService.getInstance().getCurrentUser()` bên trong `dataService.filterData()` (`src/services/dataService.ts:8`) — lấy user hiện tại từ `AsyncLocalStorage`, không phải "không lọc gì cả". Context này được set bởi `userContextMiddleware` (`src/middlewares/userContext.ts`), chạy cho **mọi** request `/api/*` ngay sau `auth` (`src/middlewares/index.ts:57-76`), nên vẫn có hiệu lực khi tới `contextCostController`.

Bằng chứng đối chứng: `getAllServers` (endpoint server list "chuẩn", không ai nghi ngờ) ở nhánh không phân trang cũng gọi `getServersInfo()` **không truyền `user`** (`src/controllers/serverController.ts:260`) — giống hệt cách `getServerCostsHandler` gọi. Nếu coi đây là lỗ hổng thì `/api/servers` cũng phải là lỗ hổng, nhưng thực tế nó lọc đúng nhờ ambient context. Tương tự `getGroups` gọi `getAllGroups()` không tham số. Vậy `/cost/servers`, `/cost/groups` lọc theo visibility/owner đúng như các endpoint tương ứng — không cần sửa.

Bài học: khi thấy một hàm gọi service "không truyền user", cần kiểm tra xem service đó có cơ chế lấy user ngầm (request-scoped context) trước khi kết luận là thiếu lọc.

---

# Điều tra 14 test suite fail toàn cục (2026-07-02)

Sau khi sửa lỗ hổng #1/#2, chạy `pnpm test` toàn bộ phát hiện 14 suite / 37 test fail có sẵn từ trước (không liên quan tới fix trên, đã xác nhận bằng cách stash lại source gốc và so sánh). Điều tra riêng từng suite để phân loại "bug thật cần sửa code" và "test cũ chưa cập nhật theo refactor".

## Bug thật trong source (cần sửa code)

### A. `mcpbController.ts` — EPERM khi rename thư mục trên Windows — ĐÃ SỬA VÀ VERIFY

- **File**: `src/controllers/mcpbController.ts:148-157`, hàm `uploadMcpbFile`.
- **Vấn đề**: Code gọi `fs.mkdirSync(finalExtractDir, { recursive: true })` để tạo sẵn thư mục đích, sau đó gọi `fs.renameSync(tempExtractDir, finalExtractDir)`. Trên Windows, `rename` sang một thư mục đích **đã tồn tại** (kể cả rỗng) luôn báo `EPERM: operation not permitted` — khác POSIX (Linux/macOS) cho phép rename đè lên thư mục rỗng.
- **Tác động**: Toàn bộ tính năng upload MCPB bundle thất bại (500) khi chạy trên Windows — không phải lỗi test, tái hiện được độc lập ngoài Jest.
- **Fix đã áp dụng**: Bỏ khối `mkdirSync(finalExtractDir)` trước `renameSync` — `renameSync` tự tạo thư mục đích. Verify: `npx jest tests/controllers/mcpbController.test.ts` pass.

### B. `ToolRunner.ts` — RECLASSIFIED: không phải bug production, chỉ là test cũ — ĐÃ SỬA (test)

- **File điều tra**: `src/services/testing/ToolRunner.ts`.
- **Nghi vấn ban đầu**: Refactor `0f2faea` xóa cơ chế `allowedTools`/allow-list trong `run()`, đổi constructor từ `(leaseId, allowedTools)` thành `(groupId, leaseId?)`.
- **Xác minh thêm trước khi sửa**: Grep `new ToolRunner(` trong toàn bộ `src/` (không phải test) → chỉ có đúng 1 call site thật: `src/services/testing/TestSessionService.ts:236` — `new ToolRunner(session.groupId, leaseId)` — **đã khớp đúng signature hiện tại**. Grep `allowedTools` trong toàn bộ `src/` → không còn dấu vết nào — xác nhận việc bỏ allow-list cho sandbox tool (bash/read_file/write_file) là chủ đích, không phải sót. Việc scope tool theo group cho tool MCP (không phải sandbox built-in) đã được enforce ở tầng khác qua `callMcpToolInGroup` (chỉ tìm tool trong `filteredServerInfos` của group).
- **Kết luận**: Đây KHÔNG phải bug production — code nguồn tự nhất quán và đúng với thiết kế hiện tại. Bug chỉ nằm ở `tests/services/sandbox/toolRunner.test.ts` gọi constructor theo API cũ `(leaseId, allowedTools[])`.
- **Fix đã áp dụng**: Viết lại `tests/services/sandbox/toolRunner.test.ts` — sửa mọi lệnh gọi `new ToolRunner(...)` theo đúng signature `(groupId, leaseId?)`; thay test "rejects tools outside the group allow-list" (test tính năng không còn tồn tại) bằng 2 test mới cho luồng `runMcpTool` (forward tool không phải sandbox built-in tới `callMcpToolInGroup`, và xử lý lỗi khi forward thất bại) — trước đó luồng này chưa có test nào. Thêm test "reports sandbox tools as disabled when no lease is held". Verify: `npx jest tests/services/sandbox/toolRunner.test.ts` — 6/6 pass.

### C. `BuiltinPromptDaoDbImpl.ts` — `resolveResourceIds` bypass repository pattern — ĐÃ SỬA

- **File**: `src/dao/BuiltinPromptDaoDbImpl.ts:37-39` (cũ), hàm `resolveResourceIds`.
- **Vấn đề**: Gọi thẳng `getAppDataSource().getRepository(BuiltinResource).findBy(...)` thay vì qua `BuiltinResourceRepository` đã có sẵn (vốn có `findByUri` nhưng thiếu bản batch `findByUris`). Phá vỡ khả năng mock/test và không nhất quán với phần còn lại của DAO.
- **Fix đã áp dụng**: Thêm `findByUris(uris: string[])` vào `src/db/repositories/BuiltinResourceRepository.ts`; đổi `BuiltinPromptDaoDbImpl` inject `BuiltinResourceRepository` qua constructor và dùng nó trong `resolveResourceIds` thay vì `getAppDataSource()` trực tiếp. Đồng thời sửa 2 test trong `tests/dao/builtinConfigDaoDbImpl.test.ts` dùng shape `resources: [...]` cũ (trước khi có junction table) sang `resourceLinks: [{resource: {uri}}]` khớp entity `BuiltinPromptResource` hiện tại, và mock `findByUris`. Verify: `npx jest tests/dao/builtinConfigDaoDbImpl.test.ts` — toàn bộ pass.

## Kết quả sau khi sửa cả 3 bug thật

So sánh `pnpm test` toàn cục: **14 suite fail / 37 test fail → 11 suite fail / 32 test fail**. 3 suite hết fail hoàn toàn: `mcpbController.test.ts`, `tests/services/sandbox/toolRunner.test.ts`, `tests/dao/builtinConfigDaoDbImpl.test.ts`. Lint + `tsc --noEmit` sạch trên toàn bộ file đã sửa. 11 suite còn lại (test cũ, liệt kê ở bảng trên) chưa đụng tới, đúng phạm vi đã thống nhất.

## Test cũ / lỗi thời (chỉ cần sửa test, source đúng theo convention mới) — CHƯA SỬA

| Suite | Nguyên nhân |
|---|---|
| `src/middlewares/auth.test.ts` | Mock kỳ vọng `user` không có field `id`, nhưng `auth.ts` đã chuyển sang set `user.id` = owner UUID theo convention "owner dùng UUID" |
| `tests/controllers/serverController.test.ts` (4 test) | Mock `user`/`currentUser` thiếu field `id` |
| `tests/services/mcpService-server-metadata.test.ts` | Cùng nguyên nhân thiếu `id` |
| `tests/controllers/bearerKeyController.test.ts` (7 test) | Cùng nguyên nhân thiếu `id` trong mock `makeReq()` và `mockFindUserByUsername` |
| `tests/controllers/configController.test.ts` (6 test) | Mock `DaoFactory.getOAuthClientDao`/`getOAuthTokenDao` — 2 hàm này **chưa từng được implement** trong `DaoFactory.ts`, test viết trước (aspirational) cho tính năng OAuth client/token trong export settings |
| `tests/controllers/configController.publicConfig.test.ts` | Test tính năng Better Auth đã bị gỡ khỏi codebase, mock không được wire vào `jest.mock` nào |
| `tests/frontend/serverVisibility.test.ts` | Test tính năng "group visibility" đã bị refactor `0f2faea` xóa có chủ đích khỏi `getServerVisibilityOptions` |
| `tests/services/contextCostService.test.ts` (2 test) | Field `smartRouting` trên `GroupCost` và các hàm tính (`getSmartRoutingConfig`, `getSmartRoutingMetaToolDefinitions`) **chưa được implement** ở bất kỳ đâu trong `src/` — tính năng dở dang, test viết trước |
| `tests/services/keepalive.test.ts` (4 test) | Mock `req` thiếu `query: {}`, trong khi `sseService.ts:230` (code mới, hỗ trợ token qua query param cho Goose CLI) đọc `req.query.token` |
| `tests/services/mcpService-toggle.test.ts` (2 test) | Tàn dư mock `removeServerToolEmbeddings` từ module vector-embedding/smart-routing đã bị gỡ trong `0f2faea`, code hiện tại không gọi hàm này ở đâu cả |
| `tests/dao/builtinConfigDaoDbImpl.test.ts` (1/2 test) | Mock entity dùng shape cũ `resources: [...]` thay vì `resourceLinks: [{resource: {uri}}]` theo junction table entity `BuiltinPromptResource` |
| `tests/controllers/builtinResourceController.test.ts` (2 test) | Mock `req` thiếu `query: {}`, trong khi `deleteBuiltinResource` đọc `req.query.force` (thêm ở commit `195ca038`, tính năng force-delete) |

**Quyết định ban đầu**: chỉ điều tra + ghi lại, không dọn trong lượt đó. Đã dọn hết ở lượt sau — xem mục dưới.

## Dọn 11 test suite cũ (2026-07-02, lượt sau)

Tất cả 11 suite đã được sửa, theo đúng phân loại đã điều tra ở trên. Không đụng vào source ngoài 1 chỗ phòng thủ nhỏ (`req.query?.token` trong `sseService.ts`, theo khuyến nghị của mục keepalive).

| Suite | Cách sửa |
|---|---|
| `src/middlewares/auth.test.ts` | Cập nhật assertion `response.body.user` thêm field `id`, sửa `username` kỳ vọng khớp code thật (luôn là `'system'`, không phải `'system-owner'`) |
| `tests/controllers/serverController.test.ts` | Thêm `id` vào 3 mock user; xóa hẳn test "persists Better Auth settings" (tính năng đã gỡ, không nằm trong 4 test gốc nhưng cùng nguyên nhân, phát sinh thêm khi chạy lại) |
| `tests/services/mcpService-server-metadata.test.ts` | Thêm `id` vào mock user truyền cho `getServersInfo` |
| `tests/controllers/bearerKeyController.test.ts` | Thêm `id` vào `makeReq()` default + 2 mock `findByUsername`; thêm mock `getGroupDao` (bị thiếu hoàn toàn, gây `TypeError` khi resolve `allowedGroups`); thêm default `mockFindAll.mockResolvedValue([])` cho `hasDuplicateKeyName` (cũng thiếu, gây lỗi tương tự) — 2 nguyên nhân phát sinh thêm ngoài dự đoán ban đầu (chỉ đoán do thiếu `id`), tìm ra khi chạy lại và phân tích log |
| `tests/controllers/configController.test.ts` | Xóa toàn bộ mock/assertion `oauthClients`/`oauthTokens` (tính năng chưa từng implement) |
| `tests/controllers/configController.publicConfig.test.ts` | Viết lại: xóa mock `getBetterAuthRuntimeConfigMock` không được wire, xóa field `betterAuth` khỏi assertion |
| `tests/frontend/serverVisibility.test.ts` | Xóa test "group visibility" (tính năng bị refactor xóa có chủ đích), gộp thành 1 test khớp API 1-tham-số hiện tại |
| `tests/services/contextCostService.test.ts` | Xóa assertion `smartRouting: null` trong test (a); xóa hẳn test (b) (test toàn bộ tính năng chưa implement); xóa dòng gọi `mockGetSmartRoutingConfig`/`mockGetSmartRoutingMetaToolDefinitions` chết (không wire vào `jest.mock` nào) trong test (c)/(d) |
| `tests/services/keepalive.test.ts` | Thêm `query: {}` vào `mockReq`. Đồng thời sửa thêm `src/services/sseService.ts:230` dùng `req.query?.token` (optional chaining) làm phòng thủ, theo khuyến nghị "nên làm thêm" |
| `tests/services/mcpService-toggle.test.ts` | Xóa 2 mock chết `mockRemoveServerToolEmbeddings`/`mockSaveToolsAsVectorEmbeddings` (tàn dư module vector-embedding đã gỡ), gộp 2 test disable thành 1 test chỉ verify `setEnabled` |
| `tests/controllers/builtinResourceController.test.ts` | Thêm `query: {}` vào `mockReq()` |

**Kết quả cuối**: `pnpm test` toàn bộ **107/107 suite pass, 798/798 test pass, 0 fail**. Lint + `tsc --noEmit` sạch trên mọi file đã sửa (nguồn lẫn test).
