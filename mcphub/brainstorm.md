# Testing Skill - Brainstorm Sau Review

Ngay: 2026-06-27

Muc tieu cua feature nay la bien MCPHub Testing thanh mot workflow co the chay va danh gia skill that su, thay vi chi la UI/mock hay model loop generic. Tai lieu nay ghi de plan cu va tap trung vao nhung gi nen lam tiep.

## 1. Nguyen tac thiet ke

- Testing skill phai test dung `BuiltinPrompt` co `type: 'skill'`, khong chi test ten skill dang string.
- Group phai co y nghia thuc thi ro rang: chon tool pool MCP, sandbox tool profile, hoac hybrid.
- Sandbox phai la boundary thuc thi that, nhung privilege model ben trong container cung phai duoc enforce.
- Cancellation phai dung duoc run dang chay, khong chi doi status.
- Frontend va backend phai dung chung contract status/session truoc khi noi API that vao UI.
- MVP nen admin-only de giam rui ro khi feature co kha nang goi command trong sandbox.

## 2. Van de hien tai can sua

### Session chua chay skill that

Hien tai `TestSessionService.run()` chi tao prompt generic:

```text
You are running skill: <skillName>. Group: <groupId>. Complete the task.
```

Thieu:

- Lookup skill qua `getBuiltinPromptDao().findByName()`.
- Check `type === 'skill'`.
- Check `enabled !== false`.
- Render `template` voi arguments.
- Validate required arguments.
- Load attached resources.
- Dua resource content vao model context.
- Dung group de resolve tools that.

Ket luan: code hien tai test model loop, chua test skill.

### Create session thieu validation va authorization

Can validate:

- `modelId` ton tai va enabled.
- `skillName` ton tai, la skill, va enabled.
- `groupId` ton tai trong visibility cua current user.
- Non-admin khong duoc dung group cua user khac.
- MVP co the chan non-admin hoan toan.

### Cancel chua dung run

Hien tai `cancel()` update status `cancelled`, nhung background `run()` van tiep tuc va co the overwrite thanh `passed` hoac `error`.

Can co:

- `AbortController` hoac active-run registry.
- Check status truoc moi model/tool round.
- Final update co guard: khong overwrite `cancelled`.
- Release sandbox khi cancel.

### Sandbox execution privileged hon docs

Hien tai provider chay:

```text
lxc exec <container> -- <command>
```

Rui ro:

- Co the chay root trong container.
- Khong set cwd `/workspace`.
- `networkPolicy` ton tai trong type nhung chua implement.
- Docs noi user `agent` khong sudo, nhung code chua enforce.

Can lam:

- Chay command duoi user `agent`.
- Set cwd on dinh trong `/workspace`.
- Gioi han output/timeout da co, nhung can test them.
- Hoac document ro current behavior neu chua enforce duoc.

### Lease acquisition khong atomic

`findAvailable()` va `update()` tach roi, co race khi nhieu session cung start.

Can lam:

- DB conditional update: `WHERE status = 'available' RETURNING *`.
- Hoac transaction row lock.
- Memory DAO dung cho dev/test co the giu simple, nhung phai co test concurrency logic o DB layer neu dung Postgres.

### Frontend/backend contract khong khop

Backend:

```text
queued | running | passed | failed | error | cancelled
```

Frontend:

```text
running | completed | failed | cancelled
```

Can quyet dinh mot enum duy nhat. De xuat:

```text
queued | running | passed | failed | error | cancelled
```

UI co the label `passed` la "Completed" neu muon hien thi than thien.

## 3. Contract moi de xuat

### CreateTestSessionInput

```typescript
interface CreateTestSessionInput {
  modelId: string;
  skillName: string;
  groupId: string;
  arguments?: Record<string, string>;
  notes?: string;
}
```

### ITestSession

```typescript
type TestSessionStatus =
  | 'queued'
  | 'running'
  | 'passed'
  | 'failed'
  | 'error'
  | 'cancelled';

interface ITestSession {
  id: string;
  modelId: string;
  skillName: string;
  groupId: string;
  arguments?: Record<string, string>;
  sandboxLeaseId?: string;
  sandboxProvider?: 'lxd';
  status: TestSessionStatus;
  logs?: string;
  result?: string;
  errorMessage?: string;
  startedAt?: string;
  finishedAt?: string;
  createdAt: string;
  updatedAt: string;
}
```

### Runtime context sau validation

```typescript
interface ResolvedTestSessionContext {
  model: TestModelOption;
  skill: BuiltinPrompt;
  group: IGroup;
  renderedPrompt: string;
  resources: BuiltinResource[];
  tools: TestToolDefinition[];
}
```

Y tuong quan trong: `create()` nen validate va persist input, `run()` nen resolve context lai tu DB/DAO de tranh stale in-memory state.

## 4. Luong run de xuat

1. Load session.
2. Neu status khong phai `queued`, abort.
3. Resolve model, skill, group.
4. Validate arguments.
5. Render skill template.
6. Load attached resources.
7. Acquire sandbox neu `SANDBOX_ENABLED=true`.
8. Build model messages:
   - system/developer instruction ve sandbox va tool policy
   - rendered skill prompt
   - resource contents
   - group/tool constraints
9. Loop toi da `MAX_TOOL_ROUNDS`.
10. Truoc moi round, check cancellation.
11. Run tool neu allowed.
12. Append structured log event.
13. Release sandbox.
14. Persist final logs/status/result.

Neu het `MAX_TOOL_ROUNDS` ma chua co final text, de xuat status `failed`, khong phai `passed`.

## 5. Tool model can quyet dinh

### Option A: Sandbox built-ins only

Tools:

- `bash`
- `write_file`
- `read_file`

Uu:

- Don gian.
- De test local.
- It phu thuoc MCP upstream.

Nhuoc:

- Group gan nhu chi la label, khong dung dung y nghia MCPHub.
- Chua test duoc "skill dung tool trong group".

### Option B: MCP group tools only

Model duoc expose tools tu selected group.

Uu:

- Dung voi y tuong MCPHub la proxy/group tool pool.
- Test skill that hon.

Nhuoc:

- Phuc tap hon vi phai bridge model tool call -> MCP tool call.
- Can activity/session correlation.
- Sandbox chi la mot MCP server/tool trong group neu can command execution.

### Option C: Hybrid

Expose:

- Built-in sandbox tools.
- MCP group tools.

Uu:

- Linh hoat.
- Cho phep skill vua doc/ghi sandbox vua goi MCP tools.

Nhuoc:

- Policy phuc tap nhat.
- Can naming/namespace tool ro rang de tranh collision.

De xuat MVP: Option A de lam testing runner chay duoc, nhung document ro day la "sandbox runner MVP". Sau do nang len Option B/Hybrid cho testing skill dung MCPHub group that.

## 6. Sandbox safety checklist

Can enforce truoc khi coi la an toan:

- Command chay duoi user `agent`, khong root.
- Cwd mac dinh `/workspace`.
- Read/write chi trong `/workspace`.
- Normalize path da co, can giu tests.
- Timeout mac dinh va per-command timeout.
- Max output bytes.
- Release/reset sandbox trong `finally`.
- Persist release result vao logs.
- Lease acquisition atomic.
- Cleanup expired leases duoc start o server lifecycle neu sandbox enabled.
- Network policy: implement hoac bo khoi type/docs.

## 7. API endpoints nen co

Hien co:

- `GET /api/testing/models`
- `GET /api/testing/sessions`
- `POST /api/testing/sessions`
- `GET /api/testing/sessions/:id`
- `POST /api/testing/sessions/:id/cancel`

Can bo sung sau MVP:

- `GET /api/testing/sessions/:id/events` neu logs chuyen thanh structured events.
- `GET /api/testing/sandbox/status` de admin xem pool.
- `POST /api/testing/sandbox/leases` hoac CLI/admin action de provision lease, neu muon quan ly pool qua UI.

## 8. Frontend plan

### Phase UI 1: Wire API that

- Fetch models.
- Fetch skills tu `/api/prompts`, filter `type === 'skill' && enabled !== false`.
- Fetch groups.
- Run test bang `POST /testing/sessions`.
- Poll `GET /testing/sessions/:id`.
- Render status/logs/result tu backend.
- Cancel goi API va update UI optimistic co rollback.

### Phase UI 2: Arguments

- Khi chon skill, render form tu `skill.arguments`.
- Required arguments bat buoc nhap.
- Preview rendered prompt optional cho admin.

### Phase UI 3: History

- History dung sessions API.
- Filter theo model, skill, group, status.
- Click session de load logs/result.

## 9. Test plan

### Controller tests

- Non-empty validation.
- Invalid model -> 400.
- Disabled model for non-admin -> 400/403.
- Unknown skill -> 400.
- Non-skill prompt -> 400.
- Disabled skill -> 400.
- Unknown/invisible group -> 404/403.
- Cancel unknown session -> 404.

### Service tests

- Create validates model/skill/group.
- Required arguments missing -> error.
- Template renders with arguments.
- Resources loaded and included in messages.
- Cancelled session is not overwritten by run.
- Max tool rounds without final answer -> failed.
- Release log persists.

### Sandbox tests

- `lxc exec` command uses intended user/cwd.
- Write/read block path escape.
- Timeout marks result as error.
- Output truncation works.
- Release marks broken when reset fails.
- Lease acquisition cannot allocate same lease twice under DB implementation.

### Frontend tests

- Status enum mapping covers all backend statuses.
- Run disabled when model/skill/group/required args missing.
- Cancel button only visible while running/queued.
- Long skill names fit layout.

## 10. MVP order

1. Make testing routes admin-only for MVP.
2. Align backend/frontend status enum.
3. Add `arguments` to session input/model/entity if needed.
4. Validate model, skill, group in service.
5. Render real skill template.
6. Load resources into model context.
7. Fix cancel so it cannot be overwritten.
8. Persist release logs.
9. Wire frontend to real create/get/cancel APIs.
10. Update docs with current behavior vs target architecture.

## 11. Important docs updates

`docs/features/testing-sandbox.md` nen tach:

- Implemented today.
- MVP target.
- Future target.
- Known limitations.

Can noi ro:

- Current sandbox provider la direct LXD provider, khong phai SSH endpoint controller.
- Current tool model neu MVP la sandbox built-ins only.
- Cancellation behavior sau khi fix.
- Security boundary va privilege model.

## 12. Decision log tam thoi

- MVP nen admin-only.
- MVP nen uu tien correctness cua skill rendering truoc UI polish.
- Chua nen claim "testing MCP group tools" cho den khi tool bridge that su dung group.
- Neu giu sandbox built-ins, goi ro la "sandbox runner tools".
- Neu muon testing skill theo dung MCPHub philosophy, phase tiep theo phai bridge model tool calls vao MCP group tools va gan activity/testSessionId.
