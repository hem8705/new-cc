import * as readline from 'readline';
import chalk from 'chalk';
import { Agent, formatToolInput, createPermissionPrompt } from './agent';
import type { AgentCallbacks, OnContextWarning } from './agent';
import { savePermissionMode } from './config';
import { fileHistory } from './history';
import {
  type PermissionMode,
  type ProviderName,
  PERMISSION_MODES,
  PERMISSION_MODE_LABELS,
  PROVIDER_LABELS,
  CLAUDE_MODELS,
  OPENAI_MODELS,
  GEMINI_MODELS,
  OLLAMA_MODELS,
} from './provider';
import { createSession, saveSession, type SessionData } from './sessions';

const TOOL_ICONS: Record<string, string> = {
  read_file: '📖',
  write_file: '✏️',
  edit_file: '✏️',
  list_directory: '📁',
  delete_file: '🗑️',
  move_file: '📦',
  copy_file: '📋',
  create_directory: '📁',
  run_shell: '⚡',
  search_files: '🔍',
  git_status: '🌿',
  git_diff: '🌿',
  git_commit: '🌿',
  git_log: '🌿',
  git_add: '🌿',
  git_checkout: '🌿',
  git_branch: '🌿',
  git_push: '🌿',
  git_pull: '🌿',
  git_stash: '🌿',
  start_background: '🚀',
  stop_background: '🛑',
  list_background: '📋',
  get_background_output: '📜',
  list_containers: '🐳',
  container_logs: '🐳',
};

function toolIcon(name: string): string {
  return TOOL_ICONS[name] ?? '🔧';
}

function printHelp(): void {
  console.log('');
  console.log(chalk.bold('Available commands:'));
  console.log(`  ${chalk.cyan('/help')}                    Show this help message`);
  console.log(`  ${chalk.cyan('/clear')}                   Clear conversation history`);
  console.log(`  ${chalk.cyan('/cwd')}                     Show current working directory`);
  console.log(`  ${chalk.cyan('/undo')}                    Undo the last file change`);
  console.log(`  ${chalk.cyan('/history')}                 Show recent file change history`);
  console.log(`  ${chalk.cyan('/model')}                   Show current model/provider`);
  console.log(`  ${chalk.cyan('/model <p>:<m>')}           Switch provider and model (e.g. /model gemini:gemini-2.0-flash)`);
  console.log(`  ${chalk.cyan('/model <m>')}               Switch model for current provider`);
  console.log(`  ${chalk.cyan('/models')}                  List available models for current provider`);
  console.log(`  ${chalk.cyan('/sessions')}                List active shell sessions`);
  console.log(`  ${chalk.cyan('/procs')}                   List background processes`);
  console.log(`  ${chalk.cyan('/exit')}                    Exit and save session`);
  console.log('');
  console.log(chalk.bold('Session resume:'));
  console.log(`  When you exit, your session is saved with a UUID.`);
  console.log(`  Resume with: ${chalk.cyan('ncc resume <uuid>')}`);
  console.log(`  List saved sessions: ${chalk.cyan('ncc resume')}`);
  console.log('');
  console.log(chalk.bold('Permission modes') + chalk.dim(' (Shift+Tab to cycle):'));
  console.log(`  ${chalk.green('always-allow')}            Execute all tools without asking`);
  console.log(`  ${chalk.yellow('allow-commands')}          Ask only for write/destructive tools`);
  console.log(`  ${chalk.red('always-ask')}              Ask before every tool execution`);
  console.log('');
  console.log(chalk.bold('Providers:'));
  console.log(`  ${chalk.yellow('claude')}   Anthropic Claude (requires ANTHROPIC_API_KEY)`);
  console.log(`  ${chalk.yellow('openai')}   OpenAI GPT models (requires OPENAI_API_KEY)`);
  console.log(`  ${chalk.yellow('gemini')}   Google Gemini (requires GEMINI_API_KEY)`);
  console.log(`  ${chalk.yellow('ollama')}   Local Ollama models (no key required)`);
  console.log('');
  console.log(chalk.bold('Shell tools:'));
  console.log(`  ${chalk.yellow('run_shell')}         Run a command (add session_id for persistent env)`);
  console.log(`  ${chalk.yellow('start_background')}  Start a long-running background process`);
  console.log(`  ${chalk.yellow('stop_background')}   Stop a background process`);
  console.log(`  ${chalk.yellow('list_background')}   List background processes`);
  console.log(`  ${chalk.yellow('list_containers')}   List running Docker containers`);
  console.log(`  ${chalk.yellow('container_logs')}    Get logs from a Docker container`);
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

function providerLabel(provider: ProviderName): string {
  return PROVIDER_LABELS[provider] ?? provider;
}

function printBanner(model: string, provider: ProviderName, permMode: PermissionMode): void {
  console.log('');
  console.log(chalk.bold.blue('  ███╗   ██╗ ██████╗ ██████╗ '));
  console.log(chalk.bold.blue('  ████╗  ██║██╔════╝██╔════╝ '));
  console.log(chalk.bold.blue('  ██╔██╗ ██║██║     ██║      ') + chalk.bold.white(' NCC CLI'));
  console.log(chalk.bold.blue('  ██║╚██╗██║██║     ██║      ') + chalk.dim(` Model: ${model} (${providerLabel(provider)})`));
  console.log(chalk.bold.blue('  ██║ ╚████║╚██████╗╚██████╗ ') + chalk.dim(` cwd: ${process.cwd()}`));
  console.log(chalk.bold.blue('  ╚═╝  ╚═══╝ ╚═════╝ ╚═════╝ ') + chalk.dim(' Mode: ') + permissionModeColor(permMode) + chalk.dim(' [Shift+Tab to cycle]'));
  console.log('');
  console.log(chalk.dim('Type your message, or /help for available commands.'));
  console.log('');
}

export interface ReplContext {
  agent: Agent;
}

export interface StartReplOptions {
  existingSession?: SessionData;
}

export async function startRepl(agent: Agent, options: StartReplOptions = {}): Promise<void> {
  readline.emitKeypressEvents(process.stdin);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  // Create or use existing session
  let currentSession: SessionData;
  if (options.existingSession) {
    currentSession = options.existingSession;
    agent.setHistory(currentSession.history);
    console.log(chalk.dim(`\nResumed session: ${currentSession.id}`));
    console.log(chalk.dim(`  Created: ${new Date(currentSession.createdAt).toLocaleString()}`));
    console.log(chalk.dim(`  Messages: ${currentSession.history.length}`));
  } else {
    currentSession = createSession(
      agent.getProviderName(),
      agent.getModel(),
      agent.getPermissionMode(),
    );
  }

  const saveAndExit = (code: number = 0): void => {
    // Update session with current state before saving
    currentSession.history = agent.getHistory();
    currentSession.model = agent.getModel();
    currentSession.provider = agent.getProviderName();
    currentSession.permissionMode = agent.getPermissionMode();
    
    // Only save if there's history
    if (currentSession.history.length > 0) {
      saveSession(currentSession);
      console.log(chalk.dim(`\nSession saved. Resume with:`));
      console.log(chalk.cyan(`  ncc resume ${currentSession.id}`));
    }
    console.log(chalk.dim('Goodbye!'));
    process.exit(code);
  };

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
    saveAndExit(0);
  });

  // Handle Ctrl+C
  process.on('SIGINT', () => {
    rl.close();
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
          rl.close();
          saveAndExit(0);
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
        case '/undo': {
          const result = fileHistory.undo();
          if (!result) {
            console.log(chalk.yellow('Nothing to undo.'));
          } else {
            console.log(chalk.green(`  ↩ ${result}`));
          }
          break;
        }
        case '/history': {
          const snapshots = fileHistory.list();
          if (snapshots.length === 0) {
            console.log(chalk.dim('No file changes recorded this session.'));
          } else {
            console.log('');
            console.log(chalk.bold('Recent file changes (newest first):'));
            for (const s of snapshots.slice(0, 15)) {
              const time = s.timestamp.toLocaleTimeString();
              const wasNew = s.previousContent === null ? chalk.dim(' (new file)') : '';
              console.log(`  ${chalk.cyan(s.toolName)} ${chalk.dim(time)}  ${s.path}${wasNew}`);
            }
            console.log('');
            console.log(chalk.dim('Use /undo to revert the most recent change.'));
            console.log('');
          }
          break;
        }
        case '/help':
          printHelp();
          break;
        case '/models':
          await handleListModels(agent);
          break;
        case '/sessions': {
          const { shellManager } = await import('./shell/manager');
          const sessions = shellManager.listSessions();
          if (sessions.length === 0) {
            console.log(chalk.dim('No active shell sessions.'));
          } else {
            console.log('');
            console.log(chalk.bold('Active shell sessions:'));
            for (const s of sessions) {
              const status = s.dead ? chalk.red('dead') : chalk.green('alive');
              console.log(`  ${chalk.cyan(s.id)}  ${status}  cwd: ${chalk.dim(s.cwd)}`);
            }
            console.log('');
          }
          break;
        }
        case '/procs': {
          const { bgManager } = await import('./shell/background');
          const procs = bgManager.list();
          if (procs.length === 0) {
            console.log(chalk.dim('No background processes.'));
          } else {
            console.log('');
            console.log(chalk.bold('Background processes:'));
            for (const p of procs) {
              const statusColor =
                p.status === 'running'
                  ? chalk.green(p.status)
                  : p.status === 'exited'
                    ? chalk.dim(p.status)
                    : chalk.red(p.status);
              console.log(`  ${chalk.cyan(p.id)}  ${statusColor}  pid:${p.pid}  ${chalk.dim(p.command)}`);
            }
            console.log('');
          }
          break;
        }
        case '/model': {
          if (parts.length === 1) {
            console.log(chalk.dim(`Current model: ${chalk.bold(agent.getModel())} (${providerLabel(agent.getProviderName())})`));
            console.log(chalk.dim('Usage: /model gemini:gemini-2.0-flash  or  /model qwen2.5-coder:latest'));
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

async function handleListModels(agent: Agent): Promise<void> {
  const provider = agent.getProviderName();
  console.log('');
  console.log(chalk.bold(`Available models for ${providerLabel(provider)}:`));

  if (provider === 'ollama') {
    const { getOllamaHost } = await import('./config');
    const { listOllamaModels } = await import('./ollama');
    const host = getOllamaHost();
    process.stdout.write(chalk.dim('  Fetching from Ollama...'));
    const models = await listOllamaModels(host);
    process.stdout.write('\r' + ' '.repeat(40) + '\r');
    if (models.length === 0) {
      console.log(chalk.yellow(`  No models found at ${host}. Pull one with: ollama pull qwen2.5-coder`));
    } else {
      for (const m of models) {
        const current = m === agent.getModel() ? chalk.green(' ← current') : '';
        console.log(`  ${chalk.yellow(m)}${current}`);
      }
    }
  } else {
    const modelList =
      provider === 'openai' ? OPENAI_MODELS
      : provider === 'gemini' ? GEMINI_MODELS
      : CLAUDE_MODELS;

    for (const m of modelList) {
      const current = m === agent.getModel() ? chalk.green(' ← current') : '';
      console.log(`  ${chalk.yellow(m)}${current}`);
    }
  }
  console.log('');
  console.log(chalk.dim('Switch with: /model <model-name>'));
  console.log('');
}

async function handleModelSwitch(agent: Agent, arg: string): Promise<void> {
  const colonIdx = arg.indexOf(':');

  // Detect "provider:model" format — but be careful of Ollama "name:tag" models like "qwen2.5:latest"
  // Strategy: if text before first colon is a known provider name, treat it as provider:model
  const beforeColon = colonIdx !== -1 ? arg.slice(0, colonIdx).toLowerCase() : '';
  const knownProviders: ProviderName[] = ['claude', 'openai', 'gemini', 'ollama'];

  if (colonIdx !== -1 && knownProviders.includes(beforeColon as ProviderName)) {
    const newProvider = beforeColon as ProviderName;
    const modelName = arg.slice(colonIdx + 1);
    const { newProvider: newProviderInstance, newModel } = await initProvider(newProvider, modelName);
    if (!newProviderInstance) return;
    agent.setProvider(newProviderInstance, newProvider, newModel);
    console.log(chalk.green(`Switched to ${providerLabel(newProvider)}: ${newModel}`));
    console.log(chalk.dim('(Conversation history cleared due to provider switch)'));
  } else {
    // Plain model name (possibly with tag like "qwen2.5:latest") — keep current provider
    agent.setModel(arg);
    console.log(chalk.green(`Model switched to: ${arg}`));
  }
}

async function initProvider(
  provider: ProviderName,
  model: string,
): Promise<{ newProvider: import('./provider').LLMProvider | null; newModel: string }> {
  const { getDefaultModel } = await import('./provider');
  const resolvedModel = model || getDefaultModel(provider);

  switch (provider) {
    case 'openai': {
      const { initOpenAIClient, OpenAIProvider } = await import('./openai');
      const { ensureOpenAIApiKey } = await import('./config');
      try {
        const apiKey = await ensureOpenAIApiKey();
        initOpenAIClient(apiKey);
      } catch {
        console.error(chalk.red('Failed to initialize OpenAI client.'));
        return { newProvider: null, newModel: resolvedModel };
      }
      return { newProvider: new OpenAIProvider(), newModel: resolvedModel };
    }
    case 'gemini': {
      const { GeminiProvider } = await import('./gemini');
      const { ensureGeminiApiKey } = await import('./config');
      try {
        const apiKey = await ensureGeminiApiKey();
        return { newProvider: new GeminiProvider(apiKey), newModel: resolvedModel };
      } catch {
        console.error(chalk.red('Failed to initialize Gemini client.'));
        return { newProvider: null, newModel: resolvedModel };
      }
    }
    case 'ollama': {
      const { OllamaProvider, isOllamaAvailable } = await import('./ollama');
      const { getOllamaHost } = await import('./config');
      const host = getOllamaHost();
      const available = await isOllamaAvailable(host);
      if (!available) {
        console.error(chalk.red(`Ollama is not reachable at ${host}.`));
        return { newProvider: null, newModel: resolvedModel };
      }
      return { newProvider: new OllamaProvider(host), newModel: resolvedModel };
    }
    default: {
      const { AnthropicProvider, initClient } = await import('./anthropic');
      const { ensureAnthropicApiKey } = await import('./config');
      try {
        const apiKey = await ensureAnthropicApiKey();
        initClient(apiKey);
      } catch {
        // Already initialized
      }
      return { newProvider: new AnthropicProvider(), newModel: resolvedModel };
    }
  }
}

export function createAgentCallbacks(): AgentCallbacks {
  let inToolOutput = false;
  let lastContextWarnRatio = 0;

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

    onContextWarning: (used: number, limit: number) => {
      const ratio = used / limit;
      // Only warn once per 10% increase to avoid spam
      if (ratio - lastContextWarnRatio < 0.1) return;
      lastContextWarnRatio = ratio;
      const pct = Math.round(ratio * 100);
      if (ratio >= 1.0) {
        console.log(chalk.red(`\n  ⚠ Context limit reached (~${used.toLocaleString()} / ${limit.toLocaleString()} tokens). Oldest messages trimmed.`));
      } else {
        console.log(chalk.yellow(`\n  ⚠ Context at ${pct}% (~${used.toLocaleString()} / ${limit.toLocaleString()} tokens). Consider /clear to free space.`));
      }
    },
  };
}
