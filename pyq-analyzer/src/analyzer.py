import base64
import re

from .pdf_extractor import extract_paper
from .question_cleaner import comparison_text
from .question_grouper import group_questions
from .question_parser import parse_questions
from .similarity import similarity_matrix


def _display_year(question):
    year = question.get("year", "")
    season = question.get("season", "")
    return f"{season}-{year}" if season and year else year


def _year_key(question):
    match = re.search(r"\b(19|20)\d{2}\b", _display_year(question))
    return int(match.group(0)) if match else 9999


def analyze_files(files):
    questions = []
    subjects = []
    for file_data in files:
        if not file_data.get("data"):
            continue
        try:
            pdf_bytes = base64.b64decode(file_data["data"], validate=True)
        except (ValueError, TypeError) as error:
            raise ValueError(f"Could not decode {file_data.get('name', 'uploaded file')}") from error
        paper = extract_paper(pdf_bytes, file_data.get("name", "uploaded.pdf"))
        if paper.get("subject") and paper["subject"] not in subjects:
            subjects.append(paper["subject"])
        candidates = parse_questions(paper["text"], paper)
        questions.extend(candidate for candidate in candidates if candidate.get("type") == "question")

    for question in questions:
        question["comparison"] = comparison_text(question["question"])
    matrix = similarity_matrix(questions)
    if questions:
        questions[0]["_similarity_matrix"] = matrix
    groups = group_questions(questions)
    rows = []
    for group in groups:
        ordered = sorted(group, key=lambda index: (_year_key(questions[index]), index))
        repetition = f"{len(group)}x"
        for index in ordered:
            question = questions[index]
            rows.append({
                "Sr. No.": len(rows) + 1,
                "Question": question["question"],
                "Rep.": repetition,
                "Marks": question.get("marks", ""),
                "Year": _display_year(question),
                "Level": question.get("level", 0),
            })
    return {
        "papers": len(files),
        "questions": len(rows),
        "rows": rows,
        "subject": ", ".join(subjects),
    }
