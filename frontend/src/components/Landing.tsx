import { useState } from 'react';
import { Owlffer } from './Owlffer';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { getStatusStyle } from '../lib/applicationStatus';
import { ArrowRight, BookmarkPlus, CalendarClock, FileSearch, Globe2, MessagesSquare, Plug } from 'lucide-react';

const roles = [
  { company: 'Atlas Studio', role: 'Backend Engineer', stage: 'Offer' },
  { company: 'Juniper Labs', role: 'Platform Engineer', stage: 'Interview' },
  { company: 'Northstar', role: 'Data Engineer', stage: 'Applied' },
];

const features = [
  { icon: BookmarkPlus, name: 'Chrome extension', text: 'Capture a posting from your browser. Review the company and role before saving.', url: 'https://github.com/chenyuan99/offerplus/tree/develop/extension' },
  { icon: FileSearch, name: 'ResumeGPT', text: 'Compare job matches and use AI to tailor a resume to a specific role.', url: '/resumegpt' },
  { icon: MessagesSquare, name: 'InterviewGPT', text: 'Practice coding, SQL, system design and behavioral questions without signing in.', url: '/interview' },
  { icon: CalendarClock, name: 'Employer cooldowns', text: 'Record a waiting period and see when you can reapply.', url: '/reapply' },
  { icon: Globe2, name: 'H-1B research', text: 'Explore past sponsorship filings by employer, title and salary.', url: '/h1b' },
  { icon: Plug, name: 'MCP integration', text: 'Connect an AI assistant to your application tracker.', url: '/docs/mcp' },
];

//= openspec/changes/redesign-homepage/specs/redesign-homepage/spec.md#requirement-product-preview
//# The homepage SHALL show a filterable sample tracker and a visible registration action on a 320 by 640 screen.
function TrackerPreview() {
  const [filter, setFilter] = useState('All');
  const visible = roles.filter(row => filter === 'All' || row.stage === filter);
  return (
    <section aria-label="Sample application tracker" className="min-w-0 rounded-2xl border border-gray-200 bg-white p-4 shadow-xl shadow-black/10 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold tracking-tight sm:text-xl">Applications</h2>
        <span className="text-xs font-medium text-gray-600">Sample data</span>
      </div>
      <fieldset className="mt-4 flex flex-wrap gap-1 border-b border-gray-200 pb-3" aria-label="Filter sample applications">
        {['All', 'Interview', 'Offer'].map(stage => (
          <button key={stage} type="button" aria-pressed={stage === filter} onClick={() => setFilter(stage)}
            className={`min-h-10 rounded-lg px-3 text-sm font-medium ${stage === filter ? 'bg-[#861F41]/10 text-[#861F41]' : 'text-gray-600 hover:bg-gray-50'}`}>
            {stage}
          </button>
        ))}
      </fieldset>
      <ul className="min-h-60 divide-y divide-gray-200" aria-live="polite">
        {visible.map(row => (
          <li key={row.company} className="flex min-h-20 items-center gap-3 py-3">
            <span aria-hidden="true" className={`hidden size-10 shrink-0 place-items-center rounded-xl font-bold sm:grid ${getStatusStyle(row.stage).className}`}>{row.company[0]}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold sm:text-base">{row.company}</p>
              <p className="text-sm text-gray-600">{row.role}</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${getStatusStyle(row.stage).className}`}>{getStatusStyle(row.stage).label}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">
        <CalendarClock aria-hidden="true" className="size-5 shrink-0 text-[#861F41]" />
        <p><strong>Northwind</strong> · Eligible to reapply Jan 15</p>
      </div>
    </section>
  );
}

//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-welcome-and-empty-state
//# The website SHALL greet visitors and reserve the calm owl for a successfully loaded, empty, unfiltered tracker.
export function Landing() {
  return (
    <div className="mx-auto max-w-7xl text-gray-900">
      <Helmet>
        <title>OfferPlus | Job application tracker</title>
        <meta name="description" content="Track applications, tailor resumes, research H-1B filings and see when to reapply." />
      </Helmet>
      <div className="grid items-center gap-9 pb-12 sm:px-6 sm:py-12 lg:grid-cols-2 lg:gap-14 lg:px-8 lg:py-16">
        <div className="max-w-xl">
          <div className="mb-4 flex items-center gap-3 text-sm font-medium text-[#861F41]">
            <Owlffer mood="hello" size={52} />
            <span>Meet Owl’ffer, your job search companion</span>
          </div>
          <h1 className="text-[clamp(2.25rem,5vw,4.25rem)] leading-[1.06] font-bold tracking-[-0.05em] text-balance">
            Track each role.<br />
            <span className="text-[#861F41]">Know when to reapply.</span>
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-gray-600 sm:text-lg">
            Save jobs from Chrome, match your resume to each posting and track interviews, offers and employer cooldowns.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link to="/register" className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg bg-[#861F41] px-5 font-semibold text-white hover:bg-[#621531]">
              Get started <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
            <Link to="/login" className="inline-flex min-h-12 items-center font-semibold text-[#861F41] hover:underline">Log in</Link>
          </div>
        </div>
        <TrackerPreview />
      </div>
      <section aria-label="Job search tools" className="grid gap-x-6 gap-y-8 border-t border-gray-200 py-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:px-8">
        {features.map(({ icon: Icon, name, text, url }) => (
          <div key={name}>
            <Icon className="mb-3 size-6 text-[#861F41]" aria-hidden="true" />
            <h2 className="font-semibold"><Link className="hover:underline" to={url}>{name}</Link></h2>
            <p className="mt-2 text-sm leading-6 text-gray-600">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
