# ncc — Agentic CLI Coding Assistant

A terminal assistant powered by Anthropic Claude and OpenAI. It can read and edit files, run shell commands, search your codebase, and use git — all from a conversational prompt.

## Quick Start

```bash
npm install
npm run build
npm link   # makes `ncc` available globally
ncc
```

On first run you'll be prompted for your API key (Anthropic by default). Keys are saved to `~/.config/agentcli/config.json` with restricted permissions.

Alternatively, set environment variables:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
export OPENAI_API_KEY=sk-...
ncc
```

## Usage

```
ncc [options]

Options:
  -m, --model <model>        Model to use
  -p, --provider <provider>  Provider to use: claude or openai (default: claude)
  --reset-key                Replace the stored Anthropic API key
  --reset-openai-key         Replace the stored OpenAI API key
  --show-key                 Display all configured API keys (masked)
  -V, --version              Output the version number
  -h, --help                 Display help
```

### Examples

```bash
ncc                            # Claude claude-sonnet-4-5 (default)
ncc -p openai                  # OpenAI gpt-4o
ncc -p openai -m gpt-4-turbo   # Specific OpenAI model
ncc -p claude -m claude-opus-4-5
```

## REPL Commands

| Command             | Description                                              |
|---------------------|----------------------------------------------------------|
| `/help`             | Show available commands and tools                        |
| `/clear`            | Clear conversation history                               |
| `/cwd`              | Show current working directory                           |
| `/model`            | Show the current provider and model                      |
| `/model <p>:<m>`    | Switch provider and model (e.g. `/model openai:gpt-4o`)  |
| `/model <m>`        | Switch model within the current provider                 |
| `/exit`             | Exit the program                                         |

## Permission Modes

Press **Shift+Tab** at any time to cycle through permission modes. The current mode is shown in the banner.

| Mode               | Behaviour                                              |
|--------------------|--------------------------------------------------------|
| `Always Allow`     | Execute all tools without asking                       |
| `Allow All Commands` | Ask only for write/destructive operations            |
| `Always Ask`       | Confirm before every tool execution (default)          |

Write/destructive tools that are gated in `Allow All Commands` mode: `write_file`, `edit_file`, `run_shell`, `git_commit`.

The selected permission mode is persisted to `~/.config/agentcli/config.json`.

## Available Tools

| Tool              | Description                              |
|-------------------|------------------------------------------|
| `read_file`       | Read file contents (with line ranges)    |
| `write_file`      | Create or overwrite files                |
| `edit_file`       | String-replace editing                   |
| `list_directory`  | List files/folders (recursive option)    |
| `run_shell`       | Execute shell commands                   |
| `search_files`    | Regex search across files                |
| `git_status`      | Show git working tree status             |
| `git_diff`        | Show git diffs                           |
| `git_commit`      | Stage and commit changes                 |
| `git_log`         | Show commit history                      |

## Development

```bash
npm run dev    # run with ts-node (no build needed)
npm run build  # compile to dist/
```
