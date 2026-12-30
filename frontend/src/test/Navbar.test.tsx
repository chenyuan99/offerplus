import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Navbar } from '../components/Navbar';

vi.mock('../lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
  } },
}));

describe('Navbar', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  const renderNavbar = (props = {}) => {
    return render(
      <MemoryRouter>
        <Navbar isMenuOpen={false} setIsMenuOpen={() => {}} {...props} />
      </MemoryRouter>
    );
  };

  it('renders the logo', () => {
    renderNavbar();
    expect(screen.getByText('OfferPlus')).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Color theme' })).toBeInTheDocument();
  });

  //= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-public-navigation
  //# Signed-out navigation SHALL offer InterviewGPT, Login and Register with the theme switch in the bar.
  it('renders navigation links for a signed-out user', () => {
    renderNavbar();
    expect(screen.queryByRole('button', { name: 'Account menu' })).toBeNull();
    for (const name of ['InterviewGPT', 'Login', 'Register']) {
      fireEvent.click(screen.getByRole('link', { name }));
      expect(screen.getByRole('link', { current: 'page' })).toHaveTextContent(name);
    }
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });

  it('toggles mobile menu when button is clicked', () => {
    const setIsMenuOpen = vi.fn();
    renderNavbar({ isMenuOpen: false, setIsMenuOpen });
    
    const menuButton = screen.getByRole('button', { name: /open main menu/i });
    fireEvent.click(menuButton);
    
    expect(setIsMenuOpen).toHaveBeenCalledWith(true);
  });
});
