import spawn from 'cross-spawn';
import { SpawnOptions } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { ToolCallRecord } from '../../../types/index.js';
import { AgentProvider, AgentRunParams, AgentRunResult } from './AgentProvider.js';

// cross-spawn (not node:child_process directly) — a bare command name that's
// really an npm-installed .cmd/.bat shim on Windows (e.g. "opencode") fails
// with ENOENT/EINVAL under plain spawn(); cross-spawn resolves PATHEXT and
// invokes .cmd/.bat shims correctly without going through shell:true (which
// would re-parse args like prompt text or URLs containing "&"/"?" through
// cmd.exe's fragile quoting rules).
export interface AgentCommand {
  bin: string;
  args: string[];
  options?: SpawnOptions;
  // Called once the process has exited (success, error, or abort) — for agents
  // that create per-run resources in buildCommand() (e.g. a temp project
  // directory) and need to remove them afterward. Kept as a closure returned
  // per-call rather than an instance field so concurrent runs on the same
  // provider instance never share/clobber each other's cleanup.
  cleanup?: () => void;
}

// Owns all state for a single run() call. A fresh instance is created per run
// (via createParser()) so concurrent sessions on the same provider never share
// state — only the parsing logic differs between agents.
export interface AgentStreamParser {
  handleStdoutLine(
    line: string,
    onLog: (line: string) => void,
    onToolCall: (call: ToolCallRecord) => void,
  ): void;
  handleStderrLine(line: string, onLog: (line: string) => void): void;
  getResult(): AgentRunResult;
}

function pipeLines(stream: Readable, onLine: (line: string) => void): void {
  let buffer = '';
  stream.on('data', (chunk: Buffer) => {
    buffer += chunk.toString();
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.trim();
      if (line) onLine(line);
    }
  });
}

// Handles the process lifecycle shared by every CLI-based agent: spawning the
// binary, buffering stdout/stderr into lines, and killing on abort. Concrete
// agents only describe their own command and stream parser.
export abstract class SubprocessAgentProvider implements AgentProvider {
  abstract readonly id: string;
  // runId is a fresh random value per run(), handed to both buildCommand() and
  // createParser() so an agent that names its MCP config entry per-run (e.g.
  // ClaudeAgentProvider, to avoid Claude Code's own global needs-auth cache
  // keyed by server name) can use the same unique name in both places.
  protected abstract buildCommand(params: AgentRunParams, runId: string): AgentCommand;
  protected abstract createParser(runId: string): AgentStreamParser;

  async run(params: AgentRunParams): Promise<AgentRunResult> {
    const runId = randomUUID();
    const { bin, args, options, cleanup } = this.buildCommand(params, runId);
    const parser = this.createParser(runId);

    try {
      return await new Promise<AgentRunResult>((resolve, reject) => {
        // stdin: 'ignore' — some CLIs (opencode) block waiting for stdin EOF
        // when the default open pipe is never written to or closed, hanging
        // forever even though the prompt was already passed as an argument.
        const proc = spawn(bin, args, {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          ...options,
        });

        pipeLines(proc.stdout!, (line) =>
          parser.handleStdoutLine(line, params.onLog, params.onToolCall),
        );
        pipeLines(proc.stderr!, (line) => parser.handleStderrLine(line, params.onLog));

        proc.on('error', (err) => reject(new Error(`Failed to start ${this.id}: ${err.message}`)));

        proc.on('close', (code) => {
          if (params.signal?.aborted) {
            reject(new Error(`${this.id} session cancelled`));
            return;
          }
          const result = parser.getResult();
          if (code === 0 || result.text) {
            resolve(result);
          } else {
            reject(new Error(`${this.id} exited with code ${code}`));
          }
        });

        params.signal?.addEventListener('abort', () => proc.kill());
      });
    } finally {
      cleanup?.();
    }
  }
}
