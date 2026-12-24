import { recordUsage } from '../../career/usage';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { OwlfferLoader } from '../OwlfferLoader';

type Employer = {
  employer_name: string;
  alias: string | null;
  filings: number;
  certified: number;
  certified_withdrawn: number;
  denied: number;
  withdrawn: number;
  last_decision: string;
  common_roles: string | null;
  median_annual_wage: number | null;
};

const size = 20;
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const button = 'min-h-11 rounded-lg border border-gray-300 px-3 text-sm font-medium disabled:opacity-50';

async function loadEmployers(term: string, page: number, signal: AbortSignal) {
  let query = supabase.from('h1b_employers').select(
    'employer_name,alias,filings,certified,certified_withdrawn,denied,withdrawn,last_decision,common_roles,median_annual_wage',
    { count: 'exact' },
  );
  const name = term.trim().replaceAll(/[%_*\\]/g, char => '\\' + char);
  if (name) query = query.ilike('search_name', '%' + name + '%');
  const { data, error, count } = await query.order('filings', { ascending: false }).order('employer_name')
    .range(page * size, (page + 1) * size - 1).abortSignal(signal);
  if (error) throw error;
  return { rows: data ?? [], total: count ?? 0 };
}

function EmployerRow({ item }: Readonly<{ item: Employer }>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const name = item.alias || item.employer_name;
  const wage = item.median_annual_wage == null ? '—' : dollars.format(item.median_annual_wage);
  return (
    <li className="grid min-w-0 grid-cols-3 gap-3 p-4 text-sm sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr] sm:items-center">
      <div className="col-span-3 min-w-0 wrap-anywhere sm:col-span-1">
        <button type="button" onClick={() => {
          dialog.current?.showModal();
          void recordUsage('h1b.detail');
        }} aria-haspopup="dialog"
          className="text-left text-base font-semibold text-[#861F41] underline-offset-4 hover:underline">{name}</button>
        {item.alias && <p className="text-gray-600">{item.employer_name}</p>}
        <p className="mt-1 text-xs text-gray-600">Last decision {date.format(new Date(item.last_decision))}</p>
      </div>
      <p><span className="block text-xs text-gray-600 sm:hidden">Filings</span>{item.filings.toLocaleString('en-US')}</p>
      <p><span className="block text-xs text-gray-600 sm:hidden">Certified</span>{item.certified.toLocaleString('en-US')}</p>
      <p><span className="block text-xs text-gray-600 sm:hidden">Median pay</span>{wage}</p>
      <dialog ref={dialog} aria-label={name} className="fixed inset-0 m-auto w-full max-w-md rounded-xl bg-white p-6 text-gray-900 backdrop:bg-black/40">
        <h2 className="wrap-anywhere text-lg font-bold">{item.employer_name}</h2>
        <p className="mt-2">{item.filings} filings · {item.certified} certified · {item.certified_withdrawn} certified then withdrawn · {item.denied} denied · {item.withdrawn} withdrawn</p>
        {item.common_roles && <p className="mt-3 wrap-anywhere"><strong>Common roles</strong><br />{item.common_roles}</p>}
        <p className="my-3">Median annual starting wage {wage}</p>
        <form method="dialog"><button type="submit" className={button}>Close</button></form>
      </dialog>
    </li>
  );
}

export function EmployerExplorer() {
  const [params, setParams] = useSearchParams();
  const term = params.get('employer') ?? params.get('search') ?? '';
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ rows: Employer[]; total: number }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadEmployers(term, page, controller.signal).then(value => {
        if (!controller.signal.aborted) setResult(value);
      }).catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    }, term ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, page, attempt]);

  function navigate(next: number) {
    setPage(next);
    setFailed(false);
    setResult(undefined);
  }

  return (
    <section className="mx-auto max-w-6xl px-3 py-5 text-gray-900">
      <h1 className="text-2xl font-bold tracking-tight">H-1B employer search</h1>
      <p className="mt-1 text-sm text-gray-600">U.S. Department of Labor · FY2025 through Q3 · October 2024–June 2025</p>
      <div className="relative my-4">
        <Search aria-hidden="true" className="absolute left-3 top-3 h-5 w-5 text-gray-500" />
        <input type="search" aria-label="Search employers" placeholder="Search employers" value={term}
          className="h-11 w-full rounded-lg border border-gray-300 bg-white pl-10 pr-3"
          onChange={event => {
            navigate(0);
            setParams(event.target.value ? { employer: event.target.value } : {}, { replace: true });
          }} />
      </div>
      <p className="mb-4 text-sm text-gray-600">Select a company for roles and filing outcomes. Median pay uses at least five yearly starting wages. Filings do not guarantee visa approval or future sponsorship.</p>
      {failed && <div role="alert">Could not load employers. <button className={button} onClick={() => { navigate(page); setAttempt(value => value + 1); }}>Retry</button></div>}
      {!failed && !result && <OwlfferLoader mood="searching" message="Loading employers…" />}
      {result && (result.rows.length === 0 ? <output>No matching employers</output> : <>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <output className="text-sm">{(page * size + 1).toLocaleString('en-US')}–{(page * size + result.rows.length).toLocaleString('en-US')} of {result.total.toLocaleString('en-US')} employers</output>
          <div className="flex gap-2">
            <button className={button} disabled={!page} onClick={() => navigate(page - 1)}>Previous</button>
            <button className={button} disabled={(page + 1) * size >= result.total} onClick={() => navigate(page + 1)}>Next</button>
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="hidden grid-cols-[minmax(0,2fr)_1fr_1fr_1fr] gap-3 bg-gray-50 p-4 text-sm font-semibold sm:grid">
            <span>Employer</span><span>Filings</span><span>Certified</span><span>Median pay</span>
          </div>
          <ul className="divide-y divide-gray-200">{result.rows.map(item => <EmployerRow key={item.employer_name} item={item} />)}</ul>
        </div>
      </>)}
    </section>
  );
}
