import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import type { MessageParam } from './anthropic';

export type ProviderName = 'claude' | 'openai' | 'gemini' | 'ollama';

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

export const GEMINI_MODELS = [
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-pro',
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b',
];

export const OLLAMA_MODELS = [
  'qwen2.5:latest',
  'qwen2.5-coder:latest',
  'qwen2.5-coder:7b',
  'qwen2.5-coder:14b',
  'deepseek-r1:latest',
  'deepseek-coder:latest',
  'llama3.2:latest',
  'llama3.1:latest',
  'mistral:latest',
  'codellama:latest',
  'phi4:latest',
  'gemma3:latest',
];

export const PROVIDER_LABELS: Record<ProviderName, string> = {
  claude: 'Claude',
  openai: 'OpenAI',
  gemini: 'Gemini',
  ollama: 'Ollama',
};

export function getDefaultModel(provider: ProviderName): string {
  switch (provider) {
    case 'openai': return 'gpt-4o';
    case 'gemini': return 'gemini-2.0-flash';
    case 'ollama': return 'qwen2.5-coder:latest';
    default: return 'claude-sonnet-4-5';
  }
}
