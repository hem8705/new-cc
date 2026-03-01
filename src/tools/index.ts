import type { Tool } from '@anthropic-ai/sdk/resources/messages';

export interface AgentTool {
  name: string;
  description: string;
  input_schema: Tool['input_schema'];
  execute: (input: unknown) => Promise<string>;
}

import { readFileTool } from './read-file';
import { writeFileTool, editFileTool } from './write-file';
import { listDirTool } from './list-dir';
import { shellTool } from './shell';
import { searchFilesTool } from './search';
import { gitStatusTool, gitDiffTool, gitCommitTool, gitLogTool } from './git';

export const ALL_TOOLS: AgentTool[] = [
  readFileTool,
  writeFileTool,
  editFileTool,
  listDirTool,
  shellTool,
  searchFilesTool,
  gitStatusTool,
  gitDiffTool,
  gitCommitTool,
  gitLogTool,
];

export const TOOL_MAP = new Map<string, AgentTool>(ALL_TOOLS.map((t) => [t.name, t]));

export function getAnthropicTools(): Tool[] {
  return ALL_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.input_schema,
  }));
}

export async function executeTool(name: string, input: unknown): Promise<string> {
  const tool = TOOL_MAP.get(name);
  if (!tool) return `Error: Unknown tool: ${name}`;
  try {
    return await tool.execute(input);
  } catch (err) {
    return `Error executing ${name}: ${String(err)}`;
  }
}
