import { spawn, type ChildProcess } from 'child_process';

export type ProcessStatus = 'running' | 'stopped' | 'exited';

export interface BackgroundProcess {
  id: string;
  pid: number;
  command: string;
  cwd: string;
  startTime: Date;
  status: ProcessStatus;
  exitCode?: number;
}

const MAX_BUFFER_LINES = 1000;

interface ProcessEntry {
  meta: BackgroundProcess;
  process: ChildProcess;
  outputLines: string[];
}

let counter = 0;

/**
 * Manages long-running background processes.
 * Each process is assigned an ID like "bg-1", "bg-2", etc.
 * Output is buffered in memory (up to MAX_BUFFER_LINES lines).
 */
export class BackgroundProcessManager {
  private processes = new Map<string, ProcessEntry>();

  /** Start a new background process. Returns the process metadata. */
  start(command: string, options?: { cwd?: string; env?: NodeJS.ProcessEnv }): BackgroundProcess {
    counter += 1;
    const id = `bg-${counter}`;
    const cwd = options?.cwd ?? process.cwd();

    const child = spawn(process.env.SHELL ?? '/bin/bash', ['-c', command], {
      cwd,
      env: { ...process.env, ...(options?.env ?? {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    });

    const meta: BackgroundProcess = {
      id,
      pid: child.pid ?? -1,
      command,
      cwd,
      startTime: new Date(),
      status: 'running',
    };

    const entry: ProcessEntry = { meta, process: child, outputLines: [] };
    this.processes.set(id, entry);

    const appendLine = (text: string) => {
      const lines = text.split('\n');
      for (const line of lines) {
        if (line === '') continue;
        entry.outputLines.push(line);
        if (entry.outputLines.length > MAX_BUFFER_LINES) {
          entry.outputLines.shift();
        }
      }
    };

    child.stdout?.on('data', (data: Buffer) => appendLine(data.toString()));
    child.stderr?.on('data', (data: Buffer) => appendLine(`[stderr] ${data.toString()}`));

    child.on('close', (code) => {
      meta.status = 'exited';
      meta.exitCode = code ?? undefined;
    });

    child.on('error', (err) => {
      meta.status = 'exited';
      appendLine(`[error] ${err.message}`);
    });

    return meta;
  }

  /** Stop a background process by ID (sends SIGTERM, then SIGKILL after 3 s). */
  stop(id: string): { ok: boolean; message: string } {
    const entry = this.processes.get(id);
    if (!entry) return { ok: false, message: `No process with id: ${id}` };
    if (entry.meta.status !== 'running') {
      return { ok: false, message: `Process ${id} is not running (status: ${entry.meta.status})` };
    }

    entry.process.kill('SIGTERM');
    entry.meta.status = 'stopped';

    // Force-kill if it doesn't exit within 3 s
    const forceKill = setTimeout(() => {
      if (!entry.process.killed) {
        entry.process.kill('SIGKILL');
      }
    }, 3000);
    entry.process.once('close', () => clearTimeout(forceKill));

    return { ok: true, message: `Sent SIGTERM to process ${id} (pid ${entry.meta.pid})` };
  }

  /**
   * Retrieve buffered output for a process.
   * @param id  Process ID
   * @param lines  How many tail lines to return (default: 50)
   */
  getOutput(id: string, lines = 50): string {
    const entry = this.processes.get(id);
    if (!entry) return `Error: No process with id: ${id}`;
    const tail = entry.outputLines.slice(-lines);
    if (tail.length === 0) return '(no output yet)';
    return tail.join('\n');
  }

  /** List all tracked processes. */
  list(): BackgroundProcess[] {
    return Array.from(this.processes.values()).map((e) => ({ ...e.meta }));
  }

  /** Remove exited/stopped processes from the registry. */
  cleanup(): void {
    for (const [id, entry] of this.processes.entries()) {
      if (entry.meta.status !== 'running') {
        this.processes.delete(id);
      }
    }
  }

  /** Wait for a process to finish and return its exit code + output. */
  waitFor(id: string, timeoutMs = 60_000): Promise<{ exitCode: number; output: string }> {
    const entry = this.processes.get(id);
    if (!entry) return Promise.reject(new Error(`No process with id: ${id}`));
    if (entry.meta.status !== 'running') {
      return Promise.resolve({
        exitCode: entry.meta.exitCode ?? 0,
        output: this.getOutput(id, 200),
      });
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for process ${id} after ${timeoutMs}ms`));
      }, timeoutMs);

      entry.process.once('close', (code) => {
        clearTimeout(timer);
        resolve({
          exitCode: code ?? 0,
          output: this.getOutput(id, 200),
        });
      });
    });
  }
}

/** Singleton background process manager shared across all tools. */
export const bgManager = new BackgroundProcessManager();

process.on('exit', () => {
  for (const proc of bgManager.list()) {
    if (proc.status === 'running') {
      try {
        process.kill(proc.pid, 'SIGTERM');
      } catch {
        // ignore
      }
    }
  }
});
