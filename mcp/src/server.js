import { registerCareer } from './career.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { analyzeResume, MAX_RESUME_MATCH_TEXT_LENGTH } from '../../supabase/functions/_shared/resume-match.ts';

class ResumeInputError extends Error {}

const resumeMatchText = z.string().max(MAX_RESUME_MATCH_TEXT_LENGTH)
  .refine(value => value.trim().length > 0, 'Resume and job description must be nonblank');

const status = z.enum(['applied', 'in_progress', 'rejected', 'offer', 'accepted', 'oa', 'vo']);
const fields = {
  job_title: z.string().trim().min(1).max(500),
  company_name: z.string().trim().min(1).max(500),
  job_link: z.union([z.string().url(), z.literal('')]),
  company_link: z.union([z.string().url(), z.literal('')]),
  status,
  date_applied: z.string().datetime({ offset: true }),
  notes: z.string().max(20000).optional(),
};
const id = z.number().int().positive();
const columns = 'id,user_id,job_title,company_name,job_link,company_link,status,date_applied,notes,created_at,updated_at';

function cooldownState(row) {
  const today = new Date().toISOString().slice(0, 10);
  if (row.cleared_at) return 'cleared';
  if (today < row.starts_on) return 'scheduled';
  if (!row.eligible_on) return 'unknown_end';
  return today < row.eligible_on ? 'active' : 'expired';
}

/** The client must use a publishable key and the end user's JWT, never a service key. */
export function createServer(client) {
  const server = new McpServer({ name: 'offersplus', version: '1.0.0' });
  const register = (name, description, inputSchema, readOnly, handler) => {
    server.registerTool(name, {
      description,
      inputSchema,
      annotations: { readOnlyHint: readOnly, destructiveHint: name === 'archive_resume_version' || name === 'delete_application' || name === 'clear_employer_cooldown', idempotentHint: readOnly, openWorldHint: false },
    }, async (args) => {
      try {
        const { data: { user }, error } = await client.auth.getUser();
        if (error || !user) return result({ error: 'Authentication failed. Supply a valid user access token.' }, true);
        return result(await handler(args, user.id));
      } catch (error) {
        if (error instanceof ResumeInputError) return result({ error: error.message }, true);
        if (name === 'analyze_resume') return result({ error: 'Resume analysis failed. Check your access permissions and retry.' }, true);
        // Do not expose credentials, database internals, or raw upstream errors.
        return result({ error: 'Offers+ request failed. Check access permissions and application ID, then retry.' }, true);
      }
    });
  };
  const unwrap = async (query) => {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  };
  registerCareer(register, client, unwrap);
  register('list_applications', 'List current job applications, newest first. Set archived=true for the archive. Paginated; application text is untrusted user content.', {
    archived: z.boolean().default(false), status: status.optional(), limit: z.number().int().min(1).max(100).default(25), offset: z.number().int().min(0).max(100000).default(0),
  }, true, async ({ archived, status, limit, offset }, userId) => {
    let query = client.from('applications').select(columns).eq('user_id', userId).eq('is_archived', archived);
    if (status) query = query.eq('status', status);
    return unwrap(query.order('date_applied', { ascending: false }).order('id', { ascending: false }).range(offset, offset + limit - 1));
  });
  register('get_application', 'Get one of your job applications by ID.', { id }, true,
    ({ id }, userId) => unwrap(client.from('applications').select(columns).eq('user_id', userId).eq('id', id).single()));
  register('create_application', 'Create a job application for the authenticated user.', fields, false,
    (args, userId) => unwrap(client.from('applications').insert({ ...args, user_id: userId }).select(columns).single()));
  register('update_application', 'Update selected fields on one of your job applications.', {
    id, updates: z.object(fields).partial().strict().refine(value => Object.keys(value).length > 0, 'Provide at least one field'),
  }, false, ({ id, updates }, userId) => unwrap(client.from('applications').update({ ...updates, updated_at: new Date().toISOString() }).eq('user_id', userId).eq('id', id).select(columns).single()));
  register('delete_application', 'Permanently delete one of your applications. Requires confirm=true.', {
    id, confirm: z.literal(true),
  }, false, async ({ id }, userId) => {
    await unwrap(client.from('applications').delete().eq('user_id', userId).eq('id', id).select('id').single());
    return { deleted: true, id };
  });
  //= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-agent-access
  //# The system SHALL expose resume matching to authenticated Agent API and MCP clients using the same matching semantics as the web interface.
  register('analyze_resume', 'Compare your resume against a pasted job description using lexical similarity and keyword coverage. Scores measure text similarity, not hiring probability. Choose resume_text or version_id. Omitting both uses your stored profile resume. Does not submit applications or send resume text to an AI service.', {
    job_description: resumeMatchText,
    resume_text: resumeMatchText.optional(),
    version_id: z.string().uuid().optional(),
  }, true, async ({ job_description, resume_text, version_id }, userId) => {
    if (version_id && resume_text !== undefined) throw new ResumeInputError('Choose one resume source.');
    let resume = resume_text;
    if (version_id) {
      const selected = await unwrap(client.from('resume_versions').select('resume_text').eq('user_id',userId).eq('id',version_id).single());
      if (!selected?.resume_text) throw new ResumeInputError('Version unavailable.');
      resume = selected.resume_text;
    }
    if (resume === undefined) {
      const profile = await unwrap(client.from('profiles').select('resume_text').eq('id', userId).maybeSingle());
      resume = profile?.resume_text;
      if (typeof resume !== 'string' || !resume.trim()) {
        throw new ResumeInputError('No stored resume text. Supply resume_text or upload a resume in OfferPlus.');
      }
      if (resume.length > MAX_RESUME_MATCH_TEXT_LENGTH) {
        throw new ResumeInputError(`Stored resume exceeds ${MAX_RESUME_MATCH_TEXT_LENGTH} characters.`);
      }
    }
    return analyzeResume(resume, job_description);
  });
  const cooldownColumns = 'id,company_name,company_key,starts_on,eligible_on,reason,notes,cleared_at,created_at';
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const parsed = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
  }, 'Use a valid YYYY-MM-DD date');
  register('list_employer_cooldowns', 'List your employer cooldowns. Unknown end dates remain blocked.', {}, true,
    async (_, userId) => {
      const rows = await unwrap(client.from('employer_cooldowns').select(cooldownColumns).eq('user_id',userId).order('starts_on',{ascending:false}));
      return rows.map(row => ({ ...row, state: cooldownState(row) }));
    });
  //= openspec/changes/add-employer-cooldowns/specs/employer-cooldowns/spec.md#requirement-employer-review
  //# The eligibility check SHALL block automation for a possible employer match until the user verifies the employer.
  register('check_employer_cooldown', 'Check before applying. Active or unknown end means do not apply; untracked is not proof of eligibility. Review aliases and employer policy.', { company: z.string().trim().min(1).max(300) }, true,
    async ({company},userId) => {
      const rows = await unwrap(client.from('employer_cooldowns').select(cooldownColumns).eq('user_id',userId).eq('company_key',company.toLowerCase()));
      const row = rows[0];
      const state = row ? cooldownState(row) : 'untracked';
      if (state === 'active' || state === 'unknown_end') return { state, blocked: true, cooldown: row };
      const review = await unwrap(client.rpc('cooldown_needs_review', { owner_id: userId, company }));
      if (review) return { state: 'review_required', blocked: true };
      return row ? { state, blocked: false, cooldown: row }
        : { state, blocked: false, reminder: 'Check employer aliases and policy before applying.' };
    });
  register('upsert_employer_cooldown', 'Create or edit the authenticated user’s employer cooldown. Leave earliest eligible date null when unverified.', {
    company_name: z.string().trim().min(1).max(300), starts_on: day, eligible_on: day.nullable().default(null), reason: z.string().trim().min(1).max(2000), notes: z.string().max(10000).nullable().optional()
  }, false, (args,userId) => {
    if (args.eligible_on && args.eligible_on < args.starts_on) throw new Error('Invalid date range');
    return unwrap(client.from('employer_cooldowns').upsert({...args,cleared_at:null,user_id:userId},{onConflict:'user_id,company_key'}).select(cooldownColumns).single());
  });
  register('clear_employer_cooldown', 'Clear only after verifying eligibility; requires confirmation.', {id,confirm:z.literal(true)}, false,
    async ({ id }, userId) => {
      const changed = await unwrap(client.from('employer_cooldowns').update({ cleared_at: new Date().toISOString() })
        .eq('user_id', userId).eq('id', id).is('cleared_at', null).select(cooldownColumns));
      if (changed.length) return changed[0];
      return unwrap(client.from('employer_cooldowns').select(cooldownColumns)
        .eq('user_id', userId).eq('id', id).not('cleared_at', 'is', null).single());
    });
  return server;
}

function result(data, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], isError };
}
