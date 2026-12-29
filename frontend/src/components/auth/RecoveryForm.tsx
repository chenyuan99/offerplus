import type { FormEvent } from 'react';

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]';

export function RecoveryForm({ busy, error, onSubmit, onCancel }: Readonly<{
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}>) {
  return <form className="auth-choices space-y-4" method="post" onSubmit={onSubmit}>
    {['password', 'confirmation'].map(name => <label key={name} className="block text-sm font-medium">
      {name === 'password' ? 'New password' : 'Confirm new password'}
      <input name={name} type="password" required autoComplete="new-password" disabled={busy}
        className={'mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 ' + focus} />
    </label>)}
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <span className="sr-only" aria-live="polite">{busy ? 'Updating password…' : ''}</span>
    <button type="submit" aria-disabled={busy} aria-busy={busy}
      className={'min-h-11 w-full rounded-md bg-[#861F41] px-3 py-2 text-white hover:bg-[#621531] ' + focus}>
      {busy ? 'Updating password…' : 'Update password'}
    </button>
    <button type="button" disabled={busy} className={'min-h-11 text-[#861F41] underline ' + focus}
      onClick={onCancel}>Cancel</button>
  </form>;
}
