import { Command } from 'commander';
import chalk from 'chalk';
import {
  ensureAnthropicApiKey,
  ensureOpenAIApiKey,
  getConfig,
  saveConfig,
  getPermissionMode,
} from './config';
import { initClient, AnthropicProvider } from './anthropic';
import { initOpenAIClient, OpenAIProvider } from './openai';
import { Agent, createPermissionPrompt } from './agent';
import { startRepl, createAgentCallbacks } from './repl';
import { type ProviderName, getDefaultModel } from './provider';

const DEFAULT_MODEL_CLAUDE = 'claude-sonnet-4-5';
const DEFAULT_MODEL_OPENAI = 'gpt-4o';

async function main() {
  const program = new Command();

  program
    .name('ncc')
    .description('An agentic CLI coding assistant powered by Claude and OpenAI')
    .version('1.0.0')
    .option('-m, --model <model>', 'Model to use')
    .option('-p, --provider <provider>', 'Provider to use: claude or openai', 'claude')
    .option('--reset-key', 'Reset the stored API key for the active provider')
    .option('--reset-openai-key', 'Reset the stored OpenAI API key')
    .option('--show-key', 'Show the currently configured API key (masked)')
    .parse(process.argv);

  const opts = program.opts<{
    model?: string;
    provider: string;
    resetKey?: boolean;
    resetOpenaiKey?: boolean;
    showKey?: boolean;
  }>();

  // Validate provider
  const providerArg = opts.provider.toLowerCase();
  if (providerArg !== 'claude' && providerArg !== 'openai') {
    console.error(chalk.red(`Unknown provider: ${opts.provider}. Use "claude" or "openai".`));
    process.exit(1);
  }
  const providerName: ProviderName = providerArg as ProviderName;

  // Handle --show-key
  if (opts.showKey) {
    const config = getConfig();
    const anthropicKey = config?.anthropicApiKey ?? config?.apiKey ?? process.env.ANTHROPIC_API_KEY;
    const openaiKey = config?.openaiApiKey ?? process.env.OPENAI_API_KEY;
    if (anthropicKey) {
      const masked = anthropicKey.slice(0, 8) + '...' + anthropicKey.slice(-4);
      console.log(`Anthropic API key: ${masked}`);
    } else {
      console.log('Anthropic API key: not configured');
    }
    if (openaiKey) {
      const masked = openaiKey.slice(0, 8) + '...' + openaiKey.slice(-4);
      console.log(`OpenAI API key: ${masked}`);
    } else {
      console.log('OpenAI API key: not configured');
    }
    process.exit(0);
  }

  // Handle --reset-key (Anthropic)
  if (opts.resetKey) {
    const rl = await import('readline');
    const readline = rl.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise<string>((resolve) => {
      readline.question('Enter new Anthropic API key: ', (ans) => {
        readline.close();
        resolve(ans.trim());
      });
    });
    if (!answer) {
      console.error(chalk.red('No key provided. Aborting.'));
      process.exit(1);
    }
    const config = getConfig() ?? {};
    saveConfig({ ...config, anthropicApiKey: answer });
    console.log(chalk.green('Anthropic API key updated successfully.'));
    process.exit(0);
  }

  // Handle --reset-openai-key
  if (opts.resetOpenaiKey) {
    const rl = await import('readline');
    const readline = rl.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise<string>((resolve) => {
      readline.question('Enter new OpenAI API key: ', (ans) => {
        readline.close();
        resolve(ans.trim());
      });
    });
    if (!answer) {
      console.error(chalk.red('No key provided. Aborting.'));
      process.exit(1);
    }
    const config = getConfig() ?? {};
    saveConfig({ ...config, openaiApiKey: answer });
    console.log(chalk.green('OpenAI API key updated successfully.'));
    process.exit(0);
  }

  // Initialize the chosen provider
  let provider;
  let model: string;

  if (providerName === 'openai') {
    const apiKey = await ensureOpenAIApiKey();
    initOpenAIClient(apiKey);
    provider = new OpenAIProvider();
    model = opts.model ?? DEFAULT_MODEL_OPENAI;
  } else {
    const apiKey = await ensureAnthropicApiKey();
    initClient(apiKey);
    provider = new AnthropicProvider();
    model = opts.model ?? DEFAULT_MODEL_CLAUDE;
  }

  const permissionMode = getPermissionMode();
  const callbacks = createAgentCallbacks();
  const agent = new Agent(model, provider, providerName, permissionMode, callbacks);

  await startRepl(agent);
}

main().catch((err) => {
  console.error(chalk.red('Fatal error:'), err);
  process.exit(1);
});
