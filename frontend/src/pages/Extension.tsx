import { Owlffer } from '../components/Owlffer'
import { OwlfferLoader } from '../components/OwlfferLoader'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { opportunityHref } from '../services/resumeOpportunity'
import { supabase, type User } from '../lib/supabase'

// Only deployment configuration supplies the navigation target. The request
// selects an exact registered callback and cannot supply a new destination.
export function registeredCallback(requested: string | null, configured: string) {
  const approved = configured.split(',').map((value) => value.trim())
  return approved.find(
    (value) => /^https:\/\/[a-p]{32}\.chromiumapp\.org\/offerplus$/.test(value) && value === requested,
  )
}

const card = 'max-w-xl mx-auto bg-white rounded-xl border border-gray-200 p-6 mt-8 space-y-5 text-gray-900'
const button = 'bg-[#861F41] text-white rounded-lg px-4 py-2 disabled:opacity-50'

export function ConnectExtension() {
  const [user, setUser] = useState<User | null>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => subscription.unsubscribe()
  }, [])
  const params = new URLSearchParams(location.search)
  const configured = import.meta.env.NEXT_PUBLIC_CHROME_REDIRECTS ?? ''
  const redirect_uri = registeredCallback(params.get('redirect_uri'), configured)
  const state = params.get('state') ?? ''
  const challenge = params.get('challenge') ?? ''
  if (!/^[a-f0-9]{64}$/.test(state) || !/^[\w-]{43}$/.test(challenge))
    return <p role="alert">Close this window and start a new connection from the OfferPlus extension.</p>
  if (!configured.trim())
    return <p role="alert">Chrome sign-in is disabled on this site. You can still review job details locally.</p>
  if (!redirect_uri)
    return <p role="alert">This installation is not registered. Close this window and use the connected OfferPlus build.</p>
  if (user === undefined) return <p>Checking account…</p>
  if (!user)
    return (
      <>
        <p>Sign in, then return to this window to approve the extension.</p>
        <a className={button} href="/login" target="_blank" rel="noreferrer">
          Sign in to OfferPlus ↗
        </a>
      </>
    )
  const callback = new URL(redirect_uri)
  callback.searchParams.set('state', state)
  function finish(key: 'code' | 'error', value: string) {
    callback.searchParams.set(key, value)
    window.location.replace(callback.href)
  }
  async function approve() {
    setBusy(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      if (!session || session.user.id !== user?.id) throw new Error('Account changed during authorization')
      const response = await fetch(
        import.meta.env.NEXT_PUBLIC_SUPABASE_URL + '/functions/v1/agent-api/auth/extension/authorize',
        {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ redirect_uri, challenge }),
        },
      )
      if (!response.ok) throw new Error('Extension authorization failed')
      const { code } = await response.json()
      if (typeof code !== 'string' || !/^[a-f0-9]{64}$/.test(code)) throw new Error('Invalid authorization code')
      finish('code', code)
    } catch {
      setError('Unable to connect. Verify the registered extension or try signing in again.')
      setBusy(false)
    }
  }
  return (
    <section className={card}>
      <h1 className="text-2xl font-bold">Connect OfferPlus for Chrome?</h1>
      <p>
        Allow access for one hour as <strong>{user.email}</strong>.
      </p>
      <p>
        The extension can save a description to ResumeGPT after review, read and save jobs, check application history, cooldowns and H-1B filings, and
        record applications you confirm. It cannot submit to employers or read your resume.
      </p>
      <p className="text-sm break-all">
        Chrome extension ID · {new URL(redirect_uri).hostname.split('.')[0]}
      </p>
      <button className={button} disabled={busy} onClick={approve}>
        Allow access
      </button>
      <button className="ml-4" disabled={busy} onClick={() => finish('error', 'denied')}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

type Saved = {
  id: string
  company_name: string
  job_title: string
  job_url: string
  application_id: number | null
}
//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-saved-jobs
//# Saved jobs SHALL show the calm pose only for a successfully loaded empty list.
//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-record-loading
//# Saved jobs and the application editor SHALL pair an immediate label with a delayed waiting owl during the initial fetch and remove both on success or failure.
export function SavedJobs() {
  const [rows, setRows] = useState<Saved[]>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let latest = 0
    async function refresh() {
      const request = ++latest
      const { data, error } = await supabase
        .from('saved_jobs')
        .select('id,company_name,job_title,job_url,application_id')
        .order('created_at', { ascending: false })
      if (request !== latest) return
      setLoadFailed(Boolean(error || !data))
      if (!error && data) setRows(data)
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => {
      latest++
      window.removeEventListener('focus', refresh)
    }
  }, [])
  async function revoke() {
    if (!window.confirm('Disconnect every OfferPlus Chrome session?')) return
    const { error } = await supabase.rpc('revoke_chrome_grants')
    setNotice(error ? 'Could not disconnect. Please retry.' : 'Chrome access revoked.')
  }
  return (
    <section className={card}>
      <Link to="/dashboard">← Dashboard</Link>
      <h1 className="text-2xl font-bold">Saved jobs</h1>
      {loadFailed && <p role="alert">Could not load saved jobs. Try refreshing.</p>}
      {!rows && !loadFailed && <OwlfferLoader mood="waiting" message="Loading saved jobs…" />}
      {!loadFailed && rows?.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <Owlffer mood="calm" size={72} />
          <p>Save a listing with OfferPlus for Chrome to see it here.</p>
        </div>
      )}
      {rows?.map((row) => (
        <article key={row.id} className="border-t border-gray-200 pt-4">
          <a className="text-[#861F41] font-semibold" href={row.job_url} rel="noreferrer" target="_blank">
            {row.job_title} ↗
          </a>
          <p>{row.company_name}</p>
          <Link className="mr-4 inline-flex min-h-11 items-center font-medium text-[#861F41] hover:underline"
            to={opportunityHref('resumegpt', { savedJobId: row.id })}>Open in ResumeGPT</Link>
          {row.application_id && (
            <Link className="underline" to={'/edit/' + row.application_id}>
              View application
            </Link>
          )}
        </article>
      ))}
      <button className={button} onClick={revoke}>
        Disconnect all Chrome sessions
      </button>
      <output>{notice}</output>
    </section>
  )
}
