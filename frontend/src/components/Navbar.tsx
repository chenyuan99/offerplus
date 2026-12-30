import { useCallback, useState, useRef, useEffect, type KeyboardEvent } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, User as UserIcon, ChevronDown } from 'lucide-react';
import { useInstallOffer } from '../hooks/useInstallOffer';
import { useThemePreference } from '../hooks/useThemePreference';
import { supabase, type User as SupabaseUser } from '../lib/supabase';
import { ThemeSelector } from './ThemeSelector';
import { InstallApp } from './InstallApp';

interface NavbarProps {
  isMenuOpen: boolean;
  setIsMenuOpen: (isOpen: boolean) => void;
}

export function Navbar(props: Readonly<NavbarProps>) {
  const navigate = useNavigate();
  const [user, setUser] = useState<SupabaseUser | null>(null);

  useEffect(() => {
    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user || null);
    });

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    await supabase.auth.signOut();
    navigate('/login');
  }

  return <NavbarView {...props} account={user} signOut={signOut} />;
}

//= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-responsive-destinations
//# The fixed 64px navigation SHALL show signed-in page links in two ordered text groups without icons, counts or Add Application.
const PAGES = [
  ['/dashboard', 'Dashboard'],
  ['/saved-jobs', 'Saved Jobs'],
  ['/referrals', 'Referrals'],
  ['/reapply', 'Reapply'],
];
const INTERVIEW = ['/interview', 'InterviewGPT'];
const TOOLS = [['/jobgpt', 'JobGPT'], ['/resumegpt', 'ResumeGPT'], INTERVIEW];
const PUBLIC_PAGES = [INTERVIEW, ['/login', 'Login'], ['/register', 'Register']];

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-[#861F41]';
const INSET_FOCUS = `${FOCUS} focus-visible:-outline-offset-2`;
const ROW = `flex min-h-11 items-center rounded-md px-3 hover:bg-gray-100 ${INSET_FOCUS}`;

//= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-current-destination
//# Only the current destination SHALL have bold text, a 2px brand underline and aria-current="page".
function destinationStyle(active: boolean) {
  return active
    ? 'font-bold text-gray-900 underline decoration-2 decoration-[var(--op-accent,#861F41)] underline-offset-4'
    : 'font-medium text-gray-700';
}

function Destinations({ signedIn, close }: Readonly<{ signedIn: boolean; close: () => void }>) {
  return (signedIn ? [PAGES, TOOLS] : [PUBLIC_PAGES]).map(group => (
    <div key={group[0][0]} className="flex flex-col border-b border-gray-200 py-2 lg:flex-row lg:items-center lg:border-0 lg:py-0">
      {group.map(([to, label]) => (
        <NavLink
          key={to}
          to={to}
          end={to !== '/interview'}
          onClick={close}
          className={({ isActive }) => {
            if (to === '/register' && !isActive) {
              return `flex min-h-11 items-center rounded-md px-3 font-medium lg:ml-4 lg:bg-[#861F41] lg:text-white lg:hover:bg-[#621531] focus-visible:outline-offset-2 ${FOCUS}`;
            }
            return `${ROW} lg:relative lg:h-16 lg:rounded-none lg:px-2.5 ${destinationStyle(isActive)} ${
              isActive ? 'lg:no-underline lg:after:absolute lg:after:inset-x-0 lg:after:bottom-0 lg:after:h-0.5 lg:after:bg-[var(--op-accent,#861F41)]' : ''
            }`;
          }}
        >
          {label}
        </NavLink>
      ))}
    </div>
  ));
}

//= openspec/changes/redesign-homepage/specs/redesign-homepage/spec.md#requirement-accessible-navigation
//# The mobile menu SHALL contain keyboard focus, close on Escape and restore focus to the trigger.
function containTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab' || (event.target as Element).closest('dialog') !== event.currentTarget) return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>('a, button, input:checked');
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

interface NavbarViewProps extends NavbarProps {
  account: Pick<SupabaseUser, 'email'> | null;
  signOut: () => void;
}

export function NavbarView({ isMenuOpen, setIsMenuOpen, account, signOut }: Readonly<NavbarViewProps>) {
  // Keep subscriptions alive even when both menus are closed.
  const theme = useThemePreference();
  const offer = useInstallOffer();
  const [showAccount, setShowAccount] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  const close = useCallback(() => {
    setShowAccount(false);
    setIsMenuOpen(false);
  }, [setIsMenuOpen]);

  useEffect(() => {
    if (!showAccount && !isMenuOpen) return;
    const desktop = globalThis.matchMedia('(min-width: 64rem)');
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, [showAccount, isMenuOpen, close]);

  useEffect(() => {
    if (!isMenuOpen) return;
    const dialog = dialogRef.current;
    const trigger = triggerRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      trigger?.focus();
    };
  }, [isMenuOpen]);

  useEffect(() => {
    if (!showAccount) return;
    function outside(event: Event) {
      if (!accountRef.current?.contains(event.target as Node)) setShowAccount(false);
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && !accountRef.current?.querySelector('dialog[open]')) {
        setShowAccount(false);
        accountButton.current?.focus();
      }
    }

    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [showAccount]);

  // Browser history and session changes can also navigate without a link click.
  const previous = useRef({ location, email: account?.email });
  useEffect(() => {
    const { location: lastLocation, email } = previous.current;
    previous.current = { location, email: account?.email };
    if (lastLocation !== location || (email && email !== account?.email)) close();
  }, [location, account?.email, close]);

  //= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-account-disclosure
  //# Signed-in navigation SHALL reveal the email only inside the open menu, followed by Profile, Install OfferPlus when available, Theme and Sign out.
  const controls = account && (
    <div className="p-1.5 text-sm text-gray-900">
      <p className="px-3 pt-2 wrap-anywhere text-gray-600">{account.email}</p>
      <NavLink to="/profile" end onClick={close} className={({ isActive }) => `${ROW} ${destinationStyle(isActive)}`}>
        Profile
      </NavLink>
      <InstallApp offer={offer} inMenu />
      <div className="my-1 border-y border-gray-200 px-3 pt-2">
        <span className="text-gray-600">Theme</span>
        <ThemeSelector {...theme} inMenu />
      </div>
      <button type="button" className={`${ROW} w-full`} onClick={() => { close(); signOut(); }}>
        Sign out
      </button>
    </div>
  );

  //= openspec/changes/simplify-top-navigation/specs/top-navigation/spec.md#requirement-public-navigation
  //# Signed-out navigation SHALL offer InterviewGPT, Login and Register with the theme switch in the bar.
  return (
    <>
      <nav className="fixed inset-x-0 top-0 z-50 bg-white text-gray-900 shadow-xs">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-1 px-2 min-[360px]:gap-2 min-[360px]:px-4 sm:px-6 lg:gap-5 lg:px-8">
          <NavLink to="/" end onClick={close} className={`mr-auto ${account ? 'lg:mr-0' : ''} text-xl font-bold tracking-tight text-[#861F41] aria-[current=page]:underline decoration-2 underline-offset-4 min-[360px]:text-2xl ${INSET_FOCUS}`}>
            OfferPlus
          </NavLink>
          <div className={`hidden items-center gap-5 text-sm whitespace-nowrap lg:flex ${account ? 'mr-auto' : ''}`}>
            <Destinations signedIn={!!account} close={close} />
          </div>
          {account ? (
            <div className="relative hidden h-full items-center lg:flex" ref={accountRef}>
              <button
                type="button"
                ref={accountButton}
                aria-label="Account menu"
                aria-expanded={showAccount}
                onClick={() => setShowAccount(!showAccount)}
                className={`flex min-h-11 items-center gap-2 rounded-md px-1 hover:bg-gray-50 ${INSET_FOCUS}`}
              >
                <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-gray-200 text-sm font-semibold">
                  {account.email?.charAt(0).toUpperCase() || <UserIcon className="size-5" />}
                </span>
                <ChevronDown aria-hidden="true" className="size-4" />
              </button>
              {showAccount && (
                <div className="absolute top-full right-0 max-h-[calc(100dvh-4rem)] w-64 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                  {controls}
                </div>
              )}
            </div>
          ) : (
            <>
              <InstallApp offer={offer} />
              <ThemeSelector {...theme} />
            </>
          )}
          <button
            ref={triggerRef}
            type="button"
            aria-label="Open main menu"
            aria-haspopup="dialog"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen(true)}
            className={`rounded-md p-2 text-gray-700 hover:bg-gray-100 lg:hidden ${INSET_FOCUS}`}
          >
            <Menu className="size-6" aria-hidden="true" />
          </button>
        </div>
      </nav>

      {isMenuOpen && (
        <dialog
          ref={dialogRef}
          aria-label="Main menu"
          className="fixed inset-x-0 top-0 m-0 max-h-dvh w-full max-w-none overflow-y-auto overscroll-contain bg-white text-gray-900 shadow-xl backdrop:bg-black/40"
          onCancel={event => { if (event.target === event.currentTarget) close(); }}
          onKeyDown={containTab}
          onClick={event => { if (event.target === event.currentTarget) close(); }}
        >
          <div className="flex h-16 items-center justify-between border-b border-gray-200 px-4">
            <span className="font-semibold">Menu</span>
            <button type="button" className={`p-2.5 ${INSET_FOCUS}`} aria-label="Close main menu" onClick={close}>
              <X className="size-6" aria-hidden="true" />
            </button>
          </div>
          <div className="px-1.5">
            <Destinations signedIn={!!account} close={close} />
          </div>
          {controls}
        </dialog>
      )}
    </>
  );
}
