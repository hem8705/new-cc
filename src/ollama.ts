import OpenAI from 'openai';
import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import type { MessageParam } from './anthropic';
import type { StreamCallbacks, StreamResult, LLMProvider } from './provider';
import { streamWithClient } from './openai';

export interface OllamaModelInfo {
  name: string;
  size: number;
  digest: string;
  modified_at: string;
}

export interface OllamaTagsResponse {
  models: OllamaModelInfo[];
}

/** Fetch the list of locally available models from an Ollama instance. */
export async function listOllamaModels(host: string): Promise<string[]> {
  try {
    const res = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const data = (await res.json()) as OllamaTagsResponse;
    return (data.models ?? []).map((m) => m.name).sort();
  } catch {
    return [];
  }
}

/** Check whether an Ollama instance is reachable. */
export async function isOllamaAvailable(host: string): Promise<boolean> {
  try {
    const res = await fetch(`${host}/api/tags`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export class OllamaProvider implements LLMProvider {
  private client: OpenAI;

  constructor(private host: string) {
    this.client = new OpenAI({
      baseURL: `${host}/v1`,
      // Ollama requires a non-empty API key value but ignores its content
      apiKey: 'ollama',
    });
  }

  getHost(): string {
    return this.host;
  }

  async streamMessage(
    model: string,
    messages: MessageParam[],
    tools: Tool[],
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    return streamWithClient(this.client, model, messages, tools, callbacks);
  }
}
