import { it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Footer } from '../components/Footer';
import { OwlfferGallery } from '../pages/owlffer';

function gallery(pose: string) {
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/owlffer?pose=' + pose]}>
        <OwlfferGallery />
      </MemoryRouter>
    </HelmetProvider>,
  );
}

function featured() {
  return screen.getByRole('figure').querySelector('[data-owlffer]');
}

//= openspec/changes/showcase-owlffer/specs/mascot-gallery/spec.md#requirement-public-gallery
//# The website SHALL expose all eleven numbered expressions and the Chrome save nod at /owlffer without requiring sign-in.
it('links to the gallery from the shared footer', () => {
  render(<MemoryRouter><Footer /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Meet Owl’ffer' })).toHaveAttribute('href', '/owlffer');
});

it('selects each of the twelve expressions, with a safe fallback for unknown links', () => {
  gallery('missing');
  expect(featured()).toHaveAttribute('data-owlffer', 'searching');
  const choices = screen.getAllByRole('radio');
  expect(choices).toHaveLength(12);
  const codes = new Set<string>();
  for (const radio of choices) {
    fireEvent.click(radio);
    expect(radio).toBeChecked();
    expect(featured()).toHaveAttribute('data-owlffer', radio.getAttribute('value'));
    expect(document.querySelectorAll('svg.owl-motion')).toHaveLength(1);
    codes.add(screen.getByRole('heading', { level: 2 }).querySelector('span')?.textContent ?? '');
  }
  expect(codes).toEqual(new Set([...Array.from({ length: 11 }, (_, i) => 'H' + (i + 1)), 'Chrome']));
});

it('opens direct links and wraps the featured controls in both directions', () => {
  gallery('celebration');
  expect(featured()).toHaveAttribute('data-owlffer', 'celebration');
  fireEvent.click(screen.getByRole('button', { name: 'Next expression' }));
  expect(screen.getByRole('radio', { name: 'Searching' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Previous expression' }));
  expect(screen.getByRole('radio', { name: 'Offer' })).toBeChecked();
});

//= openspec/changes/showcase-owlffer/specs/mascot-gallery/spec.md#requirement-preview-controls
//# The gallery SHALL keep thumbnails still, allow replay and still previews of the selected expression, and honor reduced motion.
it('restarts only the featured artwork and keeps stills through selection until play', () => {
  gallery('accepted');
  const original = featured();
  const thumbnail = document.querySelector('fieldset svg');
  fireEvent.click(screen.getByRole('button', { name: 'Replay' }));
  expect(featured()).not.toBe(original);
  expect(document.querySelector('fieldset svg')).toBe(thumbnail);
  fireEvent.click(screen.getByRole('button', { name: 'Still' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Waiting' }));
  expect(document.querySelectorAll('svg.owl-motion')).toHaveLength(0);
  expect(featured()).toHaveAttribute('data-owlffer', 'waiting');
  fireEvent.click(screen.getByRole('button', { name: 'Play' }));
  expect(featured()).toHaveClass('owl-motion');
});
