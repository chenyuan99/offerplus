import { useContext, useState } from 'react';
import { LoadingMotion } from '../contexts/loadingMotion';
import './Owlffer.css';

const mint = '#a9d6c5';
const lavender = '#b5bae4';
const cream = '#fff1ce';
const navy = '#352744';
const gold = '#ffd775';
const poses = {
  calm:          { x: 419, y: 547, scale: 1,     angle: 0,  background: mint },
  curious:       { x: 514, y: 532, scale: 1,     angle: -7, background: lavender },
  wink:          { x: 421, y: 535, scale: 1,     angle: -4, background: lavender },
  discovery:     { x: 524, y: 527, scale: 1,     angle: -6, background: mint },
  hello:         { x: 415, y: 520, scale: 0.884, angle: -4, background: mint },
  celebration:   { x: 508, y: 497, scale: 0.82,  angle: -3, background: lavender },
  saved:         { x: 462, y: 532, scale: 1,     angle: 0,  background: mint },
  searching:     { x: 425, y: 512, scale: 0.88,  angle: -5, background: mint },
  waiting:       { x: 422, y: 472, scale: 0.83,  angle: 5,  background: lavender },
  mail:          { x: 500, y: 441, scale: 0.81,  angle: 0,  background: mint },
  encouragement: { x: 409, y: 539, scale: 0.855, angle: -5, background: '#ffd6be' },
  accepted:      { x: 490, y: 627, scale: 0.71,  angle: -4, background: gold },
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

function Heart() {
  return <path d="M0 86 C-196 -44 -55 -145 0 -59 C55 -145 196 -44 0 86Z" />;
}

function Magnifier() {
  return (
    <g transform="translate(606 507)">
      <g className="owl-lens">
        <path d="M94 94L278 278" stroke={navy} strokeWidth="66" strokeLinecap="round" />
        <circle r="138" stroke={navy} strokeWidth="30" fill="#afe6fa" fillOpacity=".18" />
        <path d="M-52 -77 Q-28 -95 10 -92" stroke="white" strokeWidth="26" strokeLinecap="round" fill="none" />
        <ellipse cx="180" cy="211" rx="88" ry="57" transform="rotate(-35 180 211)" fill="#a73554" />
      </g>
    </g>
  );
}

function Hourglass() {
  return (
    <g transform="translate(742 741)">
      <g className="owl-glass" fill={navy}>
        <path fill={cream} stroke={navy} strokeWidth="23"
          d="M-96 -122 H96 Q96 -54 29 0 Q96 54 96 122 H-96 Q-96 54 -29 0 Q-96 -54 -96 -122Z" />
        <rect x="-125" y="-150" width="250" height="40" rx="20" />
        <rect x="-125" y="110" width="250" height="40" rx="20" />
        <g className="owl-sand" fill="#f3aa36">
          <path className="owl-drain" d="M-67 -93 H67 Q51 -48 0 -5 Q-51 -48 -67 -93Z" />
          <path className="owl-grain" d="M0 -4 V12" stroke="#f3aa36" strokeWidth="16" strokeLinecap="round" />
          <path d="M-80 110 Q-80 65 0 4 Q80 65 80 110Z" />
          <path className="owl-drain" fill={cream} d="M-72 82 H72 Q51 46 0 0 Q-51 46 -72 82Z" />
        </g>
      </g>
    </g>
  );
}

function Envelope() {
  return (
    <g transform="translate(500 747)">
      <g className="owl-envelope">
        <g stroke={navy} strokeWidth="22" strokeLinejoin="round">
          <rect x="-216" y="-132" width="432" height="264" rx="32" fill={cream} />
          <path fill="none" d="M-205 120L-52 -8 M205 120L52 -8 M-205 -116L0 29L205 -116" />
        </g>
        <circle r="67" fill={cream} />
        <g transform="scale(.58)"><Heart /></g>
      </g>
      <g fill="#a73554">
        <ellipse className="owl-grip" cx="-237" cy="24" rx="96" ry="73" />
        <g transform="scale(-1 1)"><ellipse className="owl-grip" cx="-237" cy="24" rx="96" ry="73" /></g>
      </g>
    </g>
  );
}

function Mortarboard() {
  return (
    <>
      <Spark x={131} y={410} />
      <Spark x={871} y={355} />
      <g transform="translate(470 296) rotate(-4)">
        <g className="owl-cap">
          <path fill="#524067" d="M-156 -10V94 Q0 42 156 94V-10Z" />
          <path fill={navy} stroke={navy} strokeWidth="26" strokeLinejoin="round" d="M-265 -12L0 -93L265 -12L0 65Z" />
          <path fill="none" stroke={gold} strokeWidth="14" strokeLinecap="round" d="M0 -15L211 15" />
          <g transform="translate(211 15)">
            <g className="owl-tassel">
              <path d="M0 0 V109" stroke={navy} strokeWidth="17" />
              <path fill="#f3aa36" stroke={navy} strokeWidth="13" d="M-14 99Q0 78 14 99L26 163H-26Z" />
            </g>
          </g>
        </g>
      </g>
    </>
  );
}

function Accessory({ mood }: Readonly<{ mood: OwlfferMood }>) {
  switch (mood) {
    case 'searching': return <Magnifier />;
    case 'waiting': return <Hourglass />;
    case 'mail': return <Envelope />;
    case 'encouragement': return (
      <g transform="translate(842 246)" fill={cream}>
        <g className="owl-heart"><Heart /></g>
      </g>
    );
    case 'accepted': return <Mortarboard />;
    default: return null;
  }
}

const gaze: Partial<Record<OwlfferMood, string>> = {
  discovery: 'translate(-54 -53)',
  waiting: 'translate(45 39)',
};

function Character({ mood }: Readonly<{ mood: OwlfferMood }>) {
  const { x, y, scale, angle } = poses[mood];
  const cheering = mood === 'celebration' || mood === 'accepted';
  const wings = cheering || mood === 'hello' || mood === 'encouragement';
  const torso = wings || mood === 'mail' || mood === 'searching' || mood === 'waiting';
  const happy = cheering || mood === 'saved' || mood === 'encouragement';
  return (
    <g transform={`translate(${x} ${y}) scale(${scale}) rotate(${angle})`}>
      <g className="owl-pose">
        <path d="M-202 -343 Q0 -390 202 -343 C329 -482 435 -367 376 -204 C440 -121 457 10 446 161 C435 314 402 421 319 512 C245 594 -237 599 -319 512 C-402 421 -435 314 -446 161 C-457 10 -440 -121 -376 -204 C-435 -367 -329 -482 -202 -343Z" />
        {torso && <path d="M-345 115 Q-472 472 -319 825 H319 Q472 472 345 115Z" />}
        {wings && <>
          <Wing left tucked={!cheering} />
          <Wing left={false} />
        </>}
        <circle cx="-156" r="234" fill={cream} />
        <circle cx="156" r="234" fill={cream} />
        <g transform={gaze[mood]}>
          <g className="owl-face">
            <Eye x={-157} happy={happy} />
            <Eye x={157} happy={happy || mood === 'wink'} />
            <path d="M0 26 C38 26 47 32 32 58 Q12 90 0 90 Q-13 90 -32 58 C-47 32 -38 26 0 26" />
          </g>
        </g>
      </g>
    </g>
  );
}

//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-local-expressions
//# Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.
//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-finite-playback
//# Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.
//= openspec/changes/expand-owlffer-motion/specs/extended-motion/spec.md#requirement-additional-expressions
//# React and SwiftUI SHALL render searching, waiting, mail, encouragement and accepted as local decorative poses with finite playback and a reduced-motion still.
export function Owlffer({ mood, size, playOnce }: Readonly<{
  mood: OwlfferMood;
  size: number;
  playOnce?: boolean;
}>) {
  const motion = useContext(LoadingMotion);
  // Snapshot the handoff on mount so a later render cannot restart a still pose.
  const [allowEntrance] = useState(() => motion?.canPlay() ?? true);
  const passive = mood === 'hello' || mood === 'calm' || mood === 'searching';
  const animate = playOnce ?? (!passive || allowEntrance);
  return (
    <svg key={mood} data-owlffer={mood} aria-hidden="true" focusable="false"
      viewBox="0 0 1000 1000" width={size} height={size} fill="#861f41"
      className={animate ? 'owl-motion' : undefined}
      style={{ borderRadius: '23%', display: 'block', flexShrink: 0, overflow: 'hidden' }}>
      <rect width="1000" height="1000" fill={poses[mood].background} />
      {(mood === 'discovery' || mood === 'celebration') && <Spark x={90} y={130} />}
      {mood === 'celebration' && <Spark x={905} y={115} />}
      <Character mood={mood} />
      <Accessory mood={mood} />
    </svg>
  );
}
