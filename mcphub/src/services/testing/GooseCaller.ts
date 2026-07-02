import { spawn } from 'node:child_process';
import { ToolCallRecord } from '../../types/index.js';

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

export interface GooseAgentResult {
  text: string;
  toolCalls: ToolCallRecord[];
}

export async function runGooseAgent(
  prompt: string,
  groupId: string,
  onLog: (line: string) => void,
  signal?: AbortSignal,
): Promise<GooseAgentResult> {
  // Goose CLI --with-streamable-http-extension doesn't support custom headers,
  // so pass the bearer key as a query param (?token=) which MCPHub also accepts.
  const mcpExtension = `${MCPHUB_BASE_URL}/mcp/${groupId}?token=${MCPHUB_BEARER_KEY}`;

  return new Promise((resolve, reject) => {
    const proc = spawn(
      GOOSE_BIN,
      [
        'run',
        '-t', prompt,
        '--no-profile',
        '--with-streamable-http-extension', mcpExtension,
        '--output-format', 'stream-json',
        '--no-session',
        '--max-turns', String(GOOSE_MAX_TURNS),
      ],
      { windowsHide: true },
    );

    // Accumulate text answer (streamed char by char, same message id)
    const textByMessageId = new Map<string, string>();
    let lineBuffer = '';

    const toolCalls: ToolCallRecord[] = [];
    const pendingToolCalls: PendingToolCall[] = [];

    proc.stdout.on('data', (chunk: Buffer) => {
      lineBuffer += chunk.toString();
      const lines = lineBuffer.split('\n');
      lineBuffer = lines.pop() ?? '';

      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;

        let event: GooseStreamEvent;
        try {
          event = JSON.parse(line) as GooseStreamEvent;
        } catch {
          continue;
        }

        if (event.type !== 'message' || !event.message) continue;

        const { id, content } = event.message;
        for (const block of content) {
          if (block.type === 'toolRequest') {
            const rawName = block.toolCall?.value?.name ?? 'unknown';
            const toolName = stripExtensionPrefix(rawName);
            const input = (block.toolCall?.value?.arguments ?? {}) as Record<string, unknown>;
            onLog(`[tool] calling: ${toolName}`);
            pendingToolCalls.push({ tool: toolName, input, startedAt: new Date().toISOString() });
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

            const pending = pendingToolCalls.shift();
            if (pending) {
              toolCalls.push({
                tool: pending.tool,
                input: pending.input,
                output,
                isError,
                startedAt: pending.startedAt,
                finishedAt: new Date().toISOString(),
              });
            }
          } else if (block.type === 'text' && block.text) {
            // Accumulate streaming text chunks by message id
            textByMessageId.set(id, (textByMessageId.get(id) ?? '') + block.text);
          }
          // thinking is skipped
        }
      }
    });

    // stderr: warnings/errors only
    proc.stderr.on('data', (chunk: Buffer) => {
      chunk.toString().split('\n').filter(Boolean).forEach((line) => {
        onLog(`[goose] ${line.trim()}`);
      });
    });

    proc.on('error', (err) => reject(new Error(`Failed to start Goose: ${err.message}`)));

    proc.on('close', (code) => {
      if (signal?.aborted) {
        reject(new Error('Goose session cancelled'));
        return;
      }

      // Merge all text chunks in order of appearance
      const finalText = Array.from(textByMessageId.values()).join('').trim();

      if (code === 0 || finalText) {
        resolve({ text: finalText, toolCalls });
      } else {
        reject(new Error(`Goose exited with code ${code}`));
      }
    });

    signal?.addEventListener('abort', () => {
      proc.kill();
    });
  });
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
