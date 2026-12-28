import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { compareResumeLines } from '../../../supabase/functions/_shared/resume-diff';
import { Differences } from '../components/VersionReview';
import { ResumeVersions } from '../components/ResumeVersions';
import { deleteResumeVersion, linkResumeVersion, loadSavedResumes, saveResumeVersion } from '../services/resumeVersions';

const { from, getUser } = vi.hoisted(() => ({ from: vi.fn(), getUser: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getUser }, from } }));

const user = 'user-one';
const version = { id: 'saved-1', name: 'Backend', resume_text: 'TypeScript developer', created_at: '2026-01-01' };
const application = { id: 1, job_title: 'Engineer', company_name: 'Example', date_applied: '2026-01-01' };
const link = { application_id: 1, resume_version_id: version.id, similarity_score: 75, keyword_coverage: 50, linked_at: '2026-01-01' };

function query(data: unknown, error: unknown = null) {
  const result = { data, error };
  return {
    select: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue(result),
    then: (resolve: (result: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
}
function setupLoad() {
  const versions = query([version]);
  const applications = query([application]);
  const links = query([link]);
  from.mockReturnValueOnce(versions).mockReturnValueOnce(applications).mockReturnValueOnce(links);
  return { versions, applications, links };
}

beforeEach(() => {
  vi.resetAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: user } }, error: null });
});

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-user-owned-resume-versions
//# The system SHALL let authenticated users create and select named resume text versions and associate a version and similarity result with their own application without exposing another user's data.
describe('resume versions', () => {
  it('loads only the authenticated account data', async () => {
    const { versions, applications, links } = setupLoad();
    expect(await loadSavedResumes(user)).toEqual({ versions: [version], applications: [application], links: [link] });
    for (const request of [versions, applications, links]) {
      expect(request.eq).toHaveBeenCalledWith('user_id', user);
    }
  });

  it('rejects an account mismatch before making queries', async () => {
    await expect(loadSavedResumes('other-user')).rejects.toThrow('session has changed');
    expect(from).not.toHaveBeenCalled();
  });

  it('does not return old account data after a session change', async () => {
    setupLoad();
    getUser.mockResolvedValueOnce({ data: { user: { id: user } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: 'other-user' } }, error: null });
    await expect(loadSavedResumes(user)).rejects.toThrow('session has changed');
  });

  it('saves named snapshots without modifying profile data', async () => {
    const write = query(version);
    from.mockReturnValue(write);
    expect(await saveResumeVersion(user, ' Backend ', version.resume_text)).toEqual(version);
    expect(from).toHaveBeenCalledWith('resume_versions');
    expect(write.insert).toHaveBeenCalledWith({ user_id: user, name: 'Backend', resume_text: version.resume_text });
  });

  it('rejects empty and oversized versions without querying', async () => {
    await expect(saveResumeVersion(user, '  ', 'resume')).rejects.toThrow('version name');
    await expect(saveResumeVersion(user, 'Name', ' '.repeat(5))).rejects.toThrow('Resume text');
    await expect(saveResumeVersion(user, 'Name', 'x'.repeat(20001))).rejects.toThrow('Resume text');
    expect(from).not.toHaveBeenCalled();
  });

  it('links the exact owner-scoped version to an application with scores', async () => {
    const lookup = query(version);
    const write = query(link);
    from.mockReturnValueOnce(lookup).mockReturnValueOnce(write);
    expect(await linkResumeVersion(user, 1, version.id, version.resume_text,
      { similarityScore: 75, keywordCoverage: 50 })).toEqual(link);
    expect(lookup.eq).toHaveBeenCalledWith('user_id', user);
    expect(lookup.eq).toHaveBeenCalledWith('id', version.id);
    expect(from).toHaveBeenLastCalledWith('application_resume_versions');
    expect(write.upsert).toHaveBeenCalledWith(expect.objectContaining({
      application_id: 1, user_id: user, resume_version_id: version.id,
      similarity_score: 75, keyword_coverage: 50,
    }), { onConflict: 'application_id' });
  });

  it('supports linking without a match', async () => {
    const lookup = query(version);
    const write = query(link);
    from.mockReturnValueOnce(lookup).mockReturnValueOnce(write);
    await linkResumeVersion(user, 1, version.id, version.resume_text);
    expect(write.upsert).toHaveBeenCalledWith(expect.objectContaining({
      similarity_score: null, keyword_coverage: null,
    }), { onConflict: 'application_id' });
  });

  it('rejects stale or unavailable snapshots and invalid scores', async () => {
    from.mockReturnValueOnce(query(version));
    await expect(linkResumeVersion(user, 1, version.id, 'edited')).rejects.toThrow('saved resume version');
    from.mockReturnValueOnce(query(null, new Error('not found')));
    await expect(linkResumeVersion(user, 1, 'missing', 'resume')).rejects.toThrow('saved resume version');
    await expect(linkResumeVersion(user, 1, version.id, version.resume_text,
      { similarityScore: 101, keywordCoverage: 50 })).rejects.toThrow('valid scores');
    expect(from).toHaveBeenCalledTimes(2);
  });

  it('deletes only an owner-scoped version', async () => {
    const write = query({ id: version.id });
    from.mockReturnValue(write);
    await deleteResumeVersion(user, version.id);
    expect(write.delete).toHaveBeenCalled();
    expect(write.eq).toHaveBeenCalledWith('user_id', user);
    expect(write.eq).toHaveBeenCalledWith('id', version.id);
  });

  it('lets users select a version and update a linked application with match scores', async () => {
    setupLoad();
    const onSelect = vi.fn();
    const match = { similarityScore: 75, keywordCoverage: 50 };
    const { rerender } = render(<ResumeVersions userId={user} resumeText="" selectedVersionId={null} onSelect={onSelect} />);
    await screen.findByRole('option', { name: 'Backend' });
    fireEvent.change(screen.getByLabelText('Load a saved resume'), { target: { value: version.id } });
    expect(onSelect).toHaveBeenCalledWith(version.resume_text, version.id);
    rerender(<ResumeVersions userId={user} resumeText={version.resume_text} selectedVersionId={version.id} onSelect={onSelect} match={match} />);
    fireEvent.change(screen.getByLabelText('Link to an application'), { target: { value: '1' } });
    expect(screen.getByText(/Linked to application · Backend/)).toBeInTheDocument();
    from.mockReturnValueOnce(query(version)).mockReturnValueOnce(query(link));
    fireEvent.click(screen.getByRole('button', { name: 'Update application link' }));
    await waitFor(() => expect(screen.getByText('Resume version linked to application.')).toBeInTheDocument());
  });
  it('does not overwrite edits made while saving a snapshot', async () => {
    setupLoad();
    const onSelect = vi.fn();
    const saved = { ...version, id: 'saved-2', name: 'Draft' };
    let finishSave!: (result: { data: typeof saved; error: null }) => void;
    const write = query(saved);
    write.single.mockImplementation(() => new Promise(resolve => { finishSave = resolve; }));
    from.mockReturnValueOnce(write);

    const { rerender } = render(<ResumeVersions userId={user} resumeText={version.resume_text} selectedVersionId={null} onSelect={onSelect} />);
    await screen.findByRole('option', { name: 'Backend' });
    fireEvent.change(screen.getByLabelText('New version name'), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save current text' }));
    await waitFor(() => expect(write.single).toHaveBeenCalled());
    rerender(<ResumeVersions userId={user} resumeText="My newer draft" selectedVersionId={null} onSelect={onSelect} />);
    await act(async () => { finishSave({ data: saved, error: null }); });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('option', { name: 'Draft' })).toBeInTheDocument();
    expect(screen.getByText('Resume version saved.')).toBeInTheDocument();
    expect(screen.getByLabelText('Load a saved resume')).toHaveValue('');
  });

  it('hides previously loaded versions immediately if the account changes', async () => {
    setupLoad();
    const onSelect = vi.fn();
    const { rerender } = render(<ResumeVersions userId={user} resumeText="" selectedVersionId={null} onSelect={onSelect} />);
    await screen.findByRole('option', { name: 'Backend' });
    getUser.mockResolvedValue({ data: { user: { id: 'other-user' } }, error: null });
    from.mockReturnValue(query([]));
    rerender(<ResumeVersions userId="other-user" resumeText="" selectedVersionId={null} onSelect={onSelect} />);
    expect(screen.queryByRole('option', { name: 'Backend' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Loading resume versions…')).not.toBeInTheDocument());
  });

});

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-version-review
//# ResumeGPT SHALL compare owned versions and drafts, distinguish submission and link usage and restore copies without updating saved records.
it('compares a submission with the current draft or a linked version, then copies only after approval', async () => {
  const linked = { ...version, name: 'Draft', id: 'saved-2', resume_text: 'TypeScript engineer' };
  const select = vi.fn();
  from.mockReturnValueOnce(query([linked, version])).mockReturnValueOnce(query([application]))
    .mockReturnValueOnce(query([{ ...link, resume_version_id: linked.id }]));
  render(<ResumeVersions userId={user} resumeText="Java" selectedVersionId={null} onSelect={select}
    dirty targetApplicationId={1} confirmedId={version.id} />);
  fireEvent.click(await screen.findByText('Compare versions'));
  expect(screen.getByLabelText('Original version')).toHaveValue(version.id);
  expect(screen.getByText(/Confirmed submission · Example/)).toBeVisible();
  expect(screen.getByText('Added')).toBeVisible();
  expect(screen.getByText('Removed')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Compare with'), { target: { value: linked.id } });
  expect(screen.getByText('Edited')).toBeVisible();
  expect(screen.getByText(/Linked draft · Example/)).toBeVisible();
  fireEvent.click(screen.getByText('Stack changes'));
  expect(screen.getByText('Stack changes')).toHaveAttribute('aria-pressed', 'true');
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true));
  fireEvent.click(screen.getByText('Restore Backend as draft'));
  expect(select).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Restore Backend as draft'));
  expect(select).toHaveBeenCalledWith(version.resume_text, null);
  expect(from).toHaveBeenCalledTimes(3);
  vi.unstubAllGlobals();
});

it('aligns repeated and reordered bullets without treating insertions as moves', () => {
  const text = 'a\nb\na';
  expect(compareResumeLines(text, 'c\n' + text).map(row => row.change)).toEqual(['Added', 'Unchanged', 'Unchanged', 'Unchanged']);
  expect(compareResumeLines(text, 'b\na\na').map(row => row.change)).toEqual(['Moved', 'Moved', 'Unchanged']);
  const long = 'x\n'.repeat(10000);
  expect(compareResumeLines(long, long).every(row => row.change === 'Unchanged')).toBe(true);
});

//= openspec/changes/support-rendercv-yaml/specs/rendercv-workspace/spec.md#requirement-version-fidelity
//# ResumeGPT SHALL save owner-scoped YAML snapshots with readable matching text and restore and download the selected source without altering plain versions or submitted files.
it('writes source and projection together and restores the older design even with identical text', async () => {
  const source = 'cv: {name: Example}\ndesign: {theme: classic}';
  const saved = { ...version, resume_text: 'Example', rendercv_yaml: source };
  const write = query(saved);
  from.mockReturnValueOnce(write);
  await saveResumeVersion(user, saved.name, 'Example', undefined, source);
  expect(write.insert).toHaveBeenCalledWith({
    user_id: user, name: saved.name, resume_text: 'Example', rendercv_yaml: source,
  });
  const onSelect = vi.fn();
  from.mockReturnValueOnce(query([saved])).mockReturnValueOnce(query([])).mockReturnValueOnce(query([]));
  render(<ResumeVersions userId={user} resumeText="Example" yaml={source.replace('classic', 'moderncv')}
    selectedVersionId={null} onSelect={onSelect} dirty />);
  fireEvent.click(await screen.findByText('Compare versions'));
  expect(screen.getByText('Compare YAML source')).toBeInTheDocument();
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true));
  fireEvent.click(screen.getByText('Restore Backend as draft'));
  expect(onSelect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Restore Backend as draft'));
  expect(onSelect).toHaveBeenCalledWith('Example', null, source);
  vi.unstubAllGlobals();
});

it('shows blank lines and indentation changes in YAML block scalars while keeping text comparison normalized', () => {
  const before = 'cv:\n  sections:\n    summary:\n      - |\n        First\n\n          Second';
  const after = before.replace('\n\n          Second', '\n        Second');
  const { rerender } = render(<Differences before={before} after={after} />);
  expect(screen.getByText('No line changes.')).toBeVisible();
  rerender(<Differences mode="source" before={before} after={after} />);
  expect(screen.getByText('Removed')).toBeVisible();
  expect(screen.getByText('Blank line')).toBeVisible();
  expect(screen.getByText('Edited')).toBeVisible();
  expect(screen.getByText('··········Second')).toBeVisible();
  expect(screen.getByText('········Second')).toBeVisible();
});
