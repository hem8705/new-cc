import { execSync } from 'child_process';
import { AgentTool } from './index';
import { shellManager } from '../shell/manager';
import { dockerExecutor } from '../shell/docker';

interface ShellInput {
  command: string;
  working_directory?: string;
  timeout_ms?: number;
  /** ID of a persistent shell session. Env vars and cwd carry between calls. */
  session_id?: string;
  /** Docker container name or ID to run the command inside. */
  container?: string;
}

const BLOCKED_PATTERNS = [
  /rm\s+-rf\s+\/(?!\s)/,
  /mkfs/,
  /dd\s+if=/,
  /:(){ :|:& };:/,
];

function checkBlocked(command: string): string | null {
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(command)) {
      return `Error: Command blocked for safety reasons: ${command}`;
    }
  }
  return null;
}

export const shellTool: AgentTool = {
  name: 'run_shell',
  description:
    'Execute a shell command and return its output. ' +
    'Use session_id to run commands in a persistent shell where env vars and working directory carry over between calls. ' +
    'Use container to run a command inside a Docker container.',
  input_schema: {
    type: 'object',
    properties: {
      command: {
        type: 'string',
        description: 'The shell command to execute',
      },
      working_directory: {
        type: 'string',
        description: 'Directory to run the command in (one-shot mode only; ignored when session_id is set)',
      },
      timeout_ms: {
        type: 'number',
        description: 'Timeout in milliseconds (default 30000, max 120000)',
      },
      session_id: {
        type: 'string',
        description:
          'Persistent session ID. Commands in the same session share environment variables and working directory. ' +
          'Use any string as an ID (e.g. "main", "build"). A new session is created automatically if the ID is new.',
      },
      container: {
        type: 'string',
        description: 'Docker container name or ID to execute the command inside.',
      },
    },
    required: ['command'],
  },

  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as ShellInput;

    const blocked = checkBlocked(input.command);
    if (blocked) return blocked;

    const timeout = Math.min(input.timeout_ms ?? 30_000, 120_000);

    // --- Docker container mode ---
    if (input.container) {
      if (!dockerExecutor.isAvailable()) {
        return 'Error: Docker is not available. Make sure the Docker daemon is running.';
      }
      return dockerExecutor.execInContainer(
        input.container,
        input.command,
        input.working_directory,
      );
    }

    // --- Persistent session mode ---
    if (input.session_id !== undefined) {
      const session = shellManager.getOrCreate(input.session_id, input.working_directory);
      try {
        const result = await session.execute(input.command, timeout);
        const header =
          result.exitCode !== 0 ? `Exit code: ${result.exitCode}\n` : '';
        return header + result.output;
      } catch (err) {
        return `Error: ${String(err)}`;
      }
    }

    // --- One-shot mode (original execSync behaviour) ---
    const cwd = input.working_directory ?? process.cwd();
    try {
      const output = execSync(input.command, {
        cwd,
        timeout,
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const trimmed = output.trim();
      const lines = trimmed.split('\n');
      if (lines.length > 500) {
        return lines.slice(0, 500).join('\n') + `\n... (truncated, ${lines.length - 500} more lines)`;
      }
      return trimmed || '(command completed with no output)';
    } catch (err: unknown) {
      const error = err as { stdout?: string; stderr?: string; message?: string; status?: number };
      const stdout = error.stdout?.trim() ?? '';
      const stderr = error.stderr?.trim() ?? '';
      const status = error.status ?? 1;

      const parts: string[] = [`Exit code: ${status}`];
      if (stdout) parts.push(`stdout:\n${stdout}`);
      if (stderr) parts.push(`stderr:\n${stderr}`);
      return parts.join('\n');
    }
  },
};
