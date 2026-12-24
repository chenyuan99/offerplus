-- The explorer searches with ILIKE '%term%'. Plain and lower() B-trees
-- cannot accelerate that predicate. Keep the unique case number, the
-- bidirectional primary key, and single-field sort and range indexes.
SET LOCAL lock_timeout = '4s';
DROP INDEX IF EXISTS public.idx_h1b_applications_composite_search,
  public.idx_h1b_applications_case_number_lower,
  public.idx_h1b_applications_job_title_lower,
  public.idx_h1b_applications_employer_name_lower,
  public.idx_h1b_id_desc;

-- Avoid duplicating each filing in overlapping filtered indexes. Retain
-- the employer, title, status, salary range and date indexes.
DROP INDEX IF EXISTS public.idx_h1b_applications_with_salary,
  public.idx_h1b_applications_certified,
  public.idx_h1b_certified_apps,
  public.idx_h1b_composite_filters;

-- Count every filing but compare only explicitly yearly starting wages.
-- Use caller privileges so the same read policies apply as in the table.
CREATE OR REPLACE FUNCTION public.get_h1b_stats_by_employer(p_employer text)
RETURNS json LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT json_build_object(
    'totalApplications', count(*),
    'averageSalary', coalesce(round(avg(wage_rate_of_pay_from)
      FILTER (WHERE wage_unit_of_pay = 'Year' AND wage_rate_of_pay_from > 0)), 0),
    'certificationRate', coalesce(round(100.0 * count(*) FILTER (
      WHERE case_status IN ('CERTIFIED', 'CERTIFIED-WITHDRAWN')
    ) / nullif(count(*), 0), 2), 0)
  )
  FROM public.h1b_applications
  WHERE p_employer IS NULL OR employer_name ILIKE '%' || p_employer || '%';
$$;

CREATE OR REPLACE FUNCTION public.get_h1b_basic_stats()
RETURNS json LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT (public.get_h1b_stats_by_employer(NULL)::jsonb ||
    jsonb_build_object('topEmployers', coalesce(jsonb_agg(e ORDER BY e.count DESC, e.name), '[]'::jsonb)))::json
  FROM (
    SELECT employer_name AS name, count(*) AS count
    FROM public.h1b_applications
    WHERE employer_name IS NOT NULL AND employer_name <> ''
    GROUP BY employer_name ORDER BY count(*) DESC, employer_name LIMIT 5
  ) e;
$$;

GRANT EXECUTE ON FUNCTION public.get_h1b_basic_stats(), public.get_h1b_stats_by_employer(text) TO anon, authenticated;
