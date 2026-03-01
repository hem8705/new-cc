import simpleGit, { SimpleGit } from 'simple-git';
import * as path from 'path';
import { AgentTool } from './index';

interface GitStatusInput {
  directory?: string;
}

interface GitDiffInput {
  directory?: string;
  file?: string;
  staged?: boolean;
}

interface GitCommitInput {
  message: string;
  directory?: string;
  add_all?: boolean;
}

interface GitLogInput {
  directory?: string;
  max_count?: number;
}

function getGit(directory?: string): SimpleGit {
  return simpleGit(path.resolve(directory ?? process.cwd()));
}

export const gitStatusTool: AgentTool = {
  name: 'git_status',
  description: 'Show the working tree status of a git repository.',
  input_schema: {
    type: 'object',
    properties: {
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitStatusInput;
    try {
      const git = getGit(input.directory);
      const status = await git.status();

      const lines: string[] = [];
      lines.push(`Branch: ${status.current}`);
      if (status.ahead) lines.push(`Ahead by ${status.ahead} commit(s)`);
      if (status.behind) lines.push(`Behind by ${status.behind} commit(s)`);
      lines.push('');

      if (status.staged.length) lines.push(`Staged:\n${status.staged.map((f) => `  + ${f}`).join('\n')}`);
      if (status.modified.length) lines.push(`Modified:\n${status.modified.map((f) => `  M ${f}`).join('\n')}`);
      if (status.not_added.length) lines.push(`Untracked:\n${status.not_added.map((f) => `  ? ${f}`).join('\n')}`);
      if (status.deleted.length) lines.push(`Deleted:\n${status.deleted.map((f) => `  D ${f}`).join('\n')}`);
      if (status.conflicted.length) lines.push(`Conflicts:\n${status.conflicted.map((f) => `  ! ${f}`).join('\n')}`);

      if (
        !status.staged.length &&
        !status.modified.length &&
        !status.not_added.length &&
        !status.deleted.length
      ) {
        lines.push('Working tree clean.');
      }

      return lines.join('\n');
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitDiffTool: AgentTool = {
  name: 'git_diff',
  description: 'Show changes in the working tree or staged changes.',
  input_schema: {
    type: 'object',
    properties: {
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
      file: {
        type: 'string',
        description: 'Optional specific file to diff',
      },
      staged: {
        type: 'boolean',
        description: 'If true, show staged changes. Defaults to unstaged.',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitDiffInput;
    try {
      const git = getGit(input.directory);
      const args: string[] = [];
      if (input.staged) args.push('--staged');
      if (input.file) args.push('--', input.file);

      const diff = await git.diff(args);
      if (!diff.trim()) return 'No changes.';

      const lines = diff.split('\n');
      if (lines.length > 300) {
        return lines.slice(0, 300).join('\n') + `\n... (truncated)`;
      }
      return diff;
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitCommitTool: AgentTool = {
  name: 'git_commit',
  description: 'Stage changes and create a git commit.',
  input_schema: {
    type: 'object',
    properties: {
      message: {
        type: 'string',
        description: 'The commit message',
      },
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
      add_all: {
        type: 'boolean',
        description: 'If true, stage all changes before committing (git add -A). Defaults to false.',
      },
    },
    required: ['message'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitCommitInput;
    try {
      const git = getGit(input.directory);
      if (input.add_all) {
        await git.add('-A');
      }
      const result = await git.commit(input.message);
      return `Committed: ${result.summary.changes} change(s), ${result.summary.insertions} insertion(s), ${result.summary.deletions} deletion(s)\nCommit: ${result.commit}`;
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitLogTool: AgentTool = {
  name: 'git_log',
  description: 'Show the recent commit history of a git repository.',
  input_schema: {
    type: 'object',
    properties: {
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
      max_count: {
        type: 'number',
        description: 'Number of commits to show (default 10)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitLogInput;
    try {
      const git = getGit(input.directory);
      const log = await git.log({ maxCount: input.max_count ?? 10 });

      if (!log.all.length) return 'No commits found.';

      return log.all
        .map(
          (c) =>
            `${c.hash.slice(0, 7)} ${c.date.slice(0, 10)} ${c.author_name}: ${c.message}`,
        )
        .join('\n');
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};
