--= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-company-sources
--# Suggestions SHALL return distinct matching names from the user's live applications and active public job postings in bounded pages.
CREATE OR REPLACE FUNCTION public.application_company_suggestions(
  search_term text, after_name text DEFAULT NULL
)
RETURNS TABLE (name text)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  WITH companies AS (
    SELECT trim(company_name) AS company, 0 AS priority
    FROM public.applications
    WHERE user_id = (SELECT auth.uid()) AND deleted_at IS NULL
    UNION ALL
    SELECT trim(company_name), 1
    FROM public.jobgpt_jobposting
    WHERE active AND is_visible
  )
  SELECT DISTINCT ON (lower(company)) company
  FROM companies
  WHERE company <> ''
    AND strpos(lower(company), lower(trim(search_term))) > 0
    AND (after_name IS NULL OR lower(company) > lower(after_name))
  -- Prefer the user's spelling. The extra row tells the client if another page exists.
  ORDER BY lower(company), priority, company
  LIMIT 21;
$$;

REVOKE EXECUTE ON FUNCTION public.application_company_suggestions(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.application_company_suggestions(text, text) TO authenticated;
