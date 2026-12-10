"""Turn an uploaded file into plain text for the knowledge base: .txt, .md, .csv, .pdf and .docx."""
import io
import re
import zipfile
from xml.etree import ElementTree

MAX_BYTES = 10 * 1024 * 1024
KINDS = {".txt", ".md", ".csv", ".pdf", ".docx"}


class ImportError_(Exception):
    pass


def _pdf(data: bytes) -> str:
    from pypdf import PdfReader
    try:
        reader = PdfReader(io.BytesIO(data))
        return "\n".join((p.extract_text() or "") for p in reader.pages)
    except Exception as e:  # pypdf raises many kinds of errors for broken files
        raise ImportError_("That PDF could not be read. Try saving it again or upload a Word file.") from e


def _docx(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            xml = z.read("word/document.xml")
    except (zipfile.BadZipFile, KeyError) as e:
        raise ImportError_("That Word file could not be read.") from e
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    root = ElementTree.fromstring(xml)
    paras = []
    for p in root.iter(ns + "p"):
        text = "".join(t.text or "" for t in p.iter(ns + "t"))
        if text.strip():
            paras.append(text.strip())
    return "\n".join(paras)


def to_text(filename: str, data: bytes) -> str:
    if len(data) > MAX_BYTES:
        raise ImportError_("Files can be up to 10 MB.")
    ext = ("." + filename.rsplit(".", 1)[-1].lower()) if "." in filename else ""
    if ext not in KINDS:
        raise ImportError_("Upload a PDF, Word (.docx), text or Markdown file.")
    if ext == ".pdf":
        text = _pdf(data)
    elif ext == ".docx":
        text = _docx(data)
    else:
        text = data.decode("utf-8", errors="replace")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) < 20:
        raise ImportError_("No readable text was found in that file.")
    return text[:200_000]


def title_from(filename: str) -> str:
    return filename.rsplit("/", 1)[-1].strip()[:120] or "Untitled document"
