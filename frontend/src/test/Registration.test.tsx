import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import RegisterPage from '../pages/RegisterPage';
import Auth from '../components/auth/Auth';

vi.mock('../components/auth/Auth', () => ({ default: vi.fn() }));

//= openspec/changes/restore-registration/specs/registration/spec.md#requirement-registration-recovery
//# The registration page SHALL keep a sign-in link and a retry action available if the form fails to render.
test('a widget crash leaves sign-in available and Retry remounts sign-up', () => {
  vi.mocked(Auth).mockImplementation(() => { throw new Error('Widget unavailable'); });
  render(<RegisterPage />, { onCaughtError: () => {} });
  expect(screen.getByRole('alert')).toHaveTextContent('load the registration form');
  expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/login');

  vi.mocked(Auth).mockImplementation(({ view }) => <form aria-label={view} />);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(screen.getByRole('form', { name: 'sign_up' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});
