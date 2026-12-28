# Design

## Context

Fresh Chrome reached login via the dashboard on both target paths. Cloudflare fronts Vercel. Vercel routes generic scripts and then the SPA, and the container falls back to index.html. React PublicRoute checks Supabase even on public pages and redirects returning users. The existing service worker goes to the network for these navigations and precaches neither the guide nor private responses.

## Goals / Non-Goals

Serve one static document for both forms. Keep the current Swelist header, colors, native controls, links and section names. Avoid new permissions, app initialization, login callbacks, analytics and provider calls.

## Decisions

- Match the guide and named files before scripts and fallback. Reject unknown children. Use root-relative assets, local English captions and transcript, revalidated HTML and content-versioned scripts and styles.
- Export only reviewed public files from a pinned Swelist Git tree. Commit the generated output so builds work offline. Never fetch or execute remote code during build or page load. The old host's forwarding block is excluded. Require an explicit reviewed refresh for updates.
- Keep sign-in in a clearly labeled separate tab at the existing guarded URL. The original tab retains the exact guide location, even across magic links. Never convert fragments or query strings into login return targets. The current return policy is restricted to referrals and JobGPT.
- Restrict script and connection origins and suppress referrers, including on the legacy page. No account storage access. A static page shares an origin with the app, so review every change to the exported script and SVG.

## Risks / Trade-offs

Public and artifact checks reject opaque files. Keep the original public MP4, poster, share image and binary icons on yuanchen.io. Limit the guide's image and media policy to fixed file URLs, use anonymous CORS for playback, suppress cross-origin credentials on supporting browsers and send no referrer. Only the media host sees passive requests. Its availability, CORS and range support are required for playback. Keep the SVG, commands, transcript, styles and captions available independently. Test both slash forms, auth outage, returning PWA, keyboard, wrapping, old Chrome restoration and media in a local routing simulation. CDN normalization, injected scripts, caching and ranges need live verification. Keep the Swelist PR on hold until the destination passes publicly. Restore the original Pages revision first on rollback, allow its cache to expire, then revert the OfferPlus change if needed.
