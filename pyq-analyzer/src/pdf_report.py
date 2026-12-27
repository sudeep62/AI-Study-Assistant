import re

import pymupdf


COLUMNS = ["Sr. No.", "Question", "Rep.", "Marks", "Year"]
PAGE_WIDTH = 842
PAGE_HEIGHT = 595
MARGIN = 36
TABLE_WIDTHS = [48, 470, 65, 70, 117]
ROW_PADDING = 8
LINE_HEIGHT = 14


def _wrap_text(value, font, font_size, max_width):
    words = str(value or "").split()
    if not words:
        return [""]

    lines = []
    line = words[0]
    for word in words[1:]:
        candidate = f"{line} {word}"
        if font.text_length(candidate, fontsize=font_size) <= max_width:
            line = candidate
        else:
            lines.append(line)
            line = word
    lines.append(line)
    return lines


def _draw_cell(page, text, x, y, width, height, font, font_size, color):
    page.draw_rect(
        pymupdf.Rect(x, y, x + width, y + height),
        color=(0.83, 0.88, 0.87),
        fill=None,
        width=0.6,
    )
    page.insert_textbox(
        pymupdf.Rect(x + 6, y + 5, x + width - 6, y + height - 4),
        str(text or ""),
        fontname=font,
        fontsize=font_size,
        color=color,
        lineheight=1.15,
    )


def create_questions_pdf(subject, rows):
    if not isinstance(rows, list):
        raise ValueError("Question rows must be a list.")

    document = pymupdf.open()
    regular_font = pymupdf.Font("helv")
    page = None
    y = 0

    def start_page():
        nonlocal page, y
        page = document.new_page(width=PAGE_WIDTH, height=PAGE_HEIGHT)
        page.insert_text(
            (MARGIN, 34),
            str(subject or "PYQ Analysis"),
            fontname="hebo",
            fontsize=20,
            color=(0.09, 0.28, 0.27),
        )
        page.insert_text(
            (MARGIN, 54),
            "AI Study Assistance",
            fontname="helv",
            fontsize=10,
            color=(0.35, 0.43, 0.42),
        )
        page.insert_text(
            (PAGE_WIDTH - MARGIN - 115, 54),
            f"{len(rows)} question(s)",
            fontname="helv",
            fontsize=9,
            color=(0.35, 0.43, 0.42),
        )
        y = 70
        draw_header()

    def draw_header():
        nonlocal y
        height = 27
        x = MARGIN
        for label, width in zip(COLUMNS, TABLE_WIDTHS):
            page.draw_rect(
                pymupdf.Rect(x, y, x + width, y + height),
                color=(0.09, 0.28, 0.27),
                fill=(0.09, 0.28, 0.27),
            )
            page.insert_textbox(
                pymupdf.Rect(x + 6, y + 5, x + width - 6, y + height - 4),
                label,
                fontname="hebo",
                fontsize=8,
                color=(1, 1, 1),
            )
            x += width
        y += height

    start_page()
    for row in rows:
        values = [row.get(column, "") for column in COLUMNS]
        question_lines = _wrap_text(values[1], regular_font, 9, TABLE_WIDTHS[1] - 12)
        line_index = 0
        while line_index < len(question_lines):
            available_height = PAGE_HEIGHT - MARGIN - y
            max_lines = max(1, int((available_height - ROW_PADDING) / LINE_HEIGHT))
            segment = question_lines[line_index:line_index + max_lines]
            row_height = max(27, len(segment) * LINE_HEIGHT + ROW_PADDING)
            if row_height > available_height and y > 100:
                start_page()
                continue

            cell_values = values.copy()
            cell_values[1] = "\n".join(segment)
            if line_index:
                for index in (0, 2, 3, 4):
                    cell_values[index] = ""

            x = MARGIN
            for value, width in zip(cell_values, TABLE_WIDTHS):
                _draw_cell(
                    page, value, x, y, width, row_height,
                    "helv", 9, (0.12, 0.16, 0.16),
                )
                x += width
            y += row_height
            line_index += len(segment)
            if line_index < len(question_lines):
                start_page()

    pdf_bytes = document.tobytes()
    document.close()
    return pdf_bytes


def pdf_filename(subject):
    filename = re.sub(r"[^A-Za-z0-9_-]+", "_", str(subject or "PYQ_Analysis")).strip("_")
    return f"{filename or 'PYQ_Analysis'}_Questions.pdf"
