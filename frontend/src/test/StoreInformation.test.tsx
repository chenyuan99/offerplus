import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { Privacy } from '../pages/Privacy';
import { Support } from '../pages/Support';

//= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-information
//# The website SHALL provide public privacy and support pages covering iOS data and account deletion.
it('offers help, deletion instructions and public policy links without an account', () => {
  render(<HelmetProvider><MemoryRouter><Support /></MemoryRouter></HelmetProvider>);
  expect(screen.getByRole('link', { name: 'support@offerplus.io' })).toHaveAttribute('href', 'mailto:support@offerplus.io');
  expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy');
  fireEvent.click(screen.getByText('How do I delete my account?'));
  expect(screen.getByText(/type DELETE/)).toBeVisible();
});

it('explains iOS storage, third parties, account metrics, retention and deletion', () => {
  render(<HelmetProvider><MemoryRouter><Privacy /></MemoryRouter></HelmetProvider>);
  for (const phrase of ['Keychain', 'Logo.dev', 'OpenAI', 'linked to your account ID', '90 days', 'Delete account']) {
    expect(screen.getByRole('article')).toHaveTextContent(phrase);
  }
  expect(screen.getByRole('link', { name: 'Help & support' })).toHaveAttribute('href', '/support');
});

it('explains the Chrome transfer, session lifetime, usage counters and revocation', () => {
  render(<HelmetProvider><MemoryRouter><Privacy /></MemoryRouter></HelmetProvider>);
  for (const phrase of ['review and approve', 'one hour', 'Disconnect all Chrome sessions', 'counts include connections', 'Limited Use']) {
    expect(screen.getByRole('article')).toHaveTextContent(phrase);
  }
});

it('offers Chrome connection and recovery help before login', () => {
  render(<HelmetProvider><MemoryRouter><Support /></MemoryRouter></HelmetProvider>);
  fireEvent.click(screen.getByText('How do I connect OfferPlus for Chrome?'));
  expect(screen.getByText(/Chrome 116/)).toBeVisible();
  fireEvent.click(screen.getByText('What if Chrome shows the wrong job or a save fails?'));
  expect(screen.getByText(/check Saved Jobs before retrying/)).toBeVisible();
});
