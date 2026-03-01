# cc — Agentic CLI Coding Assistant

A Claude Code-style terminal assistant powered by Anthropic's Claude. It can read and edit files, run shell commands, search your codebase, and use git — all from a conversational prompt.

## Quick Start

```bash
npm install
npm run build
npm link   # makes `cc` available globally
cc
```

On first run you'll be prompted for your Anthropic API key. It's saved to `~/.config/agentcli/config.json` with restricted permissions.

Alternatively, set the environment variable:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
cc
```

## Usage

```
cc [options]

Options:
  -m, --model <model>   Claude model to use (default: claude-sonnet-4-5)
  --reset-key           Replace the stored API key
  --show-key            Display the currently stored API key (masked)
  -V, --version         output the version number
  -h, --help            display help
```

## REPL Commands

| Command  | Description                        |
|----------|------------------------------------|
| `/help`  | Show available commands and tools  |
| `/clear` | Clear conversation history         |
| `/cwd`   | Show current working directory     |
| `/exit`  | Exit the program                   |

## Available Tools

| Tool              | Description                            |
|-------------------|----------------------------------------|
| `read_file`       | Read file contents (with line ranges)  |
| `write_file`      | Create or overwrite files              |
| `edit_file`       | String-replace editing (like StrReplace) |
| `list_directory`  | List files/folders (recursive option)  |
| `run_shell`       | Execute shell commands                 |
| `search_files`    | Regex search across files (uses `rg`)  |
| `git_status`      | Show git working tree status           |
| `git_diff`        | Show git diffs                         |
| `git_commit`      | Stage and commit changes               |
| `git_log`         | Show commit history                    |

## Development

```bash
npm run dev    # run with ts-node (no build needed)
npm run build  # compile to dist/
```
