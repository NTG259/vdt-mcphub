---
title: 'OAuth cho upstream MCP servers'
description: 'MCPHub tự động xử lý OAuth 2.0 khi kết nối với các MCP server yêu cầu xác thực'
---

## Tóm tắt

- Hỗ trợ OAuth 2.0 Authorization Code với PKCE end-to-end cho upstream MCP server.
- Tự động phát hiện từ `WWW-Authenticate` response và RFC 8414 metadata.
- Triển khai dynamic client registration (RFC 7591) và resource indicators (RFC 8707).
- Lưu client credential và token vào `mcp_settings.json` để tái sử dụng khi reconnect.

## Khi nào MCPHub chuyển sang OAuth

1. MCPHub gọi một MCP server yêu cầu xác thực và nhận `401 Unauthorized`.
2. Response trả về `WWW-Authenticate` header trỏ đến protected resource metadata (`authorization_server` hoặc `as_uri`).
3. MCPHub khám phá authorization server metadata, đăng ký client (nếu cần), và mở trình duyệt để người dùng authorize một lần.
4. Sau khi callback được xử lý, MCPHub reconnect với token mới và tiếp tục request một cách minh bạch.

> MCPHub ghi log từng giai đoạn (discovery, registration, authorization URL, token exchange) trong server detail view và backend logs.

## Khởi đầu nhanh theo loại server

### Server hỗ trợ Dynamic Registration

Một số server expose đầy đủ OAuth metadata và cho phép dynamic client registration. Ví dụ Vercel và Linear MCP server chỉ cần cấu hình SSE endpoint:

```json
{
  "mcpServers": {
    "vercel": {
      "type": "sse",
      "url": "https://mcp.vercel.com"
    },
    "linear": {
      "type": "sse",
      "url": "https://mcp.linear.app/mcp"
    }
  }
}
```

- MCPHub tự khám phá authorization server, đăng ký client và xử lý PKCE tự động.
- Token được lưu vào `mcp_settings.json`; không cần cấu hình thêm trên dashboard.

### Server yêu cầu cấu hình Client thủ công

Một số provider không hỗ trợ dynamic registration. GitHub's MCP endpoint (`https://api.githubcopilot.com/mcp/`) là một ví dụ. Để kết nối:

1. Tạo OAuth App trong console của provider (với GitHub: **Settings → Developer settings → OAuth Apps**).
2. Đặt callback/redirect URL thành `http://localhost:3000/oauth/callback` (hoặc domain dashboard đã deploy). Đảm bảo **Settings → Installation → Base URL** khớp với domain này.
3. Sao chép client ID và client secret được cấp.
4. Cung cấp credential qua MCPHub dashboard hoặc chỉnh trực tiếp `mcp_settings.json`:

```json
{
  "mcpServers": {
    "github": {
      "type": "sse",
      "url": "https://api.githubcopilot.com/mcp/",
      "oauth": {
        "clientId": "${GITHUB_OAUTH_APP_ID}",
        "clientSecret": "${GITHUB_OAUTH_APP_SECRET}",
        "scopes": ["replace-with-provider-scope"],
        "resource": "https://api.githubcopilot.com"
      }
    }
  }
}
```

- MCPHub bỏ qua dynamic registration và dùng credential bạn cung cấp để hoàn thành OAuth exchange.
- Cập nhật dashboard hoặc config file khi rotate secret.
- Thay `scopes` bằng đúng scope string mà provider yêu cầu.

## Các tùy chọn cấu hình

Bạn có thể dựa vào auto-detection cho hầu hết server, hoặc khai báo OAuth settings tường minh trong `mcp_settings.json`. Chỉ điền các trường cần thiết.

### Auto-detection cơ bản (config tối thiểu)

```json
{
  "mcpServers": {
    "secured-sse": {
      "type": "sse",
      "url": "https://mcp.example.com/sse",
      "oauth": {
        "scopes": ["mcp.tools", "mcp.prompts"],
        "resource": "https://mcp.example.com"
      }
    }
  }
}
```

- MCPHub sẽ khám phá authorization server từ challenge headers và hướng dẫn người dùng authorize tự động.
- Token (bao gồm refresh token) được lưu trên disk và tái sử dụng khi restart.

### Static Client Credentials (tự cung cấp client)

```json
{
  "oauth": {
    "clientId": "mcphub-client",
    "clientSecret": "replace-me-if-required",
    "authorizationEndpoint": "https://auth.example.com/oauth/authorize",
    "tokenEndpoint": "https://auth.example.com/oauth/token",
    "redirectUri": "http://localhost:3000/oauth/callback"
  }
}
```

- Dùng khi authorization server yêu cầu manual client provisioning.
- `redirectUri` override callback URI mặc định được tính từ **Settings → Installation → Base URL** cho server đó.
- Nếu bỏ qua `redirectUri`, MCPHub fallback theo thứ tự: `${Base URL}/oauth/callback` → `http://localhost:3000/oauth/callback`.

### Dynamic Client Registration (RFC 7591)

```json
{
  "oauth": {
    "dynamicRegistration": {
      "enabled": true,
      "issuer": "https://auth.example.com",
      "metadata": {
        "client_name": "MCPHub",
        "redirect_uris": [
          "http://localhost:3000/oauth/callback",
          "https://mcphub.example.com/oauth/callback"
        ],
        "scope": "mcp.tools mcp.prompts",
        "grant_types": ["authorization_code", "refresh_token"]
      },
      "initialAccessToken": "optional-token-if-required"
    },
    "scopes": ["mcp.tools", "mcp.prompts"],
    "resource": "https://mcp.example.com"
  }
}
```

- MCPHub khám phá endpoint qua `issuer`, tự đăng ký và lưu `client_id`/`client_secret` được cấp.
- Nếu `oauth.redirectUri` được cung cấp, MCPHub dùng nó làm preferred callback URI và đưa vào `redirect_uris` đăng ký.
- Chỉ cung cấp `initialAccessToken` khi registration endpoint yêu cầu xác thực.

## Luồng xác thực

1. **Khởi tạo** — Khi startup, MCPHub xử lý từng server entry, khám phá metadata và đăng ký client nếu `dynamicRegistration.enabled` là true.
2. **Người dùng authorize** — Khởi tạo kết nối sẽ mở trình duyệt hệ thống đến trang authorize của server kèm PKCE parameters.
3. **Xử lý callback** — Route tích hợp (`/oauth/callback`) xác minh `state`, hoàn thành token exchange và lưu token qua MCP SDK.
4. **Vòng đời token** — Access token và refresh token được cache trong bộ nhớ, tự động refresh và ghi lại vào `mcp_settings.json`.

## Mẹo & Xử lý sự cố

- Xác nhận rằng redirect URI dùng khi authorize khớp chính xác với một trong các `redirect_uris` đã đăng ký với authorization server.
- Khi chạy sau HTTPS, expose callback URL công khai hoặc cấu hình reverse proxy tại `/oauth/callback`.
- Nếu discovery thất bại, cung cấp tường minh `authorizationEndpoint` và `tokenEndpoint` để bỏ qua metadata lookup.
- Xóa token cũ trong `mcp_settings.json` nếu authorization server thu hồi quyền — MCPHub sẽ yêu cầu login mới vào request tiếp theo.
