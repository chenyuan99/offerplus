import type { BeforeSendEvent } from '@vercel/analytics';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';

//= openspec/changes/promote-saved-jobs/specs/saved-jobs/spec.md#requirement-usage-counts
//# Saved Jobs SHALL measure opens, successful saves and resume launches without putting personal details or job identifiers in event properties.
// Vercel's built-in pageview counts opens. Never attach a listing or query string.
export function privatePage(event: BeforeSendEvent) {
  const url = new URL(event.url, window.location.origin);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/^\/(edit|application|company)\/[^/]+/i, '/$1/:id');
  return { ...event, url: url.href };
}

const routes = {
  'dashboard': 'dashboard.open',
  'profile': 'profile.open',
  'companies': 'companies.open',
  'company': 'companies.detail',
  'resumegpt': 'resumegpt.open',
  'jobgpt': 'jobgpt.open',
  'saved-jobs': 'saved_jobs.open',
  'referrals': 'referrals.open',
  'interview': 'interview.open',
  'h1b': 'h1b.open',
  'add-application': 'applications.form',
  'edit': 'applications.edit',
  'internships': 'internships.open',
} as const;
const pages = new Map(Object.entries(routes));

type UsageAction = (typeof routes)[keyof typeof routes]
  | 'saved_jobs.save'
  | 'saved_jobs.resume'
  | 'resumegpt.analyze'
  | 'resumegpt.guidance'
  | 'resumegpt.export'
  | 'jobgpt.generate'
  | 'interview.complete'
  | 'h1b.detail'
  | 'profile.resume';

//= openspec/changes/measure-product-usage/specs/product-usage/spec.md#requirement-web-actions
//# The web app SHALL send only fixed action names for signed-in product interactions and continue working if measurement fails.
export async function recordUsage(action: UsageAction) {
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id) {
      await supabase.rpc('record_product_usage', { p_action: action });
    }
  } catch {
    // No retries, logging or dependency on analytics for user actions.
  }
}

export function usePageUsage() {
  const { pathname } = useLocation();
  const previous = useRef('');
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    const section = pathname.split('/')[1].toLowerCase();
    const action = pages.get(section);
    if (action) void recordUsage(action);
  }, [pathname]);
}
