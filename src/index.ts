import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs';
import {
  ensureAnthropicApiKey,
  ensureOpenAIApiKey,
  ensureGeminiApiKey,
  getOllamaHost,
  getConfig,
  saveConfig,
  getPermissionMode,
  type Config,
} from './config';
import { initClient, AnthropicProvider } from './anthropic';
import { initOpenAIClient, OpenAIProvider } from './openai';
import { GeminiProvider } from './gemini';
import { OllamaProvider, isOllamaAvailable } from './ollama';
import { Agent, createPermissionPrompt } from './agent';
import { startRepl, createAgentCallbacks } from './repl';
import { type ProviderName, getDefaultModel } from './provider';
import { loadSession, listSessions } from './sessions';
import type { LLMProvider } from './provider';

async function initProviderByName(providerName: ProviderName): Promise<LLMProvider | null> {
  switch (providerName) {
    case 'openai': {
      const apiKey = await ensureOpenAIApiKey();
      initOpenAIClient(apiKey);
      return new OpenAIProvider();
    }
    case 'gemini': {
      const apiKey = await ensureGeminiApiKey();
      return new GeminiProvider(apiKey);
    }
    case 'ollama': {
      const host = getOllamaHost();
      const available = await isOllamaAvailable(host);
      if (!available) {
        console.error(chalk.red(`Ollama is not reachable at ${host}.`));
        return null;
      }
      return new OllamaProvider(host);
    }
    default: {
      const apiKey = await ensureAnthropicApiKey();
      initClient(apiKey);
      return new AnthropicProvider();
    }
  }
}

async function main() {
  const program = new Command();

  program
    .name('ncc')
    .description('An agentic CLI coding assistant powered by Claude, OpenAI, Gemini, and Ollama')
    .version('1.0.0')
    .argument('[prompt]', 'Run a one-shot prompt and exit (non-interactive mode)')
    .option('-m, --model <model>', 'Model to use')
    .option('-p, --provider <provider>', 'Provider: claude, openai, gemini, ollama', 'claude')
    .option('--file <path>', 'Read prompt from a file (non-interactive mode)')
    .option('--reset-key', 'Reset the stored Anthropic API key')
    .option('--reset-openai-key', 'Reset the stored OpenAI API key')
    .option('--reset-gemini-key', 'Reset the stored Gemini API key')
    .option('--ollama-host <url>', 'Ollama host URL (default: http://localhost:11434)')
    .option('--show-key', 'Show the currently configured API keys (masked)')
    .action(async (prompt: string | undefined, opts: {
      model?: string;
      provider: string;
      file?: string;
      resetKey?: boolean;
      resetOpenaiKey?: boolean;
      resetGeminiKey?: boolean;
      ollamaHost?: string;
      showKey?: boolean;
    }) => {
      // Collect one-shot prompt: positional arg, --file, or piped stdin
      let oneShotPrompt: string | null = null;
      if (prompt) {
        oneShotPrompt = prompt;
      } else if (opts.file) {
        if (!fs.existsSync(opts.file)) {
          console.error(chalk.red(`File not found: ${opts.file}`));
          process.exit(1);
        }
        oneShotPrompt = fs.readFileSync(opts.file, 'utf-8').trim();
      } else if (!process.stdin.isTTY) {
        oneShotPrompt = fs.readFileSync('/dev/stdin', 'utf-8').trim();
      }

      // Apply config defaults for provider and model when not explicitly set via CLI flags
      const savedConfig: Config = getConfig() ?? {};
      const providerFromConfig = savedConfig.defaultProvider;
      const modelFromConfig = savedConfig.defaultModel;

      // opts.provider has default 'claude' from Commander — check if it was explicitly set
      const providerExplicit = process.argv.some((a) => a === '-p' || a === '--provider');
      const resolvedProviderArg = providerExplicit ? opts.provider : (providerFromConfig ?? opts.provider);

      // Validate provider
      const providerArg = resolvedProviderArg.toLowerCase();
      const validProviders: ProviderName[] = ['claude', 'openai', 'gemini', 'ollama'];
      if (!validProviders.includes(providerArg as ProviderName)) {
        console.error(
          chalk.red(`Unknown provider: ${opts.provider}. Use: ${validProviders.join(', ')}.`),
        );
        process.exit(1);
      }
      const providerName: ProviderName = providerArg as ProviderName;

      // Handle --show-key
      if (opts.showKey) {
        const config = getConfig();
        const anthropicKey = config?.anthropicApiKey ?? config?.apiKey ?? process.env.ANTHROPIC_API_KEY;
        const openaiKey = config?.openaiApiKey ?? process.env.OPENAI_API_KEY;
        const geminiKey = config?.geminiApiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
        const ollamaHost = config?.ollamaHost ?? process.env.OLLAMA_HOST ?? 'http://localhost:11434';

        const mask = (k: string) => k.slice(0, 8) + '...' + k.slice(-4);
        console.log(`Anthropic: ${anthropicKey ? mask(anthropicKey) : 'not configured'}`);
        console.log(`OpenAI:    ${openaiKey ? mask(openaiKey) : 'not configured'}`);
        console.log(`Gemini:    ${geminiKey ? mask(geminiKey) : 'not configured'}`);
        console.log(`Ollama:    ${ollamaHost} (no key required)`);
        process.exit(0);
      }

      // Handle key resets
      if (opts.resetKey) {
        await resetKey('Anthropic', async (key) => {
          const config = getConfig() ?? {};
          saveConfig({ ...config, anthropicApiKey: key });
        });
        process.exit(0);
      }

      if (opts.resetOpenaiKey) {
        await resetKey('OpenAI', async (key) => {
          const config = getConfig() ?? {};
          saveConfig({ ...config, openaiApiKey: key });
        });
        process.exit(0);
      }

      if (opts.resetGeminiKey) {
        await resetKey('Gemini', async (key) => {
          const config = getConfig() ?? {};
          saveConfig({ ...config, geminiApiKey: key });
        });
        process.exit(0);
      }

      // Handle --ollama-host flag (persist to config)
      if (opts.ollamaHost) {
        const config = getConfig() ?? {};
        saveConfig({ ...config, ollamaHost: opts.ollamaHost });
        console.log(chalk.green(`Ollama host set to: ${opts.ollamaHost}`));
      }

      // Initialize the chosen provider
      let provider;
      let model: string;

      switch (providerName) {
        case 'openai': {
          const apiKey = await ensureOpenAIApiKey();
          initOpenAIClient(apiKey);
          provider = new OpenAIProvider();
          model = opts.model ?? modelFromConfig ?? getDefaultModel('openai');
          break;
        }
        case 'gemini': {
          const apiKey = await ensureGeminiApiKey();
          provider = new GeminiProvider(apiKey);
          model = opts.model ?? modelFromConfig ?? getDefaultModel('gemini');
          break;
        }
        case 'ollama': {
          const host = opts.ollamaHost ?? getOllamaHost();
          const available = await isOllamaAvailable(host);
          if (!available) {
            console.error(chalk.red(`Ollama is not reachable at ${host}.`));
            console.error(chalk.dim('Make sure Ollama is running: https://ollama.com'));
            process.exit(1);
          }
          provider = new OllamaProvider(host);
          model = opts.model ?? modelFromConfig ?? getDefaultModel('ollama');
          console.log(chalk.dim(`Connected to Ollama at ${host}`));
          break;
        }
        default: {
          const apiKey = await ensureAnthropicApiKey();
          initClient(apiKey);
          provider = new AnthropicProvider();
          model = opts.model ?? modelFromConfig ?? getDefaultModel('claude');
        }
      }

      const permissionMode = getPermissionMode();
      const callbacks = createAgentCallbacks();
      const agent = new Agent(model, provider, providerName, permissionMode, callbacks);

      if (oneShotPrompt) {
        process.stdout.write(chalk.bold.blue('Assistant: '));
        try {
          await agent.send(oneShotPrompt);
        } catch (err: unknown) {
          const error = err as { status?: number; message?: string };
          console.log('');
          if (error.status === 401) {
            console.error(chalk.red('Authentication error: Invalid API key. Run with --reset-key to update it.'));
          } else {
            console.error(chalk.red(`Error: ${error.message ?? String(err)}`));
          }
          process.exit(1);
        }
        console.log('');
        process.exit(0);
      }

      await startRepl(agent);
    });

  // Resume subcommand
  program
    .command('resume [sessionId]')
    .description('Resume a previous session')
    .action(async (sessionId?: string) => {
      if (!sessionId) {
        // List available sessions
        const sessions = listSessions();
        if (sessions.length === 0) {
          console.log(chalk.yellow('No saved sessions found.'));
          process.exit(0);
        }
        console.log('');
        console.log(chalk.bold('Saved sessions (most recent first):'));
        for (const s of sessions) {
          const date = new Date(s.updatedAt).toLocaleString();
          console.log(`  ${chalk.cyan(s.id)}`);
          console.log(chalk.dim(`    ${s.provider}:${s.model} | ${s.messageCount} messages | ${date}`));
          console.log(chalk.dim(`    cwd: ${s.cwd}`));
        }
        console.log('');
        console.log(chalk.dim('Usage: ncc resume <session-id>'));
        process.exit(0);
      }

      const session = loadSession(sessionId);
      if (!session) {
        console.error(chalk.red(`Session not found: ${sessionId}`));
        console.log(chalk.dim('Run `ncc resume` to see available sessions.'));
        process.exit(1);
      }

      // Initialize the provider from the session
      const provider = await initProviderByName(session.provider);
      if (!provider) {
        console.error(chalk.red(`Failed to initialize provider: ${session.provider}`));
        process.exit(1);
      }

      const callbacks = createAgentCallbacks();
      const agent = new Agent(
        session.model,
        provider,
        session.provider,
        session.permissionMode,
        callbacks,
      );

      await startRepl(agent, { existingSession: session });
    });

  await program.parseAsync(process.argv);
}

async function resetKey(label: string, save: (key: string) => Promise<void>): Promise<void> {
  const rl = await import('readline');
  const readline = rl.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise<string>((resolve) => {
    readline.question(`Enter new ${label} API key: `, (ans) => {
      readline.close();
      resolve(ans.trim());
    });
  });
  if (!answer) {
    console.error(chalk.red('No key provided. Aborting.'));
    process.exit(1);
  }
  await save(answer);
  console.log(chalk.green(`${label} API key updated successfully.`));
}

main().catch((err) => {
  console.error(chalk.red('Fatal error:'), err);
  process.exit(1);
});
