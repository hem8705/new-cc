import { Command } from 'commander';
import chalk from 'chalk';
import { ensureApiKey, saveConfig, getConfig } from './config';
import { initClient } from './anthropic';
import { Agent } from './agent';
import { startRepl, createAgentCallbacks } from './repl';

const DEFAULT_MODEL = 'claude-sonnet-4-5';

async function main() {
  const program = new Command();

  program
    .name('cc')
    .description('An agentic CLI coding assistant powered by Claude')
    .version('1.0.0')
    .option('-m, --model <model>', 'Claude model to use', DEFAULT_MODEL)
    .option('--reset-key', 'Reset the stored API key')
    .option('--show-key', 'Show the currently configured API key (masked)')
    .parse(process.argv);

  const opts = program.opts<{
    model: string;
    resetKey?: boolean;
    showKey?: boolean;
  }>();

  // Handle --show-key
  if (opts.showKey) {
    const config = getConfig();
    if (config?.apiKey) {
      const masked = config.apiKey.slice(0, 8) + '...' + config.apiKey.slice(-4);
      console.log(`Stored API key: ${masked}`);
    } else if (process.env.ANTHROPIC_API_KEY) {
      const k = process.env.ANTHROPIC_API_KEY;
      const masked = k.slice(0, 8) + '...' + k.slice(-4);
      console.log(`API key from environment: ${masked}`);
    } else {
      console.log('No API key configured.');
    }
    process.exit(0);
  }

  // Handle --reset-key
  if (opts.resetKey) {
    const readline = await import('readline');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await new Promise<string>((resolve) => {
      rl.question('Enter new Anthropic API key: ', (ans) => {
        rl.close();
        resolve(ans.trim());
      });
    });
    if (!answer) {
      console.error(chalk.red('No key provided. Aborting.'));
      process.exit(1);
    }
    saveConfig({ apiKey: answer, model: opts.model });
    console.log(chalk.green('API key updated successfully.'));
    process.exit(0);
  }

  // Get or prompt for API key
  const apiKey = await ensureApiKey();
  initClient(apiKey);

  const model = opts.model;

  const callbacks = createAgentCallbacks();
  const agent = new Agent(model, callbacks);

  await startRepl(agent, model);
}

main().catch((err) => {
  console.error(chalk.red('Fatal error:'), err);
  process.exit(1);
});
