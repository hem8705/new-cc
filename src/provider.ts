import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import type { MessageParam } from './anthropic';

export type ProviderName = 'claude' | 'openai';

export interface StreamCallbacks {
  onText: (text: string) => void;
  onToolUse: (id: string, name: string, input: unknown) => void;
  onDone: () => void;
}

export interface StreamResult {
  stopReason: string;
  toolUses: Array<{ id: string; name: string; input: unknown }>;
}

export interface LLMProvider {
  streamMessage(
    model: string,
    messages: MessageParam[],
    tools: Tool[],
    callbacks: StreamCallbacks,
  ): Promise<StreamResult>;
}

export type PermissionMode = 'always-allow' | 'allow-commands' | 'always-ask';

export const PERMISSION_MODES: PermissionMode[] = ['always-allow', 'allow-commands', 'always-ask'];

export const PERMISSION_MODE_LABELS: Record<PermissionMode, string> = {
  'always-allow': 'Always Allow',
  'allow-commands': 'Allow All Commands',
  'always-ask': 'Always Ask',
};

export const CLAUDE_MODELS = [
  'claude-sonnet-4-5',
  'claude-opus-4-5',
  'claude-haiku-4-5',
  'claude-3-5-sonnet-20241022',
  'claude-3-opus-20240229',
];

export const OPENAI_MODELS = [
  'gpt-4o',
  'gpt-4o-mini',
  'gpt-4-turbo',
  'gpt-4',
  'o1',
  'o1-mini',
];

export function getDefaultModel(provider: ProviderName): string {
  if (provider === 'openai') return 'gpt-4o';
  return 'claude-sonnet-4-5';
}
