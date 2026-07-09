import { ToolCallRecord } from '../../../types/index.js';

export interface AgentRunResult {
  text: string;
  toolCalls: ToolCallRecord[];
}

export interface AgentRunParams {
  prompt: string;
  groupId: string;
  onLog: (line: string) => void;
  // Called as soon as each tool call completes (success or error), before the
  // run finishes — lets the caller persist tool-call history incrementally so
  // it survives a cancel/abort instead of only being saved from the final result.
  onToolCall: (call: ToolCallRecord) => void;
  signal?: AbortSignal;
  // Set only when the test session has sandbox mode enabled. Agents that
  // connect back to MCPHub as an MCP client should attach this to their
  // connection so bash/write_file/read_file get routed into the sandbox
  // instead of a real MCP server (see sandboxTools.ts).
  sandboxLeaseId?: string;
}

// Implemented by every testing agent (Goose, and any future agent). Each agent
// is an independent CLI process that connects back to MCPHub's /mcp/:groupId
// endpoint as its own MCP client — the provider only has to know how to launch
// it and how to parse its output stream.
export interface AgentProvider {
  readonly id: string;
  run(params: AgentRunParams): Promise<AgentRunResult>;
}
