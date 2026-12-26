# Import applications from Simplify

1. Sign in to the OfferPlus account that should receive the applications. On the [Applications dashboard](https://www.offerplus.io/dashboard), choose **Import from Simplify**.
2. Select a CSV up to 2 MiB with at most 2,000 data records. OfferPlus reads the file in your browser and previews the first 10 valid records. **Cancel / close** discards the preview.
3. If a record has an error, correct the CSV and select it again. The header is record 1. A quoted field with line breaks still belongs to a single record. Any error blocks the whole import.
4. Choose **Import applications**. OfferPlus shows how many records it imported and skipped, then refreshes the dashboard. If the account changed, reopen the import in the intended account.

## CSV columns

| Column | Required | Other accepted headers |
| --- | --- | --- |
| Job Title | Yes | Position, Role |
| Company Name | Name or link | Company |
| Company Link | Name or link | Company URL |
| Job Link | No | Job URL |
| Status | Yes | — |
| Date Applied | Yes | Application Date, Applied Date |
| Notes | No | — |

Header matching ignores case, spaces, underscores and punctuation. Use one header per field. Extra columns, including user IDs, are ignored. If Company Name is blank, OfferPlus uses the hostname from Company Link. Links must be absolute HTTP or HTTPS URLs without embedded credentials.

Use UTF-8 CSV. A byte order mark and CRLF line endings are supported. Quote fields containing commas or line breaks and double any embedded quotes.

```csv
Job Title,Company Name,Job Link,Status,Date Applied,Notes
"Engineer, Backend",Example Labs,https://example.com/jobs/42,Interview,2025-06-21,"Recruiter call, next week"
```

## Status and date formats

| Simplify status | OfferPlus status |
| --- | --- |
| Applied, Application | Applied |
| Interview, Interviewing, In Progress, in_progress | In progress |
| OA, Online Assessment | OA |
| VO, Onsite, On-site, Virtual Onsite | VO |
| Offer, Accepted, Rejected | The corresponding status |

Status matching ignores case. Remove Saved and Wishlist entries before importing. Blank or unsupported statuses block import.

Use YYYY-MM-DD, US M/D/YYYY, an ISO timestamp with a time zone, or a timestamp such as `Sat Jun 21 2025 23:03:23 GMT-0400 (Eastern Daylight Time)`. Date-only values use midnight UTC.

## Duplicates and retries

OfferPlus skips duplicates in the file and in your existing applications. It compares job URLs after removing ordinary page anchors, trailing slashes and common tracking parameters. It keeps job identifiers in query parameters and paths such as `#/job/123`. Without a job URL it compares company, job title and UTC application date. Existing edits are preserved.

If a save fails, retry from the preview. OfferPlus checks for duplicates again before saving. Use one tab at a time because simultaneous imports can create duplicates.
