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

interface GitAddInput {
  files?: string[];
  all?: boolean;
  directory?: string;
}

interface GitCheckoutInput {
  branch?: string;
  file?: string;
  create?: boolean;
  directory?: string;
}

interface GitBranchInput {
  action?: 'list' | 'create' | 'delete' | 'rename';
  name?: string;
  new_name?: string;
  directory?: string;
}

interface GitPushInput {
  remote?: string;
  branch?: string;
  set_upstream?: boolean;
  directory?: string;
}

interface GitPullInput {
  remote?: string;
  branch?: string;
  directory?: string;
}

interface GitStashInput {
  action?: 'push' | 'pop' | 'list' | 'drop';
  message?: string;
  index?: number;
  directory?: string;
}

export const gitAddTool: AgentTool = {
  name: 'git_add',
  description: 'Stage files for the next commit. Specify files or use all=true to stage everything.',
  input_schema: {
    type: 'object',
    properties: {
      files: {
        type: 'array',
        items: { type: 'string' },
        description: 'List of file paths to stage',
      },
      all: {
        type: 'boolean',
        description: 'If true, stage all changes (git add -A). Overrides files.',
      },
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitAddInput;
    try {
      const git = getGit(input.directory);
      if (input.all) {
        await git.add('-A');
        return 'Staged all changes.';
      }
      if (!input.files || input.files.length === 0) {
        return 'Error: Provide files to stage or set all=true.';
      }
      await git.add(input.files);
      return `Staged: ${input.files.join(', ')}`;
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitCheckoutTool: AgentTool = {
  name: 'git_checkout',
  description: 'Switch branches, restore files, or create a new branch.',
  input_schema: {
    type: 'object',
    properties: {
      branch: {
        type: 'string',
        description: 'Branch name to switch to or create',
      },
      file: {
        type: 'string',
        description: 'File path to restore from HEAD (discard changes)',
      },
      create: {
        type: 'boolean',
        description: 'If true, create a new branch (git checkout -b). Requires branch.',
      },
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitCheckoutInput;
    try {
      const git = getGit(input.directory);
      if (input.file) {
        await git.checkout(['--', input.file]);
        return `Restored file: ${input.file}`;
      }
      if (!input.branch) {
        return 'Error: Provide a branch name or file to checkout.';
      }
      if (input.create) {
        await git.checkoutLocalBranch(input.branch);
        return `Created and switched to branch: ${input.branch}`;
      }
      await git.checkout(input.branch);
      return `Switched to branch: ${input.branch}`;
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitBranchTool: AgentTool = {
  name: 'git_branch',
  description: 'List, create, delete, or rename git branches.',
  input_schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'create', 'delete', 'rename'],
        description: 'Action to perform (default: list)',
      },
      name: {
        type: 'string',
        description: 'Branch name for create/delete/rename actions',
      },
      new_name: {
        type: 'string',
        description: 'New branch name for rename action',
      },
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitBranchInput;
    try {
      const git = getGit(input.directory);
      const action = input.action ?? 'list';

      if (action === 'list') {
        const result = await git.branch(['-a']);
        return result.all
          .map((b) => (b === result.current ? `* ${b}` : `  ${b}`))
          .join('\n') || 'No branches found.';
      }

      if (action === 'create') {
        if (!input.name) return 'Error: branch name required for create action.';
        await git.branch([input.name]);
        return `Created branch: ${input.name}`;
      }

      if (action === 'delete') {
        if (!input.name) return 'Error: branch name required for delete action.';
        await git.branch(['-d', input.name]);
        return `Deleted branch: ${input.name}`;
      }

      if (action === 'rename') {
        if (!input.name || !input.new_name) return 'Error: name and new_name required for rename action.';
        await git.branch(['-m', input.name, input.new_name]);
        return `Renamed branch: ${input.name} → ${input.new_name}`;
      }

      return `Error: Unknown action: ${action}`;
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitPushTool: AgentTool = {
  name: 'git_push',
  description: 'Push commits to a remote repository.',
  input_schema: {
    type: 'object',
    properties: {
      remote: {
        type: 'string',
        description: 'Remote name (default: origin)',
      },
      branch: {
        type: 'string',
        description: 'Branch name to push (defaults to current branch)',
      },
      set_upstream: {
        type: 'boolean',
        description: 'If true, set upstream tracking (git push -u)',
      },
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitPushInput;
    try {
      const git = getGit(input.directory);
      const remote = input.remote ?? 'origin';
      const args: string[] = [remote];
      if (input.branch) args.push(input.branch);
      if (input.set_upstream) args.unshift('-u');

      await git.push(args);
      return `Successfully pushed to ${remote}${input.branch ? `/${input.branch}` : ''}.`;
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitPullTool: AgentTool = {
  name: 'git_pull',
  description: 'Pull changes from a remote repository.',
  input_schema: {
    type: 'object',
    properties: {
      remote: {
        type: 'string',
        description: 'Remote name (default: origin)',
      },
      branch: {
        type: 'string',
        description: 'Branch name to pull (defaults to current branch)',
      },
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitPullInput;
    try {
      const git = getGit(input.directory);
      const result = await git.pull(input.remote ?? undefined, input.branch ?? undefined);
      const summary = result.summary;
      const parts: string[] = [];
      if (summary.changes) parts.push(`${summary.changes} file(s) changed`);
      if (summary.insertions) parts.push(`${summary.insertions} insertion(s)`);
      if (summary.deletions) parts.push(`${summary.deletions} deletion(s)`);
      return parts.length ? `Pulled: ${parts.join(', ')}` : 'Already up to date.';
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};

export const gitStashTool: AgentTool = {
  name: 'git_stash',
  description: 'Save, apply, list, or drop stashed changes.',
  input_schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['push', 'pop', 'list', 'drop'],
        description: 'Action to perform (default: push)',
      },
      message: {
        type: 'string',
        description: 'Optional message when pushing a stash',
      },
      index: {
        type: 'number',
        description: 'Stash index for drop action (default: 0)',
      },
      directory: {
        type: 'string',
        description: 'The git repository directory (defaults to cwd)',
      },
    },
    required: [],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as GitStashInput;
    try {
      const git = getGit(input.directory);
      const action = input.action ?? 'push';

      if (action === 'push') {
        const args = input.message ? ['push', '-m', input.message] : ['push'];
        await git.stash(args);
        return input.message ? `Stashed changes with message: "${input.message}"` : 'Stashed changes.';
      }

      if (action === 'pop') {
        await git.stash(['pop']);
        return 'Applied and removed top stash entry.';
      }

      if (action === 'list') {
        const result = await git.stash(['list']);
        return result || 'No stash entries.';
      }

      if (action === 'drop') {
        const idx = input.index ?? 0;
        await git.stash(['drop', `stash@{${idx}}`]);
        return `Dropped stash@{${idx}}.`;
      }

      return `Error: Unknown stash action: ${action}`;
    } catch (err) {
      return `Git error: ${String(err)}`;
    }
  },
};
