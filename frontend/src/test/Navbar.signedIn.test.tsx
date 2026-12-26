import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { Navbar } from '../components/Navbar';

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { email: 'reader@example.org' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  },
}));

it('gives signed-in users a focus indicator and access to their profile', async () => {
  render(<MemoryRouter><Navbar isMenuOpen={false} setIsMenuOpen={vi.fn()} /></MemoryRouter>);
  const menu = await screen.findByRole('button', { name: /reader@example\.org/ });
  expect(screen.queryByRole('link', { name: 'Login' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Register' })).toBeNull();
  expect(menu).toHaveClass('focus-visible:ring-2');
  fireEvent.click(menu);
  expect(screen.getByRole('link', { name: 'reader@example.org' })).toHaveAttribute('href', '/profile');
});
