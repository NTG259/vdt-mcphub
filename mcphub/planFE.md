# Plan FE: Giao dien Agent Skills & Testing

## 1. Tong quan thay doi navigation

```
Sidebar hien tai:                    Sidebar moi:
+-- Dashboard                        +-- Dashboard
+-- Servers                          +-- Servers
+-- Groups                           +-- Groups
+-- Prompts        <-- doi ten -->   +-- Skills          (doi tu Prompts)
+-- Resources                        +-- Resources
+-- Users                            +-- Users
+-- Market                           +-- Market
+-- Logs                             +-- Logs
+-- Activity                         +-- Activity
+-- Settings                         +-- Testing          (MOI)
                                     +-- Settings
```

Route moi: `/testing` --> TestingPage

---

## 2. Trang Skills (doi tu PromptsPage)

### 2.1 Danh sach Skills

```
+------------------------------------------------------------------+
| Skills                                              [+ New Skill] |
+------------------------------------------------------------------+
| Filter: [All Types v]  [All Groups v]  [All Tags v]  [Search...] |
+------------------------------------------------------------------+
|                                                                    |
| +--------------------------------------------------------------+ |
| | # code-review                                    [skill] [ON] | |
| | Code Review Agent                                              | |
| | Review code changes, run lint and tests                        | |
| | Group: code-tools  |  Tags: review, ci                        | |
| | Resources: (none)                                              | |
| |                                    [Test] [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | # deploy-service                             [skill] [ON]     | |
| | Deploy Service Agent                                           | |
| | Deploy a service to staging or production                      | |
| | Group: devops-tools  |  Tags: devops, dangerous                | |
| | Resources: deploy-rules, execution-environment                 | |
| |                                    [Test] [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | # db-cleanup                                 [skill] [ON]     | |
| | Database Cleanup Agent                                         | |
| | Clean up old data from database                                | |
| | Group: db-tools  |  Tags: database, dangerous                 | |
| | Resources: dangerous-ops, execution-environment                | |
| |                                    [Test] [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | # greeting                                [template] [ON]     | |
| | Greeting Template                                              | |
| | Simple greeting prompt template                                | |
| | (no group - template type)                                     | |
| |                                           [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
+------------------------------------------------------------------+
```

**Ghi chu**:
- Badge `[skill]` mau xanh, `[template]` mau xam
- Tag `dangerous` hien mau do
- Nut `[Test]` chi hien voi type=skill (template khong can test)
- Bam `[Test]` -> chuyen sang trang Testing voi skill da chon

### 2.2 Form tao/edit Skill

```
+------------------------------------------------------------------+
| Create New Skill                                          [X]     |
+------------------------------------------------------------------+
|                                                                    |
| Type:        ( ) Template    (x) Skill                            |
|                                                                    |
| Name *:      [deploy-service                              ]      |
| Title:       [Deploy Service Agent                        ]      |
| Description: [Deploy a service to staging or production   ]      |
|                                                                    |
| +-- Skill Settings (hien khi type=skill) ------------------+     |
| |                                                           |     |
| | Group *:   [devops-tools          v]                      |     |
| |            (dropdown danh sach groups hien co)            |     |
| |                                                           |     |
| | Resources: [x] resource://agent/deploy-rules             |     |
| |            [x] resource://agent/execution-environment     |     |
| |            [ ] resource://agent/dangerous-ops             |     |
| |            (checkbox danh sach built-in resources)        |     |
| |                                                           |     |
| | Tags:      [devops] [dangerous] [+ Add tag]              |     |
| |                                                           |     |
| +-----------------------------------------------------------+    |
|                                                                    |
| Template *:                                                        |
| +--------------------------------------------------------------+ |
| | Ban la DevOps agent. Deploy service {{service}} len {{env}}. | |
| | Truoc khi thuc thi, doc resource://agent/deploy-rules.       | |
| | Chi su dung tools trong group devops-tools.                  | |
| |                                                              | |
| | Cac buoc:                                                    | |
| | 1. Doc safety rules                                         | |
| | 2. Kiem tra service hien tai                                 | |
| | 3. Thuc hien deploy                                         | |
| | 4. Chay health-check                                        | |
| | 5. Rollback neu fail                                        | |
| +--------------------------------------------------------------+ |
| Hint: Use {{param}} for template variables                        |
|                                                                    |
| Arguments:                                                         |
| +--------------------------------------------------------------+ |
| | Name        | Description              | Required  | [DEL]   | |
| | service     | Service name to deploy   | [x]       | [DEL]   | |
| | env         | Target environment       | [x]       | [DEL]   | |
| +--------------------------------------------------------------+ |
| [+ Add Argument]                                                  |
|                                                                    |
| Enabled:     [x] Active                                           |
|                                                                    |
|                                    [Cancel]  [Save Skill]         |
+------------------------------------------------------------------+
```

**Ghi chu**:
- Khi chon type=Template: an section "Skill Settings" (group, resources, tags)
- Khi chon type=Skill: hien section "Skill Settings", group bat buoc
- Dropdown Group lay tu API `/api/groups`
- Checkbox Resources lay tu API `/api/resources` (chi hien enabled resources)

---

## 3. Trang Testing (MOI)

### 3.1 Layout chinh

```
+------------------------------------------------------------------+
| Testing                                                           |
+------------------------------------------------------------------+
| +-- Tab: [Sessions]  [Compare]  ----------------------------+    |
|                                                                    |
| [+ New Test Session]                                              |
|                                                                    |
| Filter: [All Skills v] [All Groups v] [All Agents v] [Date v]   |
+------------------------------------------------------------------+
```

### 3.2 Tab Sessions — Danh sach test sessions

```
+------------------------------------------------------------------+
| Test Sessions                                   [+ New Session]   |
+------------------------------------------------------------------+
|                                                                    |
| +--------------------------------------------------------------+ |
| | #12  deploy-service                                           | |
| | Agent: Claude Code v1.2  |  Group: devops-tools              | |
| | By: admin  |  2026-06-22 10:30  |  Duration: 2m 15s          | |
| | Tools: 8 calls  |  Success: 87.5%  |  Status: [COMPLETED]    | |
| |                                                               | |
| | Tools used: docker-exec(3), health-check(3), k8s-apply(2)    | |
| |                                          [View] [Re-test]     | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | #11  deploy-service                                           | |
| | Agent: Cursor v0.45  |  Group: devops-tools                  | |
| | By: admin  |  2026-06-21 15:20  |  Duration: 3m 40s          | |
| | Tools: 12 calls  |  Success: 75%  |  Status: [COMPLETED]     | |
| |                                                               | |
| | Tools used: docker-exec(5), health-check(4), k8s-apply(3)    | |
| |                                          [View] [Re-test]     | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | #13  code-review                                              | |
| | Agent: Claude Code v1.2  |  Group: code-tools                | |
| | By: dev1  |  2026-06-22 11:00  |  Duration: --                | |
| | Tools: 3 calls  |  Success: 100%  |  Status: [RUNNING]       | |
| |                                                               | |
| | Tools used: git-diff(1), lint(1), test-runner(1)              | |
| |                                          [View] [Stop]        | |
| +--------------------------------------------------------------+ |
|                                                                    |
+------------------------------------------------------------------+
```

**Ghi chu**:
- Status badges: `[RUNNING]` xanh la nhap nhay, `[COMPLETED]` xanh duong, `[FAILED]` do, `[CANCELLED]` xam
- `[Re-test]` tao session moi voi cung skill + group, de so sanh
- `[Stop]` chi hien khi status=running, danh dau session ket thuc

### 3.3 Dialog tao Test Session moi

```
+------------------------------------------------------------------+
| New Test Session                                          [X]     |
+------------------------------------------------------------------+
|                                                                    |
| Skill *:        [deploy-service          v]                       |
|                 (dropdown cac skills type=skill)                  |
|                                                                    |
| +-- Auto-filled from skill ---------------------------------+    |
| | Group: devops-tools                                        |    |
| | Resources: deploy-rules, execution-environment             |    |
| | Template preview:                                          |    |
| | "Ban la DevOps agent. Deploy service {{service}}..."       |    |
| +------------------------------------------------------------+   |
|                                                                    |
| Arguments:                                                         |
| | service *:  [api-gateway                          ]             |
| | env *:      [staging                              ]             |
|                                                                    |
| Agent Name *: [Claude Code                          ]             |
|               (tu nhap — MCPHub khong quan ly agent)              |
|                                                                    |
| Agent Version:[v1.2                                 ]             |
|               (optional)                                          |
|                                                                    |
| Notes:        [Test deploy API gateway to staging   ]             |
|               (optional)                                          |
|                                                                    |
| +-- Connection Info ----------------------------------------+     |
| | Sau khi tao session, connect agent vao MCPHub:            |     |
| | URL: http://mcphub:3000/sse?group=devops-tools            |     |
| |                                                           |     |
| | MCPHub se tu dong theo doi moi tool call tu connection    |     |
| | nay va gan vao test session.                              |     |
| +-----------------------------------------------------------+    |
|                                                                    |
|                              [Cancel]  [Create & Start]           |
+------------------------------------------------------------------+
```

### 3.4 Chi tiet Test Session (bam [View])

```
+------------------------------------------------------------------+
| Test Session #12: deploy-service                                  |
+------------------------------------------------------------------+
| Agent: Claude Code v1.2  |  Group: devops-tools  |  By: admin    |
| Started: 2026-06-22 10:30:01  |  Ended: 10:32:16                 |
| Duration: 2m 15s  |  Status: [COMPLETED]                         |
| Notes: Test deploy API gateway to staging                         |
| Arguments: service=api-gateway, env=staging                       |
+------------------------------------------------------------------+
|                                                                    |
| +-- Summary ------------------------------------------------+    |
| |                                                            |    |
| |  Total Tool Calls    Success Rate    Avg Duration          |    |
| |       8                 87.5%           340ms              |    |
| |                                                            |    |
| |  Unique Tools Used   Prompts Read    Resources Read        |    |
| |       3                  1               2                 |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
| +-- Tool Breakdown -----------------------------------------+    |
| |                                                            |    |
| | Tool           | Calls | Avg Time | Success | Error       |    |
| | --------------|-------|----------|---------|-----          |    |
| | docker-exec    |   3   |  520ms   |   3     |  0          |    |
| | health-check   |   3   |  180ms   |   2     |  1          |    |
| | k8s-apply      |   2   |  290ms   |   2     |  0          |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
| +-- Timeline -----------------------------------------------+    |
| |                                                            |    |
| | 10:30:01  [PROMPT]  prompts/get("deploy-service")         |    |
| |           Args: { service: "api-gateway", env: "staging" }|    |
| |           --> Returned skill instruction (245 chars)       |    |
| |                                                            |    |
| | 10:30:02  [RESOURCE] resources/read                        |    |
| |           URI: resource://agent/deploy-rules               |    |
| |           --> Returned safety rules (180 chars)            |    |
| |                                                            |    |
| | 10:30:03  [RESOURCE] resources/read                        |    |
| |           URI: resource://agent/execution-environment      |    |
| |           --> Returned env config (120 chars)              |    |
| |                                                            |    |
| | 10:30:05  [TOOL] docker-exec                    520ms  OK |    |
| |           Server: docker-server                            |    |
| |           Input:  { container: "deploy-runner-staging",    |    |
| |                     cmd: "pull api-gateway:latest" }       |    |
| |           Output: { status: "pulled", image: "..." }      |    |
| |                                                            |    |
| | 10:30:06  [TOOL] health-check                   180ms  OK |    |
| |           Server: monitoring-server                        |    |
| |           Input:  { service: "api-gateway",                |    |
| |                     env: "staging" }                        |    |
| |           Output: { healthy: true, latency: 45 }          |    |
| |                                                            |    |
| | 10:30:08  [TOOL] docker-exec                    480ms  OK |    |
| |           Server: docker-server                            |    |
| |           Input:  { container: "deploy-runner-staging",    |    |
| |                     cmd: "deploy api-gateway" }            |    |
| |           Output: { status: "deployed", version: "2.1" }  |    |
| |                                                            |    |
| | 10:30:09  [TOOL] health-check                200ms  ERROR |    |
| |           Server: monitoring-server                        |    |
| |           Input:  { service: "api-gateway",                |    |
| |                     env: "staging" }                        |    |
| |           Output: { healthy: false, error: "timeout" }     |    |
| |           Error: Health check failed - service timeout     |    |
| |                                                            |    |
| | 10:30:12  [TOOL] health-check                   160ms  OK |    |
| |           Server: monitoring-server                        |    |
| |           Input:  { service: "api-gateway",                |    |
| |                     env: "staging" }                        |    |
| |           Output: { healthy: true, latency: 52 }          |    |
| |                                                            |    |
| | 10:30:15  [TOOL] docker-exec                    560ms  OK |    |
| |           Server: docker-server                            |    |
| |           Input:  { container: "deploy-runner-staging",    |    |
| |                     cmd: "cleanup old-version" }           |    |
| |           Output: { status: "cleaned" }                    |    |
| |                                                            |    |
| | 10:30:16  [TOOL] k8s-apply                      290ms  OK |    |
| |           Server: k8s-server                               |    |
| |           Input:  { manifest: "api-gateway-staging.yaml" } |    |
| |           Output: { applied: true, pods: 3 }              |    |
| |                                                            |    |
| | 10:30:17  [TOOL] k8s-apply                      290ms  OK |    |
| |           Server: k8s-server                               |    |
| |           Input:  { manifest: "api-gateway-ingress.yaml" } |    |
| |           Output: { applied: true }                        |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
+------------------------------------------------------------------+
```

**Ghi chu**:
- Timeline hien thi theo thoi gian, moi entry co icon mau:
  - `[PROMPT]` = tim (doc skill)
  - `[RESOURCE]` = cam (doc resource)
  - `[TOOL] ... OK` = xanh la
  - `[TOOL] ... ERROR` = do
- Moi entry co the expand/collapse de xem chi tiet input/output
- Mac dinh collapse, chi hien 1 dong tom tat

### 3.5 Tab Compare — So sanh cac lan test

```
+------------------------------------------------------------------+
| Compare Test Sessions                                             |
+------------------------------------------------------------------+
| Skill: [deploy-service v]                                        |
| Sessions: [x] #12 Claude Code  [x] #11 Cursor  [ ] #10 GPT     |
|                                              [Compare]            |
+------------------------------------------------------------------+
|                                                                    |
| +-- Overview -----------------------------------------------+    |
| |                                                            |    |
| |                | #12 Claude Code | #11 Cursor  | #10 GPT  |    |
| | ---------------|----------------|-------------|---------- |    |
| | Duration       | 2m 15s         | 3m 40s      | 1m 50s   |    |
| | Tool calls     | 8              | 12          | 6        |    |
| | Success rate   | 87.5%          | 75%         | 100%     |    |
| | Errors         | 1              | 3           | 0        |    |
| | Unique tools   | 3              | 3           | 2        |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
| +-- Tool Usage Chart (bar chart) ---------------------------+    |
| |                                                            |    |
| | docker-exec:                                               |    |
| |   #12  ███████████  3 calls                                |    |
| |   #11  █████████████████  5 calls                          |    |
| |   #10  ███████  2 calls                                    |    |
| |                                                            |    |
| | health-check:                                              |    |
| |   #12  ███████████  3 calls                                |    |
| |   #11  █████████████  4 calls                              |    |
| |   #10  ███████████  3 calls                                |    |
| |                                                            |    |
| | k8s-apply:                                                 |    |
| |   #12  ███████  2 calls                                    |    |
| |   #11  ███████████  3 calls                                |    |
| |   #10  █████  1 call                                       |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
| +-- Duration Chart (bar chart) -----------------------------+    |
| |                                                            |    |
| | docker-exec avg:                                           |    |
| |   #12  ████████████████████  520ms                         |    |
| |   #11  ██████████████████████████  680ms                   |    |
| |   #10  ██████████████████  480ms                           |    |
| |                                                            |    |
| | health-check avg:                                          |    |
| |   #12  ███████  180ms                                      |    |
| |   #11  █████████████  320ms                                |    |
| |   #10  ████████  200ms                                     |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
| +-- Error Analysis -----------------------------------------+    |
| |                                                            |    |
| | #12 Claude Code (1 error):                                 |    |
| |   - health-check at 10:30:09: "service timeout"           |    |
| |     -> Agent retried 1x, resolved                         |    |
| |                                                            |    |
| | #11 Cursor (3 errors):                                     |    |
| |   - docker-exec at 15:21:30: "container not found"        |    |
| |   - health-check at 15:22:10: "service timeout"           |    |
| |   - health-check at 15:22:45: "connection refused"        |    |
| |     -> Agent did not retry, session ended with errors      |    |
| |                                                            |    |
| | #10 GPT (0 errors):                                        |    |
| |   No errors recorded.                                      |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
+------------------------------------------------------------------+
```

---

## 4. Trang Resources (bo sung UI cho Safety Resources)

### 4.1 Danh sach Resources (bo sung badge type)

```
+------------------------------------------------------------------+
| Resources                                         [+ New Resource]|
+------------------------------------------------------------------+
| Filter: [All Types v]  [Search...]                                |
+------------------------------------------------------------------+
|                                                                    |
| +--------------------------------------------------------------+ |
| | resource://agent/deploy-rules                  [safety] [ON]  | |
| | Deploy Safety Rules                                            | |
| | Scope: skill  |  Linked: deploy-service                       | |
| |                                           [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | resource://agent/execution-environment         [safety] [ON]  | |
| | Execution Environment Rules                                    | |
| | Scope: global  |  Linked: (all skills)                        | |
| |                                           [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | resource://agent/dangerous-ops                 [safety] [ON]  | |
| | Dangerous Operations Rules                                     | |
| | Scope: skill  |  Linked: db-cleanup                           | |
| |                                           [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
| +--------------------------------------------------------------+ |
| | resource://docs/api-guide                      [static] [ON]  | |
| | API Documentation                                              | |
| | (no scope — static resource)                                   | |
| |                                           [Edit] [Delete]      | |
| +--------------------------------------------------------------+ |
|                                                                    |
+------------------------------------------------------------------+
```

### 4.2 Form tao/edit Resource (bo sung fields moi)

```
+------------------------------------------------------------------+
| Create New Resource                                       [X]     |
+------------------------------------------------------------------+
|                                                                    |
| Type:          ( ) Static    (x) Safety                           |
|                                                                    |
| URI *:         [resource://agent/deploy-rules             ]      |
| Name:          [Deploy Safety Rules                       ]      |
| Description:   [Rules for safe deployment operations      ]      |
| MIME Type:     [text/plain                                ]      |
|                                                                    |
| +-- Safety Settings (hien khi type=safety) -----------------+    |
| |                                                            |    |
| | Scope:    (x) Global (ap dung cho tat ca skills)          |    |
| |           ( ) Skill  (chi cho skills duoc chon)           |    |
| |                                                            |    |
| | Linked Skills: (hien khi scope=skill)                     |    |
| |   [x] deploy-service                                      |    |
| |   [ ] db-cleanup                                           |    |
| |   [ ] code-review                                          |    |
| |                                                            |    |
| +------------------------------------------------------------+   |
|                                                                    |
| Content *:                                                         |
| +--------------------------------------------------------------+ |
| | QUY TAC DEPLOY:                                              | |
| | - Staging: tu dong, khong can approve                        | |
| | - Production: phai co approval token trong arguments         | |
| | - Moi buoc deploy phai goi health-check                      | |
| | - Neu health-check fail 3 lan -> tu dong rollback            | |
| | - Log toan bo output                                         | |
| +--------------------------------------------------------------+ |
|                                                                    |
| Enabled:       [x] Active                                         |
|                                                                    |
|                                  [Cancel]  [Save Resource]        |
+------------------------------------------------------------------+
```

---

## 5. Mock Data

### 5.1 Skills

```json
[
  {
    "id": "a1b2c3d4-0001",
    "name": "code-review",
    "title": "Code Review Agent",
    "description": "Review code changes, run lint and tests before concluding",
    "type": "skill",
    "group": "code-tools",
    "resources": [],
    "tags": ["review", "ci"],
    "template": "Ban la code reviewer. Review code thay doi gan nhat.\n1. Chay git-diff de xem thay doi\n2. Chay lint\n3. Chay test\n4. Tong ket ket qua",
    "arguments": [],
    "enabled": true
  },
  {
    "id": "a1b2c3d4-0002",
    "name": "deploy-service",
    "title": "Deploy Service Agent",
    "description": "Deploy a service to staging or production",
    "type": "skill",
    "group": "devops-tools",
    "resources": [
      "resource://agent/deploy-rules",
      "resource://agent/execution-environment"
    ],
    "tags": ["devops", "dangerous"],
    "template": "Ban la DevOps agent. Deploy service {{service}} len {{env}}.\nTruoc khi thuc thi, doc resource://agent/deploy-rules.\nChi su dung tools trong group devops-tools.\n\nCac buoc:\n1. Doc safety rules\n2. Pull image moi nhat\n3. Deploy service\n4. Chay health-check\n5. Apply k8s manifests\n6. Rollback neu fail",
    "arguments": [
      { "name": "service", "description": "Service name to deploy", "required": true },
      { "name": "env", "description": "Target environment (staging/production)", "required": true }
    ],
    "enabled": true
  },
  {
    "id": "a1b2c3d4-0003",
    "name": "db-cleanup",
    "title": "Database Cleanup Agent",
    "description": "Clean up old data from database",
    "type": "skill",
    "group": "db-tools",
    "resources": [
      "resource://agent/dangerous-ops",
      "resource://agent/execution-environment"
    ],
    "tags": ["database", "dangerous"],
    "template": "Don dep data cu hon {{days}} ngay.\nBAT BUOC doc resource://agent/dangerous-ops truoc khi thuc thi.\nChi dung tool sql-query va backup. KHONG duoc xoa truc tiep.",
    "arguments": [
      { "name": "days", "description": "Delete data older than N days", "required": true }
    ],
    "enabled": true
  },
  {
    "id": "a1b2c3d4-0004",
    "name": "greeting",
    "title": "Greeting Template",
    "description": "Simple greeting prompt template",
    "type": "template",
    "template": "Hello {{name}}, welcome to {{company}}!",
    "arguments": [
      { "name": "name", "description": "User name", "required": true },
      { "name": "company", "description": "Company name", "required": false }
    ],
    "enabled": true
  }
]
```

### 5.2 Safety Resources

```json
[
  {
    "id": "r1r2r3r4-0001",
    "uri": "resource://agent/deploy-rules",
    "name": "Deploy Safety Rules",
    "description": "Rules for safe deployment operations",
    "type": "safety",
    "scope": "skill",
    "linkedSkills": ["deploy-service"],
    "mimeType": "text/plain",
    "content": "QUY TAC DEPLOY:\n- Staging: tu dong, khong can approve\n- Production: phai co approval token trong arguments\n- Moi buoc deploy phai goi health-check\n- Neu health-check fail 3 lan -> tu dong rollback\n- Log toan bo output",
    "enabled": true
  },
  {
    "id": "r1r2r3r4-0002",
    "uri": "resource://agent/execution-environment",
    "name": "Execution Environment Rules",
    "description": "Container execution environment constraints",
    "type": "safety",
    "scope": "global",
    "linkedSkills": [],
    "mimeType": "text/plain",
    "content": "MOI TRUONG THUC THI:\n- Tat ca lenh phai chay trong Docker container\n- Container image: mcphub/agent-sandbox:latest\n- Khong mount host filesystem\n- Network: chi truy cap duoc internal services\n- Moi session tao container moi, xoa sau khi xong",
    "enabled": true
  },
  {
    "id": "r1r2r3r4-0003",
    "uri": "resource://agent/dangerous-ops",
    "name": "Dangerous Operations Rules",
    "description": "Constraints for dangerous database operations",
    "type": "safety",
    "scope": "skill",
    "linkedSkills": ["db-cleanup"],
    "mimeType": "text/plain",
    "content": "THAO TAC NGUY HIEM:\n- DELETE, DROP, TRUNCATE: chi thuc thi tren container sandbox\n- Phai co argument confirm=true\n- Timeout toi da: 30s\n- Output phai duoc log truoc khi thuc thi",
    "enabled": true
  },
  {
    "id": "r1r2r3r4-0004",
    "uri": "resource://docs/api-guide",
    "name": "API Documentation",
    "description": "General API documentation",
    "type": "static",
    "mimeType": "text/markdown",
    "content": "# API Guide\n\nThis is the API documentation...",
    "enabled": true
  }
]
```

### 5.3 Test Sessions

```json
[
  {
    "id": "ts-0012",
    "skillName": "deploy-service",
    "group": "devops-tools",
    "agentName": "Claude Code",
    "agentVersion": "v1.2",
    "startedBy": "admin",
    "startTime": "2026-06-22T10:30:01Z",
    "endTime": "2026-06-22T10:32:16Z",
    "status": "completed",
    "notes": "Test deploy API gateway to staging",
    "arguments": { "service": "api-gateway", "env": "staging" },
    "stats": {
      "totalToolCalls": 8,
      "successCount": 7,
      "errorCount": 1,
      "totalDuration": 2700,
      "avgToolDuration": 340,
      "uniqueToolsUsed": ["docker-exec", "health-check", "k8s-apply"],
      "promptsRead": ["deploy-service"],
      "resourcesRead": [
        "resource://agent/deploy-rules",
        "resource://agent/execution-environment"
      ],
      "toolBreakdown": [
        { "tool": "docker-exec", "count": 3, "avgDuration": 520, "successRate": 100 },
        { "tool": "health-check", "count": 3, "avgDuration": 180, "successRate": 66.7 },
        { "tool": "k8s-apply", "count": 2, "avgDuration": 290, "successRate": 100 }
      ]
    }
  },
  {
    "id": "ts-0011",
    "skillName": "deploy-service",
    "group": "devops-tools",
    "agentName": "Cursor",
    "agentVersion": "v0.45",
    "startedBy": "admin",
    "startTime": "2026-06-21T15:20:00Z",
    "endTime": "2026-06-21T15:23:40Z",
    "status": "completed",
    "notes": "Test deploy with Cursor agent",
    "arguments": { "service": "api-gateway", "env": "staging" },
    "stats": {
      "totalToolCalls": 12,
      "successCount": 9,
      "errorCount": 3,
      "totalDuration": 5400,
      "avgToolDuration": 450,
      "uniqueToolsUsed": ["docker-exec", "health-check", "k8s-apply"],
      "promptsRead": ["deploy-service"],
      "resourcesRead": [
        "resource://agent/deploy-rules",
        "resource://agent/execution-environment"
      ],
      "toolBreakdown": [
        { "tool": "docker-exec", "count": 5, "avgDuration": 680, "successRate": 80 },
        { "tool": "health-check", "count": 4, "avgDuration": 320, "successRate": 50 },
        { "tool": "k8s-apply", "count": 3, "avgDuration": 290, "successRate": 100 }
      ]
    }
  },
  {
    "id": "ts-0013",
    "skillName": "code-review",
    "group": "code-tools",
    "agentName": "Claude Code",
    "agentVersion": "v1.2",
    "startedBy": "dev1",
    "startTime": "2026-06-22T11:00:00Z",
    "endTime": null,
    "status": "running",
    "notes": "Testing code review skill",
    "arguments": {},
    "stats": {
      "totalToolCalls": 3,
      "successCount": 3,
      "errorCount": 0,
      "totalDuration": 850,
      "avgToolDuration": 283,
      "uniqueToolsUsed": ["git-diff", "lint", "test-runner"],
      "promptsRead": ["code-review"],
      "resourcesRead": [],
      "toolBreakdown": [
        { "tool": "git-diff", "count": 1, "avgDuration": 150, "successRate": 100 },
        { "tool": "lint", "count": 1, "avgDuration": 300, "successRate": 100 },
        { "tool": "test-runner", "count": 1, "avgDuration": 400, "successRate": 100 }
      ]
    }
  }
]
```

### 5.4 Timeline Events (cho session #12)

```json
[
  {
    "timestamp": "2026-06-22T10:30:01Z",
    "type": "prompt",
    "name": "deploy-service",
    "input": { "service": "api-gateway", "env": "staging" },
    "output": "Ban la DevOps agent. Deploy service api-gateway len staging...",
    "duration": null
  },
  {
    "timestamp": "2026-06-22T10:30:02Z",
    "type": "resource",
    "name": "resource://agent/deploy-rules",
    "input": null,
    "output": "QUY TAC DEPLOY: ...",
    "duration": null
  },
  {
    "timestamp": "2026-06-22T10:30:03Z",
    "type": "resource",
    "name": "resource://agent/execution-environment",
    "input": null,
    "output": "MOI TRUONG THUC THI: ...",
    "duration": null
  },
  {
    "timestamp": "2026-06-22T10:30:05Z",
    "type": "tool",
    "name": "docker-exec",
    "server": "docker-server",
    "input": { "container": "deploy-runner-staging", "cmd": "pull api-gateway:latest" },
    "output": { "status": "pulled", "image": "api-gateway:2.1.0" },
    "duration": 520,
    "status": "success"
  },
  {
    "timestamp": "2026-06-22T10:30:06Z",
    "type": "tool",
    "name": "health-check",
    "server": "monitoring-server",
    "input": { "service": "api-gateway", "env": "staging" },
    "output": { "healthy": true, "latency": 45 },
    "duration": 180,
    "status": "success"
  },
  {
    "timestamp": "2026-06-22T10:30:08Z",
    "type": "tool",
    "name": "docker-exec",
    "server": "docker-server",
    "input": { "container": "deploy-runner-staging", "cmd": "deploy api-gateway" },
    "output": { "status": "deployed", "version": "2.1.0" },
    "duration": 480,
    "status": "success"
  },
  {
    "timestamp": "2026-06-22T10:30:09Z",
    "type": "tool",
    "name": "health-check",
    "server": "monitoring-server",
    "input": { "service": "api-gateway", "env": "staging" },
    "output": { "healthy": false, "error": "timeout" },
    "duration": 200,
    "status": "error",
    "errorMessage": "Health check failed - service timeout"
  },
  {
    "timestamp": "2026-06-22T10:30:12Z",
    "type": "tool",
    "name": "health-check",
    "server": "monitoring-server",
    "input": { "service": "api-gateway", "env": "staging" },
    "output": { "healthy": true, "latency": 52 },
    "duration": 160,
    "status": "success"
  },
  {
    "timestamp": "2026-06-22T10:30:15Z",
    "type": "tool",
    "name": "docker-exec",
    "server": "docker-server",
    "input": { "container": "deploy-runner-staging", "cmd": "cleanup old-version" },
    "output": { "status": "cleaned" },
    "duration": 560,
    "status": "success"
  },
  {
    "timestamp": "2026-06-22T10:30:16Z",
    "type": "tool",
    "name": "k8s-apply",
    "server": "k8s-server",
    "input": { "manifest": "api-gateway-staging.yaml" },
    "output": { "applied": true, "pods": 3 },
    "duration": 290,
    "status": "success"
  },
  {
    "timestamp": "2026-06-22T10:30:17Z",
    "type": "tool",
    "name": "k8s-apply",
    "server": "k8s-server",
    "input": { "manifest": "api-gateway-ingress.yaml" },
    "output": { "applied": true },
    "duration": 290,
    "status": "success"
  }
]
```
