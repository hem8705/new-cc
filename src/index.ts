import { Command } from 'commander';
import chalk from 'chalk';
import {
  ensureAnthropicApiKey,
  ensureOpenAIApiKey,
  ensureGeminiApiKey,
  getGeminiApiKey,
  getOllamaHost,
  getConfig,
  saveConfig,
  getPermissionMode,
} from './config';
import { initClient, AnthropicProvider } from './anthropic';
import { initOpenAIClient, OpenAIProvider } from './openai';
import { GeminiProvider } from './gemini';
import { OllamaProvider, isOllamaAvailable } from './ollama';
import { Agent, createPermissionPrompt } from './agent';
import { startRepl, createAgentCallbacks } from './repl';
import { type ProviderName, getDefaultModel } from './provider';

async function main() {
  const program = new Command();

  program
    .name('ncc')
    .description('An agentic CLI coding assistant powered by Claude, OpenAI, Gemini, and Ollama')
    .version('1.0.0')
    .option('-m, --model <model>', 'Model to use')
    .option('-p, --provider <provider>', 'Provider: claude, openai, gemini, ollama', 'claude')
    .option('--reset-key', 'Reset the stored Anthropic API key')
    .option('--reset-openai-key', 'Reset the stored OpenAI API key')
    .option('--reset-gemini-key', 'Reset the stored Gemini API key')
    .option('--ollama-host <url>', 'Ollama host URL (default: http://localhost:11434)')
    .option('--show-key', 'Show the currently configured API keys (masked)')
    .parse(process.argv);

  const opts = program.opts<{
    model?: string;
    provider: string;
    resetKey?: boolean;
    resetOpenaiKey?: boolean;
    resetGeminiKey?: boolean;
    ollamaHost?: string;
    showKey?: boolean;
  }>();

  // Validate provider
  const providerArg = opts.provider.toLowerCase();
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
      model = opts.model ?? getDefaultModel('openai');
      break;
    }
    case 'gemini': {
      const apiKey = await ensureGeminiApiKey();
      provider = new GeminiProvider(apiKey);
      model = opts.model ?? getDefaultModel('gemini');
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
      model = opts.model ?? getDefaultModel('ollama');
      console.log(chalk.dim(`Connected to Ollama at ${host}`));
      break;
    }
    default: {
      const apiKey = await ensureAnthropicApiKey();
      initClient(apiKey);
      provider = new AnthropicProvider();
      model = opts.model ?? getDefaultModel('claude');
    }
  }

  const permissionMode = getPermissionMode();
  const callbacks = createAgentCallbacks();
  const agent = new Agent(model, provider, providerName, permissionMode, callbacks);

  await startRepl(agent);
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
