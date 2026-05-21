# Contributing to the rag layer

Conventions and constraints specific to `rag/`. The repo-wide source of truth is `../PROJECT_CONTEXT.md` — read it first.

## Conventions

- Python 3.12. Type hints throughout.
- Tests with pytest. Async tests use `pytest-asyncio` (mode is `auto`).
- Dependencies are pinned to exact versions in `pyproject.toml`.
- Lint and format with `ruff`. No other formatters.
- Comments are short, present tense, and only where the code is non-obvious. No docstring boilerplate.

## Abstractions

Two concrete choices are deferred and must be reached through interfaces:

- **`Embedder`** — produces dense and sparse vectors. Target model is BGE-M3, accessed either via FlagEmbedding locally or via an internal endpoint.
- **`VectorStore`** — chunk storage and hybrid search. Two implementations planned: SQLite with `sqlite-vec` for local dev, Postgres with `pgvector` for production. Schema is identical across both.

Code under `retrieval/`, `embedding/`, and `storage/` must depend on these interfaces, never on a concrete implementation.

## Hard rules

- On-premise only. No external services. Every dependency must be self-hostable.
- No secrets in the repo. Use `.env` (gitignored) and document required variables in `.env.example`.
- Every chunk records its source document, section, page, and last-modified date from the first day storage is wired up. Retrofitting provenance later would require re-indexing everything.
- Every chunk is tagged with its functional area. Queries filter by area before searching.
- Document parsers fail loudly on malformed input. They never silently produce empty or partial output.

## Out of scope until asked

Reranking, scheduled re-ingestion, functional-area auto-classification, citation display in the UI, free-text prompts, multi-domain routing.
