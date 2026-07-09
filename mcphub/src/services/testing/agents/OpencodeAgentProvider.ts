import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ToolCallRecord } from '../../../types/index.js';
import { AgentRunParams } from './AgentProvider.js';
import { AgentCommand, AgentStreamParser, SubprocessAgentProvider } from './SubprocessAgentProvider.js';

const OPENCODE_BIN = process.env.OPENCODE_BIN ?? 'opencode';
const MCPHUB_BASE_URL = process.env.MCPHUB_BASE_URL ?? 'http://localhost:3000';
const MCPHUB_BEARER_KEY = process.env.MCPHUB_BEARER_KEY ?? '';

// The key opencode's config uses for the MCP server entry — also the prefix
// opencode puts on every tool name it exposes to the model (e.g. tool
// "mcphub_docker-server-container_manage" for MCP tool "docker-server-container_manage").
const MCP_CONFIG_KEY = 'mcphub';
const TOOL_NAME_PREFIX = `${MCP_CONFIG_KEY}_`;

function stripToolPrefix(name: string): string {
  return name.startsWith(TOOL_NAME_PREFIX) ? name.slice(TOOL_NAME_PREFIX.length) : name;
}

interface OpencodeToolPart {
  type: 'tool';
  tool: string;
  callID: string;
  state: {
    status: string; // 'completed' | 'error' | other in-progress states
    input?: Record<string, unknown>;
    output?: string;
    error?: string;
    time?: { start?: number; end?: number };
  };
}

interface OpencodeTextPart {
  type: 'text';
  text: string;
}

interface OpencodeEvent {
  type: string;
  timestamp: number;
  part?: OpencodeToolPart | OpencodeTextPart | Record<string, unknown>;
}

class OpencodeStreamParser implements AgentStreamParser {
  private textParts: string[] = [];
  private toolCalls: ToolCallRecord[] = [];
  private finalizedCallIds = new Set<string>();

  handleStdoutLine(
    line: string,
    onLog: (line: string) => void,
    onToolCall: (call: ToolCallRecord) => void,
  ): void {
    let event: OpencodeEvent;
    try {
      event = JSON.parse(line) as OpencodeEvent;
    } catch {
      return;
    }

    if (event.type === 'tool_use' && event.part && (event.part as OpencodeToolPart).type === 'tool') {
      const part = event.part as OpencodeToolPart;
      const { status } = part.state;
      if (status !== 'completed' && status !== 'error') return; // still in progress
      if (this.finalizedCallIds.has(part.callID)) return; // already recorded
      this.finalizedCallIds.add(part.callID);

      const toolName = stripToolPrefix(part.tool);
      const isError = status === 'error';
      const rawOutput = isError ? part.state.error : part.state.output;
      const output = typeof rawOutput === 'string' ? rawOutput : JSON.stringify(rawOutput ?? '');

      onLog(`[tool] calling: ${toolName}`);
      onLog(`[tool] ${isError ? 'error' : 'ok'}: ${output.slice(0, 200)}`);

      const startedAt = part.state.time?.start ?? event.timestamp;
      const finishedAt = part.state.time?.end ?? event.timestamp;
      const record: ToolCallRecord = {
        tool: toolName,
        input: part.state.input ?? {},
        output,
        isError,
        startedAt: new Date(startedAt).toISOString(),
        finishedAt: new Date(finishedAt).toISOString(),
      };
      this.toolCalls.push(record);
      onToolCall(record);
    } else if (event.type === 'text' && event.part && (event.part as OpencodeTextPart).type === 'text') {
      this.textParts.push((event.part as OpencodeTextPart).text ?? '');
    }
  }

  handleStderrLine(line: string, onLog: (line: string) => void): void {
    onLog(`[agent:opencode] ${line}`);
  }

  getResult() {
    return {
      text: this.textParts.join('').trim(),
      toolCalls: this.toolCalls,
    };
  }
}

export class OpencodeAgentProvider extends SubprocessAgentProvider {
  readonly id = 'opencode';

  protected buildCommand(params: AgentRunParams): AgentCommand {
    // opencode has no per-invocation "connect to this MCP server" flag (unlike
    // Goose's --with-streamable-http-extension) — the MCP server list is read
    // from an opencode.jsonc in the process's cwd, so each run gets its own
    // throwaway project directory declaring only the group it's testing.
    const projectDir = mkdtempSync(join(tmpdir(), 'mcphub-opencode-'));

    let mcpUrl = `${MCPHUB_BASE_URL}/mcp/${params.groupId}?token=${MCPHUB_BEARER_KEY}`;
    if (params.sandboxLeaseId) {
      mcpUrl += `&sandboxLeaseId=${params.sandboxLeaseId}`;
    }

    writeFileSync(
      join(projectDir, 'opencode.jsonc'),
      JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            [MCP_CONFIG_KEY]: { type: 'remote', url: mcpUrl },
          },
        },
        null,
        2,
      ),
    );

    return {
      bin: OPENCODE_BIN,
      // --auto: auto-approve tool permissions — without it, opencode blocks
      // waiting for interactive approval that never comes in this non-interactive flow.
      args: ['run', '--format', 'json', '--auto', params.prompt],
      options: { cwd: projectDir },
      cleanup: () => rmSync(projectDir, { recursive: true, force: true }),
    };
  }

  protected createParser(): AgentStreamParser {
    return new OpencodeStreamParser();
  }
}
