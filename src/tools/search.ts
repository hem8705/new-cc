import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { AgentTool } from './index';

interface SearchFilesInput {
  pattern: string;
  directory?: string;
  file_glob?: string;
  case_insensitive?: boolean;
  max_results?: number;
}

export const searchFilesTool: AgentTool = {
  name: 'search_files',
  description:
    'Search for a regex pattern across files in a directory. Returns matching file paths and line content.',
  input_schema: {
    type: 'object',
    properties: {
      pattern: {
        type: 'string',
        description: 'The regex pattern to search for',
      },
      directory: {
        type: 'string',
        description: 'The directory to search in (defaults to current directory)',
      },
      file_glob: {
        type: 'string',
        description: 'Glob pattern to filter files (e.g. "*.ts", "*.{js,ts}")',
      },
      case_insensitive: {
        type: 'boolean',
        description: 'If true, search is case-insensitive. Defaults to false.',
      },
      max_results: {
        type: 'number',
        description: 'Maximum number of matches to return (default 50)',
      },
    },
    required: ['pattern'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as SearchFilesInput;
    const searchDir = path.resolve(input.directory ?? process.cwd());
    const maxResults = input.max_results ?? 50;

    if (!fs.existsSync(searchDir)) {
      return `Error: Directory not found: ${searchDir}`;
    }

    // Build ripgrep command if available, otherwise fall back to grep
    let cmd: string;
    try {
      execSync('which rg', { stdio: 'pipe' });
      const flags = ['-n', `--max-count=1`, `-m ${maxResults}`];
      if (input.case_insensitive) flags.push('-i');
      if (input.file_glob) flags.push(`--glob '${input.file_glob}'`);
      flags.push('--no-heading');
      cmd = `rg ${flags.join(' ')} '${input.pattern.replace(/'/g, "'\\''")}' '${searchDir}'`;
    } catch {
      // Fall back to grep
      const flags = ['-rn', `--include='${input.file_glob ?? '*'}'`];
      if (input.case_insensitive) flags.push('-i');
      cmd = `grep ${flags.join(' ')} -m ${maxResults} -E '${input.pattern.replace(/'/g, "'\\''")}' '${searchDir}'`;
    }

    try {
      const output = execSync(cmd, {
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 15000,
      }).trim();

      if (!output) return 'No matches found.';

      const lines = output.split('\n');
      let result = lines.slice(0, maxResults).join('\n');
      if (lines.length > maxResults) {
        result += `\n... (showing ${maxResults} of ${lines.length}+ matches)`;
      }
      return result;
    } catch (err: unknown) {
      const error = err as { status?: number; stdout?: string };
      // Exit code 1 from grep/rg means no matches
      if (error.status === 1) return 'No matches found.';
      return `Search error: ${error.stdout ?? String(err)}`;
    }
  },
};
