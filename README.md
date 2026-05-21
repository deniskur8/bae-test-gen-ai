# bae-test-gen

Browser-based tool that generates ERPTM-level test cases from an ECR (Engineering Change Request) and pushes them into Jira as X-Ray Manual Test issues.

The frontend is a React/Vite app under `web/`. The Vite dev server proxies LLM and Jira calls so credentials never reach the browser.

## Layout

```
.
├── ecrs/              sample ECR text files (selectable in the UI)
├── prompt-v*.txt      versioned system prompts (latest is loaded by default)
├── samples/           example LLM outputs kept for reference
├── web/               React + Vite frontend, dev-server proxy, build config
├── .env.example       template for local LLM endpoint config
└── setup.sh           one-shot install helper
```

## Setup

```bash
./setup.sh                       # installs web deps, copies .env.example → .env
# then edit .env and set LLM_API_KEY
cd web && npm run dev            # http://localhost:3000
```

`.env` lives at the **project root**, not under `web/`.

## Configuration

Set in `.env`:

| Variable        | Default                                | Notes                                                |
|-----------------|----------------------------------------|------------------------------------------------------|
| `LLM_BASE_URL`  | `https://chat.ai.electra.lan`          | OpenAI-compatible chat-completions host              |
| `LLM_API_KEY`   | *(required)*                           | Bearer token; never committed                        |
| `LLM_MODEL`     | `openai/gpt-oss-120b`                  | Model identifier                                     |
| `LLM_PATH`      | `/api/chat/completions`                | Override only if the endpoint exposes a different path |

The LLM endpoint is BAE-internal. The Vite middleware uses `node:https` directly, so it does not honor `HTTPS_PROXY` env vars — internal hosts connect directly. If you wire in any `fetch`-based client later, also set:

```
NO_PROXY=*.electra.lan,*.baesystems.com,localhost,127.0.0.1
```

Jira connection settings (base URL, PAT, optional CA cert path) are entered in the UI and stored in `localStorage`.

## Running

```bash
cd web
npm run dev          # http://localhost:3000
npm run build        # production bundle into web/dist
npm run preview      # serve the built bundle
npm run lint         # eslint
```

## Endpoints exposed by the dev server

| Method | Path                        | Purpose                                  |
|--------|-----------------------------|------------------------------------------|
| GET    | `/api/llm-info`             | Probe the LLM and list available models  |
| POST   | `/api/chat-completions`     | Stream a chat completion (SSE)           |
| GET    | `/api/prompts`              | List `prompt-*.txt` from the repo root   |
| GET    | `/api/ecrs`                 | List `.txt` files from `ecrs/`           |
| POST   | `/api/jira/test-connection` | Verify Jira credentials                  |
| POST   | `/api/jira/create-issue`    | Create one Jira issue                    |
| POST   | `/api/jira/search`          | JQL search                               |
| GET    | `/api/jira/issue/{key}`     | Fetch a single issue                     |
| POST   | `/api/jira/project-components` | List components for a project key      |

## What goes in `ecrs/`

Plain-text ECR descriptions. Format:

```
Title: <short summary>
Labels: <comma-separated labels>
Components: <comma-separated component names>

Description:
Requirement/Issue: ...
Exact Change Required: ...
Benefit: ...
```

The same shape is produced by `formatEcrAsText` when an ECR is fetched from Jira, so manual files and Jira-sourced ECRs feed the prompt identically.
