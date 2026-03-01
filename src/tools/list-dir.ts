import * as fs from 'fs';
import * as path from 'path';
import { AgentTool } from './index';

interface ListDirInput {
  path: string;
  recursive?: boolean;
}

function listRecursive(dirPath: string, base: string, depth: number, maxDepth: number): string[] {
  if (depth > maxDepth) return [];
  const results: string[] = [];

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [`Error reading directory: ${dirPath}`];
  }

  // Sort: directories first, then files
  entries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.env') continue;
    const rel = path.join(base, entry.name);
    const indent = '  '.repeat(depth);
    if (entry.isDirectory()) {
      results.push(`${indent}${entry.name}/`);
      if (depth < maxDepth) {
        results.push(...listRecursive(path.join(dirPath, entry.name), rel, depth + 1, maxDepth));
      }
    } else {
      const stat = fs.statSync(path.join(dirPath, entry.name));
      const size = formatSize(stat.size);
      results.push(`${indent}${entry.name} (${size})`);
    }
  }

  return results;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

export const listDirTool: AgentTool = {
  name: 'list_directory',
  description: 'List the contents of a directory. Set recursive to true to list subdirectories.',
  input_schema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The directory path to list (absolute or relative to cwd)',
      },
      recursive: {
        type: 'boolean',
        description: 'If true, recursively list subdirectories (max depth 3). Defaults to false.',
      },
    },
    required: ['path'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as ListDirInput;
    const dirPath = path.resolve(input.path);

    if (!fs.existsSync(dirPath)) {
      return `Error: Directory not found: ${dirPath}`;
    }

    const stat = fs.statSync(dirPath);
    if (!stat.isDirectory()) {
      return `Error: Path is not a directory: ${dirPath}`;
    }

    const maxDepth = input.recursive ? 3 : 0;
    const lines = listRecursive(dirPath, '', 0, maxDepth);

    if (lines.length === 0) {
      return `(empty directory)`;
    }

    return `${dirPath}:\n${lines.join('\n')}`;
  },
};
