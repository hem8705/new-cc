import * as readline from 'readline';
import chalk from 'chalk';
import { Agent, formatToolInput, createPermissionPrompt } from './agent';
import type { AgentCallbacks } from './agent';
import { savePermissionMode } from './config';
import {
  type PermissionMode,
  type ProviderName,
  PERMISSION_MODES,
  PERMISSION_MODE_LABELS,
} from './provider';

const TOOL_ICONS: Record<string, string> = {
  read_file: '📖',
  write_file: '✏️',
  edit_file: '✏️',
  list_directory: '📁',
  run_shell: '⚡',
  search_files: '🔍',
  git_status: '🌿',
  git_diff: '🌿',
  git_commit: '🌿',
  git_log: '🌿',
};

function toolIcon(name: string): string {
  return TOOL_ICONS[name] ?? '🔧';
}

function printHelp(): void {
  console.log('');
  console.log(chalk.bold('Available commands:'));
  console.log(`  ${chalk.cyan('/help')}              Show this help message`);
  console.log(`  ${chalk.cyan('/clear')}             Clear conversation history`);
  console.log(`  ${chalk.cyan('/cwd')}               Show current working directory`);
  console.log(`  ${chalk.cyan('/model')}             Show current model/provider`);
  console.log(`  ${chalk.cyan('/model <p>:<m>')}     Switch provider and model (e.g. /model openai:gpt-4o)`);
  console.log(`  ${chalk.cyan('/model <m>')}         Switch model for current provider (e.g. /model gpt-4o)`);
  console.log(`  ${chalk.cyan('/exit')}              Exit the program`);
  console.log('');
  console.log(chalk.bold('Permission modes') + chalk.dim(' (Shift+Tab to cycle):'));
  console.log(`  ${chalk.green('always-allow')}       Execute all tools without asking`);
  console.log(`  ${chalk.yellow('allow-commands')}     Ask only for write/destructive tools`);
  console.log(`  ${chalk.red('always-ask')}         Ask before every tool execution`);
  console.log('');
  console.log(chalk.bold('Available tools:'));
  console.log(`  ${chalk.yellow('read_file')}         Read file contents`);
  console.log(`  ${chalk.yellow('write_file')}        Create or overwrite a file`);
  console.log(`  ${chalk.yellow('edit_file')}         String-replace edit a file`);
  console.log(`  ${chalk.yellow('list_directory')}    List directory contents`);
  console.log(`  ${chalk.yellow('run_shell')}         Execute shell commands`);
  console.log(`  ${chalk.yellow('search_files')}      Grep/regex search across files`);
  console.log(`  ${chalk.yellow('git_status')}        Show git status`);
  console.log(`  ${chalk.yellow('git_diff')}          Show git diff`);
  console.log(`  ${chalk.yellow('git_commit')}        Stage and commit changes`);
  console.log(`  ${chalk.yellow('git_log')}           Show commit history`);
  console.log('');
}

function truncateResult(result: string, maxLines = 8): string {
  const lines = result.split('\n');
  if (lines.length <= maxLines) return result;
  return lines.slice(0, maxLines).join('\n') + chalk.dim(` ... (+${lines.length - maxLines} lines)`);
}

function permissionModeColor(mode: PermissionMode): string {
  if (mode === 'always-allow') return chalk.green(PERMISSION_MODE_LABELS[mode]);
  if (mode === 'allow-commands') return chalk.yellow(PERMISSION_MODE_LABELS[mode]);
  return chalk.red(PERMISSION_MODE_LABELS[mode]);
}

function printBanner(model: string, provider: ProviderName, permMode: PermissionMode): void {
  const providerLabel = provider === 'openai' ? 'OpenAI' : 'Claude';
  console.log('');
  console.log(chalk.bold.blue('  ███╗   ██╗ ██████╗ ██████╗ '));
  console.log(chalk.bold.blue('  ████╗  ██║██╔════╝██╔════╝ '));
  console.log(chalk.bold.blue('  ██╔██╗ ██║██║     ██║      ') + chalk.bold.white(' NCC CLI'));
  console.log(chalk.bold.blue('  ██║╚██╗██║██║     ██║      ') + chalk.dim(` Model: ${model} (${providerLabel})`));
  console.log(chalk.bold.blue('  ██║ ╚████║╚██████╗╚██████╗ ') + chalk.dim(` cwd: ${process.cwd()}`));
  console.log(chalk.bold.blue('  ╚═╝  ╚═══╝ ╚═════╝ ╚═════╝ ') + chalk.dim(' Mode: ') + permissionModeColor(permMode) + chalk.dim(' [Shift+Tab to cycle]'));
  console.log('');
  console.log(chalk.dim('Type your message, or /help for available commands.'));
  console.log('');
}

export interface ReplContext {
  agent: Agent;
}

export async function startRepl(agent: Agent): Promise<void> {
  readline.emitKeypressEvents(process.stdin);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  printBanner(agent.getModel(), agent.getProviderName(), agent.getPermissionMode());

  const prompt = (): Promise<string> => {
    return new Promise((resolve) => {
      rl.question(chalk.green('> '), (line) => {
        resolve(line);
      });
    });
  };

  // Shift+Tab cycles through permission modes
  process.stdin.on('keypress', (_ch: string | undefined, key: { name?: string; shift?: boolean; sequence?: string } | undefined) => {
    if (!key) return;
    // Shift+Tab sends ESC [ Z sequence
    if ((key.name === 'tab' && key.shift) || key.sequence === '\u001b[Z') {
      const modes = PERMISSION_MODES;
      const current = agent.getPermissionMode();
      const idx = modes.indexOf(current);
      const next = modes[(idx + 1) % modes.length];
      agent.setPermissionMode(next);
      savePermissionMode(next);
      process.stdout.write(
        '\r' +
          chalk.dim('  Permission mode: ') +
          permissionModeColor(next) +
          '                    \n',
      );
    }
  });

  let running = true;

  rl.on('close', () => {
    running = false;
    console.log(chalk.dim('\nGoodbye!'));
    process.exit(0);
  });

  while (running) {
    let userInput: string;
    try {
      userInput = await prompt();
    } catch {
      break;
    }

    userInput = userInput.trim();

    if (!userInput) continue;

    // Handle REPL commands
    if (userInput.startsWith('/')) {
      const parts = userInput.split(' ');
      const cmd = parts[0].toLowerCase();
      switch (cmd) {
        case '/exit':
        case '/quit':
          console.log(chalk.dim('Goodbye!'));
          rl.close();
          process.exit(0);
          break;
        case '/clear':
          agent.clearHistory();
          console.clear();
          printBanner(agent.getModel(), agent.getProviderName(), agent.getPermissionMode());
          console.log(chalk.dim('Conversation history cleared.'));
          break;
        case '/cwd':
          console.log(chalk.dim(process.cwd()));
          break;
        case '/help':
          printHelp();
          break;
        case '/model': {
          if (parts.length === 1) {
            // Show current
            const providerLabel = agent.getProviderName() === 'openai' ? 'OpenAI' : 'Claude';
            console.log(chalk.dim(`Current model: ${chalk.bold(agent.getModel())} (${providerLabel})`));
            console.log(chalk.dim('Usage: /model openai:gpt-4o  or  /model claude-sonnet-4-5'));
          } else {
            const arg = parts[1];
            await handleModelSwitch(agent, arg);
          }
          break;
        }
        default:
          console.log(chalk.yellow(`Unknown command: ${userInput}. Type /help for commands.`));
      }
      continue;
    }

    // Send to agent
    console.log('');
    process.stdout.write(chalk.bold.blue('Assistant: '));

    try {
      await agent.send(userInput);
    } catch (err: unknown) {
      const error = err as { status?: number; message?: string };
      console.log('');
      if (error.status === 401) {
        console.error(chalk.red('Authentication error: Invalid API key. Run with --reset-key to update it.'));
      } else {
        console.error(chalk.red(`Error: ${error.message ?? String(err)}`));
      }
    }

    console.log('');
  }
}

async function handleModelSwitch(agent: Agent, arg: string): Promise<void> {
  // Format: "openai:gpt-4o" or just "gpt-4o"
  const colonIdx = arg.indexOf(':');
  if (colonIdx !== -1) {
    const providerStr = arg.slice(0, colonIdx).toLowerCase();
    const modelName = arg.slice(colonIdx + 1);

    if (providerStr !== 'claude' && providerStr !== 'openai') {
      console.log(chalk.yellow(`Unknown provider: ${providerStr}. Use "claude" or "openai".`));
      return;
    }
    const provider = providerStr as ProviderName;

    // Dynamically initialize the new provider
    const { newProvider, newModel } = await initProvider(provider, modelName);
    if (!newProvider) return;

    agent.setProvider(newProvider, provider, newModel);
    console.log(chalk.green(`Switched to ${provider === 'openai' ? 'OpenAI' : 'Claude'}: ${newModel}`));
    console.log(chalk.dim('(Conversation history cleared due to provider switch)'));
  } else {
    // Just a model name change, keep current provider
    agent.setModel(arg);
    console.log(chalk.green(`Model switched to: ${arg}`));
  }
}

async function initProvider(
  provider: ProviderName,
  model: string,
): Promise<{ newProvider: import('./provider').LLMProvider | null; newModel: string }> {
  if (provider === 'openai') {
    const { initOpenAIClient, OpenAIProvider } = await import('./openai');
    const { ensureOpenAIApiKey } = await import('./config');
    try {
      const apiKey = await ensureOpenAIApiKey();
      initOpenAIClient(apiKey);
    } catch {
      console.error(chalk.red('Failed to initialize OpenAI client.'));
      return { newProvider: null, newModel: model };
    }
    return { newProvider: new OpenAIProvider(), newModel: model || 'gpt-4o' };
  } else {
    const { AnthropicProvider } = await import('./anthropic');
    return { newProvider: new AnthropicProvider(), newModel: model || 'claude-sonnet-4-5' };
  }
}

export function createAgentCallbacks(): AgentCallbacks {
  let inToolOutput = false;

  return {
    onTextChunk: (text: string) => {
      if (inToolOutput) {
        console.log('');
        inToolOutput = false;
      }
      process.stdout.write(text);
    },

    onToolStart: (name: string, input: unknown) => {
      if (!inToolOutput) {
        console.log('');
        inToolOutput = true;
      }
      const icon = toolIcon(name);
      const detail = formatToolInput(name, input);
      process.stdout.write(chalk.dim(`  ${icon} ${name} ${detail}`) + '\n');
    },

    onToolEnd: (name: string, result: string) => {
      const isError = result.startsWith('Error:') || result.startsWith('Git error:');
      if (isError) {
        console.log(chalk.red(`     └─ ${result.split('\n')[0]}`));
      } else {
        const preview = truncateResult(result);
        const previewLines = preview.split('\n');
        previewLines.forEach((line, i) => {
          const prefix = i === 0 ? '     └─ ' : '        ';
          console.log(chalk.dim(prefix + line));
        });
      }
      void name;
    },

    onTurnEnd: () => {
      // nothing needed - streaming output handles line breaks
    },

    onPermissionRequest: createPermissionPrompt(),
  };
}
