"""Tests for the WordParser."""

import hashlib
from datetime import datetime
from pathlib import Path

import pytest

from src.extraction import WordParser
from src.types import DocumentMetadata, ParsedDocument


SAMPLES_DIR = Path(__file__).resolve().parent.parent / "data" / "test_samples"


def _require_sample(name: str) -> Path:
    path = SAMPLES_DIR / name
    if not path.exists():
        pytest.skip(f"place rag/data/test_samples/{name} on disk to run this test")
    return path


def test_parses_simple_document() -> None:
    sample = _require_sample("simple.docx")
    result = WordParser(functional_area="finance").parse(sample)
    assert isinstance(result, ParsedDocument)
    assert isinstance(result.metadata, DocumentMetadata)
    assert result.markdown_content.strip(), "expected non-empty Markdown output"
    assert result.metadata.source_path == str(sample)
    assert result.metadata.functional_area == "finance"
    assert isinstance(result.metadata.last_modified, datetime)


def test_parses_document_with_table() -> None:
    sample = _require_sample("with_table.docx")
    result = WordParser(functional_area="finance").parse(sample)
    lines = result.markdown_content.splitlines()
    has_pipe_row = any(line.startswith("|") and line.endswith("|") for line in lines)
    has_header_separator = any("---" in line for line in lines)
    assert has_pipe_row, "expected at least one Markdown table row"
    assert has_header_separator, "expected a Markdown table header separator"


def test_parses_document_with_list() -> None:
    sample = _require_sample("with_list.docx")
    result = WordParser(functional_area="finance").parse(sample)
    lines = result.markdown_content.splitlines()
    assert any(line.startswith("- ") for line in lines), "expected at least one Markdown list item"


def test_parses_document_with_headings() -> None:
    sample = _require_sample("with_headings.docx")
    result = WordParser(functional_area="finance").parse(sample)
    lines = result.markdown_content.splitlines()
    assert any(line.startswith("# ") or line.startswith("## ") for line in lines), (
        "expected at least one Markdown heading"
    )


def test_document_id_is_deterministic() -> None:
    sample = _require_sample("simple.docx")
    parser = WordParser(functional_area="finance")
    expected = hashlib.sha256(str(sample).encode("utf-8")).hexdigest()[:16]
    first = parser.parse(sample)
    second = parser.parse(sample)
    assert first.metadata.document_id == expected
    assert first.metadata.document_id == second.metadata.document_id
    assert len(first.metadata.document_id) == 16


def test_missing_file_raises_clear_error() -> None:
    parser = WordParser(functional_area="finance")
    with pytest.raises(FileNotFoundError, match="not found"):
        parser.parse(Path("definitely_does_not_exist.docx"))


def test_wrong_file_type_raises_clear_error() -> None:
    parser = WordParser(functional_area="finance")
    with pytest.raises(ValueError, match=r"\.docx"):
        parser.parse(Path("notes.txt"))


def test_empty_functional_area_rejected() -> None:
    with pytest.raises(ValueError, match="functional_area"):
        WordParser(functional_area="")
