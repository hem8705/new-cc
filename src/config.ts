import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as readline from 'readline';
import type { PermissionMode, ProviderName } from './provider';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'agentcli');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

export interface Config {
  anthropicApiKey?: string;
  openaiApiKey?: string;
  geminiApiKey?: string;
  ollamaHost?: string;
  /** Legacy field kept for backwards compatibility */
  apiKey?: string;
  defaultProvider?: ProviderName;
  defaultModel?: string;
  permissionMode?: PermissionMode;
}

export function getConfig(): Config | null {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
      return JSON.parse(raw) as Config;
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

export function saveConfig(config: Config): void {
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
}

export function getAnthropicApiKey(): string | null {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const config = getConfig();
  // Support legacy apiKey field
  return config?.anthropicApiKey ?? config?.apiKey ?? null;
}

export function getOpenAIApiKey(): string | null {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  const config = getConfig();
  return config?.openaiApiKey ?? null;
}

/** Returns the Anthropic key for backwards-compat callers */
export function getApiKey(): string | null {
  return getAnthropicApiKey();
}

export function getGeminiApiKey(): string | null {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  if (process.env.GOOGLE_API_KEY) return process.env.GOOGLE_API_KEY;
  const config = getConfig();
  return config?.geminiApiKey ?? null;
}

export function getOllamaHost(): string {
  if (process.env.OLLAMA_HOST) return process.env.OLLAMA_HOST;
  const config = getConfig();
  return config?.ollamaHost ?? 'http://localhost:11434';
}

export async function ensureGeminiApiKey(): Promise<string> {
  const existing = getGeminiApiKey();
  if (existing) return existing;

  console.log('No Gemini API key found.');
  console.log('You can also set GEMINI_API_KEY or GOOGLE_API_KEY environment variable.');
  console.log('');

  const apiKey = await promptForApiKey('gemini' as ProviderName);
  if (!apiKey) {
    console.error('API key is required. Exiting.');
    process.exit(1);
  }

  const config = getConfig() ?? {};
  saveConfig({ ...config, geminiApiKey: apiKey });
  console.log(`API key saved to ${CONFIG_FILE}`);
  console.log('');

  return apiKey;
}

export function getPermissionMode(): PermissionMode {
  const config = getConfig();
  return config?.permissionMode ?? 'always-ask';
}

export function savePermissionMode(mode: PermissionMode): void {
  const config = getConfig() ?? {};
  saveConfig({ ...config, permissionMode: mode });
}

function promptQuestion(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

export async function promptForApiKey(provider: ProviderName): Promise<string> {
  const labels: Record<ProviderName, string> = {
    openai: 'OpenAI',
    gemini: 'Gemini',
    ollama: 'Ollama',
    claude: 'Anthropic',
  };
  const label = labels[provider] ?? 'API';
  return promptQuestion(`Enter your ${label} API key: `);
}

export async function ensureAnthropicApiKey(): Promise<string> {
  const existing = getAnthropicApiKey();
  if (existing) return existing;

  console.log('No Anthropic API key found.');
  console.log('You can also set ANTHROPIC_API_KEY environment variable.');
  console.log('');

  const apiKey = await promptForApiKey('claude');
  if (!apiKey) {
    console.error('API key is required. Exiting.');
    process.exit(1);
  }

  const config = getConfig() ?? {};
  saveConfig({ ...config, anthropicApiKey: apiKey });
  console.log(`API key saved to ${CONFIG_FILE}`);
  console.log('');

  return apiKey;
}

export async function ensureOpenAIApiKey(): Promise<string> {
  const existing = getOpenAIApiKey();
  if (existing) return existing;

  console.log('No OpenAI API key found.');
  console.log('You can also set OPENAI_API_KEY environment variable.');
  console.log('');

  const apiKey = await promptForApiKey('openai');
  if (!apiKey) {
    console.error('API key is required. Exiting.');
    process.exit(1);
  }

  const config = getConfig() ?? {};
  saveConfig({ ...config, openaiApiKey: apiKey });
  console.log(`API key saved to ${CONFIG_FILE}`);
  console.log('');

  return apiKey;
}

/** Legacy function used by existing callers */
export async function ensureApiKey(): Promise<string> {
  return ensureAnthropicApiKey();
}
