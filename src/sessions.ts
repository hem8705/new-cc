import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { randomUUID } from 'crypto';
import type { MessageParam } from './anthropic';
import type { ProviderName, PermissionMode } from './provider';

const SESSIONS_DIR = path.join(os.homedir(), '.config', 'agentcli', 'sessions');
const MAX_SESSIONS = 5;

export interface SessionData {
  id: string;
  createdAt: string;
  updatedAt: string;
  cwd: string;
  provider: ProviderName;
  model: string;
  permissionMode: PermissionMode;
  history: MessageParam[];
}

export interface SessionMetadata {
  id: string;
  createdAt: string;
  updatedAt: string;
  cwd: string;
  provider: ProviderName;
  model: string;
  messageCount: number;
}

function ensureSessionsDir(): void {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

function getSessionPath(id: string): string {
  return path.join(SESSIONS_DIR, `${id}.json`);
}

export function generateSessionId(): string {
  return randomUUID();
}

export function saveSession(session: SessionData): void {
  ensureSessionsDir();
  session.updatedAt = new Date().toISOString();
  const sessionPath = getSessionPath(session.id);
  fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2), { mode: 0o600 });
  pruneOldSessions();
}

export function loadSession(id: string): SessionData | null {
  const sessionPath = getSessionPath(id);
  try {
    if (fs.existsSync(sessionPath)) {
      const raw = fs.readFileSync(sessionPath, 'utf-8');
      return JSON.parse(raw) as SessionData;
    }
  } catch {
    // ignore parse errors
  }
  return null;
}

export function listSessions(): SessionMetadata[] {
  ensureSessionsDir();
  const files = fs.readdirSync(SESSIONS_DIR).filter(f => f.endsWith('.json'));
  
  const sessions: SessionMetadata[] = [];
  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(SESSIONS_DIR, file), 'utf-8');
      const session = JSON.parse(raw) as SessionData;
      sessions.push({
        id: session.id,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        cwd: session.cwd,
        provider: session.provider,
        model: session.model,
        messageCount: session.history.length,
      });
    } catch {
      // skip invalid files
    }
  }
  
  // Sort by updatedAt descending (most recent first)
  sessions.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  return sessions;
}

function pruneOldSessions(): void {
  const sessions = listSessions();
  if (sessions.length > MAX_SESSIONS) {
    const toDelete = sessions.slice(MAX_SESSIONS);
    for (const session of toDelete) {
      try {
        fs.unlinkSync(getSessionPath(session.id));
      } catch {
        // ignore deletion errors
      }
    }
  }
}

export function deleteSession(id: string): boolean {
  const sessionPath = getSessionPath(id);
  try {
    if (fs.existsSync(sessionPath)) {
      fs.unlinkSync(sessionPath);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function createSession(
  provider: ProviderName,
  model: string,
  permissionMode: PermissionMode,
): SessionData {
  const now = new Date().toISOString();
  return {
    id: generateSessionId(),
    createdAt: now,
    updatedAt: now,
    cwd: process.cwd(),
    provider,
    model,
    permissionMode,
    history: [],
  };
}
