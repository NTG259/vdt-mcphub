# Plan: Chuyen doi Built-in Prompts thanh Agent Skills

## 1. Boi canh

### Hien tai
- Built-in prompt la **prompt template thu dong**: admin tao template co `{{param}}`, khi client goi `prompts/get`, MCPHub thay the param roi tra ve text.
- Built-in resource la **static content**: admin tao noi dung tinh, client goi `resources/read` de doc.
- MCPHub chi la **proxy** — khong goi AI, khong thuc thi logic.
- MCPHub **da co san** activity logging day du: moi tool call ghi lai server, tool, duration, status, input, output, group, username, sourceIp.

### Muc tieu
- **Khong build agent trong MCPHub** — su dung agent co san ben ngoai (Claude, GPT, Cursor...) ket noi vao MCPHub qua MCP protocol.
- Chuyen built-in prompt thanh **skill** — prompt huong dan agent su dung dung tools tu dung group.
- Tan dung **built-in resource** de **dieu huong agent thuc thi an toan** (vd: chi thi chay tren container thay vi host).
- **Group = tool pool** cho agent — test agent nao thi connect vao group do.
- **Module test (passive observer)** — MCPHub quan sat moi thu di qua proxy, thong ke va so sanh giua cac lan test.

---

## 2. Thiet ke tong quan

### Kien truc: MCPHub khong chay agent, chi phuc vu va quan sat agent

```
Agent ben ngoai (Claude Code, Cursor, GPT...)
        |
        | MCP Protocol
        v
MCPHub (proxy + skill provider + observer)
        |
        +-- prompts/list  --> Tra ve danh sach skills
        +-- prompts/get   --> Tra ve skill instruction (huong dan agent lam gi)
        +-- resources/read --> Tra ve execution context (chay o dau, rang buoc gi)
        +-- tools/call    --> Forward tool call den MCP server that
        |                     *** DONG THOI LOG MOI INTERACTION ***
        |
        +-- Group A (tools cho agent A)
        +-- Group B (tools cho agent B)
        |
        +-- Test Module (observer)
            +-- Gom activity logs theo test session
            +-- Thong ke: tools called, duration, success/error
            +-- Lich su test, so sanh giua cac lan
```

### 3 thanh phan phoi hop

| Thanh phan | Vai tro | Vi du |
|------------|---------|-------|
| **Skill** (built-in prompt) | Huong dan agent lam gi, dung tools nao | "Ban la DevOps agent. Dung tool `docker-exec` de deploy. Luon doc resource `safety-rules` truoc." |
| **Resource** (built-in resource) | Cung cap context/rang buoc cho agent | "Chi thuc thi tren container ID xxx. Khong duoc chay tren host. Timeout 60s." |
| **Group** | Cung cap tap tools ma agent duoc phep dung | Group "devops-agent" gom: docker-exec, k8s-apply, health-check |

### Flow khi agent chay 1 skill

```
1. Agent goi prompts/get("deploy-service", { service: "api", env: "staging" })
   --> MCPHub tra ve skill instruction:
       "Ban la DevOps agent. Deploy service api len staging.
        Truoc khi thuc thi, doc resource://agent/deploy-safety-rules.
        Chi su dung tools trong group devops-agent."

2. Agent doc resources/read("resource://agent/deploy-safety-rules")
   --> MCPHub tra ve:
       "RANG BUOC:
        - Chi chay lenh trong container 'deploy-runner-staging'
        - Khong duoc truy cap host filesystem
        - Timeout moi lenh: 60s
        - Rollback neu health-check fail sau 3 lan"

3. Agent goi tools theo huong dan:
   docker-exec({ container: "deploy-runner-staging", cmd: "deploy api" })
   health-check({ service: "api", env: "staging" })
   ...

*** MCPHub ghi log moi buoc 1, 2, 3 vao test session ***
```

---

## 3. Mo rong Schema

### Skill Schema (mo rong tu BuiltinPrompt)

```typescript
interface Skill {
  // Giu lai tu BuiltinPrompt
  id: string;
  name: string;
  title?: string;
  description?: string;
  template: string;                // Instruction cho agent
  arguments?: PromptArgument[];    // Input params ({{param}})
  enabled?: boolean;

  // Moi
  type: 'template' | 'skill';     // 'template' = hoat dong nhu cu (backward compatible)
  group?: string;                  // Group chua tools cho skill nay
  resources?: string[];            // Danh sach resource URIs ma agent can doc
                                   // vd: ["resource://agent/safety-rules", "resource://agent/env-config"]
  tags?: string[];                 // Phan loai skill: ["devops", "testing", "dangerous"]
}
```

### Safety Resource Schema (mo rong tu BuiltinResource)

```typescript
interface SafetyResource {
  // Giu lai tu BuiltinResource
  id: string;
  uri: string;                     // vd: "resource://agent/deploy-safety-rules"
  name?: string;
  description?: string;
  mimeType?: string;
  content: string;                 // Noi dung rang buoc / execution context
  enabled?: boolean;

  // Moi
  type: 'static' | 'safety';      // 'safety' = rang buoc thuc thi cho agent
  scope?: 'global' | 'skill';     // global = ap dung moi skill, skill = chi skill chi dinh
  linkedSkills?: string[];         // Skill names duoc phep doc resource nay
}
```

---

## 4. Built-in Resource dieu huong Container

### Y tuong
Khi agent thuc thi skill nguy hiem (deploy, delete, exec...), built-in resource cung cap **chi thi bat buoc** de agent chay tren container thay vi host.

### Vi du cac safety resources

**resource://agent/execution-environment**
```
MOI TRUONG THUC THI:
- Tat ca lenh phai chay trong Docker container
- Container image: mcphub/agent-sandbox:latest
- Khong mount host filesystem
- Network: chi truy cap duoc internal services
- Moi session tao container moi, xoa sau khi xong
```

**resource://agent/deploy-rules**
```
QUY TAC DEPLOY:
- Staging: tu dong, khong can approve
- Production: phai co approval token trong arguments
- Moi buoc deploy phai goi health-check
- Neu health-check fail 3 lan -> tu dong rollback
- Log toan bo output vao resource://logs/deploy-{timestamp}
```

**resource://agent/dangerous-ops**
```
THAO TAC NGUY HIEM:
- DELETE, DROP, TRUNCATE: chi thuc thi tren container sandbox
- Phai co argument "confirm": true
- Timeout toi da: 30s
- Output phai duoc log truoc khi thuc thi
```

### Tai sao dung Resource thay vi hardcode?

| Cach | Uu | Nhuoc |
|------|-----|-------|
| Hardcode trong skill template | Don gian | Khong thay doi duoc, moi skill lap lai |
| Built-in resource | **Quan ly tap trung**, nhieu skill dung chung 1 resource | Can agent tuan thu (khong enforce duoc 100%) |
| Server-side enforce | Dam bao 100% | Phuc tap, can middleware |

**Luu y quan trong**: Resource chi la **chi thi cho agent doc** — agent co the khong tuan thu. Voi skill nguy hiem, nen ket hop:
- Resource (huong dan) + Group filter (chi cap tools an toan) + Server-side validation (enforce that)

---

## 5. Module Test (Passive Observer)

### 5.1 MCPHub da co san nhung gi?

Activity logging (`activityLoggingService.ts`) da ghi lai moi tool call:

```typescript
// Du lieu MCPHub DA LOG cho moi tool call:
{
  timestamp: Date,        // Thoi diem goi
  server: string,         // Server nao xu ly
  tool: string,           // Tool nao duoc goi
  duration: number,       // Thoi gian (ms)
  status: 'success'|'error',
  input: string,          // Arguments (JSON)
  output: string,         // Ket qua (JSON)
  group: string,          // Group nao
  username: string,       // User nao
  sourceIp: string,       // IP nao
  errorMessage?: string   // Loi (neu co)
}
```

Da co san: filter theo server/tool/group/user/time, phan trang, thong ke (totalCalls, successCount, errorCount, avgDuration).

### 5.2 Can bo sung gi?

Hien tai activity log ghi **tung tool call roi rac**, khong nhom theo session/test run.
Can them khai niem **Test Session** de nhom cac interactions cua 1 lan test lai voi nhau.

### 5.3 Test Session — thiet ke

```typescript
interface TestSession {
  id: string;                      // UUID
  skillName: string;               // Skill duoc test
  group: string;                   // Group (tool pool)
  agentName?: string;              // Agent nao (user tu dien: "Claude Code", "Cursor", "GPT"...)
  agentVersion?: string;           // Phien ban agent
  startedBy: string;               // Admin nao tao test
  startTime: Date;
  endTime?: Date;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  notes?: string;                  // Ghi chu cua admin

  // Thong ke (tinh tu activity logs)
  stats?: TestSessionStats;
}

interface TestSessionStats {
  totalToolCalls: number;          // Tong so tool calls
  successCount: number;            // So thanh cong
  errorCount: number;              // So loi
  totalDuration: number;           // Tong thoi gian (ms)
  avgToolDuration: number;         // Trung binh moi tool call (ms)
  uniqueToolsUsed: string[];       // Danh sach tools da dung
  promptsRead: string[];           // Skills/prompts agent da doc
  resourcesRead: string[];        // Resources agent da doc
  toolBreakdown: {                 // Chi tiet tung tool
    tool: string;
    count: number;
    avgDuration: number;
    successRate: number;
  }[];
}
```

### 5.4 Cach lien ket Test Session voi Activity Logs

Activity log da co `group` + `username` + `timestamp`. De nhom theo session:

**Phuong an: Them `sessionId` vao IActivity**

```typescript
// Mo rong IActivity hien tai:
interface IActivity {
  // ... cac field hien tai ...
  testSessionId?: string;         // Lien ket voi test session (neu co)
}
```

Khi admin tao test session tren UI:
1. MCPHub tao TestSession, tra ve `sessionId`
2. Agent connect vao MCPHub qua group duoc chi dinh
3. MCPHub nhan dien requests tu session nay (dua tren group + username + thoi gian)
   va gan `testSessionId` vao activity log
4. Khi agent xong, admin bam "End Test" hoac tu dong timeout

### 5.5 Nhan dien test session tu activity logs

MCPHub khong dieu khien agent, vay lam sao biet activity nao thuoc test session nao?

**Cach 1: Theo thoi gian + group + user**
```
Test session: { group: "devops-tools", startedBy: "admin", startTime: T1 }
=> Moi activity co group="devops-tools", username="admin", timestamp >= T1 va < endTime
   => thuoc test session nay
```
Don gian, nhung co the trung khi nhieu nguoi test cung group cung luc.

**Cach 2: Dung MCP session ID (chinh xac hon)**
MCPHub da co `sessionId` cho moi MCP connection. Khi admin bat dau test:
1. Admin chon skill + group -> MCPHub tao TestSession
2. MCPHub tra ve connection URL co gan sessionId (vd: /sse?sessionId=xxx&testSession=yyy)
3. Agent connect vao URL nay
4. Moi tool call tu connection nay se tu dong gan voi test session
=> Chinh xac 100%, khong trung.

**De xuat: Cach 2** — dung MCP sessionId de lien ket.

### 5.6 Testing UI — 3-Panel Layout

#### Thiet ke: 1 man hinh, 4 vung (kieu IDE)

Testing UI su dung layout chia trai/phai, moi ben chia tren/duoi:
- **Trai**: INPUT (tren) + OUTPUT (duoi)
- **Phai**: LOG MONITOR (tren) + HISTORY (duoi)

```
+-------- LEFT (38%) --------+------------- RIGHT (62%) ---------------+
|                             |                                         |
|  INPUT                      |  LOG MONITOR                            |
|  ~~~~~~~~                   |  ~~~~~~~~~~~                            |
|  Skill:  [deploy-service v] |  10:30:01 PROMPT deploy-service        |
|  Agent:  [Claude Opus    v] |  10:30:02 RESOURCE deploy-rules        |
|    (dropdown, khong nhap)   |  10:30:05 TOOL docker-exec  520ms OK   |
|  Arguments:                 |  10:30:06 TOOL health-check 180ms OK   |
|    service: [api-gateway ]  |  10:30:08 TOOL docker-exec  480ms OK   |
|    env:     [staging     ]  |  10:30:09 TOOL health-check 200ms ERR  |
|  Notes: [optional...     ]  |    > Health check failed - timeout     |
|                             |  10:30:12 TOOL health-check 160ms OK   |
|  [Run Test]  Status: DONE   |  ...                                    |
|                             |  [Auto-scroll]  [Collapse]  [Export]   |
+-----------------------------+----------------------------------------+
|                             |                                         |
|  OUTPUT                     |  HISTORY of: Claude Opus                |
|  ~~~~~~                     |  ~~~~~~~~~~~~~~~~~~~~~~~~               |
|  Tool Calls: 8   Succ: 87% |  #12 deploy-service  87.5%  2m15s  [>] |
|  Duration: 2m15s Avg: 340ms |  #09 code-review     100%   1m20s      |
|  Est. Tokens: ~1.2k        |  #07 deploy-service  92%    2m05s      |
|                             |                                         |
|  TOOL BREAKDOWN             |  Click session -> load log + output    |
|  docker-exec  3x  520ms    |                                         |
|  ████████████████████  100% |                                         |
|  health-check 3x  180ms    |                                         |
|  ████████████░░░░░░░░   67% |                                         |
|  k8s-apply    2x  290ms    |                                         |
|  ████████████████████  100% |                                         |
|                             |                                         |
+-----------------------------+-----------------------------------------+
```

#### Agent dropdown

- Agent la **dropdown co san**, khong cho nhap ten moi
- Gop version vao ten: "Claude Opus", "Claude Haiku", "Cursor", "GPT-4o"...
- Danh sach agent **tam thoi hardcode** trong frontend
- Sau nay nghien cuu them cach quan ly (co the tao trang Agent Management rieng)

#### Chi tiet tung panel

**INPUT (tren-trai):**
- Dropdown chon Skill (chi type=skill), auto-fill group + resources + arguments
- Dropdown chon Agent (danh sach co san, gop luon version)
- Nhap Arguments tu skill template
- Notes (optional)
- Nut [Run Test] tao session va bat dau quan sat
- Hien thi Status (Running/Completed/Failed) + nut [Stop] khi dang chay

**LOG MONITOR (tren-phai, ~60% chieu cao):**
- Hien thi real-time moi interaction di qua MCPHub (prompts/get, resources/read, tools/call)
- Color-coded: PROMPT=tim, RESOURCE=cam, TOOL OK=xanh, TOOL ERROR=do
- Moi entry co the click expand de xem input/output JSON chi tiet
- Auto-scroll (giong terminal), co toggle de pause/resume
- [Collapse] dong tat ca expanded entries, [Export] xuat JSON

**OUTPUT (duoi-trai):**
- Tu dong cap nhat khi agent chay xong (hoac real-time update tung metric)
- Summary: total tool calls, success rate, errors, duration, avg tool time
- Estimated MCP tokens (uoc tinh tu tool I/O size, ghi ro la khong chinh xac)
- Tool Breakdown: moi tool co mini progress bar the hien success rate
- Compact — chi hien so lieu, khong can timeline (timeline da o Log Monitor)

**HISTORY (duoi-phai, ~40% chieu cao):**
- Tu dong loc theo agent dang chon trong Input
- Hien thi danh sach sessions cu cua agent do: skill name, success rate, duration
- Click 1 session -> load log cua session do len Log Monitor + stats len Output
- Giup admin review nhanh performance cua 1 agent cu the
- Chua co tinh nang so sanh side-by-side (them sau neu can)

#### Vi du flow su dung

```
1. Admin vao trang Testing
2. Chon skill "deploy-service" -> Group/Arguments/Resources tu dong fill
3. Chon agent "Claude Opus" tu dropdown
4. Bam [Run Test] -> Status: RUNNING
5. Log Monitor bat dau hien:
   - PROMPT deploy-service (args filled)
   - RESOURCE deploy-rules
   - TOOL docker-exec ... OK
   - TOOL health-check ... ERROR (dong do, expand xem chi tiet)
   - TOOL health-check ... OK (retry thanh cong)
   - ...
6. Agent xong -> Status: COMPLETED
7. Output panel hien summary: 8 calls, 87.5% success, 2m15s
8. History panel hien cac session cu cua "Claude Opus"
9. Click session #07 -> xem log + output cua lan test truoc
```

### 5.7 Ve Token — MCPHub khong the track

MCPHub **khong thay** LLM calls (agent <-> LLM la kenh rieng).
Nhung co the **uoc tinh gian tiep**:

| Chi so | Cach tinh | Do chinh xac |
|--------|-----------|--------------|
| Tool input tokens | Dem ky tu input JSON / 4 | Thap (chi la phan nho) |
| Tool output tokens | Dem ky tu output JSON / 4 | Thap |
| Tong MCP tokens | input + output cua tat ca interactions | Chi la phan tool, khong co reasoning |

**Ket luan**: Khong the track token chinh xac trong huong Passive Observer.
Neu can token that, admin phai tu xem tren dashboard cua LLM provider (OpenAI usage, Anthropic console...).

MCPHub co the ghi truong `estimatedTokens` nhu tham khao, nhung phai ghi ro la uoc tinh.

---

## 6. Vi du kich ban su dung

### Kich ban 1: Code Review Agent
```
Skill:
  name: "code-review"
  type: "skill"
  group: "code-tools"          # Group gom: git-diff, lint, test-runner
  template: "Review code thay doi gan nhat. Chay lint va test truoc khi ket luan."
  resources: []                 # Khong can safety resource — chi doc, khong nguy hiem

Agent connect vao group "code-tools" -> doc skill -> chay lint -> chay test -> tra ket qua
```

### Kich ban 2: Deploy Agent (nguy hiem)
```
Skill:
  name: "deploy-service"
  type: "skill"
  group: "devops-tools"        # Group gom: docker-exec, k8s-apply, health-check
  template: "Deploy {{service}} len {{env}}. Doc resource://agent/deploy-rules truoc."
  resources: ["resource://agent/deploy-rules", "resource://agent/execution-environment"]

Safety Resource:
  uri: "resource://agent/deploy-rules"
  type: "safety"
  content: "Chi chay trong container. Rollback neu fail..."

Agent connect vao group "devops-tools" -> doc skill -> doc safety rules -> thuc thi trong container
```

### Kich ban 3: Database Cleanup Agent (rat nguy hiem)
```
Skill:
  name: "db-cleanup"
  type: "skill"
  group: "db-tools"            # Group gom: sql-query, backup, restore
  template: "Don dep data cu hon {{days}} ngay. BAT BUOC doc resource://agent/dangerous-ops."
  resources: ["resource://agent/dangerous-ops", "resource://agent/execution-environment"]

Group "db-tools":
  tools: ["sql-query", "backup"]   # KHONG co "sql-exec-raw" — da filter o group level

Agent connect vao group "db-tools" -> chi co tools an toan -> doc safety rules -> thuc thi trong sandbox
```

### Kich ban 4: Test va so sanh agents
```
Admin muon test skill "deploy-service" voi nhieu agent khac nhau:

1. Tao Test Session #1: skill=deploy-service, agent=Claude Code
   -> Agent connect, chay skill, MCPHub log tat ca
   -> Ket qua: 8 tool calls, 2m15s, 87.5% success

2. Tao Test Session #2: skill=deploy-service, agent=Cursor
   -> Agent connect, chay skill, MCPHub log tat ca
   -> Ket qua: 12 tool calls, 3m40s, 75% success

3. Xem so sanh tren UI -> quyet dinh agent nao phu hop nhat cho skill nay
```

---

## 7. Anh huong den code hien tai

### Files can sua

| File | Thay doi |
|------|---------|
| `src/types/index.ts` | Them `type`, `group`, `resources`, `tags` vao BuiltinPrompt |
|                        | Them `type`, `scope`, `linkedSkills` vao BuiltinResource |
|                        | Them interface TestSession, TestSessionStats |
|                        | Them `testSessionId?` vao IActivity |
| `src/db/entities/BuiltinPrompt.ts` | Them columns moi |
| `src/db/entities/BuiltinResource.ts` | Them columns moi |
| `src/controllers/builtinPromptController.ts` | Validation: khi type=skill, group bat buoc |
| `src/services/mcpService.ts` | `handleGetPromptRequest`: khi type=skill, inject resource URIs vao response |
|                                | Log `testSessionId` vao activity khi co |
| `src/services/activityLoggingService.ts` | Them `testSessionId` vao logToolCall params |
| `frontend/src/pages/PromptsPage.tsx` | UI tao/edit skill voi group selector + resource links |

### Files moi can tao

| File | Muc dich |
|------|---------|
| `src/db/entities/TestSession.ts` | Entity luu tru test session |
| `src/db/repositories/TestSessionRepository.ts` | CRUD test sessions |
| `src/dao/TestSessionDao.ts` | DAO interface + implementation |
| `src/controllers/testSessionController.ts` | API: tao/xem/ket thuc test session |
| `src/services/testSessionService.ts` | Logic: tao session, tinh stats tu activity logs |
| `frontend/src/pages/TestPage.tsx` | UI: tao test, xem timeline, so sanh |

### Khong anh huong

- Server connection/proxy logic
- Group management logic
- Tool execution pipeline (chi them 1 field vao log)
- Auth/user system

---

## 8. Phan chia Phase

### Phase 1: Mo rong Schema
- Them field moi vao BuiltinPrompt (type, group, resources, tags)
- Them field moi vao BuiltinResource (type, scope, linkedSkills)
- Migration DB
- `type: 'template'` (default) — backward compatible, khong break gi

### Phase 2: Skill + Resource Linking
- Khi `prompts/get` voi type=skill: inject danh sach resource URIs vao response
  de agent biet can doc nhung resource nao
- Validation: group phai ton tai, resource URIs phai hop le
- UI: skill editor voi group dropdown + resource multi-select

### Phase 3: Test Session + Observer
- Tao TestSession entity + DAO + controller
- Them `testSessionId` vao IActivity
- API: POST /test-sessions (tao), GET /test-sessions/:id (xem), PATCH (ket thuc)
- Logic: lien ket activity logs voi test session qua MCP sessionId
- Tinh stats tu activity logs: totalToolCalls, duration, breakdown...

### Phase 4: Testing UI (4-vung Layout)
- Layout 4 vung: Input (tren-trai), Output (duoi-trai), Log Monitor (tren-phai), History (duoi-phai)
- Input: dropdown Skill + dropdown Agent (hardcode, gop version), fill arguments
- Log Monitor: real-time stream, color-coded, expand chi tiet, auto-scroll
- Output: summary stats, tool breakdown voi mini bar charts, estimated MCP tokens
- History: loc theo agent dang chon, click session cu de xem lai log + output

### Phase 5: Safety Resources + Container Integration
- Tao bo safety resource mau (execution-environment, deploy-rules, dangerous-ops)
- Tich hop voi Docker: resource co the chua container config thuc te
- Test voi agent that: agent doc skill -> doc resource -> thuc thi dung trong container

---

## 9. Van de can luu y

### Agent co the khong tuan thu resource
- Resource chi la text huong dan — agent doc nhung co the bo qua.
- **Giai phap**: ket hop 3 lop:
  1. **Resource** (soft): huong dan agent
  2. **Group filter** (hard): chi cap tools an toan — agent khong the goi tool ngoai group
  3. **Server-side** (hard): MCP server tu choi lenh khong hop le (vd: docker server chi chap nhan container ID trong whitelist)

### Token khong the track chinh xac
- MCPHub chi thay MCP interactions (tool calls, prompt reads, resource reads).
- Token LLM la giua agent va LLM provider — MCPHub khong thay.
- Co the uoc tinh tu tool input/output size, nhung chi la tham khao.
- Neu can token chinh xac, admin xem dashboard cua LLM provider.

### Backward compatible
- `type` default = `'template'` — tat ca built-in prompt hien tai van hoat dong
- `type` default = `'static'` cho resource — khong anh huong resource hien tai
- Client cu goi `prompts/get` van nhan text nhu cu
- Activity log them 1 field optional `testSessionId` — khong anh huong log hien tai
