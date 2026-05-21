"""WordParser concrete implementation of the Parser Protocol."""

import hashlib
from datetime import datetime
from pathlib import Path

from docx import Document
from docx.document import Document as _Document
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table, _Cell
from docx.text.paragraph import Paragraph

from src.types import DocumentMetadata, ParsedDocument


_HEADING_PREFIX = "Heading "
_DOCUMENT_ID_LENGTH = 16


class WordParser:
    """Parses .docx files into normalised Markdown plus document metadata."""

    def __init__(self, functional_area: str) -> None:
        if not functional_area:
            raise ValueError("functional_area must be a non-empty string")
        self._functional_area = functional_area

    def parse(self, file_path: Path) -> ParsedDocument:
        """Read the .docx file at file_path. Raises on bad input or unreadable file."""
        if file_path.suffix.lower() != ".docx":
            raise ValueError(f"Expected a .docx file, got: {file_path}")
        if not file_path.exists():
            raise FileNotFoundError(f"Word document not found: {file_path}")
        try:
            doc = Document(str(file_path))
        except Exception as exc:
            raise ValueError(f"Could not open .docx file: {file_path}") from exc

        markdown = _doc_to_markdown(doc)
        metadata = self._build_metadata(file_path, doc)
        return ParsedDocument(markdown_content=markdown, metadata=metadata)

    def _build_metadata(self, file_path: Path, doc: _Document) -> DocumentMetadata:
        extra: dict[str, str] = {}
        title = doc.core_properties.title
        if title:
            extra["title"] = title
        return DocumentMetadata(
            source_path=str(file_path),
            document_id=_document_id(file_path),
            last_modified=datetime.fromtimestamp(file_path.stat().st_mtime),
            functional_area=self._functional_area,
            extra=extra,
        )


def _document_id(file_path: Path) -> str:
    digest = hashlib.sha256(str(file_path).encode("utf-8")).hexdigest()
    return digest[:_DOCUMENT_ID_LENGTH]


def _doc_to_markdown(doc: _Document) -> str:
    blocks: list[str] = []
    for block in _iter_block_items(doc):
        if isinstance(block, Paragraph):
            rendered = _render_paragraph(block)
            if rendered:
                blocks.append(rendered)
        elif isinstance(block, Table):
            rendered = _render_table(block)
            if rendered:
                blocks.append(rendered)
    return "\n\n".join(blocks)


def _iter_block_items(parent: _Document):
    body = parent.element.body
    for child in body.iterchildren():
        if isinstance(child, CT_P):
            yield Paragraph(child, parent)
        elif isinstance(child, CT_Tbl):
            yield Table(child, parent)


def _render_paragraph(paragraph: Paragraph) -> str:
    text = paragraph.text.strip()
    if not text:
        return ""
    style = paragraph.style
    style_name = style.name if style is not None else ""
    if style_name.startswith(_HEADING_PREFIX):
        return f"{'#' * _heading_level(style_name)} {text}"
    if _is_list_item(paragraph):
        return f"- {text}"
    return text


def _heading_level(style_name: str) -> int:
    try:
        level = int(style_name[len(_HEADING_PREFIX):])
    except ValueError:
        return 1
    return max(1, min(6, level))


def _is_list_item(paragraph: Paragraph) -> bool:
    # Word lists are marked by a numPr element on the paragraph's properties.
    pPr = paragraph._p.pPr
    return pPr is not None and pPr.numPr is not None


def _render_table(table: Table) -> str:
    if not table.rows:
        return ""
    rows = [[_cell_text(cell) for cell in row.cells] for row in table.rows]
    header, *body_rows = rows
    lines = ["| " + " | ".join(header) + " |"]
    lines.append("| " + " | ".join("---" for _ in header) + " |")
    for row in body_rows:
        lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)


def _cell_text(cell: _Cell) -> str:
    return " ".join(p.text.strip() for p in cell.paragraphs if p.text.strip())
