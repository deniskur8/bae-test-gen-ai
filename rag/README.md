# rag

Retrieval layer for the ERP test case generator. A FastAPI service plus CLI ingestion scripts. The `web/` frontend calls this service over HTTP to fetch domain context for prompt assembly.

See `../PROJECT_CONTEXT.md` for the full architecture and constraints. See `CONTRIBUTING.md` in this folder for conventions specific to the rag layer.

## Setup

Requires Python 3.12.

```bash
cd rag
python3.12 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env                # Windows: copy .env.example .env
```

Then edit `.env` and set `LLM_API_KEY`. `.env` is gitignored.

The `pip install` step requires network access to package files. On a restricted network, install from a pre-built wheelhouse instead:

```bash
pip install --no-index --find-links <wheelhouse_dir> -e ".[dev]"
```

## Run

```bash
python -m uvicorn src.server.app:app --reload
```

The server entry point is not yet implemented.

## Test

```bash
python -m pytest
```

## Lint and format

```bash
python -m ruff check
python -m ruff format
```

## Layout

```
src/
  extraction/    document parsers per source type
  chunking/      semantic chunking with hierarchical metadata
  enrichment/    LLM-generated context note per chunk
  embedding/     Embedder interface, dense and sparse vectors
  storage/       VectorStore interface, SQLite and Postgres implementations
  retrieval/     hybrid search and rank fusion
  server/        FastAPI app
  config/        environment-driven settings
scripts/         CLI entry points for ingestion
tests/           pytest suite
data/            sample documents, gitignored
```
