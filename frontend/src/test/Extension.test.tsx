import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import { Dashboard } from '../pages/Dashboard'
import { registeredCallback, SavedJobs } from '../pages/Extension'

const { order, revoke } = vi.hoisted(() => ({ order: vi.fn(), revoke: vi.fn() }))
vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ order }) }), rpc: revoke },
}))
vi.mock('../components/CooldownTracker', () => ({ CooldownTracker: () => null }))

test('dashboard refreshes on focus after a confirmed submission', async () => {
  order.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({
    data: [
      {
        id: 7,
        job_title: 'Engineer',
        company_name: 'Example',
        date_applied: '2026-10-01',
        status: 'applied',
      },
    ],
  })
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  )
  await waitFor(() => expect(order).toHaveBeenCalledTimes(1))
  expect(screen.queryByText('Total')).toBeNull()
  fireEvent.focus(window)
  expect(await screen.findByText('Engineer')).toBeTruthy()
  expect(screen.getByText('Total').parentElement?.textContent).toContain('1')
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
