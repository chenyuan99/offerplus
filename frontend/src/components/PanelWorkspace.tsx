import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { confirmedFile } from '../career/confirmedFile';
import { panelEvidence } from '../career/panelEvidence';
import { loadLibrary, type Achievement } from '../career/store';
import { card, primary } from '../career/ui';
import { supabase } from '../lib/supabase';
import type { Opportunity } from '../services/resumeOpportunity';
import type { ResumeVersion } from '../services/resumeVersions';
import type { PanelSummary, WorkspaceAction } from '../services/panelSummary';

type Message = { type: string; request?: string; grantId?: string; action?: WorkspaceAction; eventId?: string };
interface Port {
  onMessage: { addListener(callback: (message: Message) => void): void };
  onDisconnect: { addListener(callback: () => void): void };
  postMessage(message: unknown): void;
  disconnect(): void;
}
type Runtime = { connect(id: string, options: { name: string }): Port; lastError?: unknown };
function chromeRuntime() {
  return (globalThis as typeof globalThis & { chrome?: { runtime?: Runtime } }).chrome?.runtime;
}

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-mounted-workspace
//# The panel SHALL open preview, version choice and tailoring in the same mounted workspace without discarding draft text, RenderCV source or the exact version identity.
function focusAction(action: WorkspaceAction, eventId: string | undefined, inspect: Props['inspect']) {
  if (action === 'original' && eventId) inspect({ event: eventId });
  const ids = {
    preview: 'panel-preview',
    evidence: 'panel-evidence',
    history: 'resume-history',
    original: 'resume-history',
    switch: 'saved-resume-version',
    tailor: 'job-description',
  };
  const target = document.getElementById(ids[action]);
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  if ((action === 'history' || action === 'original') && target.getAttribute('aria-expanded') === 'false')
    target.click();
  target.scrollIntoView({ block: 'center' });
  (target.querySelector('summary') ?? target).focus();
}

type Props = {
  client: string;
  job: Opportunity;
  owner: string;
  selected?: ResumeVersion;
  linked: string | null;
  versions: ResumeVersion[];
  confirmation?: string | null;
  inspect: (request: { event: string }) => void;
  text: string;
  yaml?: string;
  description: string;
  revision: number;
};
const failed = 'Could not verify this job and account. Check both tabs, reconnect if needed and try again.';

export function PanelWorkspace({
  client,
  job,
  owner,
  selected,
  linked,
  versions,
  confirmation,
  inspect,
  text,
  yaml,
  description,
  revision,
}: Readonly<Props>) {
  const [entries, setEntries] = useState<Achievement[]>([]);
  const [libraryError, setLibraryError] = useState(false);
  const evidence = useMemo(() => panelEvidence(text, description, entries), [text, description, entries]);
  const [status, setStatus] = useState('');
  const [connected, setConnected] = useState(false);
  const share = useRef<() => void>(() => {});
  const port = useRef<Port | null>(null);
  const pending = useRef<string | undefined>(undefined);
  const [working, setWorking] = useState(false);
  const consent = useRef<HTMLButtonElement>(null);
  const handle = useRef<(message: Message) => Promise<void>>(async () => {});
  const label = selected?.name ?? 'Editable draft';
  useEffect(() => {
    let live = true;
    void loadLibrary(owner)
      .then((data) => {
        if (live) setEntries(data.content.entries);
      })
      .catch(() => {
        if (live) setLibraryError(true);
      });
    return () => {
      live = false;
    };
  }, [owner]);

  useLayoutEffect(() => {
    const uri = location.href;
    const labelFor = (id: string | null) =>
      id ? (versions.find((v) => v.id === id)?.name ?? 'Saved version') : null;
    handle.current = async ({ type, request, grantId, action, eventId }) => {
      const current = () => request && pending.current === request && location.href === uri;
      if (action && type === 'focus') {
        focusAction(action, eventId, inspect);
        return;
      }
      if (!current()) return;
      if (type === 'error' || !grantId) throw new Error(failed);
      const verify = async () => {
        const { data, error } = await supabase.rpc('verify_chrome_panel', {
          p_owner: owner,
          p_grant: grantId,
          p_redirect: 'https://' + client + '.chromiumapp.org/offerplus',
          p_application: job.applicationId,
          p_saved: job.savedJobId,
        });
        if (error || data !== true) throw new Error(failed);
      };
      if (type === 'verify') {
        await verify();
        if (current()) port.current?.postMessage({ type: 'ready', request });
        return;
      }
      if (type === 'read') {
        const file = job.applicationId ? await confirmedFile(owner, job.applicationId) : null;
        await verify();
        if (!current()) return;
        const summary: PanelSummary = {
          selected: selected?.id ?? null,
          label,
          linked,
          linkedName: labelFor(linked),
          confirmedName: file?.name ?? labelFor(file?.versionId ?? null),
          sentDate: file?.date ?? null,
          confirmed: file?.id ?? null,
          confirmedVersion: file?.versionId ?? null,
          coverage: evidence?.coverage ?? null,
          groups:
            evidence?.groups.map(({ category, matched, missing, library }) => ({
              category,
              matched,
              missing,
              library,
            })) ?? [],
        };
        port.current?.postMessage({ type: 'summary', summary, request });
        pending.current = undefined;
        setStatus('');
        setWorking(false);
      }
    };
    return () => {
      pending.current = undefined;
      setWorking(false);
      port.current?.postMessage({ type: 'invalidate' });
    };
  }, [
    inspect,
    owner,
    client,
    job,
    label,
    linked,
    versions,
    confirmation,
    selected,
    text,
    yaml,
    description,
    evidence,
    revision,
  ]);

  useEffect(() => {
    const runtime = chromeRuntime();
    if (!runtime) return;
    const channel = runtime.connect(client, { name: 'resume-panel' });
    port.current = channel;
    const stop = () => {
      if (port.current !== channel) return;
      pending.current = undefined;
      port.current = null;
      setConnected(false);
      setStatus('Panel disconnected. Your work stays here. Reopen the job from Chrome to pair again.');
    };
    const close = () => {
      stop();
      channel.disconnect();
    };
    channel.onDisconnect.addListener(() => {
      // Chrome exposes a connection error only for the lifetime of this callback.
      if (runtime.lastError && port.current === channel) setWorking(false);
      stop();
    });
    channel.onMessage.addListener((message) => {
      if (port.current !== channel) return;
      if (message.type === 'paired') {
        setConnected(true);
        setStatus('');
        requestAnimationFrame(() => {
          consent.current?.scrollIntoView({ block: 'center' });
          consent.current?.focus();
        });
        return;
      }
      void handle.current(message).catch(() => {
        if (message.request && pending.current === message.request) {
          pending.current = undefined;
          setWorking(false);
          setStatus(failed);
          port.current?.postMessage({ type: 'invalidate' });
        }
      });
    });
    share.current = () => {
      const request = crypto.randomUUID();
      pending.current = request;
      setStatus('');
      setWorking(true);
      channel.postMessage({ type: 'request', request });
      setTimeout(() => {
        if (pending.current === request) {
          pending.current = undefined;
          setWorking(false);
          setStatus(failed);
          port.current?.postMessage({ type: 'invalidate' });
        }
      }, 30000);
    };
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('pagehide', close);
      close();
    };
  }, [client, owner, job]);

  return (
    <section className={card} aria-label="Chrome side panel">
      <h3 className="font-semibold text-[#861F41]">
        Return to {job.title} · {job.company}
      </h3>
      <details id="panel-preview">
        <summary className="cursor-pointer font-medium">
          Working version · {label} {selected && ' · ' + selected.id.slice(0, 8)}
        </summary>
        <pre className="mt-2 whitespace-pre-wrap font-sans">
          {text || 'Select a saved version or enter your resume.'}
        </pre>
        {yaml !== undefined && (
          <details>
            <summary>RenderCV source</summary>
            <pre className="whitespace-pre-wrap">{yaml}</pre>
          </details>
        )}
      </details>
      <details id="panel-evidence">
        <summary className="cursor-pointer font-medium">
          Requirements and evidence{evidence && ' · ' + evidence.coverage + '% keyword coverage'}
        </summary>
        <p>Keywords compare this draft with the job description. Check each source before using it.</p>
        {!evidence && <p>Add resume text and a job description to compare keywords.</p>}
        {libraryError && <p>Library unavailable. Showing draft evidence only.</p>}
        {evidence?.groups.map((group) => (
          <section key={group.category} className="mt-3 space-y-1">
            <h4 className="font-semibold">{group.category}</h4>
            {group.items.map((item) => (
              <p key={item.term}>
                <strong>{item.term}</strong> · {item.matched ? 'Matched' : 'Missing'}
                {' — '}
                {item.line ??
                  (item.source
                    ? 'Library · ' + item.source.organization + ' · ' + item.source.source
                    : 'No evidence found')}
              </p>
            ))}
          </section>
        ))}
      </details>
      <p>
        Share the working, linked and confirmed version names and IDs, the sent date and event ID, keyword coverage
        and counts with the open OfferPlus panel. Text, evidence, filenames and files stay here.
      </p>
      <button
        ref={consent}
        className={primary}
        disabled={!connected}
        type="button"
        onClick={() => share.current()}
      >
        Share summary and return to job
      </button>
      <output className="block">{working ? 'Checking the job and your account…' : status}</output>
    </section>
  );
}
