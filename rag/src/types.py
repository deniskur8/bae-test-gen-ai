"""Shared value objects passed between pipeline stages."""

from dataclasses import dataclass, field
from datetime import datetime


@dataclass(frozen=True)
class DocumentMetadata:
    """Provenance for a single source document."""

    source_path: str
    document_id: str
    last_modified: datetime
    functional_area: str
    extra: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class ChunkMetadata:
    """Provenance for a single chunk within its source document."""

    document: DocumentMetadata
    section: str | None
    page: int | None


@dataclass(frozen=True)
class ParsedDocument:
    """Output of a parser. Normalised Markdown plus document-level metadata."""

    markdown_content: str
    metadata: DocumentMetadata


@dataclass(frozen=True)
class Chunk:
    """A unit of text produced by chunking, before or after enrichment."""

    id: str
    content: str
    raw_content: str
    chunk_index: int
    source_metadata: ChunkMetadata


@dataclass(frozen=True)
class Embedding:
    """Dense and sparse vector representation of a single text."""

    dense_vector: list[float]
    sparse_vector: dict[int, float]


@dataclass(frozen=True)
class StoredChunk:
    """A chunk paired with its embedding and functional area tag, ready for storage."""

    chunk: Chunk
    embedding: Embedding
    functional_area: str


@dataclass(frozen=True)
class SearchResult:
    """A stored chunk returned by a search, with its relevance score."""

    stored_chunk: StoredChunk
    score: float
