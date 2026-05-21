"""Enricher interface for contextual chunk enrichment."""

from typing import Protocol

from src.types import Chunk


class Enricher(Protocol):
    """Prepends a short context note to each chunk's content."""

    def enrich(self, chunks: list[Chunk], full_document_content: str) -> list[Chunk]:
        """Return new chunks with a context note prepended to content. raw_content is preserved."""
        ...
