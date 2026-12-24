import { useCallback, useEffect, useMemo, useState } from 'react';
import { countTerms, type ResumeMatch } from '../../../supabase/functions/_shared/resume-match';
import {
  assemble,
  categories,
  emptyLibrary,
  loadLibrary,
  mergeLibrary,
  persist,
  reviewLibrary,
  type Achievement,
  type Library,
  type RoleProfile,
} from './store';
import { ExcerptPrompt } from './Context';
import { button, input, primary, card, download, useRead } from './ui';

export function parseLines(text: string, organization: string): Achievement[] {
  let category: Achievement['category'] = 'Employment';
  const entries: Achievement[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const label = line.toLowerCase().replace(/:$/, '');
    const heading = categories.find((key) => key.toLowerCase() === label);
    if (heading || label === 'experience') category = heading ?? 'Employment';
    else entries.push({ id: crypto.randomUUID(), organization, category, source: line, wording: line, skills: [] });
  }
  return entries;
}

type Editor = { entry: Achievement; change: (next: Achievement) => void };
function Entry({ entry, change }: Readonly<Editor>) {
  return (
    <div className={card}>
      <p className="whitespace-pre-wrap text-gray-600">Source · {entry.source}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>
          <span>Category</span>
          <select
            className={input}
            value={entry.category}
            onChange={(e) => change({ ...entry, category: e.target.value as Achievement['category'] })}
          >
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Employer or project</span>
          <input
            className={input}
            value={entry.organization}
            onChange={(e) => change({ ...entry, organization: e.target.value })}
          />
        </label>
        <label>
          <span>Skills, comma separated</span>
          <input
            key={entry.id}
            className={input}
            defaultValue={entry.skills.join(', ')}
            onChange={(e) =>
              change({
                ...entry,
                skills: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
        <label>
          <span>Verified impact (optional)</span>
          <input
            className={input}
            value={entry.impact ?? ''}
            onChange={(e) => change({ ...entry, impact: e.target.value || undefined })}
          />
        </label>
      </div>
      <label>
        <span>Approved wording</span>
        <textarea
          className={input}
          value={entry.wording}
          onChange={(e) => change({ ...entry, wording: e.target.value })}
        />
      </label>
    </div>
  );
}
interface DraftProps {
  resume: string;
  job: string;
  analysis: ResumeMatch | null;
  replace: (text: string, role?: string) => void;
  role?: string;
  dirty?: boolean;
}
interface Changes {
  library: Library;
  save: (next: Library) => Promise<void>;
}
function ImportReview({ library, save, resume }: Readonly<Changes & { resume: string }>) {
  const [text, setText] = useState(resume);
  const [organization, setOrganization] = useState('');
  const [proposal, setProposal] = useState<Library>();
  const [error, setError] = useState('');
  function preview(json: boolean) {
    setError('');
    try {
      const next = json
        ? reviewLibrary(JSON.parse(text))
        : { ...emptyLibrary, entries: parseLines(text, organization) };
      if (!next.entries.length || next.entries.length > 500) throw new Error('Use 1–500 entries per import.');
      setProposal(next);
    } catch {
      setError('Review the input format and use 1–500 entries.');
    }
  }
  async function accept() {
    if (!proposal) return;
    try {
      const next = mergeLibrary(library, reviewLibrary(proposal));
      if (next.entries.length === library.entries.length && next.profiles.length === library.profiles.length) {
        setError('These items are already in your library.');
        return;
      }
      await save(next);
      setProposal(undefined);
    } catch {
      setError('Check each employer or project, wording and profile selection. Existing entries are preserved.');
    }
  }
  return (
    <div className="space-y-3">
      {error && <p role="alert">{error}</p>}
      {proposal ? (
        <>
          <p>Check each source and remove unrelated lines. Matching sources at the same employer are skipped.</p>
          {proposal.entries.map((entry) => (
            <div key={entry.id}>
              <Entry
                entry={entry}
                change={(next) =>
                  setProposal({ ...proposal, entries: proposal.entries.map((e) => (e.id === entry.id ? next : e)) })
                }
              />
              <button
                className={button}
                onClick={() => setProposal({ ...proposal, entries: proposal.entries.filter((e) => e.id !== entry.id) })}
              >
                Exclude line
              </button>
            </div>
          ))}
          {proposal.profiles.map((p) => (
            <p key={p.id}>
              {p.name} · {p.entries.map((id) => proposal.entries.find((e) => e.id === id)?.wording).join(' / ')}
            </p>
          ))}
          <button className={primary} disabled={!proposal.entries.length} onClick={() => void accept()}>
            Approve and add to library
          </button>
          <button
            className={button}
            onClick={() => {
              setProposal(undefined);
              setError('');
            }}
          >
            Cancel review
          </button>
        </>
      ) : (
        <>
          <label>
            <span>Employer or project for these entries</span>
            <input className={input} value={organization} onChange={(e) => setOrganization(e.target.value)} />
          </label>
          <label>
            <span>Open career JSON for review</span>
            <input
              type="file"
              className={input}
              accept=".json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 2000000) {
                  setError('Choose a library up to 2 MB.');
                  return;
                }
                void file
                  .text()
                  .then((value) => {
                    setText(value);
                    setError('');
                  })
                  .catch(() => setError('Could not read the selected file.'));
              }}
            />
          </label>
          <label>
            <span>Resume lines or career JSON</span>
            <textarea className={input} rows={5} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className={button} onClick={() => setText(resume)}>
              Use current draft
            </button>
            <button className={button} onClick={() => preview(false)}>
              Review lines
            </button>
            <button className={button} onClick={() => preview(true)}>
              Review JSON
            </button>
            <button
              className={button}
              onClick={() =>
                download(new Blob([JSON.stringify(library, null, 2)], { type: 'application/json' }), 'career-v1.json')
              }
            >
              Export career JSON
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Profiles({ library, save, replace }: Readonly<Changes & Pick<DraftProps, 'replace'>>) {
  const [profile, setProfile] = useState<RoleProfile>({ id: '', name: '', entries: [] });
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  function change(next: RoleProfile) {
    setProfile(next);
    setPreview('');
    setError('');
  }
  function move(index: number, step: number) {
    const entries = [...profile.entries];
    entries.splice(index + step, 0, ...entries.splice(index, 1));
    change({ ...profile, entries });
  }
  function build() {
    try {
      setPreview(assemble(library, profile));
    } catch {
      setError('Select achievements totaling 1–20,000 characters.');
    }
  }
  async function saveRole() {
    const next = { ...profile, id: profile.id || crypto.randomUUID() };
    await save({ ...library, profiles: [...library.profiles.filter((p) => p.id !== next.id), next] });
    change(next);
  }
  return (
    <div className="space-y-3">
      <label>
        <span>Role profile</span>
        <select
          className={input}
          value={profile.id}
          onChange={(e) =>
            change(library.profiles.find((p) => p.id === e.target.value) ?? { id: '', name: '', entries: [] })
          }
        >
          <option value="">New role profile</option>
          {library.profiles.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Role name</span>
        <input
          className={input}
          maxLength={120}
          value={profile.name}
          onChange={(e) => change({ ...profile, name: e.target.value })}
        />
      </label>
      {library.entries.map((item) => (
        <label key={item.id} className="block">
          <input
            type="checkbox"
            checked={profile.entries.includes(item.id)}
            onChange={(e) =>
              change({
                ...profile,
                entries: e.target.checked
                  ? [...profile.entries, item.id]
                  : profile.entries.filter((id) => id !== item.id),
              })
            }
          />{' '}
          {item.organization} · {item.wording}
        </label>
      ))}
      {profile.entries.map((id, index) => (
        <div className="flex items-center gap-2" key={id}>
          <span className="flex-1">
            {index + 1}. {library.entries.find((e) => e.id === id)?.wording}
          </span>
          <button className={button} disabled={!index} onClick={() => move(index, -1)}>
            Up
          </button>
          <button className={button} disabled={index + 1 === profile.entries.length} onClick={() => move(index, 1)}>
            Down
          </button>
        </div>
      ))}
      <button
        className={button}
        disabled={!profile.name.trim() || !profile.entries.length}
        onClick={() => void saveRole().catch(() => undefined)}
      >
        Save role profile
      </button>
      <button className={button} disabled={!profile.name.trim()} onClick={build}>
        Assemble preview
      </button>
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <label>
            <span>Editable role preview</span>
            <textarea
              className={input}
              rows={6}
              value={preview}
              maxLength={20000}
              onChange={(e) => setPreview(e.target.value)}
            />
          </label>
          <button className={primary} onClick={() => replace(preview, profile.name)}>
            Use preview as draft
          </button>
        </>
      )}
    </div>
  );
}

//= openspec/changes/connect-career-workflows/specs/career-workflows/spec.md#requirement-evidence-review
//# ResumeGPT SHALL distinguish draft, library and unsupported requirements and allow reviewed additions and undo locally.
function evidenceIndex(resume: string, entries: Achievement[]) {
  const draft = new Map<string, string>();
  for (const line of resume.split('\n')) {
    for (const term of countTerms(line).keys()) if (!draft.has(term)) draft.set(term, line);
  }
  const approved = new Map<string, Achievement[]>();
  for (const item of entries) {
    const words = countTerms([item.wording, ...item.skills, item.impact].join(' '));
    for (const term of words.keys()) {
      const matches = approved.get(term) ?? [];
      matches.push(item);
      approved.set(term, matches);
    }
  }
  return { draft, approved };
}

function Evidence({ library, resume, job, analysis, replace, role }: Readonly<DraftProps & { library: Library }>) {
  const [addition, setAddition] = useState<{ resume: string; job: string; text: string }>();
  const pending = addition?.resume === resume && addition.job === job ? addition.text : '';
  const setPending = (text: string) => setAddition({ resume, job, text });
  useEffect(() => {
    setAddition(undefined);
  }, [resume, job, library]);
  const [undo, setUndo] = useState<{ before: string; after: string; job: string }>();
  const { draft, approved } = useMemo(() => evidenceIndex(resume, library.entries), [resume, library]);
  if (!analysis) return <p>Analyze a match first to compare your draft with approved evidence.</p>;
  const after = [resume, pending.trim()].filter(Boolean).join('\n');
  return (
    <div className="space-y-3">
      <p>Local keyword evidence only. Check what each line actually supports.</p>
      {analysis.matchedKeywords.map((term) => (
        <details key={term}>
          <summary>{term} · In draft</summary>
          {draft.get(term)}
        </details>
      ))}
      {analysis.missingKeywords.map((term) => {
        const matches = approved.get(term) ?? [];
        if (!matches.length)
          return (
            <p key={term}>
              {term} · No verified evidence. Have you used {term}?
            </p>
          );
        return (
          <details key={term}>
            <summary>{term} · Available in library</summary>
            {matches.map((item) => (
              <div key={item.id} className={card}>
                <p>
                  {item.organization} · Source · {item.source}
                </p>
                <p>{item.wording}</p>
                <ExcerptPrompt
                  task="Review the fit of this achievement against the selected requirement. Ask about gaps."
                  role="Resume review"
                  resume={item.wording}
                  description={term}
                />
                <button
                  className={button}
                  onClick={() => setPending([item.wording, item.impact].filter(Boolean).join(' — '))}
                >
                  Add to draft
                </button>
              </div>
            ))}
          </details>
        );
      })}
      {pending && (
        <div className={card}>
          <p>Before</p>
          <pre className="whitespace-pre-wrap">{resume}</pre>
          <label>
            <span>Edit addition</span>
            <textarea className={input} value={pending} onChange={(e) => setPending(e.target.value)} />
          </label>
          <p>After</p>
          <pre className="whitespace-pre-wrap">{after}</pre>
          <button
            className={primary}
            disabled={after.length > 20000 || !pending.trim()}
            onClick={() => {
              setUndo({ before: resume, after, job });
              setPending('');
              replace(after, role);
            }}
          >
            Accept addition
          </button>
          <button className={button} onClick={() => setPending('')}>
            Reject
          </button>
        </div>
      )}
      {undo?.after === resume && undo.job === job && (
        <button
          className={button}
          onClick={() => {
            replace(undo.before, role);
            setUndo(undefined);
          }}
        >
          Undo addition
        </button>
      )}
    </div>
  );
}

export function CareerLibrary(props: Readonly<DraftProps & { owner: string }>) {
  const { owner } = props;
  const { value, setValue, error } = useRead(useCallback(() => loadLibrary(owner), [owner]));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [edit, setEdit] = useState<Achievement>();
  if (!value) return <p>{error || 'Opening library…'}</p>;
  const library = value.content;
  const save = async (next: Library) => {
    setBusy(true);
    try {
      setValue(await persist(owner, value.revision, next));
      setNotice('Saved to your private library.');
      setEdit(undefined);
    } catch (cause) {
      setNotice('Unable to save. Check your entries or reload for the latest revision.');
      throw cause;
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <output>{notice}</output>
      <details>
        <summary>Import and export</summary>
        <ImportReview library={library} resume={props.resume} save={save} />
      </details>
      <details>
        <summary>Approved achievements ({library.entries.length})</summary>
        {library.entries.map((item) => (
          <div key={item.id} className="my-2">
            {edit?.id === item.id ? (
              <>
                <Entry entry={edit} change={setEdit} />
                <button
                  className={button}
                  onClick={() =>
                    void save({ ...library, entries: library.entries.map((e) => (e.id === edit.id ? edit : e)) }).catch(
                      () => undefined,
                    )
                  }
                >
                  Save achievement
                </button>
                <button className={button} onClick={() => setEdit(undefined)}>
                  Cancel edit
                </button>
              </>
            ) : (
              <button className={button} onClick={() => setEdit(item)}>
                {item.organization} · {item.wording} · Edit
              </button>
            )}
          </div>
        ))}
      </details>
      <details>
        <summary>Role profiles</summary>
        <Profiles
          key={value.revision}
          library={library}
          save={save}
          replace={(text, role) => {
            if (!props.dirty || window.confirm('Replace unsaved edits with this preview?')) props.replace(text, role);
          }}
        />
      </details>
      <details open>
        <summary>Requirement evidence</summary>
        <Evidence {...props} library={library} />
      </details>
    </fieldset>
  );
}
