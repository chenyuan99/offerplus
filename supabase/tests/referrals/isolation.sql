-- The actor roles are unprivileged. Never run assertions as the schema owner.
SET LOCAL ROLE authenticated;
SELECT auth.test_actor('a');
INSERT INTO referral_contacts(employer, channel, contact_value, notes)
VALUES ('Example Robotics', 'email', gen_random_uuid()::text || '@example.invalid', 'original');
--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-selective-save
--# The importer SHALL persist only selected fields for the current owner and avoid duplicate rows on retry.
INSERT INTO referral_contacts(employer, channel, contact_value)
SELECT employer, channel, contact_value FROM referral_contacts
ON CONFLICT (user_id, employer, channel, contact_value) DO NOTHING;
DO $$
BEGIN
    IF (SELECT count(*) FROM referral_contacts) <> 1
    THEN RAISE EXCEPTION 'P2 retry duplicated a record'; END IF;
END $$;
SELECT set_config('test.contact', (SELECT id::text FROM referral_contacts), true);
INSERT INTO referral_requests(contact_id, application_id) SELECT id, 1 FROM referral_contacts;
SELECT set_config('test.request', (SELECT id::text FROM referral_requests), true);

--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-read-isolation
--# Only the owner SHALL see stored contacts and requests, including search results and counts.
SELECT auth.test_actor('b');
INSERT INTO referral_contacts(employer, channel, contact_value)
VALUES ('Example Robotics', 'email', gen_random_uuid()::text || '@example.invalid');
INSERT INTO referral_requests(contact_id, application_id) SELECT id, 2 FROM referral_contacts;
DO $$
BEGIN
    IF (SELECT count(*) FROM referral_contacts WHERE employer ILIKE 'example%') <> 1
       OR (SELECT count(*) FROM referral_requests) <> 1
       OR EXISTS (SELECT FROM referral_contacts WHERE id = auth.test_contact())
       OR EXISTS (SELECT FROM referral_requests WHERE id = current_setting('test.request')::uuid)
    THEN RAISE EXCEPTION 'P3 owner isolation failed'; END IF;
END $$;

--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-write-isolation
--# The database SHALL reject forged owners and cross-account links and prevent unauthorized writes.
DO $$
DECLARE
    a uuid := current_setting('test.a')::uuid;
    target uuid := auth.test_contact();
    own_id uuid := (SELECT id FROM referral_contacts);
BEGIN
    BEGIN
        INSERT INTO referral_contacts(id, employer, channel, contact_value)
        VALUES (target, 'Example', 'test', 'fake');
        RAISE EXCEPTION 'P3 client-supplied identifier';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO referral_contacts(user_id, employer, channel, contact_value)
        VALUES (a, 'Example', 'test', 'fake');
        RAISE EXCEPTION 'P4 forged contact owner';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO referral_requests(user_id, contact_id) VALUES (a, target);
        RAISE EXCEPTION 'P4 forged request owner';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        UPDATE referral_contacts SET user_id = a WHERE id = own_id;
        RAISE EXCEPTION 'P4 reassigned owner';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        INSERT INTO referral_requests(contact_id) VALUES (target);
        RAISE EXCEPTION 'P4 cross-owner contact';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        UPDATE referral_requests SET application_id = 1 WHERE contact_id = own_id;
        RAISE EXCEPTION 'P4 cross-owner application';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    UPDATE referral_contacts SET notes = 'changed' WHERE id = target;
    IF FOUND THEN RAISE EXCEPTION 'P4 unauthorized update'; END IF;
    UPDATE referral_requests SET stage = 'requested' WHERE user_id = a;
    IF FOUND THEN RAISE EXCEPTION 'P4 unauthorized request change'; END IF;
    DELETE FROM referral_requests WHERE user_id = a;
    IF FOUND THEN RAISE EXCEPTION 'P4 unauthorized request deletion'; END IF;
    DELETE FROM referral_contacts WHERE id = target;
    IF FOUND THEN RAISE EXCEPTION 'P4 unauthorized contact deletion'; END IF;
END $$;

-- The service role used by server integrations must have no access, even
-- though it bypasses RLS and has broad default grants on unrelated tables.
SET LOCAL ROLE service_role;
DO $$
BEGIN
    IF has_any_column_privilege(current_user, 'referral_contacts', 'SELECT,INSERT,UPDATE')
       OR has_any_column_privilege(current_user, 'referral_requests', 'SELECT,INSERT,UPDATE')
       OR has_table_privilege(current_user, 'referral_contacts', 'DELETE')
       OR has_table_privilege(current_user, 'referral_requests', 'DELETE')
    THEN RAISE EXCEPTION 'P6 server integration grant'; END IF;
END $$;

SET LOCAL ROLE anon;
SELECT auth.test_actor(NULL);
DO $$
DECLARE
    relation text;
    operation text;
BEGIN
    FOREACH relation IN ARRAY ARRAY['referral_contacts','referral_requests'] LOOP
        FOREACH operation IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
            IF has_table_privilege(current_user, relation, operation)
            THEN RAISE EXCEPTION 'P3/P4 anonymous grant'; END IF;
        END LOOP;
        IF has_any_column_privilege(current_user, relation, 'INSERT,UPDATE,SELECT')
        THEN RAISE EXCEPTION 'P3/P4 anonymous column grant'; END IF;
        BEGIN
            EXECUTE format('SELECT count(*) FROM public.%I', relation);
            RAISE EXCEPTION 'P3 anonymous access';
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
    END LOOP;
END $$;

--= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-session-and-deletion
--# The manager SHALL clear session data on exit and remove only the confirmed contact and its linked requests.
SET LOCAL ROLE authenticated;
SELECT auth.test_actor('a');
DO $$
BEGIN
    IF (SELECT notes FROM referral_contacts) IS DISTINCT FROM 'original'
       OR (SELECT stage FROM referral_requests) IS DISTINCT FROM 'draft'
    THEN RAISE EXCEPTION 'P4 owner data changed'; END IF;
    UPDATE referral_contacts SET notes = 'reviewed' WHERE id = auth.test_contact();
    IF NOT FOUND THEN RAISE EXCEPTION 'P4 owner edit denied'; END IF;
    DELETE FROM referral_contacts WHERE id = auth.test_contact();
    IF NOT FOUND OR EXISTS (SELECT FROM referral_requests)
    THEN RAISE EXCEPTION 'P5 contact cascade failed'; END IF;
END $$;
SELECT auth.test_actor('b');
DO $$
BEGIN
    IF (SELECT count(*) FROM referral_contacts) <> 1 OR (SELECT count(*) FROM referral_requests) <> 1
    THEN RAISE EXCEPTION 'P5 unrelated rows changed'; END IF;
END $$;

-- Exercise the client write paths including PostgREST's returned rows.
DO $$
DECLARE
    person referral_contacts%ROWTYPE;
    request referral_requests%ROWTYPE;
    next_stage text;
BEGIN
    INSERT INTO referral_contacts(user_id, employer, channel, contact_value)
    VALUES (auth.uid(), 'Example Company', 'wechat', gen_random_uuid()::text)
    RETURNING * INTO STRICT person;
    INSERT INTO referral_requests(user_id, contact_id, follow_up_on)
    VALUES (auth.uid(), person.id, current_date + 1)
    RETURNING * INTO STRICT request;
    IF request.stage <> 'draft' OR request.application_id IS NOT NULL
       OR request.follow_up_on IS DISTINCT FROM current_date + 1
    THEN RAISE EXCEPTION 'Draft or reminder not saved'; END IF;

    BEGIN
        UPDATE referral_requests SET stage = 'unknown' WHERE id = request.id;
        RAISE EXCEPTION 'Unexpected referral stage accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
    FOREACH next_stage IN ARRAY ARRAY['requested','referred','applied','interview'] LOOP
        UPDATE referral_requests SET stage = next_stage, application_id = 2, follow_up_on = NULL
        WHERE id = request.id RETURNING * INTO STRICT request;
        IF request.stage <> next_stage OR request.application_id IS DISTINCT FROM 2
           OR request.follow_up_on IS NOT NULL OR request.updated_at <= request.created_at
        THEN RAISE EXCEPTION 'Request update failed'; END IF;
    END LOOP;

    DELETE FROM applications WHERE id = 2;
    IF NOT FOUND OR (SELECT count(*) FROM referral_requests WHERE application_id IS NULL) <> 2
    THEN RAISE EXCEPTION 'Application removal did not preserve requests'; END IF;
    DELETE FROM referral_requests WHERE id = request.id;
    IF NOT FOUND OR (SELECT count(*) FROM referral_contacts) <> 2
    THEN RAISE EXCEPTION 'Request removal affected contacts'; END IF;
END $$;
ROLLBACK;
