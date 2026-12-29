-- Stop paired clients and remove the paired UI/API first.
-- Invalidates every connection and drops pending requests and replay records.
-- Previously approved application, version and receipt changes remain.
BEGIN;
DROP FUNCTION IF EXISTS public.mcp_pair(uuid,text,text[],boolean),public.mcp_dashboard(uuid),
  public.mcp_disconnect(uuid),public.mcp_decide(uuid,uuid,boolean,jsonb),
  public.mcp_session(text,text,uuid),public.mcp_propose(uuid,uuid,text,jsonb);
DROP FUNCTION IF EXISTS public.mcp_target(jsonb);
DROP TABLE IF EXISTS public.mcp_requests,public.mcp_connections;
COMMIT;
