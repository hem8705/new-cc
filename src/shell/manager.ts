import { ShellSession } from './session';

export interface SessionInfo {
  id: string;
  cwd: string;
  dead: boolean;
}

const DEFAULT_SESSION_ID = 'default';

/**
 * Manages a pool of named persistent shell sessions.
 * A default session is created lazily on first use.
 */
export class ShellManager {
  private sessions = new Map<string, ShellSession>();

  /** Get a session by ID, creating it if it doesn't exist or has died. */
  getOrCreate(id: string = DEFAULT_SESSION_ID, cwd?: string): ShellSession {
    const existing = this.sessions.get(id);
    if (existing && !existing.isDead) return existing;

    const session = new ShellSession({ cwd });
    this.sessions.set(id, session);
    return session;
  }

  /** Get a session only if it already exists and is alive. */
  get(id: string): ShellSession | undefined {
    const session = this.sessions.get(id);
    return session && !session.isDead ? session : undefined;
  }

  /** Create a new named session, replacing any existing dead one. */
  create(id: string, options?: { cwd?: string; env?: NodeJS.ProcessEnv }): ShellSession {
    const existing = this.sessions.get(id);
    if (existing) existing.close();
    const session = new ShellSession(options);
    this.sessions.set(id, session);
    return session;
  }

  /** Close and remove a session. */
  close(id: string): boolean {
    const session = this.sessions.get(id);
    if (!session) return false;
    session.close();
    this.sessions.delete(id);
    return true;
  }

  /** List all sessions (alive and dead). */
  listSessions(): SessionInfo[] {
    return Array.from(this.sessions.entries()).map(([id, s]) => ({
      id,
      cwd: s.getCwd(),
      dead: s.isDead,
    }));
  }

  /** Close all sessions (call on process exit). */
  closeAll(): void {
    for (const session of this.sessions.values()) {
      session.close();
    }
    this.sessions.clear();
  }
}

/** Singleton shell manager shared across all tools. */
export const shellManager = new ShellManager();

// Clean up on exit
process.on('exit', () => shellManager.closeAll());
process.on('SIGINT', () => {
  shellManager.closeAll();
  process.exit(0);
});
