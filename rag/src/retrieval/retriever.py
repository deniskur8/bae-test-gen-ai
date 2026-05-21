"""Retriever interface for query-time hybrid search."""

from typing import Protocol

from src.types import SearchResult


class Retriever(Protocol):
    """Embeds a query and returns ranked chunks for the given functional area."""

    def search(
        self,
        query: str,
        functional_area: str,
        top_k: int = 20,
    ) -> list[SearchResult]:
        """Return the top_k results for the query within the given functional area."""
        ...
