import { AgentProvider } from './AgentProvider.js';
import { ClaudeAgentProvider } from './ClaudeAgentProvider.js';
import { GooseAgentProvider } from './GooseAgentProvider.js';
import { OpencodeAgentProvider } from './OpencodeAgentProvider.js';

// Add a new agent by implementing AgentProvider (or extending
// SubprocessAgentProvider for CLI-based agents) and registering it here —
// no other file needs to change to make it selectable.
const providers: Record<string, AgentProvider> = {
  goose: new GooseAgentProvider(),
  opencode: new OpencodeAgentProvider(),
  claude: new ClaudeAgentProvider(),
};

export function getAgentProvider(id: string): AgentProvider | undefined {
  return providers[id];
}
