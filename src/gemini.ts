import {
  GoogleGenerativeAI,
  type Content,
  type Part,
  type FunctionDeclaration,
  type Tool as GeminiTool,
  FunctionCallingMode,
} from '@google/generative-ai';
import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import type { MessageParam } from './anthropic';
import type { StreamCallbacks, StreamResult, LLMProvider } from './provider';

const SYSTEM_PROMPT =
  'You are an expert software engineer and coding assistant running inside a terminal. ' +
  'You have access to tools that let you read and edit files, run shell commands, search codebases, and use git. ' +
  'Be proactive: use tools to explore and understand before making changes. Always read a file before editing it. ' +
  'Be concise and direct.';

// Convert Anthropic-style Tool to Gemini FunctionDeclaration
function toGeminiFunctionDeclaration(tool: Tool): FunctionDeclaration {
  const schema = tool.input_schema as Record<string, unknown>;
  return {
    name: tool.name,
    description: tool.description ?? '',
    parameters: schema as unknown as FunctionDeclaration['parameters'],
  };
}

// Convert Anthropic MessageParam history to Gemini Content format.
// Builds an id->name map along the way so tool_result messages can
// emit the correct functionResponse name.
function toGeminiContents(messages: MessageParam[]): Content[] {
  const idToName = new Map<string, string>();
  const result: Content[] = [];

  for (const msg of messages) {
    if (msg.role === 'user') {
      if (typeof msg.content === 'string') {
        result.push({ role: 'user', parts: [{ text: msg.content }] });
      } else if (Array.isArray(msg.content)) {
        const parts: Part[] = [];
        const toolResultParts: Part[] = [];

        for (const block of msg.content) {
          if (block.type === 'text') {
            parts.push({ text: block.text });
          } else if (block.type === 'tool_result') {
            const toolName = idToName.get(block.tool_use_id) ?? block.tool_use_id;
            const responseText =
              typeof block.content === 'string'
                ? block.content
                : JSON.stringify(block.content);
            toolResultParts.push({
              functionResponse: {
                name: toolName,
                response: { output: responseText },
              },
            });
          }
        }

        // Tool results must be in their own Content block
        if (toolResultParts.length > 0) {
          result.push({ role: 'user', parts: toolResultParts });
        }
        if (parts.length > 0) {
          result.push({ role: 'user', parts });
        }
      }
    } else if (msg.role === 'assistant') {
      if (typeof msg.content === 'string') {
        result.push({ role: 'model', parts: [{ text: msg.content }] });
      } else if (Array.isArray(msg.content)) {
        const parts: Part[] = [];

        for (const block of msg.content) {
          if (block.type === 'text') {
            parts.push({ text: block.text });
          } else if (block.type === 'tool_use') {
            idToName.set(block.id, block.name);
            parts.push({
              functionCall: {
                name: block.name,
                args: block.input as Record<string, unknown>,
              },
            });
          }
        }

        if (parts.length > 0) {
          result.push({ role: 'model', parts });
        }
      }
    }
  }

  return result;
}

export async function streamGeminiMessage(
  apiKey: string,
  model: string,
  messages: MessageParam[],
  tools: Tool[],
  callbacks: StreamCallbacks,
): Promise<StreamResult> {
  const genAI = new GoogleGenerativeAI(apiKey);

  const functionDeclarations = tools.map(toGeminiFunctionDeclaration);
  const geminiTools: GeminiTool[] =
    functionDeclarations.length > 0 ? [{ functionDeclarations }] : [];

  const generativeModel = genAI.getGenerativeModel({
    model,
    systemInstruction: SYSTEM_PROMPT,
    tools: geminiTools.length > 0 ? geminiTools : undefined,
    toolConfig:
      geminiTools.length > 0
        ? { functionCallingConfig: { mode: FunctionCallingMode.AUTO } }
        : undefined,
  });

  const contents = toGeminiContents(messages);

  const result = await generativeModel.generateContentStream({ contents });

  const toolUses: Array<{ id: string; name: string; input: unknown }> = [];

  for await (const chunk of result.stream) {
    const candidate = chunk.candidates?.[0];
    if (!candidate?.content?.parts) continue;

    for (const part of candidate.content.parts) {
      if (part.text) {
        callbacks.onText(part.text);
      }
    }
  }

  // Function calls are reliably available in the final response
  const finalResponse = await result.response;
  const functionCalls = finalResponse.functionCalls();

  if (functionCalls && functionCalls.length > 0) {
    for (let i = 0; i < functionCalls.length; i++) {
      const fc = functionCalls[i];
      const id = `gemini-fc-${Date.now()}-${i}`;
      const input = fc.args as unknown;
      toolUses.push({ id, name: fc.name, input });
      callbacks.onToolUse(id, fc.name, input);
    }
  }

  callbacks.onDone();

  const stopReason = toolUses.length > 0 ? 'tool_use' : 'end_turn';
  return { stopReason, toolUses };
}

export class GeminiProvider implements LLMProvider {
  constructor(private apiKey: string) {}

  async streamMessage(
    model: string,
    messages: MessageParam[],
    tools: Tool[],
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    return streamGeminiMessage(this.apiKey, model, messages, tools, callbacks);
  }
}
