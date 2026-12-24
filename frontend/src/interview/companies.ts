export const companies = [
  {
    slug: 'pimco', name: 'PIMCO',
    focus: 'Senior Java Developer practice for middle-office reporting. Try a 60-minute mock with both coding drills, a 20-minute design exercise and the five-minute incident briefing. Use the SQL exercise and second design prompt for another session.',
    picks: [
      'position-feed-breaks', 'atomic-exposure-revisions', 'approved-position-cutoff',
      'trade-event-replay', 'restated-portfolio-close', 'late-close-incident',
    ],
  },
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
