import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { expect, it, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { assemble, reviewLibrary, mergeLibrary, verifyText, emptyLibrary } from '../career/store';
import { CareerLibrary, parseLines } from '../career/Library';
import { analyzeResume } from '../../../supabase/functions/_shared/resume-match';
import { summarize, verifyOriginal } from '../career/events';
import { InterviewPrep } from '../career/InterviewPrep';
import { ReferralResume } from '../career/ReferralResume';
import { privatePage, recordUsage } from '../career/usage';
import { SaveJob } from '../career/Discovery';
import { EmployerContext, ExcerptPrompt } from '../career/Context';
import { CaptureResume, associate } from '../career/Capture';
import { generateJobGPT } from '../services/jobgptService';

const mocks = vi.hoisted(() => ({ session: vi.fn(), from: vi.fn(), rpc: vi.fn(), user: vi.fn(), saved: vi.fn(), generate: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc, auth: { getUser: mocks.user, getSession: mocks.session } } }));
vi.mock('../services/resumeVersions', () => ({ loadSavedResumes: mocks.saved }));
vi.mock('../services/jobgptService', () => ({ generateJobGPT: mocks.generate }));
const version = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'Original',
  resume_text: 'Java skill',
  created_at: '2026-12-24',
};
const draft = { ...version, id: '22222222-2222-2222-2222-222222222222', name: 'Next', resume_text: 'Updated' };
const job = {
  applicationId: 1,
  savedJobId: null,
  title: 'Engineer',
  company: 'Example',
  description: 'Changed',
  confirmedId: version.id,
  draftId: draft.id,
} as const;
const bookmark = '33333333-3333-3333-3333-333333333333';
const library = { ...emptyLibrary, entries: parseLines('Built Kafka services\nMaintained SQL', 'Example') };
function query(data: unknown) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    ilike: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data }),
    single: vi.fn().mockResolvedValue({ data }),
    then: (done: (row: unknown) => unknown) => Promise.resolve({ data }).then(done),
  };
}
const tables = new Map<string, ReturnType<typeof query>>();
beforeEach(() => {
  vi.resetAllMocks();
  tables.clear();
  tables.set('career_libraries', query({ content: library, revision: 1 }));
  tables.set('resume_versions', query([version, draft]));
  tables.set('resume_events', query([{ user_id: 'owner', application_id: job.applicationId, kind: 'employer', version_id: version.id, description: 'Original job' }]));
  mocks.from.mockImplementation((name: string) => tables.get(name));
  mocks.saved.mockResolvedValue({ versions: [version, draft] });
  mocks.user.mockResolvedValue({ data: { user: { id: 'owner' } } });
});
const click = (label: string) => fireEvent.click(screen.getByText(label, { exact: true }));
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-career-library
//# Candidates SHALL review imports, maintain approved achievements and assemble ordered role profiles without changing frozen versions.
it('reviews categories, rejects missing data, deduplicates portable imports and freezes distinct assemblies', () => {
  const entries = parseLines('Experience\nA\nProjects\nB\nEducation\nC\nSkills\nD\nCredentials\nE', 'Example');
  expect(new Set(entries.map((e) => e.category)).size).toBe(5);
  expect(() => reviewLibrary({ ...library, entries: parseLines('Unattributed', '') })).toThrow();
  expect(() => reviewLibrary({ ...library, schema: 2 })).toThrow();
  const profiles = [
    { id: 'a', name: 'Backend', entries: [entries[1].id, entries[0].id] },
    { id: 'b', name: 'Data', entries: [entries[0].id] },
  ];
  const snapshot = reviewLibrary({ schema: 1, entries, profiles });
  const copy = mergeLibrary(snapshot, reviewLibrary(JSON.parse(JSON.stringify(snapshot))));
  expect(copy).toEqual(snapshot);
  const first = assemble(copy, profiles[0]);
  expect(first.indexOf('• B')).toBeLessThan(first.indexOf('• A'));
  expect(assemble(copy, profiles[1])).not.toContain('Projects');
  copy.entries[0].wording = 'Changed';
  expect(assemble(copy, profiles[1])).toContain('Changed');
  expect(first).not.toContain('Changed');
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-evidence-review
//# ResumeGPT SHALL distinguish draft, library and unsupported requirements and allow reviewed additions and undo locally.
it('reviews local source evidence, accepts, undoes and invalidates stale proposals', async () => {
  const replace = vi.fn();
  const view = (resume: string, description: string) => (
    <CareerLibrary
      owner="owner"
      resume={resume}
      job={description}
      analysis={analyzeResume(resume, description)}
      replace={replace}
    />
  );
  const { rerender } = render(view('Java', 'Java Kafka Python'));
  await screen.findByText('kafka · Available in library');
  expect(screen.getByText(/python · No verified evidence/)).toBeVisible();
  expect(screen.getByText('java · In draft')).toBeVisible();
  click('kafka · Available in library');
  click('Add to draft');
  const editor = await screen.findByRole('textbox', { name: 'Edit addition' });
  fireEvent.change(editor, { target: { value: 'Built Kafka services' } });
  click('Accept addition');
  expect(replace).toHaveBeenCalledWith('Java\nBuilt Kafka services', undefined);
  rerender(view('Java\nBuilt Kafka services', 'Java Kafka Python'));
  click('Undo addition');
  expect(replace).toHaveBeenLastCalledWith('Java', undefined);
  rerender(view('Java', 'Java Kafka Python'));
  click('Add to draft');
  rerender(view('New', 'SQL'));
  expect(screen.queryByText('Accept addition')).toBeNull();
  expect(generateJobGPT).not.toHaveBeenCalled();
  expect(tables.get('career_libraries')?.eq).toHaveBeenCalledWith('user_id', 'owner');
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-document-export
//# Candidates SHALL preview, reorder and verify DOCX and PDF exports of a saved version before downloading.
it('detects missing words and damaged contact details independently', () => {
  const source = 'Zoë · qa@example.test ' + 'Long bullet '.repeat(60);
  expect(verifyText(source, source)).toEqual([]);
  expect(verifyText(source, source.replace('@', '@\n'))).toEqual([expect.stringContaining('contact')]);
  expect(verifyText(source, 'Missing')).toHaveLength(2);
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-submission-history
//# Owners SHALL record separate dated recruiter and employer events with frozen context and optional private checksummed files.
it('checks the original bytes on retrieval and rejects a modified document', async () => {
  const digest = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  expect(await (await verifyOriginal('\\x616263', digest)).text()).toBe('abc');
  await expect(verifyOriginal('\\x616264', digest)).rejects.toThrow('integrity');
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-discovery
//# Listings and the extension SHALL open an owned opportunity by ID with explicit review before description transfer.
//= openspec/changes/promote-saved-jobs/specs/saved-jobs/spec.md#requirement-saved-jobs
//# Signed-in candidates SHALL reach Saved Jobs from both menus and old listings links, save an HTTPS role manually and open it by ID without applying.
it('cancels or rejects unsafe manual links without creating a bookmark', async () => {
  const cancel = vi.fn();
  render(<SaveJob cancel={cancel} onSaved={vi.fn()} />);
  click('Cancel');
  expect(cancel).toHaveBeenCalledOnce();
  change('Job link', 'https://user@example.test/role');
  change('Company', 'Example');
  change('Job title', 'Developer');
  click('Save job');
  expect(await screen.findByRole('alert')).toHaveTextContent('HTTPS');
  expect(mocks.rpc).not.toHaveBeenCalled();
});

//= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-web-actions
//# The web app SHALL send only fixed action names for signed-in product interactions and continue working if measurement fails.
it('skips public visitors and removes company names from pageviews', async () => {
  mocks.session.mockResolvedValueOnce({ data: { session: null } });
  await recordUsage('interview.complete');
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(privatePage({ type: 'pageview', url: 'https://example.test/company/Acme?query=abc' }).url)
    .toBe('https://example.test/company/:id');
});

//= openspec/changes/promote-saved-jobs/specs/saved-jobs/spec.md#requirement-usage-counts
//# Saved Jobs SHALL measure opens, successful saves and resume launches without putting personal details or job identifiers in event properties.
it('removes identifiers and finishes a reviewed save even if analytics is blocked', async () => {
  expect(privatePage({ type: 'pageview', url: 'https://example.test/edit/123?token=abc#fragment' }).url)
    .toBe('https://example.test/edit/:id');
  expect(privatePage({ type: 'event', url: 'https://example.test/resumegpt?savedJobId=123' }).url)
    .toBe('https://example.test/resumegpt');
  const onSaved = vi.fn();
  mocks.session.mockResolvedValueOnce({ data: { session: { user: { id: 'owner' } } } });
  mocks.rpc.mockResolvedValueOnce({ data: { savedJobId: bookmark } }).mockRejectedValueOnce(new Error('blocked'));
  render(<SaveJob cancel={vi.fn()} onSaved={onSaved} />);
  change('Job link', 'https://example.test/role');
  change('Company', 'Example');
  change('Job title', 'Developer');
  click('Save job');
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ savedJobId: bookmark }));
  expect(mocks.rpc).toHaveBeenCalledWith('tailor_listing', {
    expected_owner: 'owner', link: 'https://example.test/role', company: 'Example', title: 'Developer', reviewed: '',
  });
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.rpc).toHaveBeenLastCalledWith('record_product_usage', { p_action: 'saved_jobs.save' });
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-interview-preparation
//# Candidates SHALL review confirmed material or labeled alternatives and consent to specific interview excerpts.
it('practices the confirmed snapshot and original requirements, keeping alternate drafts explicit', async () => {
  render(
    <MemoryRouter>
      <InterviewPrep owner="owner" selection={{ job, version }} />
    </MemoryRouter>,
  );
  await screen.findByText('Original role requirements');
  expect(screen.getByText('Confirmed submission · Original')).toBeInTheDocument();
  expect(screen.getAllByText('Original job').length).toBeGreaterThan(0);
  change('Practice resume', draft.id);
  expect(screen.getByText('Alternate draft · Next')).toBeInTheDocument();
  expect(tables.get('resume_events')?.eq).toHaveBeenCalledWith('user_id', 'owner');
  expect(generateJobGPT).not.toHaveBeenCalled();
});
it('resets consent when the exact excerpts change and sends only the reviewed input', async () => {
  mocks.generate.mockResolvedValue({ response: 'Question' });
  render(<ExcerptPrompt task="Practice" role="Developer" resume="Java\nExcluded" description="Original job" />);
  change('Approved evidence', 'Java');
  click('Review with JobGPT');
  fireEvent.click(screen.getByRole('checkbox'));
  change('Review the exact JobGPT prompt', 'Edited excerpt');
  expect(screen.getByText('Generate draft')).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox'));
  click('Generate draft');
  await screen.findByText('Question');
  expect(generateJobGPT).toHaveBeenCalledWith({ mode: 'general', consent: true, input: 'Edited excerpt' });
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-referral-context
//# Candidates SHALL associate a referral with an owned opportunity and separately record a dated shared version.
it('stores each contact’s pre-application association separately and shares only on request', async () => {
  tables.set('applications', query([]));
  const saved = query([{ id: bookmark, company_name: 'Example', job_title: 'Engineer', created_at: '2026-12-23' }]);
  saved.single.mockResolvedValue({ data: { company_name: 'Example', job_title: 'Engineer', application_id: null } });
  tables.set('saved_jobs', saved);
  tables.set('resume_opportunities', query(null));
  const links = query(null);
  tables.set('referral_resumes', links);
  for (const request of ['one', 'two']) {
    const view = render(<ReferralResume owner="owner" application={null} employer="Example" request={request} />);
    await screen.findByLabelText('Referral opportunity');
    change('Referral opportunity', '/resumegpt?savedJobId=' + bookmark);
    change('Referral resume', version.id);
    click('Save association');
    await screen.findByText('Selection saved.');
    expect(links.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ user_id: 'owner', saved_job_id: bookmark, shared_on: null, request_id: request }),
      expect.anything(),
    );
    click('Mark resume already shared');
    await screen.findByText(/Recorded as shared/);
    expect(links.upsert).toHaveBeenLastCalledWith(
      expect.objectContaining({ version_id: version.id, shared_on: expect.any(String) }),
      expect.anything(),
    );
    view.unmount();
  }
  expect(generateJobGPT).not.toHaveBeenCalled();
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-application-workflow
//# The dashboard SHALL connect draft choice, tailoring, context, JobGPT tasks and confirmed outcome counts.
it('links a chosen version without confirming it and counts confirmed outcomes only', async () => {
  const link = query(null);
  tables.set('application_resume_versions', link);
  const select = vi.fn();
  render(<CaptureResume select={select} />);
  click('Choose or tailor resume');
  await screen.findByText('Link draft · Original');
  change('Resume after saving', version.id);
  await waitFor(() => expect(select).toHaveBeenCalledWith(version.id));
  await associate('owner', 1, version.id);
  expect(link.insert).toHaveBeenCalledWith({ user_id: 'owner', application_id: 1, resume_version_id: version.id });
  const row = {
    application_id: 1,
    version_id: version.id,
    version_name: 'A',
    role_profile: 'Backend',
    referred: true,
    outcome: 'Interview',
  };
  expect(summarize([row, { ...row, outcome: null }])).toEqual(
    expect.arrayContaining([
      { label: 'Profile · Backend', n: 1, counts: [['Interview', 1]] },
      { label: 'With referral', n: 1, counts: [['Interview', 1]] },
    ]),
  );
});

it('escapes wildcard characters in the employer history filters', async () => {
  for (const table of ['employer_cooldowns', 'applications', 'referral_contacts']) {
    tables.set(table, query([]));
  }
  mocks.rpc.mockResolvedValue({ data: { state: 'none' } });
  render(<EmployerContext owner="owner" job={{ ...job, company: 'Example_50%' }} />);
  await screen.findByText('Historical H-1B filings');
  const literal = String.raw`Example\_50\%`;
  expect(mocks.rpc).toHaveBeenCalledWith('match_h1b_employer', { company: 'Example_50%' });
  expect(tables.get('employer_cooldowns')?.ilike).toHaveBeenCalledWith('company_name', literal);
  expect(tables.get('referral_contacts')?.ilike).toHaveBeenCalledWith('employer', literal);
  expect(tables.get('applications')?.ilike).toHaveBeenCalledWith('company_name', literal);
});

it('shows the matched legal name for H-1B history without expanding private employer searches', async () => {
  for (const table of ['employer_cooldowns', 'applications', 'referral_contacts']) tables.set(table, query([]));
  mocks.rpc.mockResolvedValue({ data: {
    employer: 'NVIDIA Corporation', filings: 5, first_date: '2025-01-01', last_date: '2025-05-01',
  } });
  render(<EmployerContext owner="owner" job={{ ...job, company: 'NVIDIA' }} />);
  expect(await screen.findByText(/NVIDIA Corporation · 5 filings · 2025-01-01 – 2025-05-01/)).toBeVisible();
  expect(tables.get('applications')?.ilike).toHaveBeenCalledWith('company_name', 'NVIDIA');
});

it('checks Word ZIP structure and byte limits without extracting files', async () => {
  const { zipSync, strToU8 } = await import('fflate');
  const { validOriginal, maxOriginalBytes } = await import('../../../supabase/functions/_shared/submission');
  const word = zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8('<document/>') });
  expect(validOriginal('test.docx', word)).toBe(true);
  expect(validOriginal('test.pdf', word)).toBe(false);
  expect(validOriginal('test.docx', word.slice(0, -1))).toBe(false);
  expect(validOriginal('test.docx', zipSync({ 'other.xml': strToU8('<other/>') }))).toBe(false);
  expect(validOriginal('test.docx', new Uint8Array(maxOriginalBytes + 1))).toBe(false);
  expect(validOriginal('test.docx', new Uint8Array())).toBe(false);
});

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-career-library
//# Candidates SHALL review imports, maintain approved achievements and assemble ordered role profiles without changing frozen versions.
it('reviews imported lines and keeps the proposed edits available across a revision conflict', async () => {
  const table = tables.get('career_libraries')!;
  const replace = vi.fn();
  render(<CareerLibrary owner="owner" resume="Built service" job="" analysis={null} replace={replace} />);
  fireEvent.click(await screen.findByText('Import and export'));
  click('Review JSON');
  expect(screen.getByRole('alert')).toHaveTextContent('Review the input format');
  change('Employer or project for these entries', 'Atlas');
  change('Resume lines or career JSON', 'Projects:\nBuilt service\nNoise');
  click('Review lines');
  fireEvent.click(screen.getAllByText('Exclude line')[1]);
  change('Approved wording', 'Shipped service');
  change('Skills, comma separated', 'Web, SQL, ');
  change('Verified impact (optional)', 'Faster reviews');
  expect(table.update).not.toHaveBeenCalled();
  table.single.mockResolvedValueOnce({ error: new Error('conflict') });
  click('Approve and add to library');
  await screen.findByText(/Unable to save/);
  expect(screen.getByLabelText('Approved wording')).toHaveValue('Shipped service');
  click('Approve and add to library');
  await screen.findByText('Saved to your private library.');
  expect(table.eq).toHaveBeenCalledWith('revision', 1);
  const saved = table.update.mock.lastCall![0];
  expect(saved.revision).toBe(2);
  expect(saved.content.entries).toHaveLength(library.entries.length + 1);
  expect(saved.content.entries.at(-1)).toMatchObject({
    organization: 'Atlas', source: 'Built service', wording: 'Shipped service',
    skills: ['Web', 'SQL'], impact: 'Faster reviews',
  });
  change('Resume lines or career JSON', JSON.stringify(saved.content));
  click('Review JSON');
  click('Approve and add to library');
  await screen.findByText('These items are already in your library.');
  click('Cancel review');
  expect(table.update).toHaveBeenCalledTimes(2);
  expect(replace).not.toHaveBeenCalled();
});

it('edits achievements, restores saved ordering and asks before replacing an unsaved draft', async () => {
  const replace = vi.fn();
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true));
  try {
    render(<CareerLibrary owner="owner" resume="draft" job="" dirty analysis={null} replace={replace} />);
    fireEvent.click(await screen.findByText('Approved achievements (2)'));
    click('Example · Maintained SQL · Edit');
    change('Approved wording', 'Maintained storage');
    change('Employer or project', 'Example');
    click('Save achievement');
    await screen.findByText('Example · Maintained storage · Edit');
    click('Role profiles');
    change('Role name', 'Platform');
    click('Assemble preview');
    expect(screen.getByRole('alert')).toHaveTextContent('Select achievements');
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.click(screen.getAllByText('Up')[1]);
    expect(screen.getByText('1. Maintained storage')).toBeVisible();
    click('Save role profile');
    const option = await screen.findByRole('option', { name: 'Platform' }) as HTMLOptionElement;
    change('Role profile', option.value);
    click('Assemble preview');
    const preview = screen.getByLabelText('Editable role preview') as HTMLTextAreaElement;
    expect(preview.value.indexOf('Maintained storage')).toBeLessThan(preview.value.indexOf('Built Kafka'));
    change('Editable role preview', 'Reviewed text');
    click('Use preview as draft');
    expect(replace).not.toHaveBeenCalled();
    click('Use preview as draft');
    expect(replace).toHaveBeenCalledWith('Reviewed text', 'Platform');
  } finally {
    vi.unstubAllGlobals();
  }
});
