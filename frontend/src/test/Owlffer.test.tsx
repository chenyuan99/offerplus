import { render } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Owlffer } from '../components/Owlffer';

//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-local-expressions
//# Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.
//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-finite-playback
//# Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.
//= openspec/changes/expand-owlffer-motion/specs/extended-motion/spec.md#requirement-additional-expressions
//# React and SwiftUI SHALL render searching, waiting, mail, encouragement and accepted as local decorative poses with finite playback and a reduced-motion still.
it.each([
  'calm', 'curious', 'wink', 'discovery', 'hello', 'celebration', 'saved',
  'searching', 'waiting', 'mail', 'encouragement', 'accepted',
] as const)(
  'renders the %s pose as decorative local artwork and preserves it on redraw',
  mood => {
    const { container, rerender } = render(<Owlffer mood={mood} size={48} />);
    const pose = container.querySelector('svg');
    expect(pose).toHaveAttribute('data-owlffer', mood);
    expect(pose).toHaveAttribute('aria-hidden', 'true');
    expect(pose).toHaveAttribute('width', '48');
    expect(pose).toHaveAttribute('height', '48');
    expect(pose).toHaveClass('owl-motion');
    expect(pose?.querySelector('image, use, foreignObject, script')).toBeNull();
    rerender(<Owlffer mood={mood} size={48} playOnce={false} />);
    expect(container.querySelector('svg')).toBe(pose);
    expect(pose).not.toHaveClass('owl-motion');
    expect(pose?.querySelector('path')).toBeTruthy();
  },
);
