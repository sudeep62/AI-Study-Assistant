import re


def clean_question(value):
    value = re.sub(r"\s+", " ", value or "")
    value = re.sub(r"\s+([,.;:?)])", r"\1", value)
    value = re.sub(r"([(])\s+", r"\1", value)
    return value.strip(" -:;\t")


def comparison_text(value):
    value = clean_question(value).lower()
    value = re.sub(r"[^a-z0-9\s]", " ", value)
    return re.sub(r"\s+", " ", value).strip()
