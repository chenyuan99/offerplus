import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ChevronRight, Clock, Code2, Database, MessagesSquare, Network, Search,
} from 'lucide-react';
import { Owlffer } from '../components/Owlffer';
import { companies, problems, searchProblems, topicLabels, type Topic } from './catalog';

type Problem = (typeof problems)[number];
type Scope = Readonly<{ topic?: Topic }>;

const topics: Topic[] = ['coding', 'sql', 'system-design', 'behavioral'];
const topicsByIcon = {
  coding: { Icon: Code2, color: 'bg-blue-50 text-blue-700' },
  sql: { Icon: Database, color: 'bg-purple-50 text-purple-700' },
  'system-design': { Icon: Network, color: 'bg-green-50 text-green-700' },
  behavioral: { Icon: MessagesSquare, color: 'bg-amber-50 text-amber-800' },
};
const introductions: Record<Topic, string> = {
  coding: 'Work through an example, test the edge cases and explain the cost of your approach.',
  sql: 'Write the query, then check your results against ties, missing data and duplicate rows.',
  'system-design': 'Sketch your approach first. Then compare trade-offs and practice explaining what happens when a component fails.',
  behavioral: 'Choose a real experience. Practice telling the story in your own words, then try a follow-up question.',
};

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]';
const field = 'min-h-11 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 ' + focus;

function Introduction({ topic }: Scope) {
  return (
    <header className="relative isolate overflow-hidden rounded-2xl bg-linear-to-br from-[#681832] to-[#94264b] p-5 text-white sm:p-8">
      <div aria-hidden="true" className="absolute top-1/2 right-[14%] -z-10 hidden size-64 translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20 shadow-[0_0_0_36px_#ffffff08,0_0_0_72px_#ffffff08] md:block" />
      <div className="flex items-center justify-between gap-6">
        <div>
          {topic && (
            <Link to="/interview" className="mb-3 inline-flex items-center gap-1 text-sm text-rose-100 hover:underline">
              <ArrowLeft aria-hidden="true" size={15} /> InterviewGPT
            </Link>
          )}
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{topic ? topicLabels[topic] : 'InterviewGPT'}</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-rose-50 sm:text-base">
            {topic ? introductions[topic] : 'Pick a question, explain your approach aloud and compare it with a worked solution. Practice at your own pace, no sign-in required.'}
          </p>
          <Link to="/interview/roadmap" className="mt-5 inline-flex min-h-11 items-center gap-3 rounded-lg bg-rose-50 px-4 text-sm font-semibold text-[#701a38] hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-4">
            Build a study plan <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </div>
        <div className="hidden shrink-0 rotate-6 justify-center sm:flex md:w-1/4">
          <Owlffer mood="discovery" size={132} />
        </div>
      </div>
    </header>
  );
}

function Exercise({ problem }: Readonly<{ problem: Problem }>) {
  const { Icon, color } = topicsByIcon[problem.topic];
  return (
    <li>
      <Link to={`/interview/problems/${problem.slug}`}
        className="flex min-w-0 items-center gap-3 px-4 py-4 hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#861F41] sm:gap-4 sm:px-5">
        <span className={`hidden size-10 shrink-0 items-center justify-center rounded-xl sm:flex ${color}`}>
          <Icon aria-hidden="true" size={20} />
        </span>
        <div className="min-w-0 grow">
          <span className="block font-semibold text-gray-900">{problem.title}</span>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-600 sm:text-sm">
            <span>{topicLabels[problem.topic]}</span>
            <span className="inline-flex items-center gap-1"><Clock aria-hidden="true" size={13} />{problem.minutes} min</span>
          </div>
        </div>
        <span className="text-xs font-medium text-gray-600 sm:text-sm">{problem.difficulty}</span>
        <ChevronRight aria-hidden="true" size={17} className="shrink-0 text-gray-500" />
      </Link>
    </li>
  );
}

function StudyLinks({ topic }: Scope) {
  const guides: Topic[] = ['system-design', 'behavioral'];
  const link = 'flex min-h-11 items-center justify-between gap-2 py-2 text-sm font-medium text-[#861F41] hover:underline ' + focus;
  return (
    <aside className="space-y-6">
      <nav aria-label="Practice by company" className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="font-semibold text-gray-900">Practice by company</h2>
        <p className="mt-1 text-sm text-gray-600">Original exercises for preparation, independent of the companies listed.</p>
        <ul className="mt-3 divide-y divide-gray-200">
          {companies.map(company => (
            <li key={company.slug}>
              <Link className={link} to={`/interview/company/${company.slug}`}>
                {company.name}<ArrowRight aria-hidden="true" size={15} />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <nav aria-label="Focused practice" className="px-2">
        <h2 className="mb-1 font-semibold text-gray-900">Focused practice</h2>
        {guides.filter(id => id !== topic).map(id => (
          <Link key={id} to={`/interview/${id}`} className={link}>
            {topicLabels[id]}<ArrowRight aria-hidden="true" size={15} />
          </Link>
        ))}
        {topic && <Link to="/interview" className={link}>All exercises <ArrowRight aria-hidden="true" size={15} /></Link>}
      </nav>
    </aside>
  );
}

//= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-practice-discovery
//# Visitors SHALL be able to search and filter practice exercises without signing in.
export default function InterviewHub({ topic }: Scope) {
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState('');
  const [selected, setSelected] = useState<Topic | 'all'>('all');
  const current = topic ?? selected;
  const results = searchProblems(query.trim(), problems).filter(problem =>
    (current === 'all' || problem.topic === current) && (!level || problem.difficulty === level));

  function reset() {
    setQuery('');
    setLevel('');
    setSelected('all');
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Introduction topic={topic} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <section aria-label="Practice exercises" className="min-w-0 rounded-xl border border-gray-200 bg-white">
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-semibold text-gray-900">Practice exercises</h2>
              <output className="text-sm tabular-nums text-gray-600" aria-live="polite">
                {results.length} {results.length === 1 ? 'exercise' : 'exercises'}
              </output>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div className="relative">
                <Search aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-gray-500" size={18} />
                <input type="search" aria-label="Search exercises" autoComplete="off" value={query}
                  placeholder="Search exercises" onChange={event => setQuery(event.target.value)}
                  className={`${field} w-full pr-3 pl-10`} />
              </div>
              <select aria-label="Difficulty" className={`${field} px-3`} value={level} onChange={event => setLevel(event.target.value)}>
                <option value="">All levels</option>
                {['Easy', 'Medium', 'Hard'].map(value => <option key={value}>{value}</option>)}
              </select>
            </div>
            {!topic && (
              <fieldset className="flex flex-wrap gap-2">
                <legend className="sr-only">Topic</legend>
                {(['all', ...topics] as const).map(id => (
                  <button type="button" key={id} aria-pressed={selected === id} onClick={() => setSelected(id)}
                    className={`min-h-10 rounded-full px-3 text-sm font-medium ${focus} ${selected === id ? 'bg-[#861F41] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                    {id === 'all' ? 'All topics' : topicLabels[id]}
                  </button>
                ))}
              </fieldset>
            )}
          </div>
          {results.length > 0 ? (
            <ul className="divide-y divide-gray-200 border-t border-gray-200">
              {results.map(problem => <Exercise key={problem.slug} problem={problem} />)}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-3 border-t border-gray-200 px-4 py-8 text-center">
              <Owlffer mood="curious" size={64} />
              <p className="text-gray-700">No exercises match those filters.</p>
              <button type="button" onClick={reset} className={`min-h-11 font-semibold text-[#861F41] hover:underline ${focus}`}>Clear filters</button>
            </div>
          )}
        </section>
        <StudyLinks topic={topic} />
      </div>
    </div>
  );
}
