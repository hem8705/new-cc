import * as fs from 'fs';
import * as path from 'path';
import { AgentTool } from './index';

interface ReadFileInput {
  path: string;
  start_line?: number;
  end_line?: number;
}

export const readFileTool: AgentTool = {
  name: 'read_file',
  description:
    'Read the contents of a file. Optionally specify start_line and end_line to read a specific range (1-indexed).',
  input_schema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The path to the file to read (absolute or relative to cwd)',
      },
      start_line: {
        type: 'number',
        description: 'The line number to start reading from (1-indexed, optional)',
      },
      end_line: {
        type: 'number',
        description: 'The line number to stop reading at (1-indexed, inclusive, optional)',
      },
    },
    required: ['path'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as ReadFileInput;
    const filePath = path.resolve(input.path);

    if (!fs.existsSync(filePath)) {
      return `Error: File not found: ${filePath}`;
    }

    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      return `Error: Path is a directory, not a file: ${filePath}`;
    }

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');

    if (input.start_line !== undefined || input.end_line !== undefined) {
      const start = Math.max(1, input.start_line ?? 1) - 1;
      const end = input.end_line !== undefined ? input.end_line : lines.length;
      const selected = lines.slice(start, end);
      return selected
        .map((line, i) => `${String(start + i + 1).padStart(6)}| ${line}`)
        .join('\n');
    }

    return lines.map((line, i) => `${String(i + 1).padStart(6)}| ${line}`).join('\n');
  },
};
