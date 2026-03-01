import { execSync } from 'child_process';

export interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  status: string;
  ports: string;
}

const EXEC_TIMEOUT = 30_000;

/**
 * Thin wrapper around the docker CLI.
 * All methods throw or return error strings rather than crashing.
 */
export class DockerExecutor {
  /** Check whether the docker CLI is available and the daemon is running. */
  isAvailable(): boolean {
    try {
      execSync('docker info', { stdio: 'pipe', timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }

  /** List running containers. */
  listContainers(): ContainerInfo[] {
    const format =
      '{{.ID}}\\t{{.Names}}\\t{{.Image}}\\t{{.Status}}\\t{{.Ports}}';
    try {
      const raw = execSync(`docker ps --format "${format}"`, {
        encoding: 'utf-8',
        stdio: 'pipe',
        timeout: 10_000,
      }).trim();

      if (!raw) return [];

      return raw.split('\n').map((line) => {
        const parts = line.split('\t');
        return {
          id: parts[0] ?? '',
          name: parts[1] ?? '',
          image: parts[2] ?? '',
          status: parts[3] ?? '',
          ports: parts[4] ?? '',
        };
      });
    } catch (err) {
      throw new Error(`docker ps failed: ${String(err)}`);
    }
  }

  /**
   * Execute a command inside a running container.
   * @param container  Container name or ID
   * @param command    Shell command to run
   * @param workingDir Optional working directory inside the container
   */
  execInContainer(container: string, command: string, workingDir?: string): string {
    const wdFlag = workingDir ? `-w ${JSON.stringify(workingDir)}` : '';
    const dockerCmd = `docker exec ${wdFlag} ${container} sh -c ${JSON.stringify(command)}`;
    try {
      const output = execSync(dockerCmd, {
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: EXEC_TIMEOUT,
      });
      const lines = output.trim().split('\n');
      return lines.length > 500
        ? lines.slice(0, 500).join('\n') + `\n... (truncated)`
        : output.trim() || '(command completed with no output)';
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; status?: number };
      const parts: string[] = [`Exit code: ${e.status ?? 1}`];
      if (e.stdout?.trim()) parts.push(`stdout:\n${e.stdout.trim()}`);
      if (e.stderr?.trim()) parts.push(`stderr:\n${e.stderr.trim()}`);
      return parts.join('\n');
    }
  }

  /**
   * Fetch logs from a container.
   * @param container  Container name or ID
   * @param tail       Number of lines from the end (default 50)
   */
  getContainerLogs(container: string, tail = 50): string {
    try {
      const output = execSync(`docker logs --tail ${tail} ${container}`, {
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe'],
        timeout: 10_000,
      });
      return output.trim() || '(no logs)';
    } catch (err: unknown) {
      const e = err as { stderr?: string };
      return `Error fetching logs: ${e.stderr?.trim() ?? String(err)}`;
    }
  }
}

/** Singleton Docker executor shared across all tools. */
export const dockerExecutor = new DockerExecutor();
