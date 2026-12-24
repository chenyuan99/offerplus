-- Some projects recorded 20240125 before it included the column repair.
-- Sort before the 8-digit versions so file order matches version order.
-- Fresh projects get the complete table from 20240123 instead.
ALTER TABLE IF EXISTS public.h1b_applications
    ADD COLUMN IF NOT EXISTS case_number TEXT,
    ADD COLUMN IF NOT EXISTS case_status TEXT,
    ADD COLUMN IF NOT EXISTS received_date TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS decision_date TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS visa_class TEXT,
    ADD COLUMN IF NOT EXISTS job_title TEXT,
    ADD COLUMN IF NOT EXISTS soc_code TEXT,
    ADD COLUMN IF NOT EXISTS soc_title TEXT,
    ADD COLUMN IF NOT EXISTS full_time_position TEXT,
    ADD COLUMN IF NOT EXISTS begin_date TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS end_date TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS employer_name TEXT,
    ADD COLUMN IF NOT EXISTS employer_city TEXT,
    ADD COLUMN IF NOT EXISTS employer_state TEXT,
    ADD COLUMN IF NOT EXISTS employer_postal_code TEXT,
    ADD COLUMN IF NOT EXISTS worksite_city TEXT,
    ADD COLUMN IF NOT EXISTS worksite_state TEXT,
    ADD COLUMN IF NOT EXISTS worksite_postal_code TEXT,
    ADD COLUMN IF NOT EXISTS wage_rate_of_pay_from NUMERIC,
    ADD COLUMN IF NOT EXISTS wage_rate_of_pay_to NUMERIC,
    ADD COLUMN IF NOT EXISTS wage_unit_of_pay TEXT,
    ADD COLUMN IF NOT EXISTS prevailing_wage NUMERIC,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

DO $$
BEGIN
    IF to_regclass('public.h1b_applications') IS NULL THEN
        RETURN;
    END IF;

    -- Preserve the importer's conflict target without inventing case IDs.
    CREATE UNIQUE INDEX IF NOT EXISTS h1b_applications_case_number_key
        ON public.h1b_applications (case_number);

    IF NOT EXISTS (SELECT 1 FROM public.h1b_applications WHERE case_number IS NULL) THEN
        ALTER TABLE public.h1b_applications ALTER COLUMN case_number SET NOT NULL;
    END IF;
END $$;
