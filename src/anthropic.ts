import Anthropic from '@anthropic-ai/sdk';
import type { LLMProvider, StreamCallbacks, StreamResult } from './provider';

export type MessageParam = Anthropic.MessageParam;
export type Tool = Anthropic.Tool;

export type { StreamCallbacks };

let client: Anthropic | null = null;

export function initClient(apiKey: string): void {
  client = new Anthropic({ apiKey });
}

export function getClient(): Anthropic {
  if (!client) throw new Error('Anthropic client not initialized');
  return client;
}

export async function streamMessage(
  model: string,
  messages: MessageParam[],
  tools: Tool[],
  callbacks: StreamCallbacks,
): Promise<StreamResult> {
  const anthropic = getClient();

  const toolUses: Array<{ id: string; name: string; input: unknown }> = [];

  // Track partial tool input accumulation per content block index
  const partialInputs = new Map<number, { id: string; name: string; json: string }>();

  const stream = anthropic.messages.stream({
    model,
    max_tokens: 8096,
    tools: tools.length > 0 ? tools : undefined,
    messages,
    system: `You are an expert software engineer and coding assistant running inside a terminal. You have access to tools that let you read and edit files, run shell commands, search codebases, and use git. Be proactive: use tools to explore and understand before making changes. Always read a file before editing it. Be concise and direct.`,
  });

  for await (const event of stream) {
    if (event.type === 'content_block_start') {
      const block = event.content_block;
      if (block.type === 'tool_use') {
        partialInputs.set(event.index, { id: block.id, name: block.name, json: '' });
      }
    }

    if (event.type === 'content_block_delta') {
      const delta = event.delta;
      if (delta.type === 'text_delta') {
        callbacks.onText(delta.text);
      } else if (delta.type === 'input_json_delta') {
        const partial = partialInputs.get(event.index);
        if (partial) {
          partial.json += delta.partial_json;
        }
      }
    }

    if (event.type === 'content_block_stop') {
      const partial = partialInputs.get(event.index);
      if (partial) {
        let parsedInput: unknown = {};
        try {
          parsedInput = JSON.parse(partial.json);
        } catch {
          parsedInput = {};
        }
        toolUses.push({ id: partial.id, name: partial.name, input: parsedInput });
        callbacks.onToolUse(partial.id, partial.name, parsedInput);
        partialInputs.delete(event.index);
      }
    }
  }

  callbacks.onDone();

  const finalMessage = await stream.finalMessage();

  return {
    stopReason: finalMessage.stop_reason ?? 'end_turn',
    toolUses,
  };
}

export class AnthropicProvider implements LLMProvider {
  async streamMessage(
    model: string,
    messages: MessageParam[],
    tools: Tool[],
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    return streamMessage(model, messages, tools, callbacks);
  }
}
