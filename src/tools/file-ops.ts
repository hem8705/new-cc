import * as fs from 'fs';
import * as path from 'path';
import { AgentTool } from './index';

interface DeleteFileInput {
  path: string;
}

interface MoveFileInput {
  source: string;
  destination: string;
}

interface CopyFileInput {
  source: string;
  destination: string;
}

interface CreateDirectoryInput {
  path: string;
}

export const deleteFileTool: AgentTool = {
  name: 'delete_file',
  description: 'Delete a file or empty directory at the given path.',
  input_schema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The path to the file or directory to delete (absolute or relative to cwd)',
      },
    },
    required: ['path'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as DeleteFileInput;
    const filePath = path.resolve(input.path);

    if (!fs.existsSync(filePath)) {
      return `Error: Path not found: ${filePath}`;
    }

    const stat = fs.statSync(filePath);
    if (stat.isDirectory()) {
      fs.rmdirSync(filePath);
      return `Successfully deleted directory: ${filePath}`;
    } else {
      fs.unlinkSync(filePath);
      return `Successfully deleted file: ${filePath}`;
    }
  },
};

export const moveFileTool: AgentTool = {
  name: 'move_file',
  description: 'Move or rename a file or directory from source to destination.',
  input_schema: {
    type: 'object',
    properties: {
      source: {
        type: 'string',
        description: 'The source path (absolute or relative to cwd)',
      },
      destination: {
        type: 'string',
        description: 'The destination path (absolute or relative to cwd)',
      },
    },
    required: ['source', 'destination'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as MoveFileInput;
    const src = path.resolve(input.source);
    const dest = path.resolve(input.destination);

    if (!fs.existsSync(src)) {
      return `Error: Source path not found: ${src}`;
    }

    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(src, dest);
    return `Successfully moved: ${src} → ${dest}`;
  },
};

export const copyFileTool: AgentTool = {
  name: 'copy_file',
  description: 'Copy a file from source to destination.',
  input_schema: {
    type: 'object',
    properties: {
      source: {
        type: 'string',
        description: 'The source file path (absolute or relative to cwd)',
      },
      destination: {
        type: 'string',
        description: 'The destination file path (absolute or relative to cwd)',
      },
    },
    required: ['source', 'destination'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as CopyFileInput;
    const src = path.resolve(input.source);
    const dest = path.resolve(input.destination);

    if (!fs.existsSync(src)) {
      return `Error: Source file not found: ${src}`;
    }

    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      return `Error: Source is a directory. Use move_file or run_shell with cp -r for directories.`;
    }

    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    return `Successfully copied: ${src} → ${dest}`;
  },
};

export const createDirectoryTool: AgentTool = {
  name: 'create_directory',
  description: 'Create a directory (and any necessary parent directories).',
  input_schema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The directory path to create (absolute or relative to cwd)',
      },
    },
    required: ['path'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as CreateDirectoryInput;
    const dirPath = path.resolve(input.path);

    if (fs.existsSync(dirPath)) {
      return `Directory already exists: ${dirPath}`;
    }

    fs.mkdirSync(dirPath, { recursive: true });
    return `Successfully created directory: ${dirPath}`;
  },
};
