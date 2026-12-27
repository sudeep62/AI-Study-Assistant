def group_questions(questions, threshold=0.50):
    if not questions:
        return []
    groups = [{index} for index in range(len(questions))]
    matrix = questions[0].pop("_similarity_matrix", None)
    if matrix is None:
        return groups
    for left in range(len(questions)):
        for right in range(left + 1, len(questions)):
            if matrix[left][right] < threshold:
                continue
            left_group = next(group for group in groups if left in group)
            right_group = next(group for group in groups if right in group)
            if left_group is not right_group:
                left_group.update(right_group)
                groups.remove(right_group)
    return sorted(groups, key=lambda group: min(group))
