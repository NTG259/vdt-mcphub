import { getModelById } from '../../config/modelCatalog.js';

export interface ToolCallRequest {
  tool: string;
  input: Record<string, unknown>;
}

export interface ModelResponse {
  type: 'text' | 'tool_call';
  text?: string;
  toolCall?: ToolCallRequest;
  rawResponse?: unknown;
}

export interface ModelMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolName?: string;
}

// Sends a conversation turn to an Ollama model and returns the response.
// Returns either a final text answer or a tool_call intent.
export class ModelCaller {
  private modelId: string;
  private ollamaBaseUrl: string;

  constructor(modelId: string) {
    this.modelId = modelId;
    this.ollamaBaseUrl = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
  }

  async call(messages: ModelMessage[], tools: unknown[]): Promise<ModelResponse> {
    const modelConfig = getModelById(this.modelId);
    if (!modelConfig) {
      throw new Error(`Model ${this.modelId} not found in catalog`);
    }

    const payload = {
      model: modelConfig.model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      tools,
      stream: false,
    };

    const res = await fetch(`${this.ollamaBaseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Ollama API error: ${res.status} ${await res.text()}`);
    }

    const data = (await res.json()) as any;
    const message = data?.message;

    if (message?.tool_calls?.length > 0) {
      const call = message.tool_calls[0];
      return {
        type: 'tool_call',
        toolCall: {
          tool: call.function?.name ?? call.name,
          input: call.function?.arguments ?? call.arguments ?? {},
        },
        rawResponse: data,
      };
    }

    return {
      type: 'text',
      text: message?.content ?? '',
      rawResponse: data,
    };
  }
}
