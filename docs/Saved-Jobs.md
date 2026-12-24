# Saved Jobs

Use **Dashboard → Saved Jobs → Add job** to save a title, employer and HTTPS link. If the link matches an application, continue with that application. A repeat save reuses a bookmark. Open ResumeGPT to review a description and a resume before linking them. Neither action submits an application.

## Connect swelist

Deploy `agent-api` with personal-key support before distributing [swelist PR 14](https://github.com/chenyuan99/swelist/pull/14). The existing web RPC and bookmark table are reused. No table drop or bulk import is needed.

1. Generate a key under **Profile → Agent API Keys**. This personal key also grants access to application data. Set `OFFERPLUS_API_KEY` in your local secret manager and revoke it when no longer needed.
2. Run `swelist run --role internship` or `swelist run --role newgrad`. Choose the exact `swelist save <role>:<id>` command beside the listing.
3. Open Saved Jobs or follow the returned ResumeGPT link. Repeat the same command after a network interruption to reuse the bookmark.

The CLI sends only company, title and link in the JSON body of `POST /functions/v1/agent-api/saved-jobs` using a personal bearer key and the swelist user agent. The response contains the bookmark ID. Account ownership comes from the key. Chrome continues to require its own saved_jobs:write grant. Browsing the public feeds, local tracking and application submission remain separate.

## Measure adoption

Use Vercel Web Analytics for visits to `/saved-jobs`. Where custom events are enabled, compare **Saved Jobs save** (successful manual bookmark requests, including retries) with **Saved Jobs resume** (clicks from the list or confirmation). Events have no custom properties. Query strings and fragments are stripped before analytics. These are interaction counts and may be incomplete due to blocking.

Run the following read-only query in the private Supabase SQL editor for a rolling 30-day view of first saves. It uses existing owner-protected rows. It does not persist a telemetry table or expose results to clients.

```sql
select
  case source
    when 'swelist' then 'swelist'
    when 'Job Postings' then 'Web'
    when 'Agent API' then 'Other API'
    else 'Chrome or other'
  end as first_source,
  count(*) as bookmarks,
  count(distinct user_id) as savers,
  count(application_id) as linked_to_application
from public.saved_jobs
where created_at >= now() - interval '30 days'
group by 1
order by 2 desc;
```

The web RPC retains the historical source label. Repeated saves of the same normalized URL keep their first source. A client can self-report its name, so this label is only for reporting. Deleted bookmarks no longer contribute. Counts measure adoption of saving, not CLI installations, searches or successful applications.
