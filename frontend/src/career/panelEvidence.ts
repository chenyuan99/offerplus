import { analyzeResume, countTerms } from '../../../supabase/functions/_shared/resume-match';
import type { Achievement } from '../../../supabase/functions/_shared/career';
import { categories } from '../services/panelSummary';

export function evidenceIndex(resume: string, entries: Achievement[]) {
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

//= openspec/changes/add-job-side-panel/specs/job-side-panel/spec.md#requirement-supported-qualifications
//# The panel SHALL label keyword coverage and group matched and missing requirements by qualification type with supporting evidence available privately in ResumeGPT.
export function panelEvidence(text: string, description: string, entries: Achievement[]) {
  if (!text.trim() || !description.trim() || Math.max(text.length, description.length) > 20000) return null;
  const match = analyzeResume(text, description);
  const { draft, approved } = evidenceIndex(text, entries);
  const terms = [...match.matchedKeywords, ...match.missingKeywords];
  if (!terms.length) return null;
  const required = new Set(match.requiredKeywords);
  const preferred = new Set(match.preferredKeywords);
  const matched = new Set(match.matchedKeywords);
  const groups = categories
    .map((category) => {
      const items = terms
        .filter((term) => {
          if (category === 'Required') return required.has(term);
          if (category === 'Preferred') return preferred.has(term);
          return !required.has(term) && !preferred.has(term);
        })
        .map((term) => ({
          term,
          matched: matched.has(term),
          line: draft.get(term),
          source: approved.get(term)?.[0],
        }));
      const missing = items.filter((item) => !item.matched);
      return {
        category,
        items,
        matched: items.length - missing.length,
        missing: missing.length,
        library: missing.filter((item) => item.source).length,
      };
    })
    .filter((group) => group.items.length);
  return { coverage: match.keywordCoverage, groups };
}
