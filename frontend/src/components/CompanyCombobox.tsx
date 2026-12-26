import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { supabase } from '../lib/supabase';

const PAGE_SIZE = 20;

interface CompanyComboboxProps {
  value: string;
  required?: boolean;
  onChange: (name: string) => void;
}

type Status = 'closed' | 'loading' | 'more' | 'done' | 'error';

export function CompanyCombobox({ value, onChange, required = true }: Readonly<CompanyComboboxProps>) {
  const listId = useId();
  const [status, setStatus] = useState<Status>('closed');
  const [names, setNames] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const open = status !== 'closed';
  const cursor = names[names.length - 1] ?? null;

  //= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-lazy-loading
  //# Add Application SHALL load suggestions only when the company field opens, page through matches on demand and ignore stale searches.
  useEffect(() => {
    if (status !== 'loading') return;
    const controller = new AbortController();
    const { signal } = controller;
    const query = value.trim();

    async function load() {
      try {
        const { data, error } = await supabase
          .rpc('application_company_suggestions', { search_term: query, after_name: cursor })
          .abortSignal(signal);
        if (signal.aborted) return;
        if (error || !Array.isArray(data)) {
          setStatus('error');
          return;
        }
        const page = data.slice(0, PAGE_SIZE).map((row: { name: string }) => row.name);
        setNames(previous => [...previous, ...page]);
        setStatus(data.length > PAGE_SIZE ? 'more' : 'done');
      } catch {
        if (!signal.aborted) setStatus('error');
      }
    }

    const timeout = window.setTimeout(load, query && !cursor ? 250 : 0);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [value, cursor, status]);

  function reset(next: 'closed' | 'loading') {
    setActive(-1);
    setNames([]);
    setStatus(next);
  }

  function show() {
    if (!open) reset('loading');
  }

  function loadMore() {
    if (status === 'more') setStatus('loading');
  }

  function select(name: string) {
    onChange(name);
    reset('closed');
  }

  //= openspec/changes/lazy-load-application-companies/specs/application-company-suggestions/spec.md#requirement-company-entry
  //# Users SHALL be able to select a company by pointer or keyboard or submit a typed name even when suggestions fail.
  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      show();
      if (!names.length) return;
      const next = event.key === 'ArrowDown'
        ? Math.min(active + 1, names.length - 1)
        : Math.max(active - 1, 0);
      setActive(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
      if (next === names.length - 1) loadMore();
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      select(names[active]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      reset('closed');
    }
  }

  return (
    <div className="relative">
      <input
        type="text"
        role="combobox"
        name="company_name"
        id="company_name"
        required={required}
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        placeholder="Search or enter a company"
        value={value}
        onFocus={show}
        onClick={show}
        onBlur={() => reset('closed')}
        onChange={event => {
          onChange(event.target.value);
          reset('loading');
        }}
        onKeyDown={handleKeyDown}
        className="mt-1 block w-full rounded-md border border-gray-300 py-2 pl-3 pr-9 focus:outline-hidden focus:ring-1 focus:ring-[#861F41] focus:border-[#861F41] sm:text-sm"
      />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-gray-500" />
      {open && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-md border border-gray-200 bg-white text-sm shadow-lg">
          <div
            id={listId}
            role="listbox"
            aria-label="Company suggestions"
            aria-busy={status === 'loading'}
            className="max-h-56 overflow-y-auto overscroll-contain"
            onScroll={({ currentTarget: list }) => {
              if (list.scrollHeight - list.scrollTop - list.clientHeight < 48) loadMore();
            }}
          >
            {names.map((name, index) => (
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={event => event.preventDefault()}
                key={name}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={active === index}
                onClick={() => select(name)}
                className="block w-full cursor-pointer text-left break-words px-3 py-2 text-gray-900 hover:bg-gray-100 aria-selected:bg-[#861F41] aria-selected:text-white"
              >
                {name}
              </button>
            ))}
          </div>
          <output className="block px-3 py-2 text-gray-600 empty:hidden">
            {status === 'loading' && 'Loading companies…'}
            {status === 'error' && 'Suggestions unavailable. You can still enter a company name.'}
            {status === 'done' && !names.length && 'No matches. You can enter a new company name.'}
          </output>
        </div>
      )}
    </div>
  );
}
