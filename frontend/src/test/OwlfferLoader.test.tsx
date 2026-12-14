import { StrictMode, type ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Owlffer } from '../components/Owlffer';
import { OwlfferLoader, OwlfferLoadingBoundary } from '../components/OwlfferLoader';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function advance(ms: number) {
  act(() => { vi.advanceTimersByTime(ms); });
}

function boundary(children: ReactNode) {
  return <StrictMode><OwlfferLoadingBoundary>{children}</OwlfferLoadingBoundary></StrictMode>;
}

const waiting = <OwlfferLoader mood="waiting" message="Loading applications…" />;
const owl = () => document.querySelector('[data-owlffer]');

//= openspec/changes/add-owlffer-loader/specs/loader-feedback/spec.md#requirement-delayed-feedback
//# The web loader SHALL show a readable status immediately, delay its decorative owl for at least 250 ms and cancel pending playback when the request ends.
it('announces text immediately and cancels a quick request without spending its animation', () => {
  const { rerender } = render(boundary(waiting));
  expect(screen.getByRole('status')).toHaveTextContent('Loading applications…');
  advance(249);
  expect(owl()).toBeNull();
  rerender(boundary(null));
  expect(screen.queryByRole('status')).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  rerender(boundary(waiting));
  advance(250);
  expect(owl()).toHaveClass('owl-motion');
});

it.each([['small', 32], ['medium', 64], ['large', 96]] as const)(
  'reserves the %s slot and keeps a single decorative pose for long requests',
  (size, pixels) => {
    const { unmount } = render(<OwlfferLoader mood="searching" message="Searching…" size={size} />);
    const slot = screen.getByRole('status').firstElementChild;
    expect(slot).toHaveStyle({ width: pixels + 'px', height: pixels + 'px' });
    advance(250);
    const pose = owl();
    expect(pose).toHaveAttribute('aria-hidden', 'true');
    expect(pose).toHaveAttribute('width', String(pixels));
    advance(10000);
    expect(owl()).toBe(pose);
    unmount();
    expect(owl()).toBeNull();
  },
);

//= openspec/changes/add-owlffer-loader/specs/loader-feedback/spec.md#requirement-consecutive-requests
//# Adjacent web loaders SHALL share one animation and leave an immediately following greeting or empty pose still.
it('plays only once across a handoff and allows a later independent request', () => {
  const { rerender } = render(boundary(<OwlfferLoader mood="hello" message="Starting…" />));
  advance(250);
  expect(owl()).toHaveClass('owl-motion');
  rerender(boundary(waiting));
  advance(250);
  expect(owl()).toHaveAttribute('data-owlffer', 'waiting');
  expect(owl()).not.toHaveClass('owl-motion');
  rerender(boundary(<Owlffer mood="hello" size={64} />));
  expect(owl()).not.toHaveClass('owl-motion');
  advance(500);
  rerender(boundary(waiting));
  advance(250);
  expect(owl()).toHaveClass('owl-motion');
});

it('keeps simultaneous loaders and the following empty result quiet without blocking explicit replay', () => {
  const { rerender } = render(boundary(<>{waiting}<OwlfferLoader mood="curious" message="Thinking…" /></>));
  advance(250);
  expect(screen.getAllByRole('status')).toHaveLength(2);
  expect(document.querySelectorAll('.owl-motion')).toHaveLength(1);
  rerender(boundary(<Owlffer mood="searching" size={64} />));
  expect(owl()).not.toHaveClass('owl-motion');
  rerender(boundary(<Owlffer mood="searching" size={64} playOnce />));
  expect(owl()).toHaveClass('owl-motion');
});
