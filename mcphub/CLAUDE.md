# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

MCPHub (`@samanhappy/mcphub`) — a TypeScript/Node ESM hub that aggregates multiple MCP (Model Context Protocol) servers behind a single HTTP/SSE surface, with a React/Vite dashboard. See [AGENTS.md](AGENTS.md) for full architecture invariants, the dual-datasource checklist, and routing surface details. See [CONTEXT.md](CONTEXT.md) for domain glossary.

## Commands

| Purpose | Command |
|---|---|
| Install | `pnpm install` |
| Dev (backend + frontend) | `pnpm dev` |
| Dev backend only | `pnpm backend:dev` |
| Dev frontend only | `pnpm frontend:dev` |
| Build all | `pnpm build` |
| Lint | `pnpm lint` |
| Format | `pnpm format` |
| Test all | `pnpm test` |
| Test single file | `pnpm test -- tests/services/mcpService-toggle.test.ts` |
| Test watch mode | `pnpm test:watch` |
| Test CI (with coverage) | `pnpm test:ci` |
| Start production | `pnpm start` |

Backend: `:3000` (or `$PORT`). Frontend dev: `:5173`, proxies `/api`, `/auth`, `/config`, `/public-config` to backend.

## Pre-commit gate

```
pnpm lint && pnpm test:ci && pnpm build
```

## Architecture

**Backend** (`src/`): Express app, entry at `src/index.ts` → `src/server.ts` (AppServer class).
- `src/routes/index.ts` — single route file wiring all endpoints
- `src/controllers/` — request handlers
- `src/services/mcpService.ts` — core MCP connection/lifecycle logic
- `src/services/sseService.ts` — SSE/Streamable HTTP MCP transport
- `src/dao/` — data access: JSON-file implementations by default
- `src/dao/*DaoDbImpl.ts` + `src/db/entities/` + `src/db/repositories/` — PostgreSQL (TypeORM) implementations when `USE_DB=true`
- `src/config/` — app config, JWT, settings management
- `src/types/` — shared TypeScript interfaces (single source of truth for DTOs)
- `src/cli/` — CLI subcommands (`mcphub` binary)
- `locales/{en,fr,tr,zh}.json` — backend i18n strings

**Frontend** (`frontend/src/`): Vite + React + Tailwind CSS v4.
- `pages/` — route-level components
- `components/` — shared UI, `components/ui/` for primitives
- `contexts/` — React contexts (Server, Theme, Toast)
- `hooks/` — data-fetching hooks (`useServerData`, `useGroupData`, etc.)
- `services/` — API client functions
- `utils/` — helpers (filters, permissions, API client)
- `types/` — frontend-specific runtime types; shared types are in `src/types/`

**Config**: `mcp_settings.json` — MCP server definitions, users, groups, OAuth state (JSON-file mode).

## Key conventions

- **ESM imports**: always use `.js` extensions for relative imports, even in `.ts` files
- **TypeScript strict** mode is on; don't weaken with `any`
- **Formatting**: 2-space indent, single quotes (Prettier handles it)
- **Naming**: `XxxService`/`XxxDao` suffix; React components PascalCase; utilities camelCase
- **Conventional Commits**: `feat:`, `fix:`, `chore:`, `refactor:`, etc.
- **Comments in English only**

## Testing

- Jest with `ts-jest` ESM preset. Config: `jest.config.cjs`. Setup: `tests/setup.ts`.
- Tests go in `tests/<area>/` mirroring `src/`, or colocated as `src/**/*.test.ts`
- Test timeout: 30s. Module alias `@/` maps to `src/`.
- Run a single test: `pnpm test -- <path>` or `pnpm test -- -t "test name pattern"`

## Dual datasource (JSON ↔ PostgreSQL)

Default storage is `mcp_settings.json`. Set `USE_DB=true` + `DB_URL` for PostgreSQL via TypeORM. When adding a persisted field, you must update all layers: types → DAO → entity → DaoDbImpl → repository → migration util → example config. See the full checklist in [AGENTS.md §4](AGENTS.md).

## i18n

Backend: `locales/{en,fr,tr,zh}.json`. Frontend: `react-i18next` with browser language detection. When adding a translation key, add it to **all four** locale files.
