import * as readline from 'readline';
import chalk from 'chalk';
import type { MessageParam } from './anthropic';
import type { LLMProvider, PermissionMode, ProviderName, StreamCallbacks } from './provider';
import { getAnthropicTools, executeTool } from './tools/index';

export type { PermissionMode };

export type OnTextChunk = (text: string) => void;
export type OnToolStart = (name: string, input: unknown) => void;
export type OnToolEnd = (name: string, result: string) => void;
export type OnPermissionRequest = (name: string, input: unknown) => Promise<boolean>;
export type OnContextWarning = (usedTokens: number, limitTokens: number) => void;

export interface AgentCallbacks {
  onTextChunk: OnTextChunk;
  onToolStart: OnToolStart;
  onToolEnd: OnToolEnd;
  onTurnEnd: () => void;
  onPermissionRequest: OnPermissionRequest;
  onContextWarning?: OnContextWarning;
}

/** Rough token estimate: ~4 chars per token. */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function estimateMessageTokens(msg: MessageParam): number {
  if (typeof msg.content === 'string') return estimateTokens(msg.content);
  if (Array.isArray(msg.content)) {
    return msg.content.reduce((sum, block) => {
      if ('text' in block && typeof block.text === 'string') return sum + estimateTokens(block.text);
      if ('content' in block && typeof block.content === 'string') return sum + estimateTokens(block.content);
      return sum + 20; // fixed overhead for tool_use/tool_result metadata
    }, 0);
  }
  return 20;
}

function estimateHistoryTokens(history: MessageParam[]): number {
  return history.reduce((sum, msg) => sum + estimateMessageTokens(msg), 0);
}

/** Context limits (tokens) by provider. Conservative estimate — actual limits are higher. */
const CONTEXT_LIMITS: Record<ProviderName, number> = {
  claude: 180_000,
  openai: 100_000,
  gemini: 900_000,
  ollama: 4_000,
};

const CONTEXT_WARN_THRESHOLD = 0.8; // warn at 80% of limit

/**
 * Truncate history to fit within `targetTokens`.
 * Keeps the first user message (original context) and the most recent exchanges.
 * Always removes full exchange pairs (user+assistant) to avoid orphaned tool results.
 */
function truncateHistory(history: MessageParam[], targetTokens: number): MessageParam[] {
  if (estimateHistoryTokens(history) <= targetTokens) return history;

  // Work from the front, removing pairs until we're under target
  let truncated = [...history];
  while (estimateHistoryTokens(truncated) > targetTokens && truncated.length >= 4) {
    // Remove the oldest user+assistant pair (indices 0 and 1)
    // But skip if removing would orphan tool_result blocks
    truncated = truncated.slice(2);
  }
  return truncated;
}

// Tools that are considered destructive/write operations
const WRITE_TOOLS = new Set([
  'write_file',
  'edit_file',
  'delete_file',
  'move_file',
  'copy_file',
  'run_shell',
  'git_commit',
  'git_add',
  'git_checkout',
  'git_push',
  'git_stash',
  'start_background',
  'stop_background',
]);

export class Agent {
  private history: MessageParam[] = [];
  private model: string;
  private provider: LLMProvider;
  private providerName: ProviderName;
  private permissionMode: PermissionMode;
  private callbacks: AgentCallbacks;

  constructor(
    model: string,
    provider: LLMProvider,
    providerName: ProviderName,
    permissionMode: PermissionMode,
    callbacks: AgentCallbacks,
  ) {
    this.model = model;
    this.provider = provider;
    this.providerName = providerName;
    this.permissionMode = permissionMode;
    this.callbacks = callbacks;
  }

  getModel(): string {
    return this.model;
  }

  getProviderName(): ProviderName {
    return this.providerName;
  }

  getPermissionMode(): PermissionMode {
    return this.permissionMode;
  }

  setModel(model: string): void {
    this.model = model;
  }

  setProvider(provider: LLMProvider, providerName: ProviderName, model: string): void {
    this.provider = provider;
    this.providerName = providerName;
    this.model = model;
    // Clear history when switching providers as message formats differ
    this.history = [];
  }

  setPermissionMode(mode: PermissionMode): void {
    this.permissionMode = mode;
  }

  async send(userMessage: string): Promise<void> {
    this.history.push({ role: 'user', content: userMessage });
    await this.runLoop();
  }

  clearHistory(): void {
    this.history = [];
  }

  getHistory(): MessageParam[] {
    return this.history;
  }

  setHistory(history: MessageParam[]): void {
    this.history = history;
  }

  private async shouldAllowTool(name: string, input: unknown): Promise<boolean> {
    const mode = this.permissionMode;
    if (mode === 'always-allow') return true;
    if (mode === 'allow-commands') {
      // Allow read-only tools, ask for write/destructive tools
      if (!WRITE_TOOLS.has(name)) return true;
    }
    // always-ask: prompt for everything
    // allow-commands: prompt only for write tools
    return this.callbacks.onPermissionRequest(name, input);
  }

  private checkAndTruncateContext(): void {
    const limit = CONTEXT_LIMITS[this.providerName] ?? 100_000;
    const used = estimateHistoryTokens(this.history);
    const ratio = used / limit;

    if (ratio >= 1.0) {
      // Truncate to 70% of limit to give room
      const target = Math.floor(limit * 0.7);
      this.history = truncateHistory(this.history, target);
      if (this.callbacks.onContextWarning) {
        this.callbacks.onContextWarning(used, limit);
      }
    } else if (ratio >= CONTEXT_WARN_THRESHOLD && this.callbacks.onContextWarning) {
      this.callbacks.onContextWarning(used, limit);
    }
  }

  private async runLoop(): Promise<void> {
    const tools = getAnthropicTools();

    // eslint-disable-next-line no-constant-condition
    while (true) {
      this.checkAndTruncateContext();

      let assistantText = '';
      const toolUseBlocks: Array<{ id: string; name: string; input: unknown }> = [];

      const streamCallbacks: StreamCallbacks = {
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
      };

      const { stopReason } = await this.provider.streamMessage(
        this.model,
        this.history,
        tools,
        streamCallbacks,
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
        const allowed = await this.shouldAllowTool(tu.name, tu.input);
        if (!allowed) {
          const deniedMsg = `Tool execution denied by user: ${tu.name}`;
          this.callbacks.onToolEnd(tu.name, deniedMsg);
          toolResults.push({
            type: 'tool_result',
            tool_use_id: tu.id,
            content: deniedMsg,
          });
          continue;
        }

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
    case 'delete_file':
    case 'create_directory':
      return chalk.dim(String(inp.path ?? ''));
    case 'move_file':
    case 'copy_file':
      return chalk.dim(`${inp.source ?? ''} → ${inp.destination ?? ''}`);
    case 'run_shell': {
      let detail = chalk.dim(String(inp.command ?? ''));
      if (inp.session_id) detail += chalk.dim(` [session:${inp.session_id}]`);
      if (inp.container) detail += chalk.dim(` [container:${inp.container}]`);
      return detail;
    }
    case 'search_files':
      return chalk.dim(`"${inp.pattern}" in ${inp.directory ?? '.'}`);
    case 'git_status':
    case 'git_diff':
    case 'git_log':
      return chalk.dim(String(inp.directory ?? '.'));
    case 'git_commit':
      return chalk.dim(inp.message ? `"${inp.message}"` : (inp.directory ?? '.'));
    case 'git_add': {
      if (inp.all) return chalk.dim('--all');
      const files = inp.files as string[] | undefined;
      return chalk.dim(files?.join(', ') ?? '');
    }
    case 'git_checkout':
      return chalk.dim(String(inp.branch ?? inp.file ?? ''));
    case 'git_branch':
      return chalk.dim(`${inp.action ?? 'list'}${inp.name ? ` ${inp.name}` : ''}`);
    case 'git_push':
    case 'git_pull':
      return chalk.dim(`${inp.remote ?? 'origin'}${inp.branch ? `/${inp.branch}` : ''}`);
    case 'git_stash':
      return chalk.dim(String(inp.action ?? 'push'));
    case 'start_background':
      return chalk.dim(String(inp.command ?? ''));
    case 'stop_background':
    case 'get_background_output':
      return chalk.dim(String(inp.id ?? ''));
    case 'container_logs':
    case 'list_containers':
      return chalk.dim(String(inp.container ?? ''));
    default:
      return '';
  }
}

/** Create a readline-based permission prompt. Called when permission mode requires confirmation. */
export function createPermissionPrompt(): OnPermissionRequest {
  return async (name: string, input: unknown): Promise<boolean> => {
    const { getDiffPreview } = await import('./diff');
    const detail = formatToolInput(name, input);
    const diffPreview = getDiffPreview(name, input as Record<string, unknown>);

    if (diffPreview) {
      process.stdout.write(diffPreview + '\n');
    }

    process.stdout.write(
      chalk.yellow(`\n  Allow tool: ${chalk.bold(name)} ${detail}`) +
        chalk.dim(' [y/N] '),
    );

    return new Promise((resolve) => {
      // Temporarily use a one-shot readline read
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
        terminal: false,
      });

      let answered = false;

      const onLine = (line: string) => {
        if (answered) return;
        answered = true;
        rl.close();
        const answer = line.trim().toLowerCase();
        resolve(answer === 'y' || answer === 'yes');
      };

      rl.once('line', onLine);

      // If stdin closes without answer, deny
      rl.once('close', () => {
        if (!answered) resolve(false);
      });
    });
  };
}
