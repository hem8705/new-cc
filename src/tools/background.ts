import { AgentTool } from './index';
import { bgManager } from '../shell/background';

interface StartBackgroundInput {
  command: string;
  working_directory?: string;
  id_hint?: string;
}

interface StopBackgroundInput {
  id: string;
}

interface GetOutputInput {
  id: string;
  lines?: number;
}

export const startBackgroundTool: AgentTool = {
  name: 'start_background',
  description:
    'Start a long-running process in the background (e.g. a dev server, watcher, or build daemon). ' +
    'Returns a process ID you can use to get output, monitor status, or stop the process.',
  input_schema: {
    type: 'object',
    properties: {
      command: {
        type: 'string',
        description: 'The command to run in the background',
      },
      working_directory: {
        type: 'string',
        description: 'Directory to run the command in',
      },
    },
    required: ['command'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as StartBackgroundInput;
    const proc = bgManager.start(input.command, { cwd: input.working_directory });
    return (
      `Background process started.\n` +
      `  id:      ${proc.id}\n` +
      `  pid:     ${proc.pid}\n` +
      `  command: ${proc.command}\n` +
      `  cwd:     ${proc.cwd}\n` +
      `\nUse get_background_output to see output or stop_background to stop it.`
    );
  },
};

export const stopBackgroundTool: AgentTool = {
  name: 'stop_background',
  description: 'Stop a background process by its ID.',
  input_schema: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        description: 'The background process ID (e.g. "bg-1")',
      },
    },
    required: ['id'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as StopBackgroundInput;
    const result = bgManager.stop(input.id);
    return result.message;
  },
};

export const listBackgroundTool: AgentTool = {
  name: 'list_background',
  description: 'List all background processes (running, stopped, and exited).',
  input_schema: {
    type: 'object',
    properties: {},
    required: [],
  },
  async execute(): Promise<string> {
    const procs = bgManager.list();
    if (procs.length === 0) return 'No background processes.';

    const lines = procs.map((p) => {
      const age = Math.round((Date.now() - p.startTime.getTime()) / 1000);
      const exit = p.exitCode !== undefined ? ` exit:${p.exitCode}` : '';
      return `  ${p.id}  status:${p.status}${exit}  pid:${p.pid}  age:${age}s  cmd: ${p.command}`;
    });
    return 'Background processes:\n' + lines.join('\n');
  },
};

export const getBackgroundOutputTool: AgentTool = {
  name: 'get_background_output',
  description: 'Get the buffered output (stdout + stderr) from a background process.',
  input_schema: {
    type: 'object',
    properties: {
      id: {
        type: 'string',
        description: 'The background process ID (e.g. "bg-1")',
      },
      lines: {
        type: 'number',
        description: 'Number of lines to return from the tail of the output (default: 50)',
      },
    },
    required: ['id'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GetOutputInput;
    return bgManager.getOutput(input.id, input.lines ?? 50);
  },
};
