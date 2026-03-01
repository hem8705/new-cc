# ncc — Agentic CLI Coding Assistant

A terminal-based AI coding agent powered by Claude, OpenAI, Google Gemini, and local Ollama models. It can read and edit files, run shell commands (including persistent sessions and background processes), search your codebase, interact with Docker containers, and use git — all from a conversational prompt.

## Quick Start

```bash
npm install
npm run build
npm link        # makes `ncc` available globally
ncc             # starts with Claude (default)
```

On first run you will be prompted for your API key. Keys are saved to `~/.config/agentcli/config.json` with restricted permissions (`0600`).

You can also set keys via environment variables:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
export OPENAI_API_KEY=sk-...
export GEMINI_API_KEY=AI...          # or GOOGLE_API_KEY
# Ollama needs no key — just have it running locally
```

## Providers

| Provider | Flag | Default model | Key required |
|----------|------|---------------|--------------|
| Claude (Anthropic) | `-p claude` | `claude-sonnet-4-5` | `ANTHROPIC_API_KEY` |
| OpenAI | `-p openai` | `gpt-4o` | `OPENAI_API_KEY` |
| Google Gemini | `-p gemini` | `gemini-2.0-flash` | `GEMINI_API_KEY` |
| Ollama (local) | `-p ollama` | `qwen2.5-coder:latest` | none |

### Ollama

Ollama lets you run models completely locally. Install it from [ollama.com](https://ollama.com), pull a model, then start ncc:

```bash
ollama pull qwen2.5-coder    # or deepseek-r1, llama3.2, mistral, etc.
ncc -p ollama
ncc -p ollama -m deepseek-r1:latest
```

By default ncc connects to `http://localhost:11434`. Override with `--ollama-host` or `OLLAMA_HOST`.

## Usage

```
ncc [options]

Options:
  -m, --model <model>        Model to use
  -p, --provider <provider>  Provider: claude, openai, gemini, ollama  (default: claude)
  --reset-key                Replace the stored Anthropic API key
  --reset-openai-key         Replace the stored OpenAI API key
  --reset-gemini-key         Replace the stored Gemini API key
  --ollama-host <url>        Ollama host URL  (default: http://localhost:11434)
  --show-key                 Display all configured API keys (masked)
  -V, --version              Output the version number
  -h, --help                 Display help
```

### Examples

```bash
ncc                                         # Claude sonnet (default)
ncc -p openai                               # OpenAI gpt-4o
ncc -p openai -m o1                         # OpenAI o1
ncc -p gemini                               # Gemini 2.0 Flash
ncc -p gemini -m gemini-1.5-pro             # Gemini 1.5 Pro
ncc -p ollama                               # Ollama (qwen2.5-coder default)
ncc -p ollama -m llama3.2:latest            # Specific local model
ncc -p ollama --ollama-host http://gpu:11434  # Remote Ollama instance
```

## REPL Commands

| Command | Description |
|---------|-------------|
| `/help` | Show available commands and tools |
| `/clear` | Clear conversation history |
| `/cwd` | Show current working directory |
| `/model` | Show the current provider and model |
| `/model <p>:<m>` | Switch provider and model — e.g. `/model gemini:gemini-2.0-flash` |
| `/model <m>` | Switch model within the current provider |
| `/models` | List all models available for the current provider (for Ollama, queries the daemon live) |
| `/sessions` | List active persistent shell sessions |
| `/procs` | List background processes |
| `/exit` | Exit the program |

## Permission Modes

Press **Shift+Tab** at any time to cycle through permission modes. The active mode is shown in the startup banner.

| Mode | Behaviour |
|------|-----------|
| `Always Allow` | Execute all tools without asking |
| `Allow All Commands` | Ask only before write/destructive operations |
| `Always Ask` | Confirm before every tool execution (default) |

Write-gated tools in `Allow All Commands` mode: `write_file`, `edit_file`, `run_shell`, `git_commit`, `start_background`, `stop_background`.

The selected mode is persisted to `~/.config/agentcli/config.json`.

## Tools

### File Operations

| Tool | Description |
|------|-------------|
| `read_file` | Read file contents with optional line range |
| `write_file` | Create or overwrite a file |
| `edit_file` | String-replace editing (`replace_all` supported) |
| `list_directory` | List files/folders (recursive up to depth 3) |
| `search_files` | Regex/ripgrep search across files |

### Shell & Processes

| Tool | Parameters | Description |
|------|------------|-------------|
| `run_shell` | `command`, `working_directory?`, `timeout_ms?`, `session_id?`, `container?` | Run a shell command. Provide `session_id` for a persistent session where env vars and `cd` carry between calls. Provide `container` to run inside a Docker container. |
| `start_background` | `command`, `working_directory?` | Start a long-running process in the background (e.g. a dev server or watcher). Returns a process ID. |
| `stop_background` | `id` | Stop a background process by ID. |
| `list_background` | — | List all background processes with status, PID, and age. |
| `get_background_output` | `id`, `lines?` | Get buffered stdout/stderr from a background process (default: last 50 lines). |

**Persistent shell sessions** — passing the same `session_id` string to multiple `run_shell` calls reuses the same shell process. Environment variables you `export`, directories you `cd` into, and any other shell state are preserved:

```
> export DATABASE_URL=postgres://... in session "db"
> run migrations in session "db"        ← DATABASE_URL is still set
> check the current directory in "db"   ← still in the directory you cd'd to
```

### Docker

| Tool | Parameters | Description |
|------|------------|-------------|
| `list_containers` | — | List running Docker containers (ID, name, image, status, ports) |
| `container_logs` | `container`, `tail?` | Fetch recent logs from a container (default: last 50 lines) |

The `run_shell` tool also accepts a `container` parameter to exec directly into a running container.

### Git

| Tool | Description |
|------|-------------|
| `git_status` | Show working tree status |
| `git_diff` | Show diffs (staged or unstaged) |
| `git_commit` | Stage all changes and commit |
| `git_log` | Show recent commit history |

## Configuration

All settings are stored in `~/.config/agentcli/config.json` (mode `0600`).

| Field | Description |
|-------|-------------|
| `anthropicApiKey` | Anthropic API key |
| `openaiApiKey` | OpenAI API key |
| `geminiApiKey` | Google Gemini API key |
| `ollamaHost` | Ollama base URL (default: `http://localhost:11434`) |
| `permissionMode` | Active permission mode |
| `defaultProvider` | Default provider on startup |
| `defaultModel` | Default model on startup |

## Available Models

### Claude
- `claude-sonnet-4-5` (default)
- `claude-opus-4-5`
- `claude-haiku-4-5`
- `claude-3-5-sonnet-20241022`
- `claude-3-opus-20240229`

### OpenAI
- `gpt-4o` (default), `gpt-4o-mini`, `gpt-4-turbo`, `gpt-4`, `o1`, `o1-mini`

### Gemini
- `gemini-2.0-flash` (default), `gemini-2.0-flash-lite`, `gemini-1.5-pro`, `gemini-1.5-flash`, `gemini-1.5-flash-8b`

### Ollama (local — install via `ollama pull <model>`)
- `qwen2.5-coder:latest` (default), `qwen2.5:latest`, `deepseek-r1:latest`, `deepseek-coder:latest`, `llama3.2:latest`, `llama3.1:latest`, `mistral:latest`, `codellama:latest`, `phi4:latest`, `gemma3:latest`
- Use `/models` inside the REPL to see which models are actually installed on your machine.

## Development

```bash
npm run dev    # run with ts-node (no build step needed)
npm run build  # compile TypeScript to dist/
```

### Project Structure

```
src/
├── index.ts          # CLI entry point, provider init
├── agent.ts          # Agent loop, tool execution, permission gating
├── repl.ts           # REPL, /commands, Shift+Tab permission cycling
├── config.ts         # Config load/save, API key helpers
├── provider.ts       # LLMProvider interface, model lists
├── anthropic.ts      # Anthropic/Claude provider
├── openai.ts         # OpenAI provider (also exports streamWithClient for Ollama)
├── gemini.ts         # Google Gemini provider
├── ollama.ts         # Ollama provider + model discovery
├── shell/
│   ├── session.ts    # Persistent shell session (marker-based output detection)
│   ├── manager.ts    # ShellManager singleton
│   ├── background.ts # BackgroundProcessManager singleton
│   └── docker.ts     # Docker CLI wrapper
└── tools/
    ├── index.ts      # Tool registry
    ├── read-file.ts
    ├── write-file.ts
    ├── list-dir.ts
    ├── shell.ts       # run_shell (one-shot, session, and container modes)
    ├── background.ts  # start/stop/list/get_output tools
    ├── docker-tools.ts
    ├── search.ts
    └── git.ts
```
