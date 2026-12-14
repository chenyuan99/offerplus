import records from './problems.json';

export const topicLabels = {
  coding: 'Coding',
  sql: 'SQL',
  'system-design': 'System design',
  behavioral: 'Behavioral',
};
export type Topic = keyof typeof topicLabels;
export type Problem = {
  slug: string;
  title: string;
  topic: Topic;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  minutes: number;
  prompt: string;
  hint: string;
  solution: string;
  followUp: string;
};

export const problems = records as Problem[];
export const companies = [
  {
    slug: 'stripe', name: 'Stripe',
    focus: 'Practice payment reliability. Explain how you would detect duplicate activity, correct a statement and hand off an incident.',
    picks: ['shipment-balance', 'replayable-billing', 'incident-handoff'],
  },
  {
    slug: 'github', name: 'GitHub',
    focus: 'Practice developer tooling. Follow a build from a sequence of test results to a notification that survives delivery retries.',
    picks: ['release-runs', 'build-notifier', 'ambiguous-rollout'],
  },
  {
    slug: 'shopify', name: 'Shopify',
    focus: 'Practice commerce workflows. Consider how you would allocate scarce inventory and count a customer action exactly once.',
    picks: ['maintenance-overlap', 'inventory-reservations', 'trial-milestones'],
  },
  {
    slug: 'cloudflare', name: 'Cloudflare',
    focus: 'Practice infrastructure monitoring. Connect queue behavior, missing signals and delayed data to the accuracy of a live dashboard.',
    picks: ['queue-watermark', 'silent-stations', 'telemetry-rollups', 'design-disagreement'],
  },
];

export const disclaimer = 'These independent OfferPlus exercises are inspired by product domains. They are neither official questions nor reports from candidates.';
export type StudyPage = {
  path: string;
  title: string;
  description: string;
  items: Problem[];
  kind: 'library' | 'company' | 'problem' | 'roadmap';
  topic?: Topic;
};

function companyExercises(picks: string[]) {
  return picks.map(slug => {
    const exercise = problems.find(p => p.slug === slug);
    if (!exercise) throw new Error('Unknown exercise in study guide');
    return exercise;
  });
}

export const pages: StudyPage[] = [
  { path: '/interview', title: 'InterviewGPT', kind: 'library', items: problems,
    description: 'Practice coding, SQL, system design and behavioral interviews with original exercises, worked solutions and follow-up questions.' },
  { path: '/interview/roadmap', title: 'Interview roadmap', kind: 'roadmap', items: problems,
    description: 'Choose a role and a session length to plan interview practice. Track completed exercises in your browser.' },
  ...(['system-design', 'behavioral'] as const).map(topic => ({
    path: '/interview/' + topic, title: topicLabels[topic] + ' interview practice',
    kind: 'library' as const, topic, items: problems.filter(p => p.topic === topic),
    description: 'Try original ' + topicLabels[topic].toLowerCase() + ' prompts with hints, worked examples and follow-up questions.',
  })),
  ...companies.map(company => ({
    path: '/interview/company/' + company.slug, title: company.name + ' interview practice',
    kind: 'company' as const, items: companyExercises(company.picks), description: company.focus,
  })),
  ...problems.map(problem => ({
    path: '/interview/problems/' + problem.slug, title: problem.title,
    kind: 'problem' as const, items: [problem], description: problem.prompt,
  })),
];

export const site = 'https://www.offerplus.io';
export function metaDescription(page: StudyPage) {
  if (page.description.length <= 160) return page.description;
  return page.description.slice(0, page.description.lastIndexOf(' ', 157)) + '…';
}
