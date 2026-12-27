BEGIN;
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  claim_key CONSTANT text := 'request.jwt.claim.sub';
  posting_url CONSTANT text := 'https://example.test/career-8';
  example_company CONSTANT text := 'Example';
  position_title CONSTANT text := 'Engineer';
  old_description CONSTANT text := 'Original';
  owner_id uuid := '11111111-1111-1111-1111-111111111111';
  second_id uuid := '22222222-2222-2222-2222-222222222222';
  bookmark uuid;
  app bigint;
  v uuid;
  second_version uuid;
  contact uuid;
  req uuid;
  event uuid;
BEGIN
  PERFORM set_config(claim_key,owner_id::text,true);
  INSERT INTO public.career_libraries VALUES(owner_id,1,'{"schema":1,"entries":[],"profiles":[]}');
  INSERT INTO public.resume_versions(user_id,name,resume_text) VALUES(owner_id,'Synthetic','Java') RETURNING id INTO v;
  INSERT INTO public.resume_versions(user_id,name,resume_text) VALUES(owner_id,'Next','SQL') RETURNING id INTO second_version;
  bookmark := (public.tailor_listing(owner_id,posting_url,example_company,position_title,'Java') ->> 'savedJobId')::uuid;
  IF (public.tailor_listing(owner_id,posting_url,example_company,position_title,'') ->> 'savedJobId')::uuid IS DISTINCT FROM bookmark
    OR NOT EXISTS(SELECT FROM public.resume_opportunities WHERE saved_job_id=bookmark AND description='Java') THEN
    RAISE EXCEPTION 'Duplicate posting or lost description';
  END IF;
  INSERT INTO public.referral_contacts(user_id,employer,channel,contact_value) VALUES(owner_id,example_company,'Email','qa@example.test') RETURNING id INTO contact;
  INSERT INTO public.referral_requests(user_id,contact_id) VALUES(owner_id,contact) RETURNING id INTO req;
  INSERT INTO public.referral_resumes(request_id,user_id,saved_job_id,version_id,shared_on) VALUES(req,owner_id,bookmark,v,current_date);
  INSERT INTO public.applications(user_id,job_title,company_name,job_link) VALUES(owner_id,position_title,example_company,posting_url) RETURNING id INTO app;
  IF (public.tailor_listing(owner_id,posting_url,example_company,position_title,old_description) ->> 'applicationId')::bigint IS DISTINCT FROM app THEN
    RAISE EXCEPTION 'Application not reused';
  END IF;
  INSERT INTO public.resume_confirmations VALUES(app,owner_id,v);
  UPDATE public.resume_confirmations SET resume_version_id=v WHERE application_id=app;
  UPDATE public.resume_opportunities SET description='Revised' WHERE application_id=app;
  UPDATE public.resume_confirmations SET resume_version_id=second_version WHERE application_id=app;
  IF (SELECT count(*) FROM public.resume_events WHERE application_id=app)<>2 OR NOT EXISTS(
    SELECT FROM public.resume_events WHERE version_id=v AND description=old_description AND resume_text='Java') THEN
    RAISE EXCEPTION 'Confirmation history lost or duplicated';
  END IF;
  INSERT INTO public.resume_events(user_id,application_id,kind,method,employer,role,description,version_id,version_name,resume_text,file_name,document)
    VALUES(owner_id,app,'recruiter','Email',example_company,position_title,old_description,v,'Synthetic','Java','sample.pdf','%PDF-1.4 endobj %%EOF'::bytea) RETURNING id INTO event;
  UPDATE public.resume_events SET correction='Corrected date',occurred_on=current_date WHERE id=event;
  IF NOT EXISTS(SELECT FROM public.resume_events WHERE id=event AND document='%PDF-1.4 endobj %%EOF'::bytea AND checksum=encode(sha256(document),'hex')) THEN RAISE EXCEPTION 'File damaged'; END IF;
  UPDATE public.resume_versions SET archived_at=now() WHERE id=v;
  IF NOT EXISTS(SELECT FROM public.resume_events WHERE version_id=v AND resume_text='Java') THEN RAISE EXCEPTION 'Archive removed a submission'; END IF;
  PERFORM set_config(claim_key,second_id::text,true);
  IF EXISTS(SELECT FROM public.resume_events WHERE id=event) OR EXISTS(SELECT FROM public.referral_resumes WHERE request_id=req)
    OR EXISTS(SELECT FROM public.career_libraries WHERE user_id=owner_id) THEN RAISE EXCEPTION 'Cross-owner read'; END IF;
  BEGIN
    INSERT INTO public.referral_resumes(request_id,user_id,saved_job_id,version_id) VALUES(gen_random_uuid(),second_id,bookmark,v);
    RAISE EXCEPTION 'Invalid reference allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  DELETE FROM public.resume_events WHERE id=event;
  IF FOUND THEN RAISE EXCEPTION 'Cross-owner deletion'; END IF;
  PERFORM set_config(claim_key,owner_id::text,true);
  DELETE FROM public.resume_events WHERE id=event;
  IF NOT FOUND THEN RAISE EXCEPTION 'Event deletion failed'; END IF;
END $$;
ROLLBACK;
