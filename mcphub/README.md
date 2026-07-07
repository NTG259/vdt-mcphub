# MCPHub Skill Dashboard

A hub server for Model Context Protocol (MCP) servers, extended with a **Skill / Test Session** module: admins can define reusable "skills" (test scripts), run an AI agent against a Group of MCP servers to exercise them automatically, and optionally execute that run inside an isolated LXD sandbox container.

This is a fork of [samanhappy/mcphub](https://github.com/samanhappy/mcphub). It has diverged in several ways — the Market/cloud-marketplace and Smart Routing modules have been removed, and the Skill/Test Session/Sandbox modules below were added on top.

## 🚀 Features

- **Centralized Management** — Monitor and control all MCP servers from a unified dashboard
- **Flexible Routing** — Access all servers, specific groups, or individual servers via `/mcp` and `/sse` endpoints
- **Granular Group Visibility** — Control Tool, Prompt, and Resource visibility independently for each server inside a Group; Groups also scope Bearer Key access
- **Builtin Prompts & Resources** — Define system-owned prompts (including "Skill" scenarios) and static resources that aren't tied to any upstream MCP server
- **Skill Testing (Test Session)** — Run an AI agent (Goose CLI agent, or an API-based model) against a chosen Group + Skill, with real-time logs, per-tool-call detail, and an automatic pass/fail/error verdict — see `docs/module/test-session/test-session.md`
- **Sandbox Lease** — A pool of pre-provisioned LXD containers leased to test sessions so each run gets a clean, isolated filesystem/shell without container cold-start cost — see `docs/module/sandbox-lease/sandbox-lease.md`
- **Context Footprint** — Estimated token cost of a server/Group's tool+prompt+resource definitions, shown on the dashboard
- **MCP Apps Proxy** — Transparently forwards interactive MCP Apps on single-server routes
- **Tool Result Compression** — Optionally shrinks large tool text outputs before they reach clients
- **Hot-Swappable Config** — Add, remove, or update servers without downtime
- **Database Mode** — Store configuration in PostgreSQL (via TypeORM) instead of the default `mcp_settings.json` file
- **Docker-Ready** — Deploy instantly with a containerized setup

> **Not implemented (despite leftover strings in the UI/locale files):** social login (Google/GitHub), and the OAuth authorization-server config under Settings. Those exist only as unused i18n keys / a config schema with no wired-up route or UI — see `docs/module/auth/auth.md` for the full breakdown.

## 🔧 Quick Start

### Configuration

Create a `mcp_settings.json` file:

```json
{
  "mcpServers": {
    "time": {
      "command": "npx",
      "args": ["-y", "time-mcp"]
    },
    "fetch": {
      "command": "uvx",
      "args": ["mcp-server-fetch"]
    }
  }
}
```

See `docs/module/sys-config/sys-config.md` for the full list of runtime switches (bearer auth, body size limits, install registries, tool result compression, etc.), and `.env.example` for environment variables.

### Docker Deployment

```bash
# Run with custom config (recommended)
docker run -p 3000:3000 -v ./mcp_settings.json:/app/mcp_settings.json -v ./data:/app/data samanhappy/mcphub

# Or run with default settings (also mount ./data so credentials and state survive restarts)
docker run -p 3000:3000 -v ./data:/app/data samanhappy/mcphub
```

For Database Mode (PostgreSQL), see `docker-compose.db.yml` — it starts a `pgvector/pgvector` Postgres container and wires `DB_URL` into the app container automatically.

### Access Dashboard

Open `http://localhost:3000` and log in with username `admin`. On first launch, if no `ADMIN_PASSWORD` environment variable is set, a random password is generated and printed to the server logs. You can also pre-set the password:

```bash
docker run -p 3000:3000 -e ADMIN_PASSWORD=your-secure-password samanhappy/mcphub
```

> **Tip:** Change the admin password after first login.

> **Headless mode:** Set `DISABLE_WEB=true` to skip serving the bundled dashboard UI and run only the backend/API and MCP endpoints.

### Connect AI Clients

Connect AI clients (Claude Desktop, Cursor, etc.) via:

```
http://localhost:3000/mcp           # All servers
http://localhost:3000/mcp/{group}   # Specific group
http://localhost:3000/mcp/{server}  # Specific server
http://localhost:3000/sse/{group}   # SSE (legacy-client compatible)
```

> **Security note**: MCP endpoints require authentication by default. To allow unauthenticated MCP access, disable **Enable Bearer Authentication** in the Keys section. **Skip Authentication** only affects dashboard login — use only in trusted environments.

### Skill Testing & Sandbox (optional)

The Test Session feature can run agent turns inside a real, isolated Linux container instead of just calling MCP tools directly. To set that up:

1. Provision an LXD host and container pool: `scripts/setup-lxd-sandbox.sh` (see the script header for usage).
2. Point the app at it and configure the Goose agent / SSH tunnel via the sandbox-related variables in `.env.example`.
3. Manage the container pool with `pnpm sandbox:provision` / `pnpm sandbox:reconcile`.

Sandbox usage is entirely optional — Test Session works without it, calling only the real MCP tools in the chosen Group.

## 📚 Documentation

Module-level design docs live under `docs/module/*/`, one folder per module (goal, scope, actors, main/error flows):

| Module | Doc |
| --- | --- |
| Auth | `docs/module/auth/auth.md` |
| Users | `docs/module/users/users.md` |
| Bearer Key | `docs/module/bearer-key/bearer-key.md` |
| MCP Server | `docs/module/mcp-server/mcp-server.md` |
| Group | `docs/module/group/group.md` |
| Builtin Prompt (incl. Skill) | `docs/module/builtin-prompt/builtin-prompt.md` |
| Builtin Resource | `docs/module/builtin-resource/builtin-resource.md` |
| Test Session | `docs/module/test-session/test-session.md` |
| Sandbox Lease | `docs/module/sandbox-lease/sandbox-lease.md` |
| Context Footprint | `docs/module/context-cost/context-cost.md` |
| System Config | `docs/module/sys-config/sys-config.md` |
| Logs | `docs/module/logs/logs.md` |
| Database schema | `docs/db/db-design.md`, `docs/db/db-data.md` |

## 🧑‍💻 Local Development

```bash
git clone https://github.com/NTG259/vdt-mcphub.git
cd mcphub
pnpm install
pnpm dev
```

> For Windows users, start backend and frontend separately: `pnpm backend:dev`, `pnpm frontend:dev`

Other useful scripts: `pnpm test` / `pnpm test:coverage` (Jest), `pnpm lint`, `pnpm build`.

## 🔍 Tech Stack

- **Backend**: Node.js, Express, TypeScript (ESM)
- **Frontend**: React, Vite, Tailwind CSS
- **Storage**: file-based `mcp_settings.json` by default; PostgreSQL via TypeORM in Database Mode
- **Auth**: JWT + bcrypt for local accounts; static bearer keys (system-wide or per-user, optionally scoped to Groups)
- **Testing agents**: Goose CLI agent or an API-based LLM, optionally executing inside a leased LXD sandbox container
- **Protocol**: Model Context Protocol SDK
