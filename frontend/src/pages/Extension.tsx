import { Bookmark, ExternalLink, Plus } from 'lucide-react'
import { SaveJob, type Target } from '../career/Discovery'
import { recordUsage } from '../career/usage'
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
        record applications you confirm. It cannot submit to employers or read your resume text. When you choose Share summary and return to job in ResumeGPT,
        the panel can show version names and IDs, the confirmed event ID and sent date, keyword coverage and counts.
        File contents and evidence excerpts stay in OfferPlus.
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
  source: string
  application_id: number | null
}
//= openspec/changes/integrate-owlffer-discovery/specs/discovery-feedback/spec.md#requirement-saved-jobs
//# Saved jobs SHALL show the calm pose only for a successfully loaded empty list.
//= openspec/changes/animate-workspace-loading/specs/workspace-loading/spec.md#requirement-record-loading
//# Saved jobs and the application editor SHALL pair an immediate label with a delayed waiting owl during the initial fetch and remove both on success or failure.
export function SavedJobs() {
  const [adding, setAdding] = useState(false)
  const [saved, setSaved] = useState<Target>()
  const [rows, setRows] = useState<Saved[]>()
  const [loadFailed, setLoadFailed] = useState(false)
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let latest = 0
    async function refresh() {
      const request = ++latest
      const { data, error } = await supabase
        .from('saved_jobs')
        .select('id,company_name,job_title,job_url,source,application_id')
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
  }, [saved])
  async function revoke() {
    if (!window.confirm('Disconnect every OfferPlus Chrome session?')) return
    const { error } = await supabase.rpc('revoke_chrome_grants')
    setNotice(error ? 'Could not disconnect. Please retry.' : 'Chrome access revoked.')
  }
  return (
    <section className="mx-auto max-w-4xl space-y-5 px-4 py-8 text-gray-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Saved Jobs</h1>
          <p className="mt-1 text-sm text-gray-600">Keep roles here before you apply.</p>
        </div>
        {!adding && <button className={button + ' inline-flex items-center gap-2'} onClick={() => setAdding(true)}>
          <Plus size={17} aria-hidden="true" />Add job
        </button>}
      </div>
      {adding && <SaveJob cancel={() => setAdding(false)} onSaved={target => {
        setAdding(false)
        setSaved(target)
      }} />}
      {!adding && saved && <output className="block rounded-lg bg-gray-100 p-3 text-sm">
        {'applicationId' in saved ? 'Already in your applications.' : 'Job saved.'}{' '}
        <ResumeLink target={saved} />
      </output>}
      {loadFailed && <p role="alert">Could not refresh saved jobs. Try refreshing the page.</p>}
      {!rows && !loadFailed && <OwlfferLoader mood="waiting" message="Loading saved jobs…" />}
      {!loadFailed && rows?.length === 0 && !adding && (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-gray-300 p-8 text-center">
          <Owlffer mood="calm" size={72} />
          <p>Save a listing with Add job, OfferPlus for Chrome or swelist.</p>
        </div>
      )}
      <ul className="divide-y divide-gray-200 rounded-xl bg-white">
        {rows?.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-sm text-gray-600">
              <Bookmark size={15} aria-hidden="true" />{row.company_name}{row.source === 'swelist' && ' · swelist'}
            </p>
            <a className="mt-1 inline-block font-semibold break-words hover:underline" href={row.job_url} rel="noreferrer" target="_blank">
              {row.job_title} <ExternalLink className="inline" size={14} aria-hidden="true" />
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <ResumeLink target={{ savedJobId: row.id }} />
            {row.application_id && <Link className="underline" to={'/edit/' + row.application_id}>View application</Link>}
          </div>
        </li>)}
      </ul>
      <details className="text-sm text-gray-600">
        <summary className="cursor-pointer font-medium">Save from Chrome or swelist</summary>
        <p className="my-3">Use Save job in the Chrome extension, or set <code>OFFERPLUS_API_KEY</code> from{' '}
          <Link className="underline" to="/profile">Profile → Agent API Keys</Link>. Run <code>swelist run --role newgrad</code>{' '}
          and copy the save command beside a listing. Keep your key private.</p>
        <button className="underline" onClick={revoke}>Disconnect all Chrome sessions</button>
        <output>{notice}</output>
      </details>
    </section>
  )
}

function ResumeLink({ target }: Readonly<{ target: Target }>) {
  return <Link className="inline-flex min-h-11 items-center font-medium text-[#861F41] hover:underline"
    onClick={() => void recordUsage('saved_jobs.resume')}
    to={opportunityHref('resumegpt', target)}>Open in ResumeGPT</Link>
}
