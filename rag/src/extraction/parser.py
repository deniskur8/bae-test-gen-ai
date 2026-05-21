"""Parser interface for document extraction."""

from pathlib import Path
from typing import Protocol

from src.types import ParsedDocument


class Parser(Protocol):
    """Reads a source document from disk and returns normalised Markdown plus metadata."""

    def parse(self, file_path: Path) -> ParsedDocument:
        """Parse the file at the given path. Raises on malformed input."""
        ...
