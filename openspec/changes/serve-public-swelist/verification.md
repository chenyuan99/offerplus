# Swelist verification and release order

## Reproduce the local preview

Use Node 26 in a clean OfferPlus checkout with Docker and Google Chrome installed. These example credentials are synthetic. Run the commands in one shell.

```sh
cd frontend
npm ci --ignore-scripts
NEXT_PUBLIC_SUPABASE_URL=https://auth.example.test NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key npm run build
npx vitest run src/test/Swelist.test.mjs
npx playwright install chromium
node --test scripts/swelist.test.mjs
server=$(docker run --rm -d -p 127.0.0.1::8080 -v "$PWD/dist:/usr/share/nginx/html:ro" -v "$PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro" nginx:alpine)
export SWELIST_PORT=$(docker port "$server" 8080/tcp | cut -d: -f2)
printf 'http://127.0.0.1:%s/swelist#demo\n' "$SWELIST_PORT"
SWELIST_LIVE_MEDIA=1 CHROME_CHANNEL=chrome node --test scripts/swelist.test.mjs
# After reviewing both URL forms
docker stop "$server"
```

The first browser run applies the checked-in Vercel route patterns to a Vite preview. The second uses Nginx and exercises H.264 playback against the fixed public Swelist media host. The first deliberately blocks that host to check the local fallback. Neither verifies the public CDN. Use a fresh browser profile and never enter credentials.

## Update the guide

Swelist owns the page in `docs/`. The original main commit is `e9595a47ac86f0e2f03843dbf52b6ba14a8ab5b4`. Use the reviewed revision pinned in `scripts/export-swelist.mjs` from the held Swelist PR. The ordinary build has no cross-repository dependency. Keep the existing yuanchen.io/swelist asset paths available through forwarding and rollback. The poster, video, binary icons and preview image remain there. Verify their bytes against the pinned docs, HTTPS 200 without redirects, anonymous CORS and MP4 range support at release. No binary enters the guide build. From `frontend`, reproduce the static export using a local clone containing that object.

```sh
node scripts/export-swelist.mjs /path/to/swelist
git diff --exit-code -- public/swelist swelist-LICENSE.txt
```

Never hand edit the export. For an update, inspect the complete upstream diff including scripts and SVG, update the pin, regenerate, review the output and rerun the checks. New assets require an explicit allowlist change on both servers. Keep version queries in sync with the first 12 hex characters of SHA-256. Only Pages gets the forwarding script and fallback banner. The exported files retain Swelist's MIT notice in `frontend/swelist-LICENSE.txt`.

## Release checks for issue 398

1. Publish the OfferPlus destination independently. Check cold and returning loads and reloads of both URLs with authentication blocked. Inspect network requests for app, account or analytics traffic. Check a tab controlled by the existing worker.
2. Confirm Copy works without login. Confirm Saved Jobs, ResumeGPT, Profile and Dashboard open the usual guarded destinations in new tabs and preserve the guide tab and section. No additional login return URL is accepted.
3. Check all twelve anchors in the browser test, including direct visits, Tab, Back, reload, mobile Menu and Escape. Verify the skip link, announced command results and manual selection on denial. Inspect the page at 320 CSS pixels and 200% zoom.
4. Check icons, CSS, JS, poster, transcript and direct video. Verify MP4 range status 206, English WebVTT MIME and caption display while seeking, including the warm Chrome reload regression.
5. Check title, canonical, share image, sitemap, cache headers, README links and unknown children. Confirm the CDN does not rewrite nested errors to app HTML.
6. Keep the Swelist PR on hold until the destination passes publicly. Then release Pages separately and check the old bookmark, fixed target, all section fragments, no-referrer policy, no-JS fallback, no loops, and unchanged old MP4, JPEG and VTT URLs. Only the enumerated referral and campaign values in `docs/forward.js` are supported. Drop unknown and duplicate values, credentials and arbitrary fragments.

If the target fails, revert the Pages change first and restore the original README and full guide. Verify old bookmarks, media and no forwarding in both cached and fresh browsers after the old HTML cache expires. Keep the destination available during that interval. Revert the OfferPlus change only after the source works independently.
