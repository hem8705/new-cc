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
import { deleteFileTool, moveFileTool, copyFileTool, createDirectoryTool } from './file-ops';
import { shellTool } from './shell';
import { searchFilesTool } from './search';
import { gitStatusTool, gitDiffTool, gitCommitTool, gitLogTool, gitAddTool, gitCheckoutTool, gitBranchTool, gitPushTool, gitPullTool, gitStashTool } from './git';
import { startBackgroundTool, stopBackgroundTool, listBackgroundTool, getBackgroundOutputTool } from './background';
import { listContainersTool, containerLogsTool } from './docker-tools';

export const ALL_TOOLS: AgentTool[] = [
  // File operations
  readFileTool,
  writeFileTool,
  editFileTool,
  listDirTool,
  deleteFileTool,
  moveFileTool,
  copyFileTool,
  createDirectoryTool,
  // Shell & process management
  shellTool,
  startBackgroundTool,
  stopBackgroundTool,
  listBackgroundTool,
  getBackgroundOutputTool,
  // Search
  searchFilesTool,
  // Git
  gitStatusTool,
  gitDiffTool,
  gitCommitTool,
  gitLogTool,
  gitAddTool,
  gitCheckoutTool,
  gitBranchTool,
  gitPushTool,
  gitPullTool,
  gitStashTool,
  // Docker
  listContainersTool,
  containerLogsTool,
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
