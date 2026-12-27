import re
from collections import defaultdict

import pandas as pd


STOP_WORDS = {
    "a", "an", "and", "are", "as", "be", "by", "can", "compare", "consider",
    "define", "describe", "discuss", "does", "explain", "for", "give", "how",
    "in", "is", "limitations", "of", "on", "problem", "the", "to", "what",
    "with", "write", "using", "why", "brief", "detail", "different", "approaches",
    "approach", "methods", "method", "concept", "concepts", "state", "question",
    "questions", "study", "their", "about", "between", "major", "main", "some",
    "into", "such", "also", "from", "under", "among", "very", "type", "types",
    "write", "briefly", "just", "note", "notes"
}

ALIASES = {
    "bfs": "breadth first search",
    "dfs": "depth first search",
    "state space representation": "state space",
    "state space of problem": "state space",
    "state space problem": "state space",
    "non monotonic": "non monotonic",
    "nonmonotonic": "non monotonic",
    "knowledge representation": "knowledge representation",
    "hopfield network": "hopfield network",
}


def _clean(value):
    value = str(value or "").lower().replace("-", " ").replace("_", " ")
    value = value.replace("&", " and ")
    value = re.sub(r"[^a-z0-9\s]", " ", value)
    value = re.sub(r"\s+", " ", value).strip()
    return value


def _normalise_aliases(text):
    value = " " + text + " "
    for phrase, replacement in ALIASES.items():
        value = re.sub(rf"\b{re.escape(phrase)}\b", replacement, value)
    return re.sub(r"\s+", " ", value).strip()


def extract_topic(question):
    text = _clean(question)
    if not text:
        return "Other"
    text = _normalise_aliases(text)
    tokens = [token for token in text.split() if token and token not in STOP_WORDS]
    if not tokens:
        return "Other"

    meaningful = []
    for token in tokens:
        if len(token) <= 2 and token not in {"ai", "ml", "db"}:
            continue
        meaningful.append(token)
    if not meaningful:
        meaningful = tokens

    # keep a short but meaningful phrase, usually 2–6 words
    phrase_tokens = meaningful[:6]
    topic = " ".join(phrase_tokens).strip()
    if not topic:
        return "Other"
    return " ".join(word.capitalize() for word in topic.split())


def _topic_tokens(topic):
    cleaned = _clean(topic)
    if not cleaned:
        return set()
    tokens = {token for token in cleaned.split() if token and token not in STOP_WORDS}
    return tokens


def _similar(left, right):
    if not left or not right:
        return False
    overlap = len(left & right)
    if overlap == 0:
        return False
    return overlap >= 1 and (overlap / max(len(left), len(right))) >= 0.5


def normalize_topics(items):
    records = []
    for item in items:
        question = item.get("question") if isinstance(item, dict) else str(item)
        if question is None:
            question = item.get("Question") if isinstance(item, dict) else ""
        text = str(question or "").strip()
        topic = extract_topic(text)
        records.append({"question": text, "topic": topic})

    groups = []
    for record in records:
        tokens = _topic_tokens(record["topic"])
        group = next((candidate for candidate in groups if _similar(tokens, candidate["tokens"])), None)
        if group is None:
            group = {"tokens": tokens, "names": []}
            groups.append(group)
        group["names"].append(record["topic"])

    canonical = {}
    for group in groups:
        if not group["names"]:
            continue
        name = min(group["names"], key=lambda value: (len(value), value.lower()))
        for topic in group["names"]:
            canonical[topic] = name

    normalized = []
    for record in records:
        normalized_topic = canonical.get(record["topic"], record["topic"]) or "Other"
        normalized.append({
            "question": record["question"],
            "topic": record["topic"],
            "normalized_topic": normalized_topic,
        })
    return normalized


def build_topic_frequency(rows):
    if not rows:
        return []
    frame = pd.DataFrame(rows)
    if frame.empty:
        return []

    topic_column = next(
        (name for name in ["Normalized Topic", "normalized_topic", "NormalizedTopic", "Topic"] if name in frame.columns),
        None,
    )
    if topic_column is None:
        raise ValueError("Rows must include a topic column to build frequency data.")

    topic_values = frame[topic_column].fillna("Other").astype(str).str.strip().replace({"": "Other"})
    frame = frame.assign(__Topic__=topic_values)
    frequency = (
        frame.groupby("__Topic__", dropna=False)
        .size()
        .rename("Frequency")
        .reset_index()
        .rename(columns={"__Topic__": "Topic"})
        .sort_values(["Frequency", "Topic"], ascending=[False, True])
        .reset_index(drop=True)
    )
    return frequency.to_dict(orient="records")


def process_csv_rows(rows):
    cleaned_rows = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        question = str(row.get("Question") or row.get("question") or "").strip()
        if not question:
            continue
        processed = dict(row)
        processed["Question"] = question
        cleaned_rows.append(processed)
    return cleaned_rows
