# CRUD Skill - Kế hoạch triển khai

## Skill là gì?

Skill = một "nhiệm vụ có cấu trúc" giao cho agent. Thay vì nhờ agent "deploy service X", admin tạo sẵn một skill với đầy đủ:
- Lời chỉ dẫn (template)
- Tham số đầu vào (arguments)
- Bộ tools được phép dùng (group)
- Tài liệu/quy tắc agent phải đọc (resources)

## Một Skill cần gì?

### Các trường dữ liệu

```
┌─────────────────────────────────────────────────────────────┐
│                        SKILL                                │
├──────────────┬──────────────────────────────────────────────┤
│ name         │ Tên duy nhất, dùng để tham chiếu             │
│              │ vd: "deploy-service"                         │
├──────────────┼──────────────────────────────────────────────┤
│ title        │ Tên hiển thị (tùy chọn)                      │
│              │ vd: "Deploy Service"                         │
├──────────────┼──────────────────────────────────────────────┤
│ description  │ Mô tả ngắn skill làm gì (tùy chọn)          │
│              │ vd: "Deploy service lên staging/production"  │
├──────────────┼──────────────────────────────────────────────┤
│ template     │ Prompt gửi cho agent, dùng {{param}}         │
│              │ vd: "Deploy {{service}} lên {{env}}.         │
│              │      Đọc resource://deploy-rules trước."     │
├──────────────┼──────────────────────────────────────────────┤
│ arguments    │ Danh sách tham số trong template              │
│              │ vd: [{name:"service", required:true},        │
│              │      {name:"env", required:true}]            │
├──────────────┼──────────────────────────────────────────────┤
│ group        │ Tên group chứa tools agent được phép dùng    │
│              │ vd: "devops-tools"                           │
├──────────────┼──────────────────────────────────────────────┤
│ resources    │ Danh sách resource URIs agent phải đọc        │
│              │ vd: ["resource://deploy-rules"]              │
├──────────────┼──────────────────────────────────────────────┤
│ tags         │ Nhãn phân loại (tùy chọn)                    │
│              │ vd: ["devops", "dangerous"]                  │
├──────────────┼──────────────────────────────────────────────┤
│ enabled      │ Bật/tắt skill                                │
└──────────────┴──────────────────────────────────────────────┘
```

### Ví dụ JSON hoàn chỉnh

```json
{
  "name": "deploy-service",
  "title": "Deploy Service",
  "description": "Deploy service lên môi trường staging hoặc production",
  "template": "Bạn là DevOps agent. Deploy {{service}} lên {{env}}.\nTrước khi thực thi, đọc resource://deploy-rules.\nChỉ sử dụng tools trong group devops-tools.",
  "arguments": [
    { "name": "service", "description": "Tên service cần deploy", "required": true },
    { "name": "env", "description": "Môi trường (staging/production)", "required": true }
  ],
  "group": "devops-tools",
  "resources": ["resource://deploy-rules"],
  "tags": ["devops", "dangerous"],
  "enabled": true
}
```

### Mối quan hệ với các thành phần khác

```
Skill ──uses──> Group ──contains──> MCP Servers ──exposes──> Tools
  │
  └──reads──> Resources (quy tắc, tài liệu, mô tả sandbox)
```

- **Group** đã tồn tại trong hệ thống (CRUD có sẵn)
- **Resources** đã tồn tại (BuiltinResource, CRUD có sẵn)
- Skill chỉ cần **tham chiếu** đến chúng bằng tên/URI, không tạo mới

---

## Hiện trạng: cái gì đã có, cái gì thiếu?

### ĐÃ CÓ (frontend)

| Thành phần | File | Ghi chú |
|---|---|---|
| Types đầy đủ | `frontend/src/types/index.ts` | BuiltinPrompt có type, group, resources, tags |
| Form tạo/sửa | `frontend/src/pages/SkillsPage.tsx` | SkillFormDialog đã xử lý tất cả fields |
| CRUD hook | `frontend/src/hooks/useBuiltinPromptData.ts` | addPrompt, editPrompt, removePrompt |
| API client | `frontend/src/services/builtinPromptService.ts` | GET/POST/PUT/DELETE |
| Danh sách + lọc | `frontend/src/pages/SkillsPage.tsx` | Lọc theo type, group, tags |

Frontend CRUD Skill **đã hoàn chỉnh**. Không cần sửa gì.

### THIẾU (backend)

| Thành phần | Vấn đề |
|---|---|
| Controller | `createBuiltinPrompt` chỉ lưu name, title, description, template, arguments, enabled. **Bỏ qua** type, group, resources, tags |
| DAO (JSON) | `BuiltinPromptDaoImpl.create()` lưu tất cả fields (spread operator) - **OK** |
| DAO (DB) | `BuiltinPromptDaoDbImpl` chưa kiểm tra nhưng entity thiếu columns |
| DB Entity | `BuiltinPrompt.ts` chỉ có 6 columns: name, title, description, template, arguments, enabled. **Thiếu 4 columns** |
| Types (backend) | `src/types/index.ts` - cần kiểm tra interface BuiltinPrompt |

---

## Kế hoạch sửa (3 bước, đơn giản)

### Bước 1: Thêm 4 fields vào backend types

File: `mcphub/src/types/index.ts`

Tìm interface `BuiltinPrompt`, thêm:
```typescript
export interface BuiltinPrompt {
  id: string;
  name: string;
  title?: string;
  description?: string;
  template: string;
  arguments?: PromptArgument[];
  enabled?: boolean;
  // --- THÊM MỚI ---
  type?: 'skill' | 'template';
  group?: string;
  resources?: string[];
  tags?: string[];
}
```

Tác dụng: Backend types khớp với frontend types. Tất cả layers (controller, DAO, service) dùng chung interface này.

### Bước 2: Thêm 4 columns vào DB entity

File: `mcphub/src/db/entities/BuiltinPrompt.ts`

Thêm 4 columns:
```typescript
@Column({ type: 'varchar', length: 20, nullable: true })
type?: string;  // 'skill' | 'template'

@Column({ type: 'varchar', length: 255, nullable: true, name: 'group_name' })
group?: string;

@Column({ type: 'simple-json', nullable: true })
resources?: string[];

@Column({ type: 'simple-json', nullable: true })
tags?: string[];
```

Tác dụng: PostgreSQL mode lưu được đầy đủ thông tin skill. Tất cả nullable nên không break dữ liệu cũ.

### Bước 3: Sửa controller nhận đủ fields

File: `mcphub/src/controllers/builtinPromptController.ts`

Hàm `createBuiltinPrompt` hiện tại chỉ destructure 6 fields:
```typescript
// HIỆN TẠI (thiếu)
const { name, title, description, template, arguments: args, enabled } = req.body;
```

Sửa thành:
```typescript
// SAU KHI SỬA (đủ)
const { name, title, description, template, arguments: args, enabled, type, group, resources, tags } = req.body;
```

Và truyền đủ vào `create()`:
```typescript
const prompt = await getBuiltinPromptDao().create({
  name, title, description, template,
  arguments: args,
  enabled: enabled !== false,
  type, group, resources, tags,    // <-- THÊM
});
```

Tác dụng: API nhận đủ data từ frontend, lưu đúng vào storage.

---

## Checklist theo dual-datasource rule

| Layer | File | Cần sửa? | Chi tiết |
|---|---|---|---|
| **Types** | `src/types/index.ts` | Cần kiểm tra | Thêm type, group, resources, tags nếu chưa có |
| **DAO interface** | `src/dao/BuiltinPromptDao.ts` | Không | Interface dùng `BuiltinPrompt` - tự cập nhật khi types thay đổi |
| **DAO JSON impl** | `src/dao/BuiltinPromptDao.ts` | Không | `create()` dùng spread `...data` - tự lưu tất cả fields |
| **DAO DB impl** | `src/dao/BuiltinPromptDaoDbImpl.ts` | Cần kiểm tra | Có thể cần update mapping |
| **DB Entity** | `src/db/entities/BuiltinPrompt.ts` | **CẦN SỬA** | Thêm 4 columns |
| **Repository** | `src/db/repositories/BuiltinPromptRepository.ts` | Cần kiểm tra | Có thể không cần sửa |
| **Controller** | `src/controllers/builtinPromptController.ts` | **CẦN SỬA** | Nhận đủ fields từ request |
| **Migration** | `src/utils/migration.ts` | Cần kiểm tra | Thêm fields vào migration nếu có |
| **Frontend** | Tất cả | Không | Đã hoàn chỉnh |

---

## Tóm tắt

```
Khối lượng thực tế:  2 file CẦN SỬA + 3-4 file CẦN KIỂM TRA
Thời gian ước tính:  ~2-4 giờ (bao gồm test)
Rủi ro:              Thấp - tất cả fields mới đều nullable, không break dữ liệu cũ
```

Frontend CRUD Skill đã hoàn chỉnh. Việc duy nhất cần làm là **mở rộng backend để nhận và lưu đủ 4 fields mới** (type, group, resources, tags). DAO JSON mode đã tự lưu đúng nhờ spread operator, chỉ cần sửa controller (destructure đủ) và DB entity (thêm columns).
