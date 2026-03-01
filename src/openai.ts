import OpenAI from 'openai';
import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import type { MessageParam } from './anthropic';
import type { StreamCallbacks, StreamResult, LLMProvider } from './provider';

let openaiClient: OpenAI | null = null;

export function initOpenAIClient(apiKey: string): void {
  openaiClient = new OpenAI({ apiKey });
}

export function getOpenAIClient(): OpenAI {
  if (!openaiClient) throw new Error('OpenAI client not initialized');
  return openaiClient;
}

// Convert Anthropic-style Tool to OpenAI function tool
function toOpenAITool(tool: Tool): OpenAI.Chat.ChatCompletionTool {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description ?? '',
      parameters: tool.input_schema as Record<string, unknown>,
    },
  };
}

// Convert Anthropic MessageParam history to OpenAI messages format
function toOpenAIMessages(messages: MessageParam[]): OpenAI.Chat.ChatCompletionMessageParam[] {
  const result: OpenAI.Chat.ChatCompletionMessageParam[] = [];

  for (const msg of messages) {
    if (msg.role === 'user') {
      if (typeof msg.content === 'string') {
        result.push({ role: 'user', content: msg.content });
      } else if (Array.isArray(msg.content)) {
        // Could be tool_result blocks
        const toolResults = msg.content.filter((b) => b.type === 'tool_result') as Array<{
          type: 'tool_result';
          tool_use_id: string;
          content: string;
        }>;
        const textBlocks = msg.content.filter((b) => b.type === 'text') as Array<{
          type: 'text';
          text: string;
        }>;

        if (toolResults.length > 0) {
          for (const tr of toolResults) {
            result.push({
              role: 'tool',
              tool_call_id: tr.tool_use_id,
              content: typeof tr.content === 'string' ? tr.content : JSON.stringify(tr.content),
            });
          }
        }
        if (textBlocks.length > 0) {
          result.push({ role: 'user', content: textBlocks.map((b) => b.text).join('\n') });
        }
      }
    } else if (msg.role === 'assistant') {
      if (typeof msg.content === 'string') {
        result.push({ role: 'assistant', content: msg.content });
      } else if (Array.isArray(msg.content)) {
        const textBlocks = msg.content.filter((b) => b.type === 'text') as Array<{
          type: 'text';
          text: string;
        }>;
        const toolUseBlocks = msg.content.filter((b) => b.type === 'tool_use') as Array<{
          type: 'tool_use';
          id: string;
          name: string;
          input: Record<string, unknown>;
        }>;

        const toolCalls: OpenAI.Chat.ChatCompletionMessageToolCall[] = toolUseBlocks.map((tu) => ({
          id: tu.id,
          type: 'function' as const,
          function: {
            name: tu.name,
            arguments: JSON.stringify(tu.input),
          },
        }));

        result.push({
          role: 'assistant',
          content: textBlocks.map((b) => b.text).join('\n') || null,
          tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
        });
      }
    }
  }

  return result;
}

const SYSTEM_PROMPT =
  'You are an expert software engineer and coding assistant running inside a terminal. ' +
  'You have access to tools that let you read and edit files, run shell commands, search codebases, and use git. ' +
  'Be proactive: use tools to explore and understand before making changes. Always read a file before editing it. ' +
  'Be concise and direct.';

// Shared streaming function — accepts any OpenAI-compatible client so Ollama can reuse it
export async function streamWithClient(
  client: OpenAI,
  model: string,
  messages: MessageParam[],
  tools: Tool[],
  callbacks: StreamCallbacks,
): Promise<StreamResult> {
  const openaiTools = tools.map(toOpenAITool);
  const openaiMessages = toOpenAIMessages(messages);

  const toolUses: Array<{ id: string; name: string; input: unknown }> = [];

  // Track partial tool call accumulation per index
  const partialToolCalls = new Map<
    number,
    { id: string; name: string; argsJson: string }
  >();

  const stream = await client.chat.completions.create({
    model,
    max_tokens: 8096,
    tools: openaiTools.length > 0 ? openaiTools : undefined,
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, ...openaiMessages],
    stream: true,
  });

  let stopReason = 'end_turn';

  for await (const chunk of stream) {
    const choice = chunk.choices[0];
    if (!choice) continue;

    if (choice.finish_reason === 'tool_calls') {
      stopReason = 'tool_use';
    } else if (choice.finish_reason === 'stop') {
      stopReason = 'end_turn';
    }

    const delta = choice.delta;

    if (delta.content) {
      callbacks.onText(delta.content);
    }

    if (delta.tool_calls) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index;
        if (tc.id) {
          partialToolCalls.set(idx, {
            id: tc.id,
            name: tc.function?.name ?? '',
            argsJson: tc.function?.arguments ?? '',
          });
        } else {
          const partial = partialToolCalls.get(idx);
          if (partial) {
            if (tc.function?.name) partial.name += tc.function.name;
            if (tc.function?.arguments) partial.argsJson += tc.function.arguments;
          }
        }
      }
    }
  }

  // Finalize all accumulated tool calls
  for (const [, partial] of partialToolCalls) {
    let parsedInput: unknown = {};
    try {
      parsedInput = JSON.parse(partial.argsJson);
    } catch {
      parsedInput = {};
    }
    toolUses.push({ id: partial.id, name: partial.name, input: parsedInput });
    callbacks.onToolUse(partial.id, partial.name, parsedInput);
  }

  callbacks.onDone();

  return { stopReason, toolUses };
}

export async function streamOpenAIMessage(
  model: string,
  messages: MessageParam[],
  tools: Tool[],
  callbacks: StreamCallbacks,
): Promise<StreamResult> {
  return streamWithClient(getOpenAIClient(), model, messages, tools, callbacks);
}

export class OpenAIProvider implements LLMProvider {
  async streamMessage(
    model: string,
    messages: MessageParam[],
    tools: Tool[],
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    return streamOpenAIMessage(model, messages, tools, callbacks);
  }
}
