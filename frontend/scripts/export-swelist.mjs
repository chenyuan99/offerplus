// Run from frontend with a local Swelist repository. Never execute upstream build scripts.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const revision = '33aba6b15c6ea2916f3ac8817758c85020aa9477';

//= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-public-boundary
//# Both Swelist URL forms SHALL serve the standalone guide and only its named public assets without session or private data requests.
const files = [
  'owlffer.svg', 'site.css', 'commands.js',
  //= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-public-demo
  //# The guide SHALL provide the narrated demo with native playback, English captions, a transcript and a direct media link.
  'demo/which-resume.en.vtt', 'demo/transcript.txt',
];

//= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-reviewed-export
//# The guide SHALL publish the Swelist title, canonical sharing metadata and versioned styles and scripts from one reviewed source.
export function guideFiles(read) {
  const source = read('docs/index.html').toString();
  const start = source.indexOf('<!-- Pages only -->');
  const end = source.indexOf('<!-- End Pages only -->\n');
  if (start < 0 || end < start) throw new Error('Review the Pages forwarding boundary');
  //= openspec/changes/serve-public-swelist/specs/public-swelist/spec.md#requirement-guide-navigation
  //# The guide SHALL preserve section navigation, keyboard access and signed-out command copying.
  const html = (source.slice(0, start) + source.slice(end + '<!-- End Pages only -->\n'.length))
    .replace('<video ', '<video crossorigin="anonymous" ')
    .replaceAll('"./demo/which-resume.mp4"', '"https://yuanchen.io/swelist/demo/which-resume.mp4"')
    .replace('poster="./demo/which-resume.jpg"', 'poster="https://yuanchen.io/swelist/demo/which-resume.jpg"')
    .replaceAll('href="./favicon', 'crossorigin="anonymous" href="https://yuanchen.io/swelist/favicon')
    .replace('href="./apple-touch-icon.png"', 'crossorigin="anonymous" href="https://yuanchen.io/swelist/apple-touch-icon.png"')
    .replaceAll('"./', '"/swelist/')
    .replaceAll('href="https://www.offerplus.io/', 'href="/')
    .replace('rel="canonical" href="/swelist"', 'rel="canonical" href="https://www.offerplus.io/swelist"');
  if (html.includes('forward.js')) throw new Error('Unexpected forwarding script');
  const output = new Map(files.map(file => ['public/swelist/' + file, read('docs/' + file)]));
  output.set('public/swelist/index.html', html);
  output.set('swelist-LICENSE.txt', read('LICENSE'));
  return output;
}

if (import.meta.main) {
  const repository = process.argv[2];
  if (!repository) throw new Error('Provide a local Swelist repository path');
  const read = path => execFileSync('/usr/bin/git', ['--no-replace-objects', '-C', repository, 'show', revision + ':' + path], {
    env: { PATH: '/usr/bin:/bin', GIT_NO_LAZY_FETCH: '1' },
  });
  for (const [path, content] of guideFiles(read)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
}
