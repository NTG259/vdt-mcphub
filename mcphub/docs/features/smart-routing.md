---
title: 'Smart Routing'
description: 'Tìm kiếm tool tự động bằng vector semantic search'
---

## Tổng quan

Smart Routing là hệ thống tìm kiếm tool thông minh của MCPHub, dùng vector semantic search để tự động tìm các tool phù hợp nhất với task được mô tả. Thay vì chỉ định thủ công tool cần dùng, AI client mô tả mục tiêu và Smart Routing trả về đúng tool phù hợp.

## Cách hoạt động

### 1. Đánh chỉ mục tool

Khi server khởi động, Smart Routing tự động:

- Khám phá tất cả tool từ MCP server
- Trích xuất metadata (tên, description, parameters)
- Chuyển đổi thông tin tool thành vector embeddings
- Lưu embeddings trong PostgreSQL với pgvector

### 2. Tìm kiếm ngữ nghĩa

Khi nhận query:

- Query được chuyển thành vector embedding
- Similarity search tìm tool phù hợp theo cosine similarity
- Dynamic threshold lọc kết quả không liên quan
- Kết quả được xếp hạng theo relevance score

### 3. Lọc thông minh

Smart Routing áp dụng nhiều filter:

- **Relevance Threshold**: Chỉ trả về tool vượt ngưỡng similarity
- **Tool Availability**: Đảm bảo tool đang hoạt động
- **Permission Filtering**: Tôn trọng quyền truy cập user

## Yêu cầu

| Thành phần | Mô tả |
|-----------|--------|
| PostgreSQL với pgvector | Database lưu trữ vector embeddings |
| Embedding Service | OpenAI API hoặc compatible service |
| `USE_DB=true` và `DB_URL` | Bật database mode |

## Endpoint Smart Routing

Truy cập Smart Routing qua endpoint đặc biệt `$smart`:

| Transport | URL |
|-----------|-----|
| HTTP MCP | `http://localhost:3000/mcp/$smart` |
| Scoped theo group | `http://localhost:3000/mcp/$smart/{group-name}` |
| SSE (legacy) | `http://localhost:3000/sse/$smart` |

## Smart Routing theo Group

Smart Routing hỗ trợ tìm kiếm giới hạn trong servers thuộc một group cụ thể:

```
http://localhost:3000/mcp/$smart/production
```

Endpoint này chỉ tìm kiếm tool trong các server thuộc group "production".

**Ví dụ theo môi trường:**
```
http://localhost:3000/mcp/$smart/development
http://localhost:3000/mcp/$smart/staging
http://localhost:3000/mcp/$smart/production
```

**Ví dụ theo team:**
```
http://localhost:3000/mcp/$smart/backend-team
http://localhost:3000/mcp/$smart/frontend-team
```

Nếu group không tồn tại hoặc không có server, search trả về không có kết quả.

## Progressive Disclosure Mode

Progressive Disclosure là tính năng tối ưu hóa giảm token usage khi làm việc với Smart Routing.

### Chế độ Standard (mặc định)

Smart Routing cung cấp hai tool, workflow **2 bước**:

| Tool | Mô tả |
|------|--------|
| `search_tools` | Tìm tool theo query, trả về thông tin đầy đủ kèm `inputSchema` |
| `call_tool` | Thực thi tool với arguments được cung cấp |

### Chế độ Progressive Disclosure

Khi bật, Smart Routing cung cấp ba tool, workflow **3 bước**:

| Tool | Mô tả |
|------|--------|
| `search_tools` | Tìm tool theo query, chỉ trả về tên và description |
| `describe_tool` | Lấy schema đầy đủ của một tool cụ thể (mới) |
| `call_tool` | Thực thi tool với arguments được cung cấp |

**Ví dụ workflow:**
1. AI gọi `search_tools` với query "file operations"
2. Kết quả chỉ có tên và description (ít token)
3. AI gọi `describe_tool` cho tool cụ thể để lấy `inputSchema`
4. AI gọi `call_tool` với arguments đúng

Hữu ích khi làm việc với nhiều tool có schema phức tạp, giúp tiết kiệm token đáng kể.

### Bật Progressive Disclosure

**Qua Settings UI:**
1. Vào Settings → Smart Routing
2. Bật toggle "Progressive Disclosure"

**Qua biến môi trường:**
```bash
SMART_ROUTING_PROGRESSIVE_DISCLOSURE=true
```

### Chế độ hiển thị server description trong search_tools

Mặc định `search_tools` chỉ liệt kê tên server trong description. Để hiển thị thêm description của server:

```bash
SMART_ROUTING_SERVER_DESCRIPTION_MODE=full
```

Dùng `names` (mặc định) để giữ danh sách compact.

## So sánh response format

**Standard Mode — response `search_tools`:**
```json
{
  "tools": [
    {
      "name": "read_file",
      "description": "Read contents of a file",
      "inputSchema": {
        "type": "object",
        "properties": {
          "path": { "type": "string" }
        },
        "required": ["path"]
      }
    }
  ]
}
```

**Progressive Disclosure Mode — response `search_tools`:**
```json
{
  "tools": [
    {
      "name": "read_file",
      "description": "Read contents of a file"
    }
  ],
  "metadata": {
    "progressiveDisclosure": true,
    "guideline": "Use describe_tool to get the full parameter schema before calling."
  }
}
```

**Response `describe_tool`:**
```json
{
  "tool": {
    "name": "read_file",
    "description": "Read contents of a file",
    "inputSchema": {
      "type": "object",
      "properties": {
        "path": { "type": "string" }
      },
      "required": ["path"]
    }
  }
}
```

## Cấu hình Embedding Model

Các embedding model khác nhau tạo ra vector dimension khác nhau:

| Model | Dimensions | Index Type | Ghi chú |
|-------|-----------|------------|---------|
| `text-embedding-3-small` | 1536 | HNSW | **Khuyến nghị** — cân bằng chất lượng và hiệu năng |
| `text-embedding-3-large` | 3072 | HNSW (halfvec) | Chất lượng cao hơn, yêu cầu pgvector ≥ 0.7.0 |
| `bge-m3` | 1024 | HNSW | Lựa chọn open-source |
| `gemini-embedding-001` | 3072 | HNSW (halfvec) | Google Gemini — free tier 100 RPM, yêu cầu pgvector ≥ 0.7.0 |

MCPHub dùng HNSW index mặc định vì:
- Hiệu năng query tốt hơn IVFFlat
- Có thể tạo ngay mà không cần data có sẵn
- Ổn định hơn khi data distribution thay đổi

### Vector dimension limits (pgvector 0.7.0+)

- `vector` type: tối đa **2.000 dimensions** (HNSW hoặc IVFFlat)
- `halfvec` type: tối đa **4.000 dimensions** — tự động dùng cho embedding có chiều cao

Với model 3072 dimensions (`text-embedding-3-large`, `gemini-embedding-001`): yêu cầu pgvector ≥ 0.7.0, MCPHub tự dùng halfvec casting.

### Cấu hình embedding

```bash
# Khuyến nghị cho hầu hết deployment
EMBEDDING_MODEL=text-embedding-3-small
OPENAI_API_KEY=sk-your-api-key

# Chất lượng cao hơn (yêu cầu pgvector >= 0.7.0)
EMBEDDING_MODEL=text-embedding-3-large

# Google Gemini qua OpenAI-compatible endpoint (free tier: 100 RPM)
OPENAI_API_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
OPENAI_API_KEY=your-google-ai-studio-api-key
EMBEDDING_MODEL=gemini-embedding-001

# Azure OpenAI
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com
AZURE_OPENAI_API_KEY=your-api-key
AZURE_OPENAI_DEPLOYMENT=your-embedding-deployment
AZURE_OPENAI_EMBEDDING_MODEL=text-embedding-3-small
```

## Xử lý sự cố

**Smart Routing không khả dụng:**
- Verify PostgreSQL đang chạy và pgvector extension đã cài
- Kiểm tra `DB_URL` format đúng
- Test connection: `psql $DB_URL -c "SELECT 1;"`

**Kết quả tìm kiếm kém:**
- Dùng query mô tả cụ thể hơn
- Đảm bảo tool description của MCP server đủ thông tin
- Kiểm tra tool đang enabled (bị disable sẽ không được index)

**Embedding service lỗi:**
- Verify API key hợp lệ
- Kiểm tra rate limit (với Gemini free tier: 100 RPM)
- Test embedding service:
```bash
curl -X POST https://api.openai.com/v1/embeddings \
  -H "Authorization: Bearer $OPENAI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"input": "test", "model": "text-embedding-3-small"}'
```

## Best practices

- **Mô tả rõ ràng**: Dùng ngôn ngữ cụ thể, mô tả mục tiêu thay vì tên tool
- **Ngôn ngữ tự nhiên**: Viết query như mô tả task cho con người
- **Kết hợp với group**: Dùng `$smart/{group}` để giới hạn phạm vi tìm kiếm khi biết domain
- **Tool description chất lượng**: Đảm bảo MCP server cung cấp description đầy đủ, chính xác

## Xem thêm

- [Authentication](./authentication.mdx) — xác thực và kiểm soát truy cập
- [Monitoring](./monitoring.mdx) — giám sát hệ thống
- [Group Management](./group-management.mdx) — tổ chức server theo group để scoped search
