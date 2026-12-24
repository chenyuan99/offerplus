# Product usage

Open the [private Supabase SQL Editor](https://supabase.com/dashboard/project/lwexhbimtxpndhsidogl/sql/new) as a project operator. Run this query for the last 30 UTC days including today. Change 30 to 7 or 90 for a different window.

```sql
select * from product_metrics.report(30);
```

Each row gives the feature, action, total occurrences and distinct accounts for that action. Missing rows mean no recorded activity. Accounts can appear in several rows. To count people who saved anything with swelist, deduplicate across both actions.

```sql
select count(distinct account) as saving_accounts,
       coalesce(sum(hits) filter (where action = 'swelist.new'), 0) as new_bookmarks,
       coalesce(sum(hits) filter (where action = 'swelist.repeat'), 0) as repeated_saves
from product_metrics.daily
where day >= timezone('UTC', now())::date - 29
  and action in ('swelist.new','swelist.repeat');
```

For a daily chart, use the day column on the horizontal axis.

```sql
select day, action, sum(hits) as actions, count(distinct account) as accounts
from product_metrics.daily
where day >= timezone('UTC', now())::date - 29
group by day, action order by day, action;
```

## Reading the counts

| Feature | What counts |
| --- | --- |
| Dashboard, companies, internships, profile, referrals, Saved Jobs, ResumeGPT, JobGPT, interview practice, H-1B | Signed-in page opens on navigation or reload. Query changes alone do not count. Company and H-1B details have their own action. |
| Applications and cooldowns | Form or edit opens, application creation and actual status changes, cooldown creation |
| Saved Jobs | Successful manual bookmark responses including existing bookmarks (`save`), ResumeGPT launches (`resume`) and new bookmark rows (`new`). A manual save can contribute to both save and new. |
| swelist, extension, agent | Successful bookmark inserts (`new`) and conflicts (`repeat`) by submitting channel, even if first saved elsewhere. A repeat can be deliberate or a retry. The CLI identifies itself by user agent. No counts for searches, installs, rejected saves or local tracking. |
| Agent and extension | Personal key creation, last-used updates (best effort, including swelist), successful Chrome grant exchanges |
| ResumeGPT and profile | Explicit match analysis, AI guidance, version creation, library writes, export clicks, submission history entries, profile resume saves from ResumeGPT and document records |
| JobGPT, referrals and interview practice | Validated JobGPT responses including assisted workflows, contact and request creation, referral stage changes and practice items checked off |

Web counts are best effort. They can be blocked, missed or inflated. Successful writes are counted in the same database transaction. Counts start at deployment. [Existing saved rows](Saved-Jobs.md#measure-adoption) can show earlier surviving bookmarks. Use [Vercel Hobby](https://vercel.com/riseworks/offerplus/analytics) for traffic including signed-out visitors. No custom Vercel events or additional scheduled jobs are required.

## Privacy and operations

Only the day, fixed action, account UUID and count are stored. The account key enables distinct counts and cascading deletion. Older days are pruned on the next write after leaving the 90-day window. The schema is private, with row-level security and no access for app roles. Keep reports private. The public RPC accepts a single allowlisted web action and resolves the signed-in account. Do not use these metrics for billing or access decisions.

Deploy the migration before relying on either the web client or agent channel attribution. If the report is unexpectedly empty, check the deployment and database logs for `Usage counter unavailable`. A failed counter must not block product workflows.
