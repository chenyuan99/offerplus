import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { disclaimer, metaDescription, pages, site, topicLabels, type Problem, type StudyPage } from './content';
import InterviewHub from './InterviewHub';
import InterviewRoadmap, { PracticeCompletion } from './InterviewRoadmap';
import MockInterview from './MockInterview';
import { warmSearch } from './search';

const back = <Link to="/interview" className="inline-flex min-h-10 items-center gap-2 font-medium text-[#861F41] hover:underline">
  <ArrowLeft size={16} aria-hidden="true" /> All exercises
</Link>;

function CompanyGuide({ page }: Readonly<{ page: StudyPage }>) {
  return (
    <>
      <h1 className="text-3xl font-bold">{page.title}</h1>
      <p>{page.description}</p>
      <p className="text-sm text-gray-600">{disclaimer}</p>
      <ol className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
        {page.items.map(p => (
          <li key={p.slug}>
            <Link to={'/interview/problems/' + p.slug} className="flex items-center justify-between gap-4 p-5 hover:bg-gray-50">
              <span><strong className="block">{p.title}</strong>
                <span className="text-sm text-gray-600">{topicLabels[p.topic]} · {p.minutes} min</span>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </>
  );
}

function ExercisePage({ problem }: Readonly<{ problem: Problem }>) {
  const [code, explanation] = problem.solution.split('\n\n');
  return (
    <>
      <header>
        <p className="mb-2 text-sm font-semibold text-[#861F41]">{topicLabels[problem.topic]} · {problem.difficulty} · {problem.minutes} min</p>
        <h1 className="text-3xl font-bold tracking-tight">{problem.title}</h1>
      </header>
      <p className="text-lg leading-relaxed">{problem.prompt}</p>
      <div className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white px-5">
        <details className="py-4">
          <summary className="cursor-pointer font-semibold">Hint</summary>
          <p className="mt-3">{problem.hint}</p>
        </details>
        <details className="py-4">
          <summary className="cursor-pointer font-semibold">Worked solution</summary>
          {problem.topic === 'sql' && <pre className="mt-3 rounded-lg bg-gray-100 p-3 text-sm whitespace-pre-wrap wrap-anywhere"><code>{code}</code></pre>}
          <p className="mt-3 whitespace-pre-line">{problem.topic === 'sql' ? explanation : problem.solution}</p>
        </details>
        <details className="py-4">
          <summary className="cursor-pointer font-semibold">Follow-up question</summary>
          <p className="mt-3">{problem.followUp}</p>
        </details>
      </div>
      <MockInterview problem={problem} />
      <PracticeCompletion problem={problem} />
    </>
  );
}

function usePageMetadata(page: StudyPage | undefined) {
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]') ?? document.createElement('link');
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    document.title = (page?.title ?? 'Exercise unavailable') + ' | OfferPlus';
    if (page) {
      canonical.rel = 'canonical';
      canonical.href = site + page.path;
      document.head.append(canonical);
      if (description) description.content = metaDescription(page);
    }
    return () => {
      canonical.remove();
      document.title = 'OfferPlus';
      if (description) description.content = 'Track job applications, interviews, resumes, and career progress with Offers+.';
    };
  }, [page]);
}

export default function InterviewPages() {
  const { pathname } = useLocation();
  const page = pages.find(entry => entry.path === pathname.replace(/\/$/, ''));
  usePageMetadata(page);
  useEffect(() => { void warmSearch(); }, []);
  if (!page) return <div>{back}<h1>Exercise unavailable</h1></div>;
  if (page.kind === 'library') return <InterviewHub key={page.path} topic={page.topic} />;
  if (page.kind === 'roadmap') return <InterviewRoadmap />;
  return (
    <article key={page.path} className="mx-auto max-w-3xl space-y-5 text-gray-900 wrap-anywhere">
      {back}
      {page.kind === 'company' ? <CompanyGuide page={page} /> : <ExercisePage problem={page.items[0]} />}
      <Link to="/interview/roadmap" className="block font-semibold text-[#861F41] hover:underline">View study plan →</Link>
    </article>
  );
}
