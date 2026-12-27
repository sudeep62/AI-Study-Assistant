import csv
import io


COLUMNS = ["Sr. No.", "Question", "Rep.", "Marks", "Year"]


def rows_to_csv(rows):
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=COLUMNS)
    writer.writeheader()
    writer.writerows(rows)
    return output.getvalue()
