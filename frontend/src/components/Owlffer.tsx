import './Owlffer.css';

const poses = {
  calm:        { x: 419, y: 547, scale: 1,     angle: 0,   mint: true },
  curious:     { x: 514, y: 532, scale: 1,     angle: -7,  mint: false },
  wink:        { x: 421, y: 535, scale: 1,     angle: -4,  mint: false },
  discovery:   { x: 524, y: 527, scale: 1,     angle: -6,  mint: true },
  hello:       { x: 415, y: 520, scale: 0.884, angle: -4,  mint: true },
  celebration: { x: 508, y: 497, scale: 0.82,  angle: -3,  mint: false },
  saved:       { x: 462, y: 532, scale: 1,     angle: 0,   mint: true },
} as const;

export type OwlfferMood = keyof typeof poses;

function Eye({ x, happy }: Readonly<{ x: number; happy: boolean }>) {
  return (
    <g transform={`translate(${x} 8)`}>
      {happy
        ? <path d="M-49 14 Q0 -49 49 14" stroke="#861f41" strokeWidth="32" strokeLinecap="round" fill="none" />
        : <circle className="owl-eye" r="45" />}
    </g>
  );
}

function Wing({ left, tucked }: Readonly<{ left: boolean; tucked?: boolean }>) {
  return (
    <g transform={`translate(${left ? -313 : 313} 276) scale(${left ? -1 : 1} 1)`}>
      <g transform={`rotate(${tucked ? 155 : 39}) scale(1 ${tucked ? 0.55 : 1})`}>
        <path className={tucked ? undefined : 'owl-wing'} fill="#922647"
          d="M-113 20 C-122 -114 -99 -294 -65 -352 C-38 -402 21 -411 61 -371 C116 -315 133 -135 112 -18 C86 109 78 145 0 150 C-79 155 -108 100 -113 20" />
      </g>
    </g>
  );
}

function Spark({ x, y }: Readonly<{ x: number; y: number }>) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="owl-spark" d="M-38 0H38M0 -38V38" stroke="#861f41" strokeWidth="20" strokeLinecap="round" />
    </g>
  );
}

//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-local-expressions
//# Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.
//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-finite-playback
//# Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.
export function Owlffer({ mood, size, playOnce = true }: Readonly<{
  mood: OwlfferMood;
  size: number;
  playOnce?: boolean;
}>) {
  const { x, y, scale, angle, mint } = poses[mood];
  const cheering = mood === 'celebration';
  const wings = cheering || mood === 'hello';
  const happy = cheering || mood === 'saved';
  const discovery = mood === 'discovery';
  const look = discovery ? 'translate(-54 -53)' : 'translate(0 0)';
  return (
    <svg key={mood} data-owlffer={mood} aria-hidden="true" focusable="false"
      viewBox="0 0 1000 1000" width={size} height={size} fill="#861f41"
      className={playOnce ? 'owl-motion' : undefined}
      style={{ borderRadius: '23%', display: 'block', flexShrink: 0, overflow: 'hidden' }}>
      <rect width="1000" height="1000" fill={mint ? '#a9d6c5' : '#b5bae4'} />
      {(discovery || cheering) && <Spark x={90} y={130} />}
      {cheering && <Spark x={905} y={115} />}
      <g transform={`translate(${x} ${y}) scale(${scale}) rotate(${angle})`}>
        <g className="owl-pose">
          <path d="M-202 -343 Q0 -390 202 -343 C329 -482 435 -367 376 -204 C440 -121 457 10 446 161 C435 314 402 421 319 512 C245 594 -237 599 -319 512 C-402 421 -435 314 -446 161 C-457 10 -440 -121 -376 -204 C-435 -367 -329 -482 -202 -343Z" />
          {wings && <>
            <path d="M-345 115 Q-472 472 -319 825 H319 Q472 472 345 115Z" />
            <Wing left tucked={!cheering} />
            <Wing left={false} />
          </>}
          <circle cx="-156" r="234" fill="#fff1ce" />
          <circle cx="156" r="234" fill="#fff1ce" />
          <g transform={look}>
            <g className="owl-face">
              <Eye x={-157} happy={happy} />
              <Eye x={157} happy={happy || mood === 'wink'} />
              <path d="M0 26 C38 26 47 32 32 58 Q12 90 0 90 Q-13 90 -32 58 C-47 32 -38 26 0 26" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
