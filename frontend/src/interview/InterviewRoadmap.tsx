import { recordUsage } from '../career/usage';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Clock3 } from 'lucide-react';
import { problems, topicLabels, type Problem, type Topic } from './catalog';

const tracks = {
  engineering: 'Software engineering',
  systems: 'Backend and infrastructure',
  data: 'Data and analytics',
  leadership: 'Engineering leadership',
};
type Track = keyof typeof tracks;
const priorities: Record<Track, Topic[]> = {
  engineering: ['coding', 'coding', 'system-design', 'behavioral', 'sql'],
  systems: ['system-design', 'coding', 'system-design', 'sql', 'behavioral'],
  data: ['sql', 'coding', 'sql', 'system-design', 'behavioral'],
  leadership: ['behavioral', 'system-design', 'behavioral', 'coding', 'sql'],
};
const budgets = [30, 45, 60, 90];
const prefix = 'offerplus.practice.v1.';
const checkbox = 'size-5 shrink-0 rounded accent-[#861F41]';
const control = 'mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-base text-gray-900';

function read(key: string) {
  try {
    return localStorage.getItem(prefix + key);
  } catch {
    return null;
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(prefix + key, value);
    return true;
  } catch {
    return false;
  }
}

function trackFrom(value: string | null): Track | undefined {
  return value && Object.keys(tracks).includes(value) ? value as Track : undefined;
}

function readProgress() {
  const slugs = read('completed')?.split(',') ?? [];
  return new Set(problems.filter(p => slugs.includes(p.slug)).map(p => p.slug));
}

function useProgress() {
  const [done, setDone] = useState(readProgress);
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (!event.key || event.key === prefix + 'completed') setDone(readProgress());
    }
    globalThis.addEventListener('storage', sync);
    return () => globalThis.removeEventListener('storage', sync);
  }, []);
  function toggle(slug: string) {
    const next = new Set(done);
    if (next.has(slug)) next.delete(slug);
    else {
      next.add(slug);
      void recordUsage('interview.complete');
    }
    setDone(next);
    setSaved(save('completed', [...next].join(',')));
  }
  return { done, toggle, saved };
}

export function PracticeCompletion({ problem }: Readonly<{ problem: Problem }>) {
  const { done, toggle, saved } = useProgress();
  return (
    <div>
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 font-medium text-gray-900">
        <input type="checkbox" className={checkbox} checked={done.has(problem.slug)}
          onChange={() => toggle(problem.slug)} />
        <span>Completed on this device</span>
      </label>
      {!saved && <p role="alert">Progress could not be saved on this device.</p>}
    </div>
  );
}

type Session = { items: Problem[]; minutes: number };

// Interleave topics so each role practises its priority more than once per cycle.
function schedule(track: Track, budget: number) {
  const rank = { Easy: 0, Medium: 1, Hard: 2 };
  const pending = [...problems].sort((a, b) => rank[a.difficulty] - rank[b.difficulty]);
  const sessions: Session[] = [];
  while (pending.length) {
    const start = pending.length;
    for (const topic of priorities[track]) {
      const index = pending.findIndex(p => p.topic === topic);
      if (index < 0) continue;
      const [item] = pending.splice(index, 1);
      const current = sessions[sessions.length - 1];
      if (!current || current.minutes + item.minutes > budget) {
        sessions.push({ items: [item], minutes: item.minutes });
      } else {
        current.items.push(item);
        current.minutes += item.minutes;
      }
    }
    if (pending.length === start) break;
  }
  return sessions;
}

type SessionProps = {
  session: Session;
  number: number;
  done: ReadonlySet<string>;
  toggle: (slug: string) => void;
};

function SessionCard({ session, number, done, toggle }: Readonly<SessionProps>) {
  return (
    <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
      <header className="flex items-center justify-between bg-gray-50 px-5 py-3">
        <h2 className="font-semibold">Session {number}</h2>
        <span className="inline-flex items-center gap-2 text-sm text-gray-600">
          <Clock3 className="size-4" aria-hidden="true" /> {session.minutes} min
        </span>
      </header>
      <ul className="divide-y divide-gray-200">
        {session.items.map(item => (
          <li key={item.slug} className="flex items-center gap-2 px-3 py-2">
            <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
              <input type="checkbox" className={checkbox} checked={done.has(item.slug)}
                onChange={() => toggle(item.slug)} aria-label={`Completed ${item.title}`} />
            </label>
            <div className="min-w-0 py-1">
              <Link to={`/interview/problems/${item.slug}`} className="font-semibold text-[#861F41] hover:underline">
                {item.title}
              </Link>
              <p className="text-sm text-gray-600">{topicLabels[item.topic]} · {item.difficulty} · {item.minutes} min</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-private-roadmap
//# Users SHALL be able to plan and track practice locally without publishing application details.
export default function InterviewRoadmap() {
  const [params, setParams] = useSearchParams();
  const [preferred, setPreferred] = useState<Track>(() => trackFrom(read('track')) ?? 'engineering');
  const track = trackFrom(params.get('track')) ?? preferred;
  const [budget, setBudget] = useState(() => {
    const minutes = Number(read('minutes'));
    return budgets.includes(minutes) ? minutes : 45;
  });
  const [settingsSaved, setSettingsSaved] = useState(true);
  const { done, toggle, saved } = useProgress();
  const sessions = schedule(track, budget);
  const next = sessions.flatMap(s => s.items).find(item => !done.has(item.slug));

  function selectTrack(value: string) {
    const selected = trackFrom(value);
    if (!selected) return;
    setPreferred(selected);
    setSettingsSaved(save('track', selected));
    setParams({ track: selected }, { replace: true });
  }

  function selectBudget(minutes: number) {
    if (!budgets.includes(minutes)) return;
    setBudget(minutes);
    setSettingsSaved(save('minutes', String(minutes)));
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 text-gray-900">
      <Link to="/interview" className="inline-flex items-center gap-2 text-sm font-medium text-[#861F41] hover:underline">
        <ArrowLeft className="size-4" aria-hidden="true" /> All exercises
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Interview roadmap</h1>
      <div className="space-y-5 rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
        <div className="grid gap-4 text-sm font-medium sm:grid-cols-[2fr_1fr]">
          <label><span>Role focus</span>
            <select className={control} value={track} onChange={e => selectTrack(e.target.value)}>
              {Object.entries(tracks).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label><span>Time per session</span>
            <select className={control} value={budget} onChange={e => selectBudget(Number(e.target.value))}>
              {budgets.map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
            </select>
          </label>
        </div>
        <div>
          <p className="flex flex-wrap justify-between gap-2 text-sm font-medium">
            <output>{done.size} of {problems.length} completed</output>
            <span>{sessions.length} sessions</span>
          </p>
          <progress aria-label="Practice progress" value={done.size} max={problems.length}
            className="h-2 w-full overflow-hidden rounded-full accent-[#861F41]" />
          {sessions.some(s => s.minutes > budget) && (
            <p className="mt-1 text-sm text-gray-600">Longer exercises have a session of their own and may exceed your target.</p>
          )}
        </div>
        {next ? (
          <Link to={`/interview/problems/${next.slug}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#861F41] px-4 py-2 text-sm font-semibold text-white hover:bg-[#621531]">
            <span>Next up · {next.title}</span><ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : <p className="font-medium text-green-800">All exercises complete. Uncheck any exercise to revisit it.</p>}
        <p className="text-sm text-gray-600">Progress and preferences stay in this browser. Anyone using this browser profile can see them.</p>
        {(!saved || !settingsSaved) && <p role="alert">Changes could not be saved on this device.</p>}
      </div>
      {sessions.map((session, i) => (
        <SessionCard key={session.items[0].slug} session={session} number={i + 1} done={done} toggle={toggle} />
      ))}
    </div>
  );
}
