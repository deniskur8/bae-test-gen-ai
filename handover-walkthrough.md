# Handover walkthrough — bae-test-gen-ai

> **Note for the Claude session receiving this:** This is raw material extracted from the code. The author is rolling off the project and doing a screen-share walkthrough tomorrow with the engineer taking it over (Haressh). The walkthrough is meant to be open on one monitor while he reads the code on the other. Polish into a final version: tighten wording, fix any ordering issues, keep it skimmable. Do **not** add anything not grounded in the file:line references below.
>
> Scope requested by the author: **end-to-end flow from clicking Generate → Jira fetch → prompt build → LLM call → response in UI.** Skip formatting/styling and anything Haressh won't need to touch. Reverse direction (sending edited test cases back to Jira) is out of scope but exists in `lib/jira.ts` via `sendAllTestCases` — mention in one line at most.

---

## Critical mental-model points (land these before walking the code)

1. **There is no real backend.** "The controller" is Vite dev-server middleware in `web/vite.config.ts`. Every `/api/*` route lives there. In production this would need to be moved into a real server.
2. **The Jira fetch is not triggered by clicking Generate.** It happens earlier when the user picks a ticket from the ECR search dropdown. By the time Generate is clicked, the ticket text is already sitting in React state as `ecrText`.
3. **The prompt is just string concatenation.** `systemPrompt + "\n" + ecrText`, sent as a single user message. No system role, no templating. The "hardcoded prompt" is just one of the `prompt-v*.txt` files at repo root, picked from a dropdown.
4. **Streaming is end-to-end SSE.** Browser → Vite middleware → internal LLM, all SSE, Vite just pipes bytes through. Parsing only runs after the full stream finishes.

---

## Phase 1 — Loading the Jira ticket (happens before Generate is clicked)

| # | File:Line | Method | What it does | Calls next |
|---|---|---|---|---|
| 1 | `web/src/App.tsx:254` | `handleEcrSearch` | Debounced search-box onChange | `searchEcrs(query, jiraConfig)` |
| 2 | `web/src/lib/jira.ts:252` | `searchEcrs` | Builds JQL (key lookup vs. text search), POSTs `/api/jira/search` | Vite middleware |
| 3 | `web/vite.config.ts:377` | `/api/jira/search` middleware | Proxies JQL search to BAE Jira with PAT + BAE root CA | Returns hits → dropdown |
| 4 | `web/src/App.tsx:282` | `handleEcrSelect_Jira` | User clicks dropdown row | `fetchEcrDetail` → `formatEcrAsText` → store in `ecrText` |
| 5 | `web/src/lib/jira.ts:292` | `fetchEcrDetail` | GET `/api/jira/issue/:key`, returns `{summary, description, labels, components}` | Vite middleware |
| 6 | `web/vite.config.ts:276` | `/api/jira/issue/:key` middleware | Proxies to Jira REST `/rest/api/2/issue/...` with PAT + CA cert | — |
| 7 | `web/src/lib/jira.ts:381` | `formatEcrAsText` | Formats as plain text matching the prompt's tuned shape; internally calls `stripJiraMarkup` to remove wiki markup | Result written to `ecrText` state |

## Phase 2 — Clicking Generate

| # | File:Line | Method | What it does | Calls next |
|---|---|---|---|---|
| 8 | `web/src/App.tsx:740` | Generate button | `onClick={handleGenerate}`. Disabled until `ecrText` and `systemPrompt` are non-empty | `handleGenerate` |
| 9 | `web/src/App.tsx:214` | `handleGenerate` | Resets prior result, switches tab | `generate(systemPrompt, ecrText)` from `useGenerate` |
| 10 | `web/src/hooks/use-generate.ts:18` | `generate` | Sets loading state, starts elapsed-time interval, creates `AbortController` | `generateTestCasesStream(systemPrompt, ecrText, onToken, signal)` |
| 11 | `web/src/lib/llm.ts:270` | `generateTestCasesStream` | **Prompt is built here:** `const fullPrompt = systemPrompt + "\n" + ecrText` (line 276). POSTs `/api/chat-completions` with `stream: true`, `temperature: 0`, `max_tokens: 30000` | Vite middleware |
| 12 | `web/vite.config.ts:85` | `/api/chat-completions` middleware | Injects `model` from env, forwards POST to `LLM_BASE_URL` + `LLM_PATH` with bearer token, pipes SSE response back unchanged | Internal LLM endpoint |
| 13 | `web/src/lib/llm.ts:315` | SSE read loop (inside `generateTestCasesStream`) | Reads `data: {...}` events, pulls `choices[0].delta.content`, accumulates and fires `onToken(accumulated)` per token. Captures `finish_reason` for truncation detection | `parseJsonFromContent` once stream ends |
| 14 | `web/src/lib/llm.ts:129` | `parseJsonFromContent` | Strips `<think>` blocks and ``` fences, walks brace depth to extract JSON. Falls back to `salvageTestCases` (line 10) when `JSON.parse` fails or output is malformed | Returns `{data, truncated, rawMentions}` |

## Phase 3 — Response back to the UI

| # | File:Line | Method | What it does |
|---|---|---|---|
| 15 | `web/src/hooks/use-generate.ts:48` | `generate` (continuation) | `setResult(parseResult.data)` plus `truncated` / `rawMentions` / `rawOutput`. `isLoading` flips off in `finally` |
| 16 | `web/src/App.tsx:171` | `useEffect` on `result` | Deep-clones into `editableResult` so user edits don't lose the original |
| 17 | `web/src/App.tsx:428` | `displayResult = editableResult ?? result` | Feeds the right-panel table that renders test cases |

---

## Supporting context Haressh will want

- **Data shape:** `web/src/types/test-case.ts` — defines `TestGenerationResult`, `TestCase`, `TestStep`. This is the JSON contract the LLM is expected to return and what the UI renders.
- **System prompts:** `prompt-v*.txt` files at repo root. Loaded by `/api/prompts` middleware at `web/vite.config.ts:144`, surfaced as a dropdown. User picks one; its content becomes `systemPrompt` state.
- **Local ECR samples (for testing without Jira):** `ecrs/*.txt`. Loaded by `/api/ecrs` middleware at `web/vite.config.ts:156`. Selected via `handleEcrSelect` at `App.tsx:205` — alternative entry into the same `ecrText` state.
- **Env vars (read in `web/vite.config.ts:14` `readLlmConfig`):**
  - `LLM_BASE_URL` — internal LLM host (default `https://chat.ai.electra.lan`)
  - `LLM_PATH` — chat completions path (default `/api/chat/completions`)
  - `LLM_API_KEY` — bearer token
  - `LLM_MODEL` — model id (default `openai/gpt-oss-120b`)
- **Jira config storage:** `web/src/lib/jira.ts:27` `loadJiraConfig` reads from `localStorage` key `jira-config`. PAT lives client-side and is sent to Vite middleware on each request; the middleware forwards it upstream.
- **BAE corporate cert:** `BAE-Systems-Root-CA-UK-2015.pem` at repo root. Loaded by every Jira-proxy middleware path so Node's HTTPS client trusts internal Jira.
- **Cancel/abort:** `AbortController` wired from `useGenerate` through `fetch`. Cancel button calls `cancel()` at `hooks/use-generate.ts:72`, which aborts the in-flight stream.
- **Out of scope for this walkthrough:** edited test cases are sent back to Jira as new issues via `sendAllTestCases` in `web/src/lib/jira.ts:167` → `/api/jira/create-issue` middleware (`vite.config.ts:222`).

---

## One-screen summary (for the actual screen-share)

```
User clicks Generate
  → App.tsx handleGenerate
  → useGenerate.generate
  → llm.ts generateTestCasesStream
     [builds prompt: systemPrompt + "\n" + ecrText]
     [POST /api/chat-completions]
  → vite.config.ts /api/chat-completions middleware
     [forwards to internal LLM with bearer token]
  → SSE stream back, tokens accumulated in llm.ts
  → parseJsonFromContent extracts JSON
  → useGenerate setResult
  → App.tsx useEffect clones to editableResult
  → table renders test_cases
```

Jira ticket data was already loaded earlier:

```
User types in ECR search box
  → searchEcrs → /api/jira/search → Jira REST
  → user clicks result
  → fetchEcrDetail → /api/jira/issue/:key → Jira REST
  → formatEcrAsText strips wiki markup
  → ecrText state populated
```

---

## Setup — getting a fresh machine running

The repo has **two layers**. Only the first is needed to run the working tool.

- **`web/`** — the functional React/Vite frontend. This is what you run. Node only, no Python.
- **`rag/`** — work-in-progress Python retrieval layer. Its server entry point is not yet implemented, so you only need this if you're picking up the retrieval work. Skip otherwise.

### Files involved in setup

| File | Layer | Purpose |
|---|---|---|
| `setup.sh` | web | One-shot installer: checks Node version, copies `.env.example` → `.env`, runs `npm install` in `web/` |
| `.env.example` → `.env` | web | LLM endpoint config. Lives at **project root**, not `web/`. Gitignored once copied |
| `web/package.json` | web | npm scripts (`dev`, `build`, `preview`, `lint`) and deps |
| `rag/pyproject.toml` | rag | Python deps + dev extras, pinned. Requires Python 3.12 (`>=3.12,<3.13`) |
| `rag/.env.example` → `rag/.env` | rag | Same LLM vars for the Python side |

### Web layer (the one that matters)

```bash
./setup.sh                 # checks Node, copies .env, npm install in web/
# edit .env at project root, set LLM_API_KEY
cd web && npm run dev       # http://localhost:3000
```

- **Node version is enforced:** Vite 7 needs Node **20.19+** or **22.12+**. `setup.sh` refuses to continue otherwise (older Node installs fine but crashes at runtime — harder to debug).
- **`.env` lives at the project root**, not under `web/`. Vite reads it from one level up (`vite.config.ts:443`).
- Required var is `LLM_API_KEY`. The other three (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_PATH`) have working defaults — see the table in `README.md`.
- Jira credentials are **not** in `.env` — they're entered in the UI and stored in `localStorage`.

### rag layer (only if picking up retrieval work)

```bash
cd rag
python3.12 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env               # set LLM_API_KEY
python -m pytest                   # verify install
```

On a restricted network, install from a pre-built wheelhouse instead:

```bash
pip install --no-index --find-links <wheelhouse_dir> -e ".[dev]"
```

### BAE network proxy nuance (important on the corporate laptop)

There are two classes of network traffic and they go opposite directions:

- **Package installs** (`npm install`, `pip install`) reach **public** registries → these need the corporate proxy. It's the same proxy `push-to-github.ps1` uses for git: `http://10.15.182.1:3128` (set `HTTP_PROXY` / `HTTPS_PROXY`).
- **Runtime LLM and Jira calls** go to **internal** hosts (`*.electra.lan`, `*.baesystems.com`) → these must **bypass** the proxy. The Vite middleware uses `node:https` directly and ignores `HTTPS_PROXY`, so this works out of the box. If anyone later wires in a `fetch`-based client, set `NO_PROXY=*.electra.lan,*.baesystems.com,localhost,127.0.0.1` (documented in `README.md`).

In short: proxy **on** for installing, proxy effectively **off** for running. Mixing these up is the most likely first-day setup snag.
