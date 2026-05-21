"""Chunker interface for splitting parsed documents into retrieval units."""

from typing import Protocol

from src.types import Chunk, ParsedDocument


class Chunker(Protocol):
    """Splits a parsed document into chunks while preserving hierarchical metadata."""

    def chunk(self, parsed_document: ParsedDocument) -> list[Chunk]:
        """Return chunks in document order, each carrying forward source metadata."""
        ...
