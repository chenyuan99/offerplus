-- Run only against a disposable database with the H1B migrations applied.
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM h1b_applications) THEN
    RAISE EXCEPTION 'The H1B test database must be empty';
  END IF;
END;
$$;
INSERT INTO h1b_applications (case_number, case_status)
VALUES ('t-null', NULL), ('t-empty', ''), ('t-spaces', '   '),
       ('t-certified-1', 'CERTIFIED'), ('t-certified-2', 'CERTIFIED'),
       ('t-withdrawn', 'WITHDRAWN');
DO $$
BEGIN
  IF get_h1b_unique_statuses()::jsonb IS DISTINCT FROM '["CERTIFIED","WITHDRAWN"]'::jsonb THEN
    RAISE EXCEPTION 'Unexpected case status dropdown values';
  END IF;
  IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.status) FROM get_case_statuses_fast() s)
     IS DISTINCT FROM '[{"status":"CERTIFIED","count":2},{"status":"WITHDRAWN","count":1}]'::jsonb THEN
    RAISE EXCEPTION 'Unexpected case status counts';
  END IF;
END;
$$;
ROLLBACK;
