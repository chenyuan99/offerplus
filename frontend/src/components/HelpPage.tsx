import type { ReactNode } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { Owlffer } from './Owlffer';

export const supportEmail = 'support@offerplus.io';

type Props = Readonly<{
  title: string;
  summary: string;
  page: 'support' | 'privacy';
  children: ReactNode;
}>;

export function HelpPage({ title, summary, page, children }: Props) {
  return (
    <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl bg-white text-gray-700 shadow-sm">
      <Helmet>
        <title>{title} | OfferPlus</title>
        <meta name="description" content={summary} />
        <link rel="canonical" href={'https://www.offerplus.io/' + page} />
      </Helmet>
      <header className="flex items-center gap-4 bg-[#dff3eb] p-6 sm:gap-7 sm:p-10">
        <div className="grow">
          <h1 className="text-3xl font-bold tracking-tight text-[#731e3c] sm:text-4xl">{title}</h1>
          <p className="mt-3 leading-relaxed text-[#31473f]">{summary}</p>
        </div>
        <div className="shrink-0">
          <Owlffer mood={page === 'support' ? 'mail' : 'calm'} size={78} playOnce={false} />
        </div>
      </header>
      <div className="space-y-7 p-6 leading-relaxed sm:p-10">
        {children}
        <nav aria-label="Help and policies" className="flex flex-wrap gap-x-6 gap-y-2 border-t border-gray-200 pt-5 text-sm font-semibold text-[#861f41] underline underline-offset-4">
          {page === 'support' ? <Link to="/privacy">Privacy policy</Link> : <Link to="/support">Help &amp; support</Link>}
          <Link to="/terms">Terms of service</Link>
        </nav>
      </div>
    </article>
  );
}
