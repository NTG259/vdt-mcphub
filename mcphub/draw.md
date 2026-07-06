# Kiến trúc backend — vị trí các layer

```mermaid
flowchart TB
    Admin["Admin / Frontend"]

    subgraph L1["HTTP Layer"]
        Route["Route"]
        MW["Middleware"]
    end

    subgraph L2["Controller Layer"]
        Controller["Controller"]
    end

    subgraph L3["Service Layer"]
        CoreServices["Service"]

        subgraph L3a["Testing sub-layer"]
            TestService["TestSessionService\n(điều phối 1 phiên test)"]
            Caller["Agent Caller"]
            Runner["Tool Dispatcher"]
            SandboxPool["Sandbox Pool"]
        end

        MCPLayer["MCP Layer"]
    end

    subgraph L4["DAO Layer"]
        DAO["DAO\n(TestSessionDao, GroupDao,\nBuiltinPromptDao, ...)"]
    end

    subgraph L5["Data Layer"]
        DB[("Database")]
    end

    subgraph EXT["External Systems"]
        LLM["Model"]
        GooseProc["Agent Process"]
        LXD["Sandbox\n(LXD)"]
        MCPServers["MCP-Server"]
    end

    Admin --> L1
    L1 --> L2
    L2 --> L3
    CoreServices --> L4
    TestService --> L4
    L4 --> L5

    TestService --> Caller
    TestService --> Runner
    TestService --> SandboxPool
    Caller --> LLM
    Caller --> GooseProc
    Runner --> MCPLayer
    Runner --> SandboxPool
    MCPLayer --> MCPServers
    SandboxPool --> LXD
    GooseProc -.->|"tự kết nối lại"| L1
```

| Service | Trách nhiệm |
|---|---|
| Server Management | CRUD server/group |
| Skill Management | CRUD skill/template |
| Resource Management | CRUD tài nguyên tri thức |
| Sandbox Management | Cấp/thu hồi container |
| Testing Orchestration | Điều phối phiên test |
| MCP Gateway | Cầu nối MCP server thật (dùng chung mọi luồng) |

## Vị trí và trách nhiệm từng layer

| Layer | Nằm ở đâu trong hệ thống | Trách nhiệm |
|---|---|---|
| **HTTP Layer** (Route + Middleware) | Cửa vào duy nhất từ Frontend | Nhận request, xác thực, gắn context người dùng |
| **Controller Layer** | Ngay dưới HTTP Layer | Validate input, gọi đúng Service, không chứa logic nghiệp vụ |
| **Service Layer** | Tầng giữa, là "não" của hệ thống | Xử lý nghiệp vụ; riêng use case testing có thêm **Testing sub-layer** (điều phối phiên test, gọi model/agent, phân phối lệnh gọi tool, quản lý sandbox) |
| **MCP Layer** | Nằm trong Service Layer, dùng chung cho cả luồng testing lẫn luồng dùng thật | Cầu nối duy nhất từ backend ra các MCP server thật |
| **DAO Layer** | Dưới Service Layer | Trừu tượng hóa truy xuất dữ liệu, không quan tâm nguồn dữ liệu là gì |
| **Data Layer** | Tầng thấp nhất trong backend | Nơi lưu trữ thật (Database hoặc file JSON) |
| **External Systems** | Ngoài ranh giới backend | Dịch vụ LLM, tiến trình Agent tự chủ, MCP server thật, hạ tầng container cô lập — backend chỉ gọi ra chứ không quản lý trực tiếp |

Điểm đáng chú ý về vị trí: **Testing sub-layer** nằm lồng trong Service Layer (không phải một layer ngang hàng riêng biệt) vì nó vẫn dùng lại DAO Layer và MCP Layer sẵn có; nó chỉ thêm các thành phần điều phối agent/sandbox đặc thù cho việc kiểm thử. Agent tự chủ (Goose) là ngoại lệ duy nhất "vòng ra ngoài" rồi quay lại vào đúng HTTP Layer như một client bình thường, thay vì được gọi trực tiếp trong nội bộ Service Layer.

## Giải thích chi tiết từng layer (theo thứ tự sơ đồ)

**1. HTTP Layer (Route + Middleware)**
Là cửa vào duy nhất từ Frontend. Route định nghĩa endpoint nào nhận request nào; Middleware chạy trước khi request tới Controller để xác thực người dùng (chỉ admin mới được gọi API testing), gắn context (user hiện tại), xử lý ngôn ngữ... Lớp này không biết gì về nghiệp vụ, chỉ làm nhiệm vụ gác cổng và chuẩn hóa request.

**2. Controller Layer**
Nhận request đã qua Middleware, kiểm tra dữ liệu đầu vào hợp lệ hay không (model/skill/group tồn tại, đúng loại, đang bật...). Nếu hợp lệ thì gọi đúng Service tương ứng và trả response về cho Admin. Controller không tự xử lý nghiệp vụ, không tự quyết định agent chạy thế nào — nó chỉ là lớp kiểm tra và chuyển tiếp.

**3. Service Layer**
Là "não" xử lý nghiệp vụ chính. Với các domain khác thì đây là các Service nghiệp vụ chung. Riêng cho use case testing, bên trong Service Layer có thêm một **Testing sub-layer** gồm:
- **TestSessionService**: điều phối toàn bộ vòng đời một phiên test — tạo phiên, nạp kịch bản, quyết định chạy theo kiểu agent nào, theo dõi vòng lặp, tổng hợp kết quả pass/fail.
- **Agent Caller**: gọi ra "bộ não" LLM bên ngoài để agent suy nghĩ bước tiếp theo (hoặc khởi chạy tiến trình agent tự chủ).
- **Tool Dispatcher**: nhận yêu cầu gọi tool từ agent, quyết định tool đó nên chạy ở sandbox hay ở MCP server thật.
- **Sandbox Pool**: quản lý việc mượn/trả container cô lập cho phiên test.

**4. MCP Layer**
Nằm trong Service Layer nhưng dùng chung cho mọi luồng (cả testing lẫn luồng người dùng thật dùng Group bình thường) — là cầu nối duy nhất từ backend ra các MCP server thật. Tool Dispatcher không tự gọi MCP server, mà luôn đi qua lớp này.

**5. DAO Layer**
Nằm ngay dưới Service Layer. Trừu tượng hóa việc đọc/ghi dữ liệu (TestSessionDao, GroupDao, BuiltinPromptDao...) mà không quan tâm dữ liệu thật sự nằm ở đâu — Service chỉ gọi DAO, không biết là DB hay file JSON.

**6. Data Layer**
Tầng thấp nhất trong backend, là nơi lưu trữ thật (Database hoặc file JSON), do DAO Layer che giấu chi tiết truy cập.

**7. External Systems (ngoài ranh giới backend)**
Không thuộc backend, chỉ được gọi ra từ bên trong: dịch vụ LLM (trả lời/suy luận), tiến trình Agent tự chủ (Goose — chạy độc lập rồi tự kết nối ngược lại HTTP Layer như một client bình thường), MCP server thật (nơi tool thực sự chạy), và hạ tầng container cô lập LXD (nơi Sandbox Pool thực sự tạo/khôi phục container).

## Kịch bản chạy minh họa (theo đúng sơ đồ)

Bối cảnh: Admin muốn kiểm thử Group `crm-tools` bằng skill `tra-cuu-khach-hang`, chọn model `llama3` (không phải Goose), tính năng sandbox đang bật.

1. **Admin / Frontend** — Admin chọn Model = `llama3`, Group = `crm-tools`, Skill = `tra-cuu-khach-hang`, bấm "Chạy".

2. **HTTP Layer** — Request `POST /testing/sessions` đi qua Route, Middleware xác thực token và xác nhận user hiện tại có quyền admin. Nếu không phải admin, bị chặn ngay tại đây, không đi tiếp.

3. **Controller Layer** — Kiểm tra `llama3` có trong danh sách model kiểm thử và đang bật; tra `BuiltinPromptDao` (qua **DAO Layer**) xem skill `tra-cuu-khach-hang` có tồn tại, đúng loại "skill", đang bật; tra `GroupDao` xem group `crm-tools` có tồn tại và Admin có quyền truy cập. Thiếu một điều kiện là từ chối ngay, không tạo phiên.

4. **Service Layer → TestSessionService** — Tạo bản ghi phiên mới trạng thái `queued`, ghi qua **DAO Layer** xuống **Data Layer**. Controller nhận lại phiên này và trả response 201 cho Admin ngay lập tức — Admin không phải chờ.

5. **Service Layer → TestSessionService (chạy nền)** — Đồng thời, TestSessionService tự chạy tiếp ở nền: đọc lại nội dung skill + tài nguyên tri thức đính kèm (qua **DAO Layer**), ghép thành ngữ cảnh, chuyển phiên sang trạng thái `running`.

6. **Service Layer → Sandbox Pool** — Vì sandbox đang bật, TestSessionService gọi Sandbox Pool mượn một container rảnh. Sandbox Pool thao tác xuống **External Systems → hạ tầng LXD** để cấp một container thật, gắn container đó với phiên hiện tại, rồi báo lại `leaseId` cho TestSessionService (ghi lại qua **DAO Layer**).

7. **Service Layer → Agent Caller** — TestSessionService gọi Agent Caller, Agent Caller gửi ngữ cảnh + danh sách tool khả dụng sang **External Systems → dịch vụ LLM** (`llama3`). Model trả lời: hoặc là câu trả lời cuối, hoặc là "cần gọi tool X với input Y".

8. **Service Layer → Tool Dispatcher** — Nếu model yêu cầu gọi tool, TestSessionService chuyển yêu cầu đó cho Tool Dispatcher:
   - Nếu tool là `bash`/`read_file`/`write_file` → Tool Dispatcher gọi xuống **Sandbox Pool**, Sandbox Pool thực thi lệnh/đọc-ghi file thật trên **External Systems → container LXD** đang mượn.
   - Nếu tool là tool thật của group `crm-tools` (ví dụ `crm__lookup_customer`) → Tool Dispatcher chuyển cho **MCP Layer**, MCP Layer gọi ra **External Systems → MCP server thật** đang phục vụ group đó.

9. **Lặp lại bước 7–8** — Kết quả tool được trả ngược về Agent Caller, nối vào hội thoại, gửi lại cho model ở bước 7. Mỗi vòng, TestSessionService ghi log + chi tiết tool call xuống **DAO Layer → Data Layer** để Admin xem gần real-time. Vòng lặp dừng khi model đưa ra câu trả lời cuối, hoặc chạm giới hạn số lượt gọi tool tối đa.

10. **Service Layer → TestSessionService (kết thúc)** — Tổng hợp toàn bộ log, câu trả lời cuối, danh sách tool đã gọi; phân loại phiên `passed` (có câu trả lời cuối và không tool nào lỗi) hoặc `failed` (có tool lỗi, hoặc không có câu trả lời cuối trong giới hạn cho phép). Ghi kết quả cuối cùng xuống **DAO Layer → Data Layer**.

11. **Service Layer → Sandbox Pool** — Trả container đã mượn lại pool ngay lập tức (thao tác xuống **External Systems → LXD** để khôi phục container về trạng thái sạch), dù phiên kết thúc thành công hay lỗi.

12. **Admin / Frontend** — Admin theo dõi tiến trình gần real-time hoặc mở lại phiên sau khi hoàn tất, đọc dữ liệu thông qua **HTTP Layer → Controller Layer → DAO Layer → Data Layer**, xem đầy đủ nhật ký, câu trả lời cuối và chi tiết từng lần gọi tool.

> Biến thể: nếu Admin chọn model là `goose`, bước 7–9 thay đổi hoàn toàn — TestSessionService chỉ khởi chạy tiến trình Goose (**Agent Caller**) rồi tiến trình đó **tự kết nối ngược lại HTTP Layer** như một MCP client bên ngoài để gọi tool, không đi qua Tool Dispatcher/Sandbox Pool nội bộ.

## Kịch bản chạy — dạng văn xuôi (dành cho người mới bắt kịp dự án)

Mọi chuyện bắt đầu khi Admin chọn model `llama3`, group `crm-tools` và skill `tra-cuu-khach-hang` rồi bấm chạy trên Frontend — request đi vào **HTTP Layer**, ở đó Middleware xác nhận đây đúng là một admin trước khi cho đi tiếp. **Controller Layer** kiểm tra nhanh model/skill/group có hợp lệ hay không (tra cứu qua **DAO Layer**), rồi giao việc thật sự cho **Service Layer**: `TestSessionService` tạo ngay một phiên test ở trạng thái "đang chờ", ghi xuống **DAO Layer → Data Layer**, và trả kết quả về cho Admin ngay lập tức mà không bắt Admin phải chờ — phần việc nặng sẽ chạy ngầm ở phía sau. Ngầm bên trong, `TestSessionService` nạp lại nội dung skill cùng các tài liệu tri thức đính kèm để ghép thành một "bối cảnh" đầy đủ cho agent, rồi nhờ **Sandbox Pool** mượn tạm một container cô lập từ hạ tầng LXD (thuộc **External Systems**) làm sân chơi riêng cho agent. Từ đây, `Agent Caller` bắt đầu cuộc trò chuyện với dịch vụ LLM thật ở **External Systems**: mỗi khi model muốn biết thêm thông tin hay thực hiện hành động, nó yêu cầu gọi một tool, và `Tool Dispatcher` sẽ quyết định tool đó nên đi đâu — nếu là lệnh chạy trong sandbox (bash, đọc/ghi file) thì giao lại cho **Sandbox Pool** thực thi ngay trên container đang mượn, còn nếu là tool thật thuộc group `crm-tools` thì chuyển cho **MCP Layer** gọi thẳng ra MCP server thật đang phục vụ group đó. Vòng lặp hỏi-đáp này lặp đi lặp lại, mỗi lần đều được `TestSessionService` ghi log và chi tiết tool call xuống **DAO Layer → Data Layer** để Admin có thể theo dõi gần như real-time, cho tới khi model đưa ra được câu trả lời cuối cùng hoặc chạm giới hạn số lượt gọi tool cho phép. Khi đó `TestSessionService` tổng hợp lại toàn bộ nhật ký, câu trả lời và kết quả từng tool call để phân loại phiên là "passed" hay "failed", đồng thời trả container sandbox lại cho pool để dùng cho lượt test kế tiếp. Cuối cùng Admin quay lại xem kết quả, và dữ liệu đó lại đi qua đúng con đường ngược lại — **HTTP Layer → Controller Layer → DAO Layer → Data Layer** — để hiển thị đầy đủ nhật ký, câu trả lời cuối và chi tiết từng lần gọi tool. Nếu Admin chọn model là `goose` thay vì `llama3`, câu chuyện rẽ hướng ngay từ đoạn "Agent Caller": thay vì để backend tự điều phối vòng lặp hỏi-đáp, `TestSessionService` chỉ khởi chạy một tiến trình Goose độc lập, và chính tiến trình đó tự kết nối ngược lại vào **HTTP Layer** như một MCP client bên ngoài để tự gọi tool — không còn đi qua Tool Dispatcher hay Sandbox Pool nội bộ nữa.

## Nhận xét Claude

Sơ đồ ảnh hiện tại đúng hướng và dễ đọc hơn bản Mermaid, nhưng nếu muốn vẽ kỹ thuật hơn thì nên bổ sung vài chi tiết để bám sát kiến trúc trong tài liệu:

1. **HTTP Layer** nên ghi rõ bên trong gồm `Route + Middleware`, vì đây không chỉ là nơi nhận request mà còn là nơi xác thực, gắn context người dùng và chuẩn hóa request.

2. **Controller Layer** nên thể hiện rõ vai trò `Validate input + gọi đúng Service`. Controller không nên được hiểu là nơi xử lý nghiệp vụ chính.

3. **Service Layer** nên có thêm một nhánh `Core Services / Domain Services` bên cạnh `Testing sub-layer` và `MCP Layer`, vì Service Layer không chỉ phục vụ luồng kiểm thử.

4. Trong **Testing sub-layer**, nên đặt `TestSessionService / Điều phối phiên kiểm thử` làm thành phần trung tâm hoặc ở trên cùng, vì nó điều phối `Agent Caller`, `Tool Dispatcher` và `Sandbox Pool`.

5. **External Systems** nên tách riêng `LLM Model` và `Goose Agent Process` thay vì gộp thành một ô. Hai thành phần này có cách hoạt động khác nhau: LLM được backend gọi trực tiếp, còn Goose là tiến trình độc lập.

6. Cần thêm mũi tên nét đứt từ `Goose Agent Process` quay ngược về **HTTP Layer**, ghi chú là `tự kết nối lại như client bên ngoài`. Đây là điểm kỹ thuật quan trọng nhất trong luồng Goose.

7. Mũi tên dữ liệu nên thể hiện rõ chiều `Service/TestSessionService -> DAO -> Data Layer`, vì mọi thao tác đọc ghi phiên test, log, group, skill đều nên đi qua DAO.

8. **MCP Layer** nên được ghi là `MCP Adapter / Gateway`, kèm chú thích `dùng chung cho luồng testing và luồng thật`, để tránh hiểu nhầm MCP Layer chỉ thuộc riêng Testing sub-layer.

Gợi ý bố cục khi vẽ lại:

```text
Admin / Frontend
      |
HTTP Layer
(Route + Middleware: auth, context)
      |
Controller Layer
(Validate input, call service)
      |
Service Layer
|-- Core Services / Domain Services
|-- Testing sub-layer
|   |-- TestSessionService
|   |-- Agent Caller
|   |-- Tool Dispatcher
|   |-- Sandbox Pool
|-- MCP Adapter / Gateway
      |
DAO Layer
      |
Data Layer
```

Các mũi tên quan trọng nên có:

```text
Agent Caller -> LLM Model
Agent Caller -> Goose Agent Process
Goose Agent Process -.-> HTTP Layer
Tool Dispatcher -> MCP Adapter / Gateway -> MCP Server
Tool Dispatcher -> Sandbox Pool -> LXD Sandbox Infrastructure
Service/TestSessionService -> DAO -> Data Layer
```

## Sơ đồ tổng quan toàn hệ thống (mermaid)

Gộp các module nghiệp vụ chính thành các Service ngang hàng trong Service Layer, không lồng chi tiết nội bộ (Agent Caller, Tool Dispatcher... của Testing được gói gọn trong `Testing Orchestration Service`).

> Cập nhật sau khi triển khai sandbox routing + SSH tunnel + multi-agent (Goose/OpenCode): thêm phụ thuộc `MCP Gateway → Sandbox Management`, tách rõ "mượn/trả lease" (DB) khỏi "exec/đọc/ghi thật" (LXD), thêm kênh SSH ngoài luồng, và chú thích Agent Process là pluggable.

```mermaid
flowchart TB
    Admin["Admin / Frontend"]

    subgraph L1["HTTP Layer"]
        Route["Route"]
        MW["Middleware"]
        MCPEndpoint["MCP Endpoint\n(/mcp/:groupId)"]
    end

    subgraph L2["Controller Layer"]
        Controller["Controller"]
    end

    subgraph L3["Service Layer"]
        ServerMgmt["Server Management Service\n(quản lý MCP server / group)"]
        SkillMgmt["Skill Management Service\n(quản lý skill / template)"]
        ResourceMgmt["Resource Management Service\n(quản lý tài nguyên tri thức)"]
        SandboxMgmt["Sandbox Management Service\n(mượn/trả lease + exec trong container)"]
        TestOrch["Testing Orchestration Service\n(điều phối phiên kiểm thử)"]
        MCPGateway["MCP Gateway Service\n(cầu nối MCP server thật +\nđiều hướng tool sandbox)"]
    end

    subgraph L4["DAO Layer"]
        DAO["DAO"]
    end

    subgraph L5["Data Layer"]
        DB[("Database")]
    end

    subgraph EXT["External Systems"]
        Agent["Agent Process\n(pluggable: Goose, OpenCode, ...)"]
        LXD["LXD Infrastructure\n(Sandbox container)"]
        MCPServers["MCP Server thật"]
    end

    Admin --> L1
    L1 --> L2
    L2 --> L3

    ServerMgmt --> DAO
    SkillMgmt --> DAO
    ResourceMgmt --> DAO
    SandboxMgmt --> DAO
    TestOrch --> DAO
    DAO --> DB

    TestOrch -->|"acquire/release lease\n(DB claim)"| SandboxMgmt
    TestOrch --> Agent
    ServerMgmt --> MCPGateway

    MCPEndpoint --> MCPGateway
    MCPEndpoint -.->|"MCP API\n(agent tự kết nối lại)"| Agent

    MCPGateway -->|"tool thật"| MCPServers
    MCPGateway -->|"bash/write_file/read_file\nkhi có sandboxLeaseId hợp lệ"| SandboxMgmt
    SandboxMgmt -->|"exec/write/read (real infra)"| LXD

    Agent -.->|"SSH tunnel — ngoài luồng backend"| LXD
```

| Service | Trách nhiệm |
|---|---|
| Server Management | CRUD server/group |
| Skill Management | CRUD skill/template |
| Resource Management | CRUD tài nguyên tri thức |
| Sandbox Management | Mượn/trả lease (DB) + exec/đọc/ghi thật trong container (LXD) — hai việc khác bản chất, chỉ chung 1 service |
| Testing Orchestration | Điều phối phiên test — mượn lease trước khi chạy agent, trả lease khi xong |
| MCP Gateway | Cầu nối MCP server thật (dùng chung mọi luồng) **và** là nơi quyết định điều hướng tool `bash/write_file/read_file` vào Sandbox Management thay vì MCP server thật |

Điểm bổ sung quan trọng:
- **MCP Gateway → Sandbox Management**: quyết định "tool này chạy sandbox hay chạy MCP server thật" nằm ngay trong Gateway (dựa vào `sandboxLeaseId` gắn theo kết nối), không phải hai nhánh độc lập.
- **Sandbox Management → LXD** tách 2 việc khác nhau: `acquire`/phần `release` cập nhật trạng thái là thao tác DB thuần (claim/free 1 row `sandbox_leases`), còn `exec`/`writeFile`/`readFile` (và phần reset container trong `release`) mới thật sự động tới hạ tầng LXD/SSH.
- **Agent → LXD (SSH tunnel)**: kênh mới, đi thẳng từ agent qua tunnel cục bộ trên máy backend, xuyên qua ngả SSH của LXD host — không qua HTTP/Controller/Service layer nào, cần biết đây là đường ngoài luồng khi audit bảo mật.
- **Agent Process là pluggable**: không còn cố định là Goose — registry (`AgentProvider`) cho phép cắm thêm agent khác (đã thử OpenCode, tạm khóa vì chưa an toàn).
