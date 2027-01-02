import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase, type User } from '../lib/supabase';
import { LocalConnections } from '../components/LocalConnections';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import Seo from '../components/SEO';

const origin = import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') || 'https://your-project.supabase.co';
const guide = 'https://github.com/chenyuan99/offerplus/tree/develop/mcp';
const code = 'whitespace-pre-wrap rounded-lg bg-gray-50 p-4 text-sm [overflow-wrap:anywhere]';
const link = 'font-medium text-[#861F41] underline focus-visible:outline-2 focus-visible:outline-[#861F41]';

function AccountSetup({ user }: Readonly<{ user: User | null | undefined }>) {
  if (user === undefined) return <LoadingSpinner text="Checking account" />;
  if (user) return <LocalConnections account={user} setup key={user.id} />;
  return (
    <p>
      <Link to="/login" className={link}>
        Sign in
      </Link>{' '}
      and return here to choose the account and permissions.
    </p>
  );
}

export function McpDocs() {
  const [user, setUser] = useState<User | null>();
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => subscription.unsubscribe();
  }, []);
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-8 text-gray-900 [overflow-wrap:anywhere] sm:py-12">
      <Seo
        title="Connect local MCP | Offers+"
        description="Choose what a local assistant can read and review each proposed change."
        url="/docs/mcp"
      />
      <header className="space-y-3">
        <h1 className="text-3xl font-bold">Connect your local assistant</h1>
        <p>
          Use OfferPlus with a trusted MCP client on your Mac. Your browser session stays here. Keychain stores the
          connection for up to seven days. Check the macOS prompt when the helper reads it and allow access once.
        </p>
      </header>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">1. Start from your terminal</h2>
        <p>
          Use macOS with Xcode Command Line Tools and Node 22.18 or newer on the 22 line, or Node 24+. From the{' '}
          <a className={link} href={guide}>
            OfferPlus repository
          </a>
          , run these commands yourself.
        </p>
        <pre className={code}>{`cd mcp
npm ci --ignore-scripts
swiftc src/Keychain.swift -o offerplus-keychain
node src/index.js connect ${origin}`}</pre>
        <p>
          Leave the terminal open. Never share passwords, browser tokens, keys or cookies. No local secrets file is
          needed.
        </p>
      </section>
      <AccountSetup user={user} />
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">2. Start the assistant after pairing</h2>
        <p>
          Use the absolute path to your checkout and a supported Node executable. Add this entry to your MCP client and
          restart it.
        </p>
        <pre className={code}>
          {JSON.stringify(
            {
              mcpServers: {
                offersplus: {
                  command: 'node',
                  args: ['/absolute/path/offerplus/mcp/src/index.js', '--paired', origin],
                },
              },
            },
            null,
            2,
          )}
        </pre>
        <p>
          Try “List my recent applications.” Check eligibility before applying. Stop if the check fails or the employer
          is uncertain.
        </p>
        <p>
          To review a change, refresh requests here or in{' '}
          <Link className={link} to="/profile">
            Profile
          </Link>
          . Confirm the job, company and exact change. If interrupted, check the record and reuse the same request ID
          and details. Never submit again to resolve a tracking error.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Disconnect or start over</h2>
        <p>
          Wrong account or permissions? Disconnect in Profile, clear the local connection below, then switch accounts
          and repeat setup. To cancel before pairing, choose Deny or press Return in the terminal. Disconnect any
          pending approval.
        </p>
        <pre className={code}>node src/index.js disconnect {origin}</pre>
        <p>
          After expiry, run connect again and restart the assistant. If Keychain is unavailable, unlock it and check the
          helper build. Signing out of the browser alone leaves the connection active.
        </p>
        <p>
          Moving from a session client? Stop it, remove the old access token from the environment and local settings,
          and remove its environment-file argument. Delete the old file only if nothing else uses it. Removing a copy
          does not invalidate an issued token. See the{' '}
          <a className={link} href={guide}>
            setup guide
          </a>{' '}
          for recovery.
        </p>
        <p>
          Use Tab to reach each control, Space to select permissions and Enter on buttons. On narrow screens or at high
          zoom, settings stack vertically.
        </p>
      </section>
    </div>
  );
}
