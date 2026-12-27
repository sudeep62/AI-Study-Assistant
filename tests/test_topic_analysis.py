import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pyq-analyzer"))

from src.topic_extractor import build_topic_frequency, normalize_topics


class TopicAnalysisTest(unittest.TestCase):
    def test_normalize_topics_groups_related_questions(self):
        rows = [
            {"Question": "Explain Hopfield Network"},
            {"Question": "Discuss Hopfield network in brief"},
            {"Question": "Define non-monotonic reasoning"},
            {"Question": "Explain non monotonic reasoning in detail"},
            {"Question": "Explain the different approaches to knowledge representation"},
            {"Question": "Discuss knowledge representation methods"},
        ]

        processed = normalize_topics(rows)
        normalized = [item["normalized_topic"] for item in processed]

        self.assertEqual(normalized[0], normalized[1])
        self.assertEqual(normalized[2], normalized[3])
        self.assertEqual(normalized[4], normalized[5])
        self.assertTrue(all(topic for topic in normalized))

    def test_frequency_counts_are_sorted_descending(self):
        rows = [
            {"Question": "Explain Hopfield Network", "Rep.": "1x", "Marks": "10", "Year": "2024"},
            {"Question": "Discuss Hopfield network in brief", "Rep.": "1x", "Marks": "10", "Year": "2024"},
            {"Question": "Explain Hopfield Network", "Rep.": "1x", "Marks": "10", "Year": "2023"},
            {"Question": "Explain non monotonic reasoning in detail", "Rep.": "1x", "Marks": "8", "Year": "2024"},
            {"Question": "Explain the different approaches to knowledge representation", "Rep.": "1x", "Marks": "12", "Year": "2023"},
        ]

        processed = normalize_topics(rows)
        frequency = build_topic_frequency(processed)

        self.assertEqual(frequency[0]["Topic"], "Hopfield Network")
        self.assertGreaterEqual(frequency[0]["Frequency"], 2)
        self.assertEqual(sum(item["Frequency"] for item in frequency), len(processed))


if __name__ == "__main__":
    unittest.main()
