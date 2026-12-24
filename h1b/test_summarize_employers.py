import io
import unittest

from summarize_employers import FIELDS, summarize


HEADER = ("CASE_NUMBER,EMPLOYER_NAME,VISA_CLASS,CASE_STATUS,RECEIVED_DATE,DECISION_DATE,"
          "JOB_TITLE,WAGE_UNIT_OF_PAY,WAGE_RATE_OF_PAY_FROM\n")


def example(case, name="Atlas", visa="H-1B", status="Certified", wage="Year,100000"):
    return f"{case},{name},{visa},{status},1/1/2025,1/4/2025,Engineer,{wage}\n"


class SummaryTests(unittest.TestCase):
    def test_counts_by_legal_name_and_visa(self):
        rows = summarize(io.StringIO(HEADER + example("a") + example("b", "ATLAS",
                         status="Certified - Withdrawn") + example("c", "Atlas LLC")
                         + example("d", visa="E-3 Australian")))
        self.assertEqual(len(rows), 2)
        first, second = [dict(zip(FIELDS, row)) for row in rows]
        self.assertEqual(first["filings"], 2)
        self.assertEqual(first["certified_withdrawn"], 1)
        self.assertEqual(first["common_roles"], "Engineer")
        self.assertIsNone(first["median_annual_wage"])
        self.assertEqual(second["common_roles"], "")
        self.assertNotIn("case_number", first)

    def test_median_uses_annual_wages_only(self):
        source = HEADER + "".join(example(i, wage=f"Year,{i * 10000}") for i in range(1, 6))
        rows = summarize(io.StringIO(source + example("hourly", wage="Hour,20")))
        self.assertEqual(dict(zip(FIELDS, rows[0]))["median_annual_wage"], 30000)

    def test_duplicate_filing_blocks_export(self):
        source = io.StringIO(HEADER + example("a") * 2)
        with self.assertRaises(ValueError):
            summarize(source)
