import {
  parseGooseToolCallLine,
  parseGooseToolNameLine,
} from '../../../../src/services/testing/agents/GooseAgentProvider.js';

describe('GooseAgentProvider log parsing', () => {
  it('extracts the tool name from Goose marker lines', () => {
    expect(
      parseGooseToolCallLine(
        '  ▸ system-server-system_stats localhost_3000_mcp_fcbea337-7aee-42d2-bbbb-f7d122fccebc',
      ),
    ).toBe('system-server-system_stats');
  });

  it('extracts tool calls written as a tool name followed by an args object', () => {
    expect(
      parseGooseToolCallLine(
        'system-server-system_stats {"host":"117.0.134.230","includeDisk":true}',
      ),
    ).toBe('system-server-system_stats');

    expect(parseGooseToolCallLine('docker-server-image_manage({"action":"list"})')).toBe(
      'docker-server-image_manage',
    );
  });

  it('extracts arbitrary tool-like names from log syntax without checking agent state', () => {
    expect(parseGooseToolCallLine('unknown_tool {"action":"list"}')).toBe('unknown_tool');
  });

  it('recognizes the first line of a multi-line tool call block', () => {
    expect(parseGooseToolNameLine('system-server-system_stats')).toBe('system-server-system_stats');
    expect(parseGooseToolNameLine('not a tool sentence')).toBeNull();
  });

  it('ignores non-tool Goose log lines', () => {
    expect(parseGooseToolCallLine('Server status: unknown')).toBeNull();
    expect(parseGooseToolCallLine('─'.repeat(40))).toBeNull();
  });
});
