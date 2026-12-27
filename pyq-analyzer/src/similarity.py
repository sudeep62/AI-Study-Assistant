import re
from difflib import SequenceMatcher

STOP_WORDS = {
    "a", "an", "and", "answer", "code", "define", "describe", "develop",
    "explain", "for", "give", "how", "implement", "in", "program", "show",
    "the", "using", "what", "with", "write",
}


def _tokens(value):
    return {
        token for token in re.findall(r"[a-z0-9]+", value.lower())
        if token not in STOP_WORDS
    }


def _lexical_similarity(left, right):
    left_tokens, right_tokens = _tokens(left), _tokens(right)
    if not left_tokens or not right_tokens:
        return 0.0
    shared = left_tokens & right_tokens
    if len(shared) < 2 and not (len(shared) == 1 and len(left_tokens | right_tokens) <= 3):
        return 0.0
    overlap = len(shared) / len(left_tokens | right_tokens)
    sequence = SequenceMatcher(None, left.lower(), right.lower()).ratio()
    return max(overlap, sequence * 0.75)


def similarity_matrix(questions):
    values = [question["comparison"] for question in questions]
    matrix = [[0.0 for _ in values] for _ in values]
    for left in range(len(values)):
        matrix[left][left] = 1.0
        for right in range(left + 1, len(values)):
            score = _lexical_similarity(values[left], values[right])
            matrix[left][right] = score
            matrix[right][left] = score
    return matrix
