import { ToolCallRecord } from '../../../types/index.js';
import { AgentRunParams, AgentRunResult } from './AgentProvider.js';
import { AgentCommand, AgentStreamParser, SubprocessAgentProvider } from './SubprocessAgentProvider.js';

const GOOSE_BIN = process.env.GOOSE_BIN ?? 'C:\\Users\\ADMIN\\goose\\goose.exe';
const MCPHUB_BASE_URL = process.env.MCPHUB_BASE_URL ?? 'http://localhost:3000';
const MCPHUB_BEARER_KEY = process.env.MCPHUB_BEARER_KEY ?? '';
const GOOSE_MAX_TURNS = parseInt(process.env.GOOSE_MAX_TURNS ?? '100', 10);

// Strip the auto-generated extension prefix from tool names.
// Goose names tools as "<extension-slug>__<tool-name>", e.g.
// "localhost_3000_mcp_abc123__db-server-list_tables" → "db-server-list_tables"
function stripExtensionPrefix(name: string): string {
  const idx = name.lastIndexOf('__');
  return idx !== -1 ? name.slice(idx + 2) : name;
}

interface GooseStreamEvent {
  type: string;
  message?: {
    id: string;
    role: string;
    content: GooseContentBlock[];
  };
}

interface GooseContentBlock {
  type: 'thinking' | 'toolRequest' | 'toolResponse' | 'text';
  text?: string;
  toolCall?: {
    status: string;
    value?: { name: string; arguments: unknown };
  };
}

interface PendingToolCall {
  tool: string;
  input: Record<string, unknown>;
  startedAt: string;
}

class GooseStreamParser implements AgentStreamParser {
  private textByMessageId = new Map<string, string>();
  private toolCalls: ToolCallRecord[] = [];
  private pendingToolCalls: PendingToolCall[] = [];

  handleStdoutLine(
    line: string,
    onLog: (line: string) => void,
    onToolCall: (call: ToolCallRecord) => void,
  ): void {
    let event: GooseStreamEvent;
    try {
      event = JSON.parse(line) as GooseStreamEvent;
    } catch {
      return;
    }
    if (event.type !== 'message' || !event.message) return;

    const { id, content } = event.message;
    for (const block of content) {
      if (block.type === 'toolRequest') {
        const rawName = block.toolCall?.value?.name ?? 'unknown';
        const toolName = stripExtensionPrefix(rawName);
        const input = (block.toolCall?.value?.arguments ?? {}) as Record<string, unknown>;
        onLog(`[tool] calling: ${toolName}`);
        this.pendingToolCalls.push({ tool: toolName, input, startedAt: new Date().toISOString() });
      } else if (block.type === 'toolResponse') {
        const result = (block as any).toolResult;
        // Goose may report status='success' at the transport level even when the
        // underlying MCP tool returned isError=true inside result.value.
        const isError =
          (result?.status != null && result.status !== 'success') ||
          !!(result?.value?.isError);
        const outputValue = result?.value ?? result ?? '';
        const output = typeof outputValue === 'string' ? outputValue : JSON.stringify(outputValue);

        if (isError) {
          onLog(`[tool] error: ${output.slice(0, 200)}`);
        }

        const pending = this.pendingToolCalls.shift();
        if (pending) {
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
      } else if (block.type === 'text' && block.text) {
        // Accumulate streaming text chunks by message id
        this.textByMessageId.set(id, (this.textByMessageId.get(id) ?? '') + block.text);
      }
      // thinking is skipped
    }
  }

  handleStderrLine(line: string, onLog: (line: string) => void): void {
    onLog(`[agent:goose] ${line}`);
  }

  getResult(): AgentRunResult {
    // Merge all text chunks in order of appearance
    return {
      text: Array.from(this.textByMessageId.values()).join('').trim(),
      toolCalls: this.toolCalls,
    };
  }
}

export class GooseAgentProvider extends SubprocessAgentProvider {
  readonly id = 'goose';

  protected buildCommand(params: AgentRunParams): AgentCommand {
    // Goose CLI --with-streamable-http-extension doesn't support custom headers,
    // so pass the bearer key as a query param (?token=) which MCPHub also accepts.
    let mcpExtension = `${MCPHUB_BASE_URL}/mcp/${params.groupId}?token=${MCPHUB_BEARER_KEY}`;
    if (params.sandboxLeaseId) {
      mcpExtension += `&sandboxLeaseId=${params.sandboxLeaseId}`;
    }

    return {
      bin: GOOSE_BIN,
      args: [
        'run',
        '-t', params.prompt,
        '--no-profile',
        '--with-streamable-http-extension', mcpExtension,
        '--output-format', 'stream-json',
        '--no-session',
        '--max-turns', String(GOOSE_MAX_TURNS),
      ],
    };
  }

  protected createParser(): AgentStreamParser {
    return new GooseStreamParser();
  }
}

// Exported for testing — parses a single Goose stderr/progress line and returns
// the tool name if the line represents a tool invocation, or null otherwise.
export function parseGooseToolCallLine(line: string): string | null {
  const trimmed = line.trim();

  // ▸ tool_name extension_id
  const arrowMatch = trimmed.match(/^▸\s+([\w][\w-]*)\s/);
  if (arrowMatch) return arrowMatch[1];

  // tool_name {...} or tool_name({...})
  const callMatch = trimmed.match(/^([\w][\w-]*)\s*[\({]/);
  if (callMatch) return callMatch[1];

  return null;
}

// Returns the tool name if the line is a bare tool name (first line of a multi-line
// tool call block in Goose's text output), or null otherwise.
export function parseGooseToolNameLine(line: string): string | null {
  const trimmed = line.trim();
  if (/^[\w][\w-]+$/.test(trimmed) && /[-_]/.test(trimmed)) {
    return trimmed;
  }
  return null;
}
