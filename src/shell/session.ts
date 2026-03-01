import { spawn, type ChildProcess } from 'child_process';
import { randomUUID } from 'crypto';

const MAX_OUTPUT_LINES = 500;

export interface ShellExecResult {
  output: string;
  exitCode: number;
  cwd: string;
}

/**
 * A persistent shell session that preserves environment variables,
 * working directory changes, and other shell state between commands.
 *
 * Commands are wrapped with a unique per-session boundary marker so we
 * can reliably detect when each command finishes and capture its output
 * and exit code.
 */
export class ShellSession {
  private process: ChildProcess;
  private cwd: string;
  /** Unique prefix embedded in every end-marker for this session */
  private readonly markerPrefix: string;
  private dead = false;

  constructor(options?: { cwd?: string; env?: NodeJS.ProcessEnv }) {
    this.cwd = options?.cwd ?? process.cwd();
    this.markerPrefix = `__NCC_${randomUUID().replace(/-/g, '')}_END`;

    this.process = spawn(process.env.SHELL ?? '/bin/bash', [], {
      cwd: this.cwd,
      env: { ...process.env, ...(options?.env ?? {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this.process.on('close', () => {
      this.dead = true;
    });

    // Drain any startup banner / prompt from the shell
    this.process.stdout?.resume();
    this.process.stderr?.resume();
  }

  get isDead(): boolean {
    return this.dead;
  }

  getCwd(): string {
    return this.cwd;
  }

  /**
   * Execute a command inside the session and return its combined stdout+stderr,
   * exit code, and the updated working directory.
   */
  async execute(command: string, timeoutMs = 30_000): Promise<ShellExecResult> {
    if (this.dead) {
      throw new Error('Shell session is dead. Please create a new session.');
    }

    // Each invocation gets its own marker ID so concurrent calls (which we
    // don't make, but just in case) can't collide.
    const markerId = randomUUID().replace(/-/g, '');
    const marker = `${this.markerPrefix}_${markerId}`;

    // Wrap the command: redirect stderr to stdout so we capture everything,
    // then emit the end-marker carrying exit code and current directory.
    const wrapped =
      `{ ${command}; } 2>&1\n` +
      `__ncc_exit__=$?\n` +
      `printf '%s:%s:%s\\n' "${marker}" "$__ncc_exit__" "$(pwd)"\n`;

    return new Promise((resolve, reject) => {
      let accumulated = '';

      const cleanup = () => {
        this.process.stdout?.removeListener('data', onData);
      };

      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`Command timed out after ${timeoutMs}ms: ${command}`));
      }, timeoutMs);

      const onData = (data: Buffer) => {
        accumulated += data.toString();

        const markerIdx = accumulated.indexOf(marker + ':');
        if (markerIdx === -1) return;

        clearTimeout(timer);
        cleanup();

        const beforeMarker = accumulated.slice(0, markerIdx);
        const afterMarker = accumulated.slice(markerIdx + marker.length + 1);
        const newlineIdx = afterMarker.indexOf('\n');
        const markerLine =
          newlineIdx >= 0 ? afterMarker.slice(0, newlineIdx) : afterMarker;

        const colonIdx = markerLine.indexOf(':');
        const exitCode = colonIdx >= 0 ? parseInt(markerLine.slice(0, colonIdx), 10) || 0 : 0;
        const newCwd = colonIdx >= 0 ? markerLine.slice(colonIdx + 1) : '';

        if (newCwd) this.cwd = newCwd;

        const raw = beforeMarker.trim();
        const lines = raw.split('\n');
        const output =
          lines.length > MAX_OUTPUT_LINES
            ? lines.slice(0, MAX_OUTPUT_LINES).join('\n') +
              `\n... (truncated, ${lines.length - MAX_OUTPUT_LINES} more lines)`
            : raw || '(command completed with no output)';

        resolve({ output, exitCode, cwd: this.cwd });
      };

      this.process.stdout?.on('data', onData);
      this.process.stdin?.write(wrapped);
    });
  }

  /** Gracefully terminate the session. */
  close(): void {
    if (!this.dead) {
      this.process.stdin?.end();
      this.process.kill('SIGTERM');
      this.dead = true;
    }
  }
}
