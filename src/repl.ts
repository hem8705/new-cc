import * as readline from 'readline';
import chalk from 'chalk';
import { Agent, formatToolInput } from './agent';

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
  console.log(`  ${chalk.cyan('/help')}     Show this help message`);
  console.log(`  ${chalk.cyan('/clear')}    Clear conversation history`);
  console.log(`  ${chalk.cyan('/cwd')}      Show current working directory`);
  console.log(`  ${chalk.cyan('/exit')}     Exit the program`);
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

export async function startRepl(agent: Agent, model: string): Promise<void> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  });

  // Print welcome banner
  console.log('');
  console.log(chalk.bold.blue('  ██████╗ ██████╗ '));
  console.log(chalk.bold.blue('  ██╔════╝██╔════╝ '));
  console.log(chalk.bold.blue('  ██║     ██║      ') + chalk.bold.white(' Claude Code CLI'));
  console.log(chalk.bold.blue('  ██║     ██║      ') + chalk.dim(` Model: ${model}`));
  console.log(chalk.bold.blue('  ╚██████╗╚██████╗ ') + chalk.dim(` cwd: ${process.cwd()}`));
  console.log(chalk.bold.blue('   ╚═════╝ ╚═════╝ '));
  console.log('');
  console.log(chalk.dim('Type your message, or /help for available commands.'));
  console.log('');

  const prompt = (): Promise<string> => {
    return new Promise((resolve) => {
      rl.question(chalk.green('> '), (line) => {
        resolve(line);
      });
    });
  };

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
      const cmd = userInput.toLowerCase().split(' ')[0];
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
          console.log(chalk.dim('Conversation history cleared.'));
          break;
        case '/cwd':
          console.log(chalk.dim(process.cwd()));
          break;
        case '/help':
          printHelp();
          break;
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

export function createAgentCallbacks() {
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
  };
}
