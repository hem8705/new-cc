import chalk from 'chalk';
import { MessageParam, streamMessage } from './anthropic';
import { getAnthropicTools, executeTool } from './tools/index';

export type OnTextChunk = (text: string) => void;
export type OnToolStart = (name: string, input: unknown) => void;
export type OnToolEnd = (name: string, result: string) => void;

export interface AgentCallbacks {
  onTextChunk: OnTextChunk;
  onToolStart: OnToolStart;
  onToolEnd: OnToolEnd;
  onTurnEnd: () => void;
}

export class Agent {
  private history: MessageParam[] = [];
  private model: string;
  private callbacks: AgentCallbacks;

  constructor(model: string, callbacks: AgentCallbacks) {
    this.model = model;
    this.callbacks = callbacks;
  }

  async send(userMessage: string): Promise<void> {
    this.history.push({ role: 'user', content: userMessage });
    await this.runLoop();
  }

  clearHistory(): void {
    this.history = [];
  }

  private async runLoop(): Promise<void> {
    const tools = getAnthropicTools();

    // eslint-disable-next-line no-constant-condition
    while (true) {
      let assistantText = '';
      const toolUseBlocks: Array<{ id: string; name: string; input: unknown }> = [];

      const { stopReason } = await streamMessage(
        this.model,
        this.history,
        tools,
        {
          onText: (text) => {
            assistantText += text;
            this.callbacks.onTextChunk(text);
          },
          onToolUse: (id, name, input) => {
            toolUseBlocks.push({ id, name, input });
          },
          onDone: () => {
            this.callbacks.onTurnEnd();
          },
        },
      );

      // Build the assistant message with all content blocks
      const assistantContent: MessageParam['content'] = [];
      if (assistantText) {
        assistantContent.push({ type: 'text', text: assistantText });
      }
      for (const tu of toolUseBlocks) {
        assistantContent.push({
          type: 'tool_use',
          id: tu.id,
          name: tu.name,
          input: tu.input as Record<string, unknown>,
        });
      }
      this.history.push({ role: 'assistant', content: assistantContent });

      // No tool calls - we're done
      if (stopReason !== 'tool_use' || toolUseBlocks.length === 0) {
        break;
      }

      // Execute all tool calls and collect results
      const toolResults: MessageParam['content'] = [];

      for (const tu of toolUseBlocks) {
        this.callbacks.onToolStart(tu.name, tu.input);
        const result = await executeTool(tu.name, tu.input);
        this.callbacks.onToolEnd(tu.name, result);

        toolResults.push({
          type: 'tool_result',
          tool_use_id: tu.id,
          content: result,
        });
      }

      this.history.push({ role: 'user', content: toolResults });
    }
  }
}

export function formatToolInput(name: string, input: unknown): string {
  const inp = input as Record<string, unknown>;
  switch (name) {
    case 'read_file':
    case 'write_file':
    case 'edit_file':
    case 'list_directory':
      return chalk.dim(String(inp.path ?? ''));
    case 'run_shell':
      return chalk.dim(String(inp.command ?? ''));
    case 'search_files':
      return chalk.dim(`"${inp.pattern}" in ${inp.directory ?? '.'}`);
    case 'git_status':
    case 'git_diff':
    case 'git_commit':
    case 'git_log':
      return chalk.dim(inp.message ? `"${inp.message}"` : (inp.directory ?? '.'));
    default:
      return '';
  }
}
