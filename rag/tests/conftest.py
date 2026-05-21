"""Generate .docx fixtures for the word parser tests.

rag/data/ is gitignored, so we build the four required files in a tmp
dir each session instead of committing opaque binaries.
"""

from pathlib import Path

import pytest
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph


@pytest.fixture(scope="session")
def samples_dir(tmp_path_factory: pytest.TempPathFactory) -> Path:
    directory = tmp_path_factory.mktemp("docx_samples")
    _build_simple(directory / "simple.docx")
    _build_with_table(directory / "with_table.docx")
    _build_with_list(directory / "with_list.docx")
    _build_with_headings(directory / "with_headings.docx")
    return directory


def _build_simple(path: Path) -> None:
    doc = Document()
    doc.add_paragraph("Hello world.")
    doc.save(path)


def _build_with_table(path: Path) -> None:
    doc = Document()
    table = doc.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Header A"
    table.cell(0, 1).text = "Header B"
    table.cell(1, 0).text = "Value 1"
    table.cell(1, 1).text = "Value 2"
    doc.save(path)


def _build_with_list(path: Path) -> None:
    doc = Document()
    for text in ["First item", "Second item"]:
        _apply_bullet(doc.add_paragraph(text))
    doc.save(path)


def _apply_bullet(paragraph: Paragraph) -> None:
    # WordParser._is_list_item checks paragraph._p.pPr.numPr directly. The
    # "List Bullet" style sets numPr on the style, not the paragraph, so we
    # inject it onto the paragraph element to match what real Word lists do.
    pPr = paragraph._p.get_or_add_pPr()
    numPr = OxmlElement("w:numPr")
    ilvl = OxmlElement("w:ilvl")
    ilvl.set(qn("w:val"), "0")
    numId = OxmlElement("w:numId")
    numId.set(qn("w:val"), "1")
    numPr.append(ilvl)
    numPr.append(numId)
    pPr.append(numPr)


def _build_with_headings(path: Path) -> None:
    doc = Document()
    doc.add_heading("Top level", level=1)
    doc.add_heading("Second level", level=2)
    doc.save(path)
