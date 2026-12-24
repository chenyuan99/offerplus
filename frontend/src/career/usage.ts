import { track, type BeforeSendEvent } from '@vercel/analytics';

//= openspec/changes/promote-saved-jobs/specs/saved-jobs/spec.md#requirement-usage-counts
//# Saved Jobs SHALL measure opens, successful saves and resume launches without putting personal details or job identifiers in event properties.
// Vercel's built-in pageview counts opens. Never attach a listing or query string.
export function privatePage(event: BeforeSendEvent) {
  const url = new URL(event.url, window.location.origin);
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/^\/(edit|application)\/[^/]+/i, '/$1/:id');
  return { ...event, url: url.href };
}

export function savedAction(event: 'Saved Jobs save' | 'Saved Jobs resume') {
  try {
    track(event);
  } catch {
    // Ad blockers and disabled analytics must not interrupt the action.
  }
}
