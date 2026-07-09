import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ToolCallRecord } from '../../../types/index.js';
import { AgentRunParams, AgentRunResult } from './AgentProvider.js';
import { AgentCommand, AgentStreamParser, SubprocessAgentProvider } from './SubprocessAgentProvider.js';

const CLAUDE_BIN = process.env.CLAUDE_BIN ?? 'claude';
const MCPHUB_BASE_URL = process.env.MCPHUB_BASE_URL ?? 'http://localhost:3000';
const MCPHUB_BEARER_KEY = process.env.MCPHUB_BEARER_KEY ?? '';

// Base of the key used in the --mcp-config JSON — the actual key is
// `${MCP_SERVER_NAME_PREFIX}-${runId}`, unique per run (see buildCommand).
// Claude Code exposes every tool from this server prefixed as
// "mcp__<key>__<tool-name>", e.g. "mcp__mcphub-<runId>__docker-server-container_manage"
// for MCP tool "docker-server-container_manage".
const MCP_SERVER_NAME_PREFIX = 'mcphub';

interface ClaudeContentBlock {
  type: string; // 'text' | 'tool_use' | 'tool_result'
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
}

interface ClaudeStreamEvent {
  type: string; // 'system' | 'assistant' | 'user' | 'result' | 'rate_limit_event'
  message?: { role: string; content: ClaudeContentBlock[] };
  result?: string;
}

interface PendingToolCall {
  tool: string;
  input: Record<string, unknown>;
  startedAt: string;
}

class ClaudeStreamParser implements AgentStreamParser {
  private textParts: string[] = [];
  private finalResult: string | null = null;
  private toolCalls: ToolCallRecord[] = [];
  private pendingById = new Map<string, PendingToolCall>();
  private readonly toolNamePrefix: string;

  constructor(serverName: string) {
    this.toolNamePrefix = `mcp__${serverName}__`;
  }

  private stripToolPrefix(name: string): string {
    return name.startsWith(this.toolNamePrefix) ? name.slice(this.toolNamePrefix.length) : name;
  }

  handleStdoutLine(
    line: string,
    onLog: (line: string) => void,
    onToolCall: (call: ToolCallRecord) => void,
  ): void {
    let event: ClaudeStreamEvent;
    try {
      event = JSON.parse(line) as ClaudeStreamEvent;
    } catch {
      return;
    }

    if (event.type === 'assistant' && event.message) {
      for (const block of event.message.content) {
        if (block.type === 'text' && block.text) {
          this.textParts.push(block.text);
        } else if (block.type === 'tool_use' && block.id) {
          const toolName = this.stripToolPrefix(block.name ?? 'unknown');
          onLog(`[tool] calling: ${toolName}`);
          this.pendingById.set(block.id, {
            tool: toolName,
            input: block.input ?? {},
            startedAt: new Date().toISOString(),
          });
        }
      }
      return;
    }

    if (event.type === 'user' && event.message) {
      for (const block of event.message.content) {
        if (block.type !== 'tool_result' || !block.tool_use_id) continue;
        const pending = this.pendingById.get(block.tool_use_id);
        this.pendingById.delete(block.tool_use_id);
        if (!pending) continue;

        const isError = !!block.is_error;
        const rawOutput = block.content;
        const output = typeof rawOutput === 'string' ? rawOutput : JSON.stringify(rawOutput ?? '');
        onLog(`[tool] ${isError ? 'error' : 'ok'}: ${output.slice(0, 200)}`);

        const record: ToolCallRecord = {
          tool: pending.tool,
          input: pending.input,
          output,
          isError,
          startedAt: pending.startedAt,
          finishedAt: new Date().toISOString(),
        };
        this.toolCalls.push(record);
        onToolCall(record);
      }
      return;
    }

    if (event.type === 'result') {
      // Authoritative final answer — prefer this over concatenated assistant
      // text blocks, which can include intermediate turns before tool calls.
      this.finalResult = event.result ?? null;
    }
  }

  handleStderrLine(line: string, onLog: (line: string) => void): void {
    onLog(`[agent:claude] ${line}`);
  }

  getResult(): AgentRunResult {
    return {
      text: (this.finalResult ?? this.textParts.join('')).trim(),
      toolCalls: this.toolCalls,
    };
  }
}

export class ClaudeAgentProvider extends SubprocessAgentProvider {
  readonly id = 'claude';

  protected buildCommand(params: AgentRunParams, runId: string): AgentCommand {
    // Claude Code has no per-invocation "connect to this MCP server" flag —
    // like opencode, each run gets its own throwaway project dir with an MCP
    // config file declaring only the group being tested, loaded via
    // --mcp-config/--strict-mcp-config so no other configured MCP servers
    // (project- or user-level) leak into the run. Running with cwd outside
    // the mcphub repo also keeps this project's own CLAUDE.md/skills from
    // being auto-loaded into the test agent's context.
    //
    // --tools "" disables Claude Code's local built-in tool set (Bash, Write,
    // ToolSearch, etc.) while leaving the MCP tools from --mcp-config
    // available. Test sessions should only exercise tools exposed by MCPHub.
    const projectDir = mkdtempSync(join(tmpdir(), 'mcphub-claude-'));
    const serverName = `${MCP_SERVER_NAME_PREFIX}-${runId}`;

    let mcpUrl = `${MCPHUB_BASE_URL}/mcp/${params.groupId}`;
    if (params.sandboxLeaseId) {
      mcpUrl += `?sandboxLeaseId=${params.sandboxLeaseId}`;
    }

    const mcpConfigPath = join(projectDir, 'mcp-config.json');
    writeFileSync(
      mcpConfigPath,
      JSON.stringify(
        {
          mcpServers: {
            // Token passed as an Authorization header, not a ?token= query param —
            // Claude Code treats HTTP MCP servers configured with an explicit header
            // as already-authenticated and skips the OAuth discovery/login flow it
            // otherwise runs for remote HTTP servers, which was leaving the server
            // stuck at status "needs-auth" (no tools available) in headless --print runs.
            //
            // The server name is unique per run (serverName, not a fixed
            // "mcphub") because Claude Code caches a "needs-auth" verdict
            // globally by server name in ~/.claude/mcp-needs-auth-cache.json —
            // with a fixed name, any single transient failure would silently
            // skip connecting on every subsequent test run until that cache
            // was cleared by hand.
            [serverName]: {
              type: 'http',
              url: mcpUrl,
              headers: { Authorization: `Bearer ${MCPHUB_BEARER_KEY}` },
            },
          },
        },
        null,
        2,
      ),
    );

    return {
      bin: CLAUDE_BIN,
      args: [
        '--print',
        params.prompt,
        '--mcp-config', mcpConfigPath,
        '--strict-mcp-config',
        '--tools', '',
        '--output-format', 'stream-json',
        '--verbose',
        '--dangerously-skip-permissions',
      ],
      options: { cwd: projectDir },
      cleanup: () => rmSync(projectDir, { recursive: true, force: true }),
    };
  }

  protected createParser(runId: string): AgentStreamParser {
    return new ClaudeStreamParser(`${MCP_SERVER_NAME_PREFIX}-${runId}`);
  }
}
