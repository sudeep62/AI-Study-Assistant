import re
from pathlib import Path


def _metadata(filename, text=""):
    stem = Path(filename).stem.replace("_", " ").replace("-", " ")
    header = "\n".join((text or "").splitlines()[:30])
    year_match = re.search(r"\b(19|20)\d{2}\b", f"{stem}\n{header}")
    season_match = re.search(
        r"\b(january|february|march|april|may|june|july|august|september|october|november|december|summer|winter|spring|fall)\b",
        f"{stem}\n{header}",
        re.IGNORECASE,
    )
    year = year_match.group(0) if year_match else ""
    season = season_match.group(0).title() if season_match else ""
    date_match = re.search(r"\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b", header)
    code_match = re.search(r"subject\s*code\s*[:\-]?\s*([A-Za-z0-9/-]+)", header, re.IGNORECASE)
    subject_match = re.search(r"subject\s*name\s*[:\-]?\s*(.+)", header, re.IGNORECASE)
    total_match = re.search(r"total\s*marks?\s*[:\-]?\s*(\d{1,3})", header, re.IGNORECASE)
    return {
        "year": year,
        "season": season,
        "date": date_match.group(1) if date_match else "",
        "subject_code": code_match.group(1).strip() if code_match else "",
        "subject": subject_match.group(1).strip() if subject_match else "",
        "total_marks": total_match.group(1) if total_match else "",
    }


def extract_text(pdf_bytes):
    try:
        import pymupdf as fitz
    except ImportError as error:
        try:
            import fitz
        except ImportError:
            raise RuntimeError("PyMuPDF is required to analyze PDF files") from error

    document = fitz.open(stream=pdf_bytes, filetype="pdf")
    text = "\n".join(page.get_text("text") for page in document)
    document.close()
    return text


def extract_layout(pdf_bytes):
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz

    document = fitz.open(stream=pdf_bytes, filetype="pdf")
    lines = []
    for page_number, page in enumerate(document, start=1):
        words = page.get_text("words")
        grouped = {}
        for x0, y0, x1, y1, word, block_no, line_no, word_no in words:
            key = (block_no, line_no)
            grouped.setdefault(key, []).append({
                "text": word,
                "x0": x0,
                "y0": y0,
                "x1": x1,
                "y1": y1,
                "word_no": word_no,
            })
        for page_line in grouped.values():
            page_line.sort(key=lambda item: item["x0"])
            lines.append({
                "page": page_number,
                "width": page.rect.width,
                "words": page_line,
                "text": " ".join(item["text"] for item in page_line),
            })
    document.close()
    return lines


def extract_paper(pdf_bytes, filename):
    text = extract_text(pdf_bytes)
    metadata = _metadata(filename, text)
    return {
        "filename": filename,
        "text": text,
        "layout_lines": extract_layout(pdf_bytes),
        **metadata,
    }
