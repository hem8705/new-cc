import { execSync } from 'child_process';
import { AgentTool } from './index';

interface ShellInput {
  command: string;
  working_directory?: string;
  timeout_ms?: number;
}

const BLOCKED_PATTERNS = [
  /rm\s+-rf\s+\/(?!\s)/,
  /mkfs/,
  /dd\s+if=/,
  /:(){ :|:& };:/,
];

export const shellTool: AgentTool = {
  name: 'run_shell',
  description:
    'Execute a shell command and return its output. Use for running scripts, installing packages, compiling code, running tests, etc.',
  input_schema: {
    type: 'object',
    properties: {
      command: {
        type: 'string',
        description: 'The shell command to execute',
      },
      working_directory: {
        type: 'string',
        description: 'The directory to run the command in (defaults to current directory)',
      },
      timeout_ms: {
        type: 'number',
        description: 'Timeout in milliseconds (default 30000, max 120000)',
      },
    },
    required: ['command'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as ShellInput;

    for (const pattern of BLOCKED_PATTERNS) {
      if (pattern.test(input.command)) {
        return `Error: Command blocked for safety reasons: ${input.command}`;
      }
    }

    const timeout = Math.min(input.timeout_ms ?? 30000, 120000);
    const cwd = input.working_directory ?? process.cwd();

    try {
      const output = execSync(input.command, {
        cwd,
        timeout,
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      const trimmed = output.trim();
      // Limit output to prevent overwhelming context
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
