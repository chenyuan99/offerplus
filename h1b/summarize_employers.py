"""Build one employer row per legal name from the FY2025 Q3 LCA disclosure CSV."""
import argparse
import csv
from collections import Counter
from datetime import datetime
from decimal import Decimal
from functools import lru_cache
from statistics import median

STATUSES = ("CERTIFIED", "CERTIFIED-WITHDRAWN", "DENIED", "WITHDRAWN")
ALIASES = {"pacific investment management company llc": "PIMCO"}
FIELDS = ("employer_name", "alias", "filings", "certified", "certified_withdrawn",
          "denied", "withdrawn", "first_date", "last_date", "last_decision",
          "common_roles", "median_annual_wage")


@lru_cache(maxsize=4096)
def iso_date(value):
    return datetime.strptime(value.strip(), "%m/%d/%Y").date().isoformat()


class Employer:
    def __init__(self):
        self.names = Counter()
        self.statuses = Counter()
        self.roles = Counter()
        self.wages = []
        self.first = self.last = self.decision = ""

    def add(self, row, name):
        status = row["CASE_STATUS"].strip().upper().replace(" - ", "-")
        if status not in STATUSES:
            raise ValueError("Unexpected case status")
        self.names[name] += 1
        self.statuses[status] += 1
        received = iso_date(row["RECEIVED_DATE"])
        decision = iso_date(row["DECISION_DATE"])
        if not "2024-10-01" <= decision <= "2025-06-30":
            raise ValueError("Expected FY2025 Q3 year-to-date disclosure data")
        self.first = min(self.first or received, received)
        self.last = max(self.last, received)
        self.decision = max(self.decision, decision)
        title = " ".join(row["JOB_TITLE"].split())
        if title:
            self.roles[title] += 1
        wage = row["WAGE_RATE_OF_PAY_FROM"].strip().replace("$", "").replace(",", "")
        if row["WAGE_UNIT_OF_PAY"].strip().lower() == "year" and wage:
            amount = Decimal(wage)
            if amount > 0:
                self.wages.append(amount)

    def summary(self, key):
        # Suppress single-case titles and small wage samples.
        titles = " · ".join(t for t, n in self.roles.most_common(3) if n >= 2)
        wage = median(self.wages) if len(self.wages) >= 5 else None
        return (self.names.most_common(1)[0][0], ALIASES.get(key), sum(self.statuses.values()),
                *(self.statuses[s] for s in STATUSES), self.first, self.last, self.decision,
                titles, wage)


def summarize(source):
    employers = {}
    seen = set()
    for row in csv.DictReader(source):
        if row["VISA_CLASS"].strip() != "H-1B":
            continue
        case = row["CASE_NUMBER"].strip()
        name = " ".join(row["EMPLOYER_NAME"].split())
        if not case or not name or case in seen:
            raise ValueError("Missing employer or missing or duplicate case number")
        seen.add(case)
        key = name.lower()
        if key not in employers:
            employers[key] = Employer()
        employers[key].add(row, name)
    if not employers:
        raise ValueError("No H-1B cases")
    return [employers[k].summary(k) for k in sorted(employers)]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source")
    parser.add_argument("output")
    args = parser.parse_args()
    with open(args.source, encoding="utf-8-sig", newline="") as src:
        rows = summarize(src)
    with open(args.output, "x", encoding="utf-8", newline="") as dest:
        writer = csv.writer(dest)
        writer.writerow(FIELDS)
        writer.writerows(rows)
    print(f"{len(rows)} employers, {sum(row[2] for row in rows)} filings")
