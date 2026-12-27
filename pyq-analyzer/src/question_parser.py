import re

from .question_cleaner import clean_question

QUESTION_START = re.compile(
    r"^\s*(?:(?:question|q)\s*\.?\s*)?(?P<number>\d{1,3})(?:(?:\s*[.)])|(?:\s*(?P<inline_sub>\([a-z]\))))?(?=\s|$)\s*",
    re.IGNORECASE,
)
SUBQUESTION_START = re.compile(
    r"^\s*\((?P<letter>[a-z])\)\s+",
    re.IGNORECASE,
)
MARKS = re.compile(
    r"(?:\[\s*(\d{1,2})\s*(?:marks?|mks?)?\s*\]|\(\s*(\d{1,2})\s*\)|\b(\d{1,2})\s*(?:marks?|mks?)\b|[:=-]\s*(\d{1,2})\s*|\s+(0?[1-9]|10|12|15|16|20)\s*)$",
    re.IGNORECASE,
)
LAYOUT_MARK = re.compile(r"^(?:0?[124578]|0?3|10|12|15|16|20)$")
INSTRUCTION_PATTERNS = (
    r"^answer\s+the\s+following\b",
    r"^attempt\s+(?:all|any)\b",
    r"^answer\s+(?:all|any)\b",
    r"^all\s+questions?\s+are\s+compulsory\b",
    r"^assume\s+suitable\b",
    r"^make\s+suitable\s+assumptions?\b",
    r"^figures?\s+to\s+the\s+right\b",
    r"^draw\s+(?:a\s+)?neat(?:ly)?\s+labeled\s+diagrams?\b",
    r"^simple\s+and\s+non[- ]programmable\b",
    r"^(?:scientific\s+)?calculators?\s+are\s+allowed\b",
    r"^(?:instructions?|time|duration|max(?:imum)?\s+marks?|date|subject|semester|university|paper\s+code)\b",
)
INSTRUCTION = tuple(re.compile(pattern, re.IGNORECASE) for pattern in INSTRUCTION_PATTERNS)


def is_instruction(text):
    return any(pattern.search(text) for pattern in INSTRUCTION)


def _marks_and_text(text):
    match = MARKS.search(text)
    if not match:
        return "", clean_question(text)
    marks = next(value for value in match.groups() if value)
    return str(int(marks)), clean_question(text[:match.start()])


def _layout_marks(line):
    words = line.get("words", [])
    question_index = next(
        (index for index, word in enumerate(words) if re.match(r"^(?:Q\.?\s*\d|\d{1,3}[.)])", word["text"], re.IGNORECASE)),
        None,
    )
    if question_index is None:
        return line.get("text", ""), ""
    question_end = max(word["x1"] for word in words[question_index:])
    candidates = []
    for index, word in enumerate(words):
        if not LAYOUT_MARK.fullmatch(word["text"]):
            continue
        is_right_aligned = word["x0"] >= line.get("width", 0) * 0.65 or word["x0"] > question_end + 80
        is_prefix_mark = index < question_index and index == 0
        if is_right_aligned or is_prefix_mark:
            candidates.append((index, word["text"].lstrip("0") or "0"))
    if not candidates:
        return line.get("text", ""), ""
    mark_index, marks = candidates[-1]
    remaining = [word["text"] for index, word in enumerate(words) if index != mark_index]
    return " ".join(remaining), marks


def parse_questions(text, paper):
    questions = []
    current = []
    current_level = 0
    current_parent = ""
    current_sub_question = ""
    pending_marks = ""
    pending_parent = ""
    questions_started = False

    def flush():
        nonlocal pending_marks
        if not current:
            return
        marks, question = _marks_and_text(" ".join(current))
        marks = marks or pending_marks
        if question and not is_instruction(question):
            questions.append({
                "question": question,
                "question_id": f"{current_parent}({current_sub_question})" if current_sub_question else current_parent,
                "type": "question",
                "parent": current_parent,
                "sub_question": current_sub_question,
                "marks": marks,
                "level": current_level,
                "year": paper.get("year", ""),
                "season": paper.get("season", ""),
                "date": paper.get("date", ""),
                "subject_code": paper.get("subject_code", ""),
                "subject": paper.get("subject", ""),
                "total_marks": paper.get("total_marks", ""),
                "filename": paper.get("filename", ""),
            })
        current.clear()
        pending_marks = ""

    source_lines = paper.get("layout_lines") or [{"text": line} for line in (text or "").splitlines()]
    for source_line in source_lines:
        layout_marks = ""
        if source_line.get("words"):
            raw_line, layout_marks = _layout_marks(source_line)
        else:
            raw_line = source_line.get("text", "")
        line = clean_question(raw_line)
        mark_line = re.fullmatch(r"0?(1|2|3|4|5|6|7|8|9|10|12|15|16|20)", line or "")
        if current and mark_line:
            pending_marks = str(int(mark_line.group(0)))
            continue
        if not line or re.match(r"^(page\s+)?\d+$", line, re.IGNORECASE):
            continue
        if line.upper() in {"OR", "AND", "SECTION A", "SECTION B", "UNIT I", "UNIT II"}:
            continue
        if is_instruction(line):
            flush()
            continue
        if QUESTION_START.match(line):
            flush()
            marker = QUESTION_START.match(line)
            number = marker.group("number")
            candidate = QUESTION_START.sub("", line)
            pending_parent = f"Q{number}"
            current_level = 0
            current_sub_question = (marker.group("inline_sub") or "").strip("()")
            if current_sub_question:
                current_level = 1
            inline_sub = SUBQUESTION_START.match(candidate)
            if inline_sub:
                current_level = 1
                current_sub_question = inline_sub.group("letter")
                candidate = SUBQUESTION_START.sub("", candidate)
            candidate_marks, candidate = _marks_and_text(candidate)
            if candidate and not is_instruction(candidate):
                questions_started = True
                current_parent = pending_parent
                current.append(candidate)
                pending_marks = layout_marks or candidate_marks
            else:
                current.clear()
        elif SUBQUESTION_START.match(line):
            flush()
            marker = SUBQUESTION_START.match(line)
            if not questions_started and pending_parent:
                questions_started = True
            if not questions_started:
                continue
            current_parent = pending_parent or current_parent
            current_sub_question = marker.group("letter")
            current_level = 1
            candidate_marks, candidate = _marks_and_text(SUBQUESTION_START.sub("", line))
            current.append(candidate)
            pending_marks = layout_marks or candidate_marks
        elif current:
            current.append(line)

    flush()
    return questions
