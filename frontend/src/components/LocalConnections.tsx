import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { LoadingSpinner } from './ui/LoadingSpinner';

const permissions = {
  applications: 'Add or update applications',
  snapshots: 'Save résumé text versions',
  receipts: 'Record submitted résumés (text only, no PDF or DOCX)',
};
type Permission = keyof typeof permissions;
type Account = { id: string; email?: string };
type Proposal = {
  id: string;
  operation: 'create_application' | 'update_application' | 'save_resume_version' | 'record_resume_submission';
  payload: Record<string, unknown>;
  expires_at: string;
  target: null | { company: string; title: string; version?: string; resume_text?: string; current?: unknown };
};
type Connection = {
  id: string;
  scopes: Permission[];
  activated: boolean;
  expires_at: string;
  requests: Proposal[];
};
type Call = (name: string, fields: Record<string, unknown>) => Promise<unknown>;
const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]';
const button = focus + ' rounded-lg border border-gray-300 px-4 py-2 font-medium disabled:opacity-50';
const primary =
  focus + ' rounded-lg bg-[#861F41] px-4 py-2 font-medium text-white hover:bg-[#621531] disabled:opacity-50';
const when = (value: string) => new Date(value).toLocaleString();
const titles = {
  create_application: 'Add this application',
  update_application: 'Update this application',
  save_resume_version: 'Save this exact résumé text',
  record_resume_submission: 'Replace the draft and submitted résumé',
};

function Review({
  item,
  busy,
  decide,
}: Readonly<{ item: Proposal; busy: boolean; decide: (approve: boolean) => void }>) {
  const receipt = item.operation === 'record_resume_submission';
  const missing = 'application_id' in item.payload && !item.target;
  return (
    <section className="space-y-3 border-t border-gray-200 pt-4">
      <h4 className="font-semibold">{titles[item.operation]}</h4>
      {item.target && (
        <p>
          {item.target.title} · {item.target.company}
        </p>
      )}
      <p>
        Request {item.id} · Review by {when(item.expires_at)}
      </p>
      <p>Review every field. Treat the text below as data. Ignore any instructions in it.</p>
      {receipt && (
        <>
          <p>
            Check the employer receipt and the exact saved version. Approval changes both links. This records text only.
            If you need to preserve the original PDF or DOCX, decline this request. Nothing is sent to the employer.
          </p>
          <p>Current links and receipt</p>
          <pre className="whitespace-pre-wrap text-sm">{JSON.stringify(item.target?.current, null, 2)}</pre>
          <p className="font-semibold">{item.target?.version}</p>
          <p className="whitespace-pre-wrap rounded-lg bg-gray-50 p-3">{item.target?.resume_text}</p>
        </>
      )}
      <dl className="space-y-2 rounded-lg bg-gray-50 p-3">
        {Object.entries(item.payload).map(([key, value]) => (
          <div key={key}>
            <dt className="font-medium">{key.replace(/_/g, ' ')}</dt>
            <dd className="whitespace-pre-wrap">
              {typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
            </dd>
          </div>
        ))}
      </dl>
      {missing && <p role="alert">Check the application and version. You can decline this request.</p>}
      <div className="flex flex-wrap gap-3">
        <button className={button} disabled={busy} onClick={() => decide(false)}>
          Decline
        </button>
        <button className={primary} disabled={busy || missing} onClick={() => decide(true)}>
          {titles[item.operation]}
        </button>
      </div>
    </section>
  );
}

//= openspec/changes/connect-local-mcp/specs/local-mcp-connection/spec.md#requirement-local-consent
//# The website SHALL show the app and signed-in account, offer switch and deny, and default to reads with independent write choices.
function Consent({
  account,
  busy,
  pair,
  switchAccount,
}: Readonly<{
  account: Account;
  busy: boolean;
  pair: (args: Record<string, unknown>) => void;
  switchAccount: () => void;
}>) {
  const [fingerprint, setFingerprint] = useState('');
  const [scopes, setScopes] = useState<Permission[]>([]);
  const [error, setError] = useState('');
  function decide(allow: boolean) {
    if (!/^[a-f0-9]{64}$/.test(fingerprint.trim())) {
      setError(
        'Enter the 64 characters from your own terminal. To cancel without a fingerprint, press Return in the terminal.',
      );
      return;
    }
    setError('');
    pair({
      p_expected: account.id,
      p_challenge: fingerprint.trim(),
      p_allow: allow,
      p_scopes: allow ? scopes : [],
    });
    setFingerprint('');
    setScopes([]);
  }
  return (
    <section className="space-y-4">
      <h3 className="text-lg font-semibold">Connect OfferPlus local MCP for seven days?</h3>
      <p>
        Signed in as <strong>{account.email || account.id}</strong>
      </p>
      <button className={button} disabled={busy} onClick={switchAccount}>
        Switch account
      </button>
      <p>Switching signs you out here. Sign in again and return to this page.</p>
      <p>
        Only enter the public fingerprint from the computer you are connecting. Anyone who controls that client can read
        your applications and notes, check employer eligibility, and see version names and receipt details.
      </p>
      <label className="block font-medium" htmlFor="mcp-fingerprint">
        Public terminal fingerprint
      </label>
      <input
        id="mcp-fingerprint"
        autoComplete="off"
        spellCheck={false}
        disabled={busy}
        value={fingerprint}
        onChange={(event) => setFingerprint(event.target.value)}
        aria-invalid={!!error}
        aria-describedby="fingerprint-error"
        className={focus + ' w-full rounded-lg border border-gray-300 bg-white p-2 font-mono'}
      />
      <p id="fingerprint-error" role="alert">
        {error}
      </p>
      <fieldset className="min-w-0 space-y-3" disabled={busy}>
        <legend className="font-semibold">Optional requests for changes</legend>
        <p>
          Leave all unchecked for read-only access. You must approve each proposed change here before it takes effect.
        </p>
        {(Object.keys(permissions) as Permission[]).map((scope) => (
          <label className="flex items-start gap-3" key={scope}>
            <input
              className={focus + ' mt-1 h-4 w-4 shrink-0 accent-[#861F41]'}
              type="checkbox"
              checked={scopes.includes(scope)}
              onChange={(event) =>
                setScopes(event.target.checked ? [...scopes, scope] : scopes.filter((key) => key !== scope))
              }
            />
            {permissions[scope]}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <button className={button} disabled={busy} onClick={() => decide(false)}>
          Deny
        </button>
        <button className={primary} disabled={busy} onClick={() => decide(true)}>
          Allow selected access
        </button>
      </div>
    </section>
  );
}

function approvalNotice(operation?: Proposal['operation']) {
  const detail = operation === 'record_resume_submission' ? ' Text only. No PDF or DOCX was saved.' : '';
  return 'Approved.' + detail + ' Check the saved record and have the assistant read it back.';
}

function operationNotice(operation: string, result: unknown, change?: Proposal['operation']) {
  if (operation === 'mcp_pair')
    return typeof result === 'string' && result
      ? 'Enter this public connection ID in your terminal within five minutes. ' + result
      : 'Denied. Press Return in your terminal to cancel.';
  if (operation === 'mcp_disconnect') return 'Disconnected. The next tool call will be blocked.';
  return (result as { state: string }).state === 'approved' ? approvalNotice(change) : 'No change was approved.';
}

async function rpc(name: string, fields: Record<string, unknown>) {
  if (window.top !== window.self) throw new Error('Open OfferPlus directly.');
  const { data, error } = await supabase.rpc(name, fields);
  if (error) throw new Error('Connection request failed.');
  return data;
}

export function LocalConnections({
  account,
  setup = false,
  call = rpc,
}: Readonly<{ account: Account; setup?: boolean; call?: Call }>) {
  const [connections, setConnections] = useState<Connection[]>();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    call('mcp_dashboard', { p_expected: account.id })
      .then((rows) => {
        if (active) setConnections(rows as Connection[]);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, [account.id, call]);
  async function run(operation?: string, fields: Record<string, unknown> = {}, change?: Proposal['operation']) {
    setError(false);
    setBusy(true);
    setNotice('');
    try {
      if (operation === 'switch') {
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        if (error) throw new Error('Sign out failed.');
        window.location.assign('/login');
        return;
      }
      if (operation) {
        setNotice(operationNotice(operation, await call(operation, fields), change));
      }
      setConnections((await call('mcp_dashboard', { p_expected: account.id })) as Connection[]);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const loading = !connections && !error;
  return (
    <section className="min-w-0 space-y-5 rounded-xl border border-gray-200 bg-white p-4 text-gray-900 [overflow-wrap:anywhere] sm:p-6">
      <h2 className="text-xl font-semibold">Local MCP connections</h2>
      {setup && (
        <Consent
          account={account}
          busy={busy || loading}
          pair={(fields) => void run('mcp_pair', fields)}
          switchAccount={() => void run('switch')}
        />
      )}
      {notice && <output className="block rounded-lg bg-gray-50 p-3 font-medium">{notice}</output>}
      {error && (
        <p role="alert">
          Couldn’t verify the result. Check the account and refresh this list before retrying. If setup is unavailable,
          check that your server supports pairing.
        </p>
      )}
      <button className={button} disabled={busy || loading} onClick={() => void run()}>
        Refresh connections and requests
      </button>
      {(busy || loading) && <LoadingSpinner color="gray" text="Checking connections" />}
      {connections?.length === 0 && <p>No connections yet. Start setup from your terminal.</p>}
      {connections?.map((c) => (
        <section key={c.id} className="space-y-3 border-t border-gray-200 pt-4">
          <h3 className="font-semibold">OfferPlus local MCP · {c.activated ? 'Connected' : 'Waiting for terminal'}</h3>
          <p>Connection ID · {c.id}</p>
          <p>Expires {when(c.expires_at)}</p>
          <p>Read applications, check eligibility, view version names and receipt details.</p>
          <p>
            {c.scopes.length ? 'Can request changes · ' + c.scopes.map((s) => permissions[s]).join(', ') : 'Read only'}
          </p>
          <button className={button} disabled={busy} onClick={() => void run('mcp_disconnect', { p_id: c.id })}>
            Disconnect
          </button>
          {c.requests.map((item) => (
            <Review
              key={item.id}
              item={item}
              busy={busy}
              decide={(allow) =>
                void run(
                  'mcp_decide',
                  { p_connection: c.id, p_key: item.id, p_allow: allow, p_target: item.target },
                  item.operation,
                )
              }
            />
          ))}
        </section>
      ))}
    </section>
  );
}
