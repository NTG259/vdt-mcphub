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
    id: 'ollama-qwen3-8b-instruct-q4-k-m',
    label: 'Qwen3-8B',
    provider: 'ollama',
    model: 'qcwind/qwen3-8b-instruct-Q4-K-M:latest',
    digest: '500a1f067a9f',
    enabled: true,
  },
  {
    id: 'ollama-gemma4',
    label: 'Gemma 4',
    provider: 'ollama',
    model: 'gemma4:latest',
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
