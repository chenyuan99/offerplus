import { it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Landing } from '../components/Landing';

//= openspec/changes/redesign-homepage/specs/redesign-homepage/spec.md#requirement-product-preview
//# The homepage SHALL show a filterable sample tracker and a visible registration action on a 320 by 640 screen.
//= openspec/changes/integrate-owlffer-web/specs/website-mascot/spec.md#requirement-welcome-and-empty-state
//# The website SHALL greet visitors and reserve the calm owl for a successfully loaded, empty, unfiltered tracker.
it('filters the sample without losing the registration and sign-in links', () => {
  render(<HelmetProvider><MemoryRouter><Landing /></MemoryRouter></HelmetProvider>);
  expect(document.querySelector('[data-owlffer="hello"]')).toBeInTheDocument();
  expect(screen.getByText('Sample data')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Offer' }));
  expect(screen.queryByText('Juniper Labs')).toBeNull();
  expect(screen.getByText('Atlas Studio')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'All' }));
  expect(screen.getByText('Juniper Labs')).toBeVisible();
  const registration = screen.getByRole('link', { name: 'Get started' });
  expect(registration).toHaveAttribute('href', '/register');
  expect(registration).toHaveClass('bg-[#861F41]', 'text-white');
  expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  expect(screen.getByRole('link', { name: 'H-1B research' })).toHaveAttribute('href', '/h1b');
  expect(screen.getByRole('link', { name: 'MCP integration' })).toHaveAttribute('href', '/docs/mcp');
});

it('keeps the unverified customer endorsement off the homepage', () => {
  render(<HelmetProvider><MemoryRouter><Landing /></MemoryRouter></HelmetProvider>);
  expect(screen.getByText('Sample data')).toBeVisible();
  expect(screen.queryByText(/Sarah Chen|Software Engineer at Google/i)).toBeNull();
});
