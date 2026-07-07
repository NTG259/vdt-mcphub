import { TestModelOption } from '../types/index.js';

export const MODEL_CATALOG: TestModelOption[] = [
  {
    id: 'goose',
    label: 'Goose Agent',
    provider: 'goose',
    model: 'goose',
    enabled: true,
  },
  {
    id: 'opencode',
    label: 'OpenCode Agent',
    provider: 'opencode',
    model: 'opencode',
    // Disabled pending investigation: opencode has been observed operating
    // against the real MCPHub repo directory instead of the isolated
    // per-run temp project dir (OpencodeAgentProvider.ts), which is a real
    // safety risk for a test agent. Re-enable once root-caused.
    enabled: false,
  },
  {
    id: 'claude',
    label: 'Claude Agent',
    provider: 'claude',
    model: 'claude',
    enabled: true,
  },
];

export function getModelById(id: string): TestModelOption | undefined {
  return MODEL_CATALOG.find((m) => m.id === id);
}

export function validateModelId(id: string): boolean {
  const model = getModelById(id);
  return !!model && model.enabled;
}
