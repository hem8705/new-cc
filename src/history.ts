import * as fs from 'fs';

export interface FileSnapshot {
  path: string;
  /** Previous content, or null if the file didn't exist before */
  previousContent: string | null;
  /** Content after the change */
  newContent: string;
  timestamp: Date;
  toolName: string;
}

const MAX_SNAPSHOTS = 50;

class FileChangeHistory {
  private snapshots: FileSnapshot[] = [];

  /** Record a snapshot before a file write. Call BEFORE modifying the file. */
  record(filePath: string, newContent: string, toolName: string): void {
    let previousContent: string | null = null;
    try {
      if (fs.existsSync(filePath)) {
        previousContent = fs.readFileSync(filePath, 'utf-8');
      }
    } catch {
      // Ignore read errors; treat as new file
    }

    this.snapshots.push({ path: filePath, previousContent, newContent, timestamp: new Date(), toolName });
    if (this.snapshots.length > MAX_SNAPSHOTS) {
      this.snapshots.shift();
    }
  }

  /** Undo the last file change. Returns a description of what was undone, or null if nothing to undo. */
  undo(): string | null {
    const snapshot = this.snapshots.pop();
    if (!snapshot) return null;

    try {
      if (snapshot.previousContent === null) {
        // File was created — delete it
        if (fs.existsSync(snapshot.path)) {
          fs.unlinkSync(snapshot.path);
        }
        return `Deleted (was newly created): ${snapshot.path}`;
      } else {
        // Restore previous content
        fs.writeFileSync(snapshot.path, snapshot.previousContent, 'utf-8');
        return `Restored: ${snapshot.path}`;
      }
    } catch (err) {
      return `Undo failed for ${snapshot.path}: ${String(err)}`;
    }
  }

  /** Peek at the most recent snapshot without removing it. */
  peek(): FileSnapshot | null {
    return this.snapshots[this.snapshots.length - 1] ?? null;
  }

  list(): FileSnapshot[] {
    return [...this.snapshots].reverse();
  }

  clear(): void {
    this.snapshots = [];
  }
}

export const fileHistory = new FileChangeHistory();
