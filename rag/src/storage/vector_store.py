"""VectorStore interface for chunk persistence and hybrid search."""

from typing import Protocol

from src.types import Embedding, SearchResult, StoredChunk


class VectorStore(Protocol):
    """Stores embedded chunks and serves hybrid search queries filtered by functional area."""

    def store(self, chunks: list[StoredChunk]) -> None:
        """Persist the given chunks. Existing rows with the same chunk id are replaced."""
        ...

    def search(
        self,
        query_embedding: Embedding,
        functional_area: str,
        top_k: int,
    ) -> list[SearchResult]:
        """Return the top_k chunks for the query, restricted to the given functional area."""
        ...

    def delete_by_document(self, document_id: str) -> None:
        """Remove every chunk that originated from the given document."""
        ...

    def count(self) -> int:
        """Return the total number of stored chunks."""
        ...
