import { ClaudeAgentProvider } from '../../../../src/services/testing/agents/ClaudeAgentProvider.js';
import { AgentRunParams } from '../../../../src/services/testing/agents/AgentProvider.js';

class TestableClaudeAgentProvider extends ClaudeAgentProvider {
  commandFor(params: AgentRunParams) {
    return this.buildCommand(params);
  }
}

describe('ClaudeAgentProvider command construction', () => {
  it('runs with only the configured MCP server and no Claude built-in tools', () => {
    const provider = new TestableClaudeAgentProvider();
    const command = provider.commandFor({
      prompt: 'check docker health',
      groupId: 'group-1',
      onLog: jest.fn(),
      onToolCall: jest.fn(),
    });

    try {
      expect(command.args).toEqual(
        expect.arrayContaining(['--mcp-config', '--strict-mcp-config', '--tools', '']),
      );
      expect(command.args).toContain('--dangerously-skip-permissions');
    } finally {
      command.cleanup?.();
    }
  });
});
