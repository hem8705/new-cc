import * as fs from 'fs';
import * as path from 'path';
import { AgentTool } from './index';
import { fileHistory } from '../history';

interface WriteFileInput {
  path: string;
  content: string;
}

interface EditFileInput {
  path: string;
  old_string: string;
  new_string: string;
  replace_all?: boolean;
}

export const writeFileTool: AgentTool = {
  name: 'write_file',
  description: 'Create a new file or completely overwrite an existing file with the given content.',
  input_schema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The path to the file to write (absolute or relative to cwd)',
      },
      content: {
        type: 'string',
        description: 'The content to write to the file',
      },
    },
    required: ['path', 'content'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as WriteFileInput;
    const filePath = path.resolve(input.path);

    fileHistory.record(filePath, input.content, 'write_file');
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, input.content, 'utf-8');

    const lines = input.content.split('\n').length;
    return `Successfully wrote ${lines} lines to ${filePath}`;
  },
};

export const editFileTool: AgentTool = {
  name: 'edit_file',
  description:
    'Edit a file by replacing a specific string with a new string. The old_string must exactly match the content in the file (including whitespace and indentation). Use replace_all to replace every occurrence.',
  input_schema: {
    type: 'object',
    properties: {
      path: {
        type: 'string',
        description: 'The path to the file to edit (absolute or relative to cwd)',
      },
      old_string: {
        type: 'string',
        description: 'The exact string to find and replace',
      },
      new_string: {
        type: 'string',
        description: 'The string to replace it with',
      },
      replace_all: {
        type: 'boolean',
        description: 'If true, replace all occurrences. Defaults to false.',
      },
    },
    required: ['path', 'old_string', 'new_string'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as EditFileInput;
    const filePath = path.resolve(input.path);

    if (!fs.existsSync(filePath)) {
      return `Error: File not found: ${filePath}`;
    }

    const content = fs.readFileSync(filePath, 'utf-8');

    if (!content.includes(input.old_string)) {
      return `Error: old_string not found in file. Make sure it matches exactly (including whitespace).`;
    }

    let newContent: string;
    if (input.replace_all) {
      newContent = content.split(input.old_string).join(input.new_string);
    } else {
      newContent = content.replace(input.old_string, input.new_string);
    }

    fileHistory.record(filePath, newContent, 'edit_file');
    fs.writeFileSync(filePath, newContent, 'utf-8');
    return `Successfully edited ${filePath}`;
  },
};
