import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pyq-analyzer"))

import pymupdf
from src.pdf_report import create_questions_pdf, pdf_filename


class PyqPdfReportTest(unittest.TestCase):
    def test_pdf_contains_subject_brand_and_analysis_table(self):
        pdf_bytes = create_questions_pdf("Computer Science", [{
            "Sr. No.": 1,
            "Question": "Explain database normalization.",
            "Rep.": "2x",
            "Marks": "10",
            "Year": "2024",
        }])

        document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
        text = "\n".join(page.get_text() for page in document)

        self.assertEqual(len(document), 1)
        self.assertIn("Computer Science", text)
        self.assertIn("AI Study Assistance", text)
        self.assertIn("Question", text)
        self.assertIn("Explain database normalization.", text)
        self.assertIn("2024", text)

    def test_long_reports_repeat_table_header_on_new_pages(self):
        rows = [{
            "Sr. No.": index,
            "Question": f"Question {index}: " + ("Explain the topic in detail. " * 18),
            "Rep.": "1x",
            "Marks": "10",
            "Year": "2024",
        } for index in range(1, 45)]

        document = pymupdf.open(stream=create_questions_pdf("Computer Science", rows), filetype="pdf")

        self.assertGreater(len(document), 1)
        self.assertTrue(all("Question" in page.get_text() for page in document))
        self.assertIn("detail.", "\n".join(page.get_text() for page in document))

    def test_pdf_filename_is_safe(self):
        self.assertEqual(pdf_filename("AI / ML"), "AI_ML_Questions.pdf")


if __name__ == "__main__":
    unittest.main()
