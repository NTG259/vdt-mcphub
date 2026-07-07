import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ToolCallRecord } from '../../../types/index.js';
import { AgentRunParams, AgentRunResult } from './AgentProvider.js';
import { AgentCommand, AgentStreamParser, SubprocessAgentProvider } from './SubprocessAgentProvider.js';

const CLAUDE_BIN = process.env.CLAUDE_BIN ?? 'claude';
const MCPHUB_BASE_URL = process.env.MCPHUB_BASE_URL ?? 'http://localhost:3000';
const MCPHUB_BEARER_KEY = process.env.MCPHUB_BEARER_KEY ?? '';

// The key used in the --mcp-config JSON — Claude Code exposes every tool from
// this server prefixed as "mcp__<key>__<tool-name>", e.g.
// "mcp__mcphub__docker-server-container_manage" for MCP tool
// "docker-server-container_manage".
const MCP_SERVER_NAME = 'mcphub';
const TOOL_NAME_PREFIX = `mcp__${MCP_SERVER_NAME}__`;

function stripToolPrefix(name: string): string {
  return name.startsWith(TOOL_NAME_PREFIX) ? name.slice(TOOL_NAME_PREFIX.length) : name;
}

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

  handleStdoutLine(line: string, onLog: (line: string) => void): void {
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
          const toolName = stripToolPrefix(block.name ?? 'unknown');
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

        this.toolCalls.push({
          tool: pending.tool,
          input: pending.input,
          output,
          isError,
          startedAt: pending.startedAt,
          finishedAt: new Date().toISOString(),
        });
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

  protected buildCommand(params: AgentRunParams): AgentCommand {
    // Claude Code has no per-invocation "connect to this MCP server" flag —
    // like opencode, each run gets its own throwaway project dir with an MCP
    // config file declaring only the group being tested, loaded via
    // --mcp-config/--strict-mcp-config so no other configured MCP servers
    // (project- or user-level) leak into the run. Running with cwd outside
    // the mcphub repo also keeps this project's own CLAUDE.md/skills from
    // being auto-loaded into the test agent's context.
    const projectDir = mkdtempSync(join(tmpdir(), 'mcphub-claude-'));

    let mcpUrl = `${MCPHUB_BASE_URL}/mcp/${params.groupId}?token=${MCPHUB_BEARER_KEY}`;
    if (params.sandboxLeaseId) {
      mcpUrl += `&sandboxLeaseId=${params.sandboxLeaseId}`;
    }

    const mcpConfigPath = join(projectDir, 'mcp-config.json');
    writeFileSync(
      mcpConfigPath,
      JSON.stringify(
        {
          mcpServers: {
            [MCP_SERVER_NAME]: { type: 'http', url: mcpUrl },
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
        '--output-format', 'stream-json',
        '--verbose',
        '--dangerously-skip-permissions',
      ],
      options: { cwd: projectDir },
      cleanup: () => rmSync(projectDir, { recursive: true, force: true }),
    };
  }

  protected createParser(): AgentStreamParser {
    return new ClaudeStreamParser();
  }
}
