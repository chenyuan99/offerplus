import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Image, Play, RotateCcw } from 'lucide-react';
import { Owlffer, type OwlfferMood } from '../components/Owlffer';
import Seo from '../components/SEO';

type Expression = { mood: OwlfferMood; code: string; name: string; caption: string };

const expressions: Expression[] = [
  { mood: 'searching', code: 'H7', name: 'Searching', caption: 'A magnifying glass for the fine print in a job posting.' },
  { mood: 'waiting', code: 'H8', name: 'Waiting', caption: 'Watching the sand fall until it’s time to reapply.' },
  { mood: 'mail', code: 'H9', name: 'Mail', caption: 'A little envelope carries your sign-in link.' },
  { mood: 'encouragement', code: 'H10', name: 'Chin up', caption: 'A quiet nod when a role doesn’t work out.' },
  { mood: 'accepted', code: 'H11', name: 'Accepted', caption: 'A cap toss for the day you say yes.' },
  { mood: 'saved', code: 'Chrome', name: 'Saved', caption: 'A quick nod when Chrome saves a job for later.' },
  { mood: 'calm', code: 'H1', name: 'Calm', caption: 'Taking a breath before the first application.' },
  { mood: 'curious', code: 'H2', name: 'Curious', caption: 'A thoughtful tilt while your resume takes shape.' },
  { mood: 'wink', code: 'H3', name: 'Wink', caption: 'One wink for a new application in your tracker.' },
  { mood: 'discovery', code: 'H4', name: 'Discovery', caption: 'Eyes up for a new interview.' },
  { mood: 'hello', code: 'H5', name: 'Hello', caption: 'A wave to welcome you to OfferPlus.' },
  { mood: 'celebration', code: 'H6', name: 'Offer', caption: 'Both wings up when the offer comes in.' },
];

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#861F41]';
const arrow = `${focus} grid size-11 shrink-0 place-items-center rounded-full text-[#861F41] hover:bg-gray-100`;

//= openspec/changes/showcase-owlffer/specs/mascot-gallery/spec.md#requirement-preview-controls
//# The gallery SHALL keep thumbnails still, allow replay and still previews of the selected expression, and honor reduced motion.
function Preview({ pose, step }: Readonly<{ pose: Expression; step: (delta: number) => void }>) {
  const [still, setStill] = useState(false);
  const [pass, setPass] = useState(0);

  function play() {
    setStill(false);
    setPass(value => value + 1);
  }

  return (
    <figure className="rounded-3xl border border-gray-200 bg-white px-3 py-5 text-center sm:p-8">
      <div className="flex items-center justify-evenly gap-1">
        <button type="button" className={arrow} aria-label="Previous expression" onClick={() => step(-1)}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <div className="w-full max-w-40 min-w-0 sm:max-w-64 lg:max-w-72 [&>svg]:h-auto [&>svg]:w-full">
          <Owlffer key={pass} mood={pose.mood} size={288} playOnce={!still} />
        </div>
        <button type="button" className={arrow} aria-label="Next expression" onClick={() => step(1)}>
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <figcaption className="mt-4 sm:mt-6" aria-live="polite" aria-atomic="true">
        <h2 className="text-2xl font-bold tracking-tight">
          <span className="mr-2 align-middle text-xs font-semibold tracking-wider text-[#861F41]">{pose.code}</span>
          {pose.name}
        </h2>
        <p className="mx-auto mt-1 min-h-10 max-w-xs text-sm text-balance text-gray-600">{pose.caption}</p>
      </figcaption>
      <div className="mt-3 flex justify-center gap-2 motion-reduce:hidden">
        <button type="button" onClick={play}
          className={`${focus} flex min-h-11 items-center gap-2 rounded-xl bg-[#861F41] px-4 text-sm font-semibold text-white hover:bg-[#621531]`}>
          {still ? <Play size={16} aria-hidden="true" /> : <RotateCcw size={16} aria-hidden="true" />}
          {still ? 'Play' : 'Replay'}
        </button>
        <button type="button" onClick={() => setStill(true)} disabled={still}
          className={`${focus} flex min-h-11 items-center gap-2 rounded-xl border border-gray-300 px-4 text-sm font-semibold enabled:hover:bg-gray-100 disabled:bg-gray-100`}>
          <Image size={16} aria-hidden="true" /> Still
        </button>
      </div>
      <p className="mt-3 hidden text-sm leading-[44px] text-gray-600 motion-reduce:block">Reduced motion is on</p>
    </figure>
  );
}

//= openspec/changes/showcase-owlffer/specs/mascot-gallery/spec.md#requirement-public-gallery
//# The website SHALL expose all eleven numbered expressions and the Chrome save nod at /owlffer without requiring sign-in.
export function OwlfferGallery() {
  const [params, setParams] = useSearchParams();
  const selected = Math.max(0, expressions.findIndex(pose => pose.mood === params.get('pose')));
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  function select(index: number) {
    const next = (index + expressions.length) % expressions.length;
    setParams({ pose: expressions[next].mood }, { replace: true });
  }

  return (
    <div className="mx-auto max-w-5xl text-gray-900 lg:py-6">
      <Seo title="Meet Owl’ffer | OfferPlus" url="/owlffer"
        description="Explore all twelve expressions of Owl’ffer, the OfferPlus job search companion." />
      <h1 className="text-center text-4xl font-bold tracking-[-0.045em] sm:text-5xl">
        Meet <span className="text-[#861F41]">Owl’ffer</span>
      </h1>
      <p className="mt-2 text-center text-balance text-gray-600">One job search companion, twelve expressions.</p>
      <div className="mt-6 grid items-center gap-6 sm:mt-10 lg:grid-cols-2 lg:gap-12">
        <div ref={stage} className="scroll-mt-20">
          <Preview pose={expressions[selected]} step={delta => select(selected + delta)} />
        </div>
        <fieldset className="min-w-0">
          <legend className="sr-only">Choose an expression</legend>
          <div className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4 sm:gap-5">
            {expressions.map(({ mood, name }, index) => (
              <label key={mood} className="relative flex cursor-pointer flex-col items-center gap-2 rounded-xl text-sm font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#861F41]">
                <input type="radio" name="expression" value={mood} checked={selected === index}
                  onChange={() => select(index)}
                  onClick={event => {
                    if (event.detail > 0) stage.current?.scrollIntoView({ block: 'nearest' });
                  }}
                  className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
                <span className="relative block w-16 sm:w-20 [&>svg]:h-auto [&>svg]:w-full">
                  <Owlffer mood={mood} size={80} playOnce={false} />
                  {selected === index && (
                    <span className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-[#861F41] text-white">
                      <Check size={15} strokeWidth={3} aria-hidden="true" />
                    </span>
                  )}
                </span>
                <span className={selected === index ? 'text-[#861F41]' : 'text-gray-700'}>{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
