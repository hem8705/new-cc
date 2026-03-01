import { AgentTool } from './index';
import { dockerExecutor } from '../shell/docker';

interface ContainerLogsInput {
  container: string;
  tail?: number;
}

export const listContainersTool: AgentTool = {
  name: 'list_containers',
  description: 'List running Docker containers with their IDs, names, images, and status.',
  input_schema: {
    type: 'object',
    properties: {},
    required: [],
  },
  async execute(): Promise<string> {
    if (!dockerExecutor.isAvailable()) {
      return 'Error: Docker is not available. Make sure the Docker daemon is running.';
    }
    try {
      const containers = dockerExecutor.listContainers();
      if (containers.length === 0) return 'No running containers.';

      const header = 'CONTAINER ID  NAME                IMAGE               STATUS              PORTS';
      const rows = containers.map((c) =>
        [
          c.id.slice(0, 12).padEnd(14),
          c.name.slice(0, 20).padEnd(20),
          c.image.slice(0, 20).padEnd(20),
          c.status.slice(0, 20).padEnd(20),
          c.ports,
        ].join('')
      );
      return [header, ...rows].join('\n');
    } catch (err) {
      return `Error: ${String(err)}`;
    }
  },
};

export const containerLogsTool: AgentTool = {
  name: 'container_logs',
  description: 'Get the recent logs from a Docker container.',
  input_schema: {
    type: 'object',
    properties: {
      container: {
        type: 'string',
        description: 'Container name or ID',
      },
      tail: {
        type: 'number',
        description: 'Number of lines to return from the end of the logs (default: 50)',
      },
    },
    required: ['container'],
  },
  async execute(rawInput: unknown): Promise<string> {
    const input = rawInput as ContainerLogsInput;
    if (!dockerExecutor.isAvailable()) {
      return 'Error: Docker is not available. Make sure the Docker daemon is running.';
    }
    return dockerExecutor.getContainerLogs(input.container, input.tail ?? 50);
  },
};
