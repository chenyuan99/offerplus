import Account from '../Account';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DocumentManager } from '../components/DocumentManager';
import { api } from '../lib/api';
import { apiService, applicationsService as apps, profileService, storageService } from '../services/api';
import { documentsService as documents } from '../services/documentsService';

const db = vi.hoisted(() => ({
  from: vi.fn(), auth: { getUser: vi.fn(), signOut: vi.fn() }, storage: { from: vi.fn() },
}));
vi.mock('../lib/supabase', () => ({ supabase: db }));

const owner = { id: 'reader', email: 'reader@example.test' };
const file = new File(['sample'], 'draft.PDF', { type: 'application/pdf' });
const application = { company_name: 'Atlas', job_title: 'Engineer', job_link: 'https://example.test/1',
  company_link: 'https://example.test', status: 'applied' as const, date_applied: '2026-01-01' };
const storage = {
  upload: vi.fn(), getPublicUrl: vi.fn(), remove: vi.fn(), createSignedUrl: vi.fn(),
};
function rows(data: unknown, error: unknown = null) {
  const request = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    single: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(), insert: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(), delete: vi.fn().mockReturnThis(), data, error,
  };
  db.from.mockReturnValueOnce(request);
  return request;
}
beforeEach(() => {
  vi.resetAllMocks();
  db.auth.getUser.mockResolvedValue({ data: { user: owner } });
  db.storage.from.mockReturnValue(storage);
  storage.upload.mockImplementation(async path => ({ data: { path } }));
  storage.getPublicUrl.mockReturnValue({ data: { publicUrl: 'https://example.test/file' } });
  storage.remove.mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('prevents unauthenticated profile reads, application creation and file writes', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db.auth.getUser.mockResolvedValue({ data: { user: null } });
  for (const run of [api.profile.get, () => api.profile.update({}), api.resumes.list,
    () => api.resumes.upload(file), () => storageService.uploadResume(file),
    () => apps.create(application), () => documents.upload(file, 'resume')]) {
    await expect(run()).rejects.toThrow(/authenticated|log in/);
  }
  expect(await profileService.getProfile()).toBeNull();
  expect((await profileService.updateProfile({})).error).toBeTruthy();
  expect(db.from).not.toHaveBeenCalled();
  expect(db.storage.from).not.toHaveBeenCalled();
});

it('filters archived applications and binds create, update and delete to the intended records', async () => {
  const list = rows(null);
  expect(await apps.list()).toEqual([]);
  expect(list.eq).toHaveBeenCalledWith('is_archived', false);
  expect(list.order).toHaveBeenCalledWith('date_applied', { ascending: false });
  const saved = { ...application, id: 8, user_id: owner.id };
  const creation = rows(saved);
  expect(await apps.create(application)).toEqual(saved);
  expect(creation.insert).toHaveBeenCalledWith([{ ...application, user_id: owner.id }]);
  const lookup = rows(saved);
  expect(await apps.get(8)).toEqual(saved);
  expect(lookup.eq).toHaveBeenCalledWith('id', 8);
  const change = rows({ ...saved, status: 'offer' });
  expect((await apps.updateStatus(8, 'offer')).status).toBe('offer');
  expect(change.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'offer', updated_at: expect.any(String) }));
  expect(change.eq).toHaveBeenCalledWith('id', 8);
  const removal = rows(null);
  await apps.delete(8);
  expect(removal.delete).toHaveBeenCalledOnce();
  expect(removal.eq).toHaveBeenCalledWith('id', 8);
});

it('propagates failed database operations without returning unsaved records', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const denied = new Error('denied');
  for (const run of [apps.list, () => apps.get(1), () => apps.create(application), () => apps.update(1, {}),
    () => apps.delete(1), api.profile.get, () => api.profile.update({}), api.resumes.list,
    () => api.resumes.delete('missing'), documents.list]) {
    rows(null, denied);
    await expect(run()).rejects.toBe(denied);
  }
  expect(storage.remove).not.toHaveBeenCalled();
});

it('uses a default profile only for absent rows, then scopes updates to the current owner', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  rows(null, { code: 'PGRST116' });
  expect(await apiService.getUserProfile()).toMatchObject({ ...owner, username: 'reader', resume: null });
  rows(null, { code: 'denied' });
  expect(await profileService.getProfile()).toBeNull();
  const profile = { ...owner, username: 'new' };
  const update = rows(profile);
  expect((await profileService.updateProfile({ username: 'new' })).data).toEqual(profile);
  expect(update.eq).toHaveBeenCalledWith('id', owner.id);
  for (const run of [api.profile.get, () => api.profile.update({ username: 'new' })]) {
    const query = rows(profile);
    expect(await run()).toEqual(profile);
    expect(query.eq).toHaveBeenCalledWith('id', owner.id);
  }
});

it('saves the uploaded path to the profile and removes that exact file on deletion', async () => {
  const update = rows(null);
  rows(owner);
  await apiService.uploadResume(file);
  const path = storage.upload.mock.calls[0][0];
  expect(path).toMatch(/^reader\/.+\.pdf$/);
  expect(storage.upload).toHaveBeenCalledWith(path, file, { upsert: false });
  expect(update.update).toHaveBeenCalledWith(expect.objectContaining({ resume: path, resume_name: file.name }));
  rows({ ...owner, resume: path });
  const cleared = rows(owner);
  rows(owner);
  expect(await apiService.deleteResume()).toEqual(owner);
  expect(storage.remove).toHaveBeenCalledWith([path]);
  expect(cleared.update).toHaveBeenCalledWith(expect.objectContaining({ resume: undefined }));
});

it('binds resume metadata to the upload and stops before deleting metadata on storage failure', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const saved = rows({ id: '3' });
  expect(await api.resumes.upload(file)).toEqual({ id: '3' });
  const path = storage.upload.mock.calls[0][0];
  expect(saved.insert).toHaveBeenCalledWith([expect.objectContaining({ file_path: path, user_id: owner.id })]);
  const list = rows([{ file_path: path }]);
  expect(await api.resumes.list()).toHaveLength(1);
  expect(list.eq).toHaveBeenCalledWith('user_id', owner.id);
  storage.remove.mockResolvedValueOnce({ error: new Error('offline') });
  rows({ file_path: path });
  await expect(api.resumes.delete('3')).rejects.toThrow('offline');
  expect(db.from).toHaveBeenCalledTimes(3);
  rows({ file_path: path });
  const deletion = rows(null);
  await expect(api.resumes.delete('3')).resolves.toEqual({ success: true });
  expect(deletion.eq).toHaveBeenCalledWith('id', '3');
});

it('rejects unsupported files and oversized uploads before storage access', async () => {
  await expect(documents.upload(new File([], 'app.exe'), 'other')).rejects.toThrow('Unsupported');
  const large = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'large.pdf', { type: file.type });
  await expect(documents.upload(large, 'resume')).rejects.toThrow('10MB');
  expect(storage.upload).not.toHaveBeenCalled();
});

it('rolls back failed metadata writes and lets the reader retry upload and removal', async () => {
  rows([]);
  render(<DocumentManager />);
  await screen.findByText('No documents uploaded yet');
  const upload = screen.getByRole('button', { name: 'Upload' });
  expect(upload).toBeDisabled();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'transcript' } });
  fireEvent.change(screen.getByLabelText('Choose a file to upload'), { target: { files: [file] } });
  rows(null, new Error('could not save'));
  fireEvent.click(upload);
  await screen.findByText(/could not save/);
  expect(storage.remove).toHaveBeenCalledWith([storage.upload.mock.calls[0][0]]);
  const saved = rows({ id: 'doc', type: 'transcript', name: file.name, file_size: file.size,
    created_at: '2025-10-20', file_path: 'reader/record.pdf' });
  fireEvent.click(upload);
  await screen.findByText(file.name);
  expect(saved.insert).toHaveBeenCalledWith(expect.objectContaining({ type: 'transcript', user_id: owner.id }));
  storage.createSignedUrl.mockResolvedValueOnce({ error: new Error('expired') });
  fireEvent.click(screen.getByTitle('Download'));
  await screen.findByText(/expired/);
  expect(storage.createSignedUrl).toHaveBeenCalledWith('reader/record.pdf', 60, { download: file.name });
  storage.remove.mockResolvedValueOnce({ error: new Error('offline') });
  fireEvent.click(screen.getByTitle('Delete'));
  await screen.findByText(/offline/);
  expect(screen.getByText(file.name)).toBeVisible();
  const deletion = rows(null);
  fireEvent.click(screen.getByTitle('Delete'));
  await screen.findByText('No documents uploaded yet');
  expect(deletion.eq).toHaveBeenCalledWith('id', 'doc');
});

it('keeps unsaved account details after a rejected update and retries for the same owner', async () => {
  const alert = vi.fn();
  vi.stubGlobal('alert', alert);
  const lookup = rows({ username: 'Reader', website: null });
  render(<Account session={{ user: owner }} />);
  const name = await screen.findByDisplayValue('Reader');
  expect(lookup.eq).toHaveBeenCalledWith('id', owner.id);
  expect(screen.getByDisplayValue(owner.email)).toBeDisabled();
  const website = 'https://example.test/reader';
  fireEvent.change(name, { target: { value: 'Author' } });
  fireEvent.change(screen.getByLabelText('Website'), { target: { value: website } });
  rows(null, new Error('write denied'));
  fireEvent.click(screen.getByRole('button', { name: 'Update' }));
  const retry = await screen.findByRole('button', { name: 'Update' });
  expect(alert).toHaveBeenCalledWith('write denied');
  expect(name).toHaveValue('Author');
  const saved = rows(null);
  fireEvent.click(retry);
  await screen.findByRole('button', { name: 'Update' });
  expect(saved.upsert).toHaveBeenCalledWith({ id: owner.id, username: 'Author', website, updated_at: expect.any(Date) });
  expect(alert).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
  expect(db.auth.signOut).toHaveBeenCalledOnce();
});
