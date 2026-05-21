"""Embedder interface producing dense and sparse vectors."""

from typing import Protocol

from src.types import Embedding


class Embedder(Protocol):
    """Turns a text into a dense plus sparse vector pair."""

    def embed(self, text: str) -> Embedding:
        """Return the embedding for the given text."""
        ...
