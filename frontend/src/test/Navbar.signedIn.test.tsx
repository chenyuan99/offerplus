import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { Navbar } from '../components/Navbar';
import { supabase } from '../lib/supabase';

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { email: 'reader@example.test' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(),
    },
  },
}));

function Fixture() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  return <>
    <Navbar isMenuOpen={open} setIsMenuOpen={setOpen} />
    <output>{location.pathname}</output>
  </>;
}

async function renderSignedInNavbar(path = '/dashboard') {
  render(<MemoryRouter initialEntries={[path]}><Fixture /></MemoryRouter>);
  return screen.findByRole('button', { name: 'Account menu' });
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});

const links = ['Dashboard', 'Saved Jobs', 'Referrals', 'Reapply', 'JobGPT', 'ResumeGPT', 'InterviewGPT'];

//= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-responsive-destinations
//# The fixed 64px navigation SHALL show signed-in page links in two ordered text groups without icons, counts or Add Application.
it('lists the same seven text destinations before the account controls', async () => {
  await renderSignedInNavbar();
  fireEvent.click(screen.getByRole('button', { name: 'Open main menu' }));
  const mobile = screen.getByRole('dialog');
  const bar = screen.getByRole('navigation');
  for (const [root, labels] of [[bar, ['OfferPlus', ...links]], [mobile, [...links, 'Profile']]] as const) {
    expect(within(root).getAllByRole('link').map(a => a.textContent)).toEqual(labels);
    expect(root.querySelector('a svg')).toBeNull();
  }
  fireEvent.click(within(mobile).getByRole('link', { name: 'Saved Jobs' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('/saved-jobs');
});

//= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-current-destination
//# Only the current destination SHALL have bold text, a 2px brand underline and aria-current="page".
it('updates the single current destination including nested interview paths', async () => {
  const button = await renderSignedInNavbar('/interview/problems/example');
  const bar = screen.getByRole('navigation');
  expect(within(bar).getByRole('link', { current: 'page' })).toHaveTextContent('InterviewGPT');
  for (const name of [...links, 'Profile']) {
    if (name === 'Profile') fireEvent.click(button);
    fireEvent.click(within(bar).getByRole('link', { name }));
    if (name === 'Profile') fireEvent.click(button);
    const active = within(bar).getByRole('link', { current: 'page' });
    expect(active).toHaveTextContent(name);
    expect(active).toHaveClass('font-bold', 'decoration-2');
  }
});

//= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-account-disclosure
//# Signed-in navigation SHALL reveal the email only inside the open menu, followed by Profile, Install OfferPlus when available, Theme and Sign out.
it('keeps email private, restores keyboard focus, dismisses outside and signs out', async () => {
  const user = userEvent.setup();
  const button = await renderSignedInNavbar();
  expect(document.body).not.toHaveTextContent('reader@example.test');
  button.focus();
  await user.keyboard('{Enter}{Tab}');
  expect(screen.getByRole('link', { name: 'Profile' })).toHaveFocus();
  expect(screen.getByText('reader@example.test')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Install OfferPlus' })).toBeNull();
  await user.click(screen.getByRole('radio', { name: 'Dark' }));
  await user.keyboard('{Escape}');
  expect(button).toHaveFocus();
  expect(document.body).not.toHaveTextContent('reader@example.test');
  await user.keyboard(' ');
  expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await user.click(document.body);
  expect(button).toHaveAttribute('aria-expanded', 'false');
  await user.click(button);
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(supabase.auth.signOut).toHaveBeenCalledOnce();
  expect(screen.getByRole('status')).toHaveTextContent('/login');
});

it('retains a deferred prompt across menu changes, consumes it once and hides it after install', async () => {
  const button = await renderSignedInNavbar();
  const prompt = vi.fn().mockResolvedValue(undefined);
  const offer = () => act(() => {
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt }));
  });
  const install = () => screen.queryByRole('button', { name: 'Install OfferPlus' });
  offer();
  expect(install()).toBeNull();
  fireEvent.click(button);
  expect(install()).toHaveTextContent('Install OfferPlus');
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: 'Open main menu' }));
  fireEvent.click(screen.getByRole('button', { name: 'Install OfferPlus' }));
  expect(prompt).toHaveBeenCalledOnce();
  expect(install()).toBeNull();
  offer();
  expect(install()).toBeVisible();
  act(() => { window.dispatchEvent(new Event('appinstalled')); });
  expect(install()).toBeNull();
});

it.each([false, true])('handles touch iPad with standalone=%s', async standalone => {
  vi.stubGlobal('navigator', { platform: 'MacIntel', maxTouchPoints: 5, standalone });
  fireEvent.click(await renderSignedInNavbar());
  const install = screen.queryByRole('button', { name: 'Install OfferPlus' });
  if (standalone) {
    expect(install).toBeNull();
  } else {
    expect(install).toBeVisible();
    fireEvent.click(install!);
    expect(screen.getByRole('dialog', { name: 'Install OfferPlus' })).toHaveTextContent('Add to Home Screen');
  }
});
