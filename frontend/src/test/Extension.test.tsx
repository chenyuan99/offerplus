import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'
import { VerifiedDashboard } from './VerifiedDashboard'
import { ConnectExtension, registeredCallback, SavedJobs } from '../pages/Extension'

const auth = vi.hoisted(() => ({ onAuthStateChange: vi.fn(), getSession: vi.fn() }))
const { order, revoke } = vi.hoisted(() => ({ order: vi.fn(), revoke: vi.fn() }))
vi.mock('../lib/supabase', () => ({
  supabase: { auth, from: () => ({ select: () => ({ order, eq: () => ({ eq: () => ({ order }), order, data: [] }) }) }), rpc: revoke },
}))
vi.mock('../services/cooldowns', () => ({ loadCooldowns: async () => [] }))

test('dashboard refreshes on focus after a confirmed submission', async () => {
  order.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({
    data: [
      {
        id: 7, user_id: 'owner',
        job_title: 'Engineer',
        company_name: 'Example',
        date_applied: '2026-10-01',
        status: 'applied',
      },
    ],
  })
  render(
    <MemoryRouter>
      <VerifiedDashboard />
    </MemoryRouter>,
  )
  await waitFor(() => expect(order).toHaveBeenCalledTimes(1))
  expect(await screen.findByRole('button', { name: 'All 0' })).toBeVisible()
  fireEvent.focus(window)
  expect(await screen.findByText('Engineer')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'All 1' })).toBeVisible()
})

test('saved list links to the application and revokes only on confirmation', async () => {
  order.mockResolvedValueOnce({
    data: [
      {
        id: 'job',
        company_name: 'Example',
        job_title: 'Engineer',
        job_url: 'https://example.test/1',
        application_id: 7,
      },
    ],
  })
  vi.stubGlobal('confirm', vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true))
  revoke.mockResolvedValue({ error: null })
  render(
    <MemoryRouter>
      <SavedJobs />
    </MemoryRouter>,
  )
  expect((await screen.findByText('View application')).getAttribute('href')).toBe('/edit/7')
  const disconnect = screen.getByText('Disconnect all Chrome sessions')
  fireEvent.click(disconnect)
  expect(revoke).not.toHaveBeenCalled()
  fireEvent.click(disconnect)
  expect(await screen.findByText('Chrome access revoked.')).toBeTruthy()
  expect(revoke).toHaveBeenCalledWith('revoke_chrome_grants')
  vi.unstubAllGlobals()
})

test('only an exact configured HTTPS Chrome callback can receive a grant or cancellation', () => {
  const approved = 'https://' + 'a'.repeat(32) + '.chromiumapp.org/offerplus'
  const unknown = approved.replace('aaaa', 'bbbb')
  expect(registeredCallback(approved, approved)).toBe(approved)
  expect(registeredCallback(unknown, approved)).toBeUndefined()
  expect(registeredCallback(approved, '')).toBeUndefined()
  expect(registeredCallback(approved + '?next=other', approved)).toBeUndefined()
  expect(registeredCallback('https://unrelated.test/', 'https://unrelated.test/')).toBeUndefined()
})

const callback = 'https://' + 'b'.repeat(32) + '.chromiumapp.org/offerplus'
const challenge = 'c'.repeat(43)
const state = 'a'.repeat(64)
function consent(registered: string) {
  vi.stubEnv('NEXT_PUBLIC_CHROME_REDIRECTS', registered)
  const replace = vi.fn()
  const search = '?' + new URLSearchParams({ state, challenge, redirect_uri: callback })
  vi.stubGlobal('location', { search, replace })
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
  render(<ConnectExtension />)
  return replace
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

test.each([['', /disabled/], [callback.replace('bbbb', 'aaaa'), /not registered/]])(
  'unavailable Chrome installation never redirects or requests consent (%s)',
  (configured, message) => {
    const replace = consent(String(configured))
    expect(screen.getByRole('alert').textContent).toMatch(message)
    expect(screen.queryByRole('button')).toBeNull()
    expect(replace).not.toHaveBeenCalled()
  },
)

test('sign-in in another tab resumes consent and sends only an approved code and state to Chrome', async () => {
  const replace = consent(callback)
  const update = auth.onAuthStateChange.mock.calls[0][0]
  act(() => update('INITIAL_SESSION', null))
  expect(screen.getByRole('link').getAttribute('href')).toBe('/login')
  const session = { user: { id: 'one', email: 'one@example.test' }, access_token: 'fixture' }
  auth.getSession.mockResolvedValue({ data: { session } })
  const code = 'f'.repeat(64)
  const request = vi.fn().mockResolvedValue(Response.json({ code }))
  vi.stubGlobal('fetch', request)
  act(() => update('SIGNED_IN', session))
  expect(request).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Allow access' }))
  await waitFor(() => expect(replace).toHaveBeenCalledWith(callback + '?state=' + state + '&code=' + code))
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ redirect_uri: callback, challenge })
})

test('cancelling consent returns state to the approved callback without exchanging any credentials', async () => {
  const replace = consent(callback)
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  const update = auth.onAuthStateChange.mock.calls[0][0]
  act(() => update('SIGNED_IN', { user: { id: 'one', email: 'one@example.test' } }))
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(replace).toHaveBeenCalledWith(callback + '?state=' + state + '&error=denied')
  expect(request).not.toHaveBeenCalled()
  expect(auth.getSession).not.toHaveBeenCalled()
})
