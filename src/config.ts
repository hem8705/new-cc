import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as readline from 'readline';

const CONFIG_DIR = path.join(os.homedir(), '.config', 'agentcli');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

interface Config {
  apiKey: string;
  model?: string;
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

export function getApiKey(): string | null {
  // Env var takes priority
  if (process.env.ANTHROPIC_API_KEY) {
    return process.env.ANTHROPIC_API_KEY;
  }
  const config = getConfig();
  return config?.apiKey ?? null;
}

export async function promptForApiKey(): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question('Enter your Anthropic API key: ', (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

export async function ensureApiKey(): Promise<string> {
  const existing = getApiKey();
  if (existing) return existing;

  console.log('No Anthropic API key found.');
  console.log('You can also set ANTHROPIC_API_KEY environment variable.');
  console.log('');

  const apiKey = await promptForApiKey();
  if (!apiKey) {
    console.error('API key is required. Exiting.');
    process.exit(1);
  }

  saveConfig({ apiKey });
  console.log(`API key saved to ${CONFIG_FILE}`);
  console.log('');

  return apiKey;
}
