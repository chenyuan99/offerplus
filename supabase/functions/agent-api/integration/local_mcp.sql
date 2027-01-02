BEGIN;
--= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-write-approval
--# Each paired mutation SHALL require owner approval of the exact request and preserve its result on identical retries.
DO $$
DECLARE
  subject_claim constant text := 'request.jwt.claim.sub';
  activate_session constant text := 'activate';
  check_session constant text := 'check';
  create_job constant text := 'create_application';
  state_key constant text := 'state';
  app_key constant text := 'application_id';
  record_receipt constant text := 'record_resume_submission';
  denied_state constant text := 'denied';
  alice uuid := '11111111-1111-1111-1111-111111111111';
  bob uuid := '22222222-2222-2222-2222-222222222222';
  cid uuid;
  reader uuid;
  create_key uuid := gen_random_uuid();
  edit_key uuid := gen_random_uuid();
  snapshot uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid();
  job jsonb := '{"company_name":"Synthetic","job_title":"Test","status":"applied","date_applied":"2025-01-01T00:00:00Z"}';
  snap jsonb := '{"name":"Exact","resume_text":"Reviewed"}';
  result jsonb;
  target jsonb;
  app bigint;
  version uuid;
  payload jsonb;
  n integer;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config(subject_claim,alice::text,true);
  BEGIN
    PERFORM public.mcp_pair(bob,repeat('e',64),'{}',true);
    RAISE EXCEPTION 'Wrong account accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Check the signed-in account' THEN RAISE; END IF;
  END;
  ASSERT public.mcp_pair(alice,repeat('d',64),'{}',false) IS NULL;
  reader := public.mcp_pair(alice,repeat('b',64),'{}',true);
  cid := public.mcp_pair(alice,repeat('a',64),'{applications,snapshots,receipts}',true);
  BEGIN
    PERFORM public.mcp_session(repeat('a',64),activate_session,cid);
    RAISE EXCEPTION 'Website can exchange';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  SET LOCAL ROLE service_role;
  ASSERT public.mcp_session(repeat('d',64),check_session,NULL) IS NULL;
  ASSERT public.mcp_session(repeat('a',64),activate_session,reader) IS NULL;
  ASSERT public.mcp_session(repeat('a',64),check_session,NULL) IS NULL;
  ASSERT public.mcp_session(repeat('a',64),activate_session,cid)->>'user_id'=alice::text;
  ASSERT public.mcp_session(repeat('a',64),activate_session,cid) IS NULL;
  ASSERT public.mcp_session(repeat('b',64),activate_session,reader) IS NOT NULL;
  ASSERT public.mcp_propose(reader,create_key,create_job,job) IS NULL;
  UPDATE public.mcp_connections SET expires_at=now() WHERE id=reader;
  ASSERT public.mcp_session(repeat('b',64),check_session,NULL) IS NULL;
  ASSERT public.mcp_propose(cid,create_key,create_job,job)->>state_key='pending';
  ASSERT public.mcp_propose(cid,create_key,create_job,job||'{"notes":"different"}')->>state_key='conflict';
  SET LOCAL ROLE authenticated;
  PERFORM set_config(subject_claim,bob::text,true);
  ASSERT public.mcp_dashboard(auth.uid())='[]'::jsonb;
  PERFORM public.mcp_disconnect(cid);
  BEGIN
    PERFORM public.mcp_decide(cid,create_key,true,NULL);
    RAISE EXCEPTION 'Wrong account decided';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Reconnect' THEN RAISE; END IF;
  END;
  PERFORM set_config(subject_claim,alice::text,true);
  SELECT count(*) INTO n FROM public.applications;
  result := public.mcp_decide(cid,create_key,true,NULL);
  app := (result->>app_key)::bigint;
  ASSERT public.mcp_decide(cid,create_key,true,NULL)=result;
  ASSERT (SELECT count(*) FROM public.applications)=n+1;
  SET LOCAL ROLE service_role;
  ASSERT public.mcp_propose(cid,create_key,create_job,job)=result;
  payload := jsonb_build_object(app_key,app,'updates',jsonb_build_object('status','oa'));
  PERFORM public.mcp_propose(cid,edit_key,'update_application',payload);
  SET LOCAL ROLE authenticated;
  target := public.mcp_dashboard(auth.uid())#>'{0,requests,0,target}';
  ASSERT target->>'company'='Synthetic';
  BEGIN
    PERFORM public.mcp_decide(cid,edit_key,true,'{}');
    RAISE EXCEPTION 'Stale target accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Check the current application and version' THEN RAISE; END IF;
  END;
  PERFORM public.mcp_decide(cid,edit_key,true,target);
  ASSERT (SELECT status FROM public.applications WHERE id=app)='oa';
  SET LOCAL ROLE service_role;
  PERFORM public.mcp_propose(cid,snapshot,'save_resume_version',snap);
  SET LOCAL ROLE authenticated;
  result := public.mcp_decide(cid,snapshot,true,NULL);
  version := (result->>'version_id')::uuid;
  ASSERT public.mcp_decide(cid,snapshot,true,NULL)=result;
  ASSERT (SELECT resume_text FROM public.resume_versions WHERE id=version)='Reviewed';
  payload := jsonb_build_object(app_key,app,'version_id',version,'method','Portal',
    'occurred_on','2025-01-01','requisition','R1');
  SET LOCAL ROLE service_role;
  PERFORM public.mcp_propose(cid,receipt,record_receipt,payload);
  SET LOCAL ROLE authenticated;
  target := public.mcp_dashboard(auth.uid())#>'{0,requests,0,target}';
  ASSERT target->>'resume_text'='Reviewed';
  result := public.mcp_decide(cid,receipt,true,target);
  ASSERT public.mcp_decide(cid,receipt,true,target)=result;
  ASSERT public.get_resume_submission(alice,app)#>>'{submission,event_id}'=result->>'recorded_event_id';
  ASSERT public.get_resume_submission(alice,app)#>>'{submission,version_id}'=version::text;
  ASSERT public.get_resume_submission(alice,app)#>>'{submission,provenance}'='text_only';
  SET LOCAL ROLE service_role;
  ASSERT public.mcp_propose(cid,receipt,record_receipt,payload)=result;
  ASSERT (SELECT count(*) FROM public.resume_events WHERE action_id=receipt)=1;
  receipt := gen_random_uuid();
  PERFORM public.mcp_propose(cid,receipt,record_receipt,payload);
  SET LOCAL ROLE authenticated;
  ASSERT public.mcp_decide(cid,receipt,false,NULL)->>state_key=denied_state;
  ASSERT public.mcp_decide(cid,receipt,true,target)->>state_key=denied_state;
  SET LOCAL ROLE service_role;
  snapshot := gen_random_uuid();
  PERFORM public.mcp_propose(cid,snapshot,'save_resume_version',snap);
  UPDATE public.mcp_requests SET expires_at=now() WHERE action_id=snapshot;
  SET LOCAL ROLE authenticated;
  ASSERT public.mcp_decide(cid,snapshot,true,NULL)->>state_key=denied_state;
  PERFORM public.mcp_disconnect(cid);
  SET LOCAL ROLE service_role;
  ASSERT public.mcp_session(repeat('a',64),check_session,NULL) IS NULL;
  ASSERT public.mcp_propose(cid,gen_random_uuid(),create_job,job) IS NULL;
END $$;
ROLLBACK;
