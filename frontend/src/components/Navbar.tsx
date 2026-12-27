import { useState, useRef, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, FileText, BarChart2, LogOut, User as UserIcon, ChevronDown, Briefcase, CalendarClock, MessagesSquare } from 'lucide-react';
import { supabase, type User as SupabaseUser } from '../lib/supabase';
import { ThemeSelector } from './ThemeSelector';
import { InstallApp } from './InstallApp';

interface NavbarProps {
  isMenuOpen: boolean;
  setIsMenuOpen: (isOpen: boolean) => void;
}

export function Navbar({
  isMenuOpen,
  setIsMenuOpen
}: Readonly<NavbarProps>) {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setShowUserMenu(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  //= openspec/changes/redesign-homepage/specs/redesign-homepage/spec.md#requirement-accessible-navigation
  //# The mobile menu SHALL contain keyboard focus, close on Escape and restore focus to the trigger.
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isMenuOpen) return;
    const dialog = dialogRef.current;
    const trigger = triggerRef.current;
    const desktop = globalThis.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => {
      if (desktop.matches) setIsMenuOpen(false);
    };
    dialog?.showModal();
    desktop.addEventListener('change', closeOnDesktop);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      dialog?.close();
      trigger?.focus();
    };
  }, [isMenuOpen, setIsMenuOpen]);

  const handleLogout = async () => {
    setIsMenuOpen(false);
    await supabase.auth.signOut();
    navigate('/login');
  };

  return (
    <>
      {/* Top Navbar */}
      <nav className="fixed top-0 left-0 right-0 bg-white shadow-xs z-50">
        <div className="max-w-7xl mx-auto px-2 min-[360px]:px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <Link to="/" className="text-xl min-[360px]:text-2xl font-bold tracking-tight">
                <span className="text-[#861F41]">OfferPlus</span>
              </Link>
            </div>

            <div className="ml-auto mr-3 hidden lg:flex lg:items-center lg:space-x-1">
              {user ? (
                <>
                  <Link
                    to="/dashboard"
                    className={`px-2 py-2 rounded-md text-sm font-medium ${
                      location.pathname === '/dashboard'
                        ? 'bg-gray-100 text-gray-900'
                        : 'text-gray-700 hover:text-gray-900 hover:bg-gray-50'
                    }`}
                  >
                    <span className="flex items-center">
                      <BarChart2 className="hidden xl:block h-4 w-4 mr-2" />
                      Dashboard
                    </span>
                  </Link>
                  <Link
                    to="/saved-jobs"
                    aria-current={location.pathname === '/saved-jobs' ? 'page' : undefined}
                    className={`px-2 py-2 rounded-md text-sm font-medium ${
                      location.pathname === '/saved-jobs'
                        ? 'bg-gray-100 text-gray-900'
                        : 'text-gray-700 hover:text-gray-900 hover:bg-gray-50'
                    }`}
                  >
                    <span className="flex items-center">
                      <Briefcase className="hidden xl:block h-4 w-4 mr-2" />
                      Saved Jobs
                    </span>
                  </Link>
                  <Link
                    to="/add-application"
                    className={`px-2 py-2 rounded-md text-sm font-medium ${
                      location.pathname === '/add-application'
                        ? 'bg-gray-100 text-gray-900'
                        : 'text-gray-700 hover:text-gray-900 hover:bg-gray-50'
                    }`}
                  >
                    <span className="flex items-center">
                      <FileText className="hidden xl:block h-4 w-4 mr-2" />
                      Add Application
                    </span>
                  </Link>
                  <NavLink
                    to="/referrals"
                    className="rounded-md px-2 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 aria-[current=page]:bg-gray-100 aria-[current=page]:text-gray-900"
                  >
                    Referrals
                  </NavLink>
                  <Link
                    to="/jobgpt"
                    className={`px-2 py-2 rounded-md text-sm font-medium ${
                      location.pathname === '/jobgpt'
                        ? 'bg-gray-100 text-gray-900'
                        : 'text-gray-700 hover:text-gray-900 hover:bg-gray-50'
                    }`}
                  >
                    JobGPT
                  </Link>
                  <Link
                    to="/resumegpt"
                    aria-current={location.pathname === '/resumegpt' ? 'page' : undefined}
                    className={`px-2 py-2 rounded-md text-sm font-medium ${
                      location.pathname === '/resumegpt'
                        ? 'bg-gray-100 text-gray-900'
                        : 'text-gray-700 hover:text-gray-900 hover:bg-gray-50'
                    }`}
                  >
                    ResumeGPT
                  </Link>
                  {/* User Menu */}
                  <div className="relative ml-3" ref={userMenuRef}>
                    <button
                      onClick={() => setShowUserMenu(!showUserMenu)}
                      className="flex items-center space-x-2 text-sm text-gray-700 hover:text-gray-900 rounded-md focus:outline-hidden focus-visible:ring-2 focus-visible:ring-[#861F41] focus-visible:ring-offset-2"
                    >
                      <div className="h-8 w-8 rounded-full bg-gray-200 flex items-center justify-center">
                        {user?.email ? (
                          <span className="text-sm font-medium text-gray-600">
                            {user.email.charAt(0).toUpperCase()}
                          </span>
                        ) : (
                          <UserIcon className="h-5 w-5 text-gray-500" />
                        )}
                      </div>
                      <span className="hidden xl:block max-w-36 truncate">{user.email}</span>
                      <ChevronDown className="h-4 w-4" />
                    </button>

                    {/* Dropdown Menu */}
                    {showUserMenu && (
                      <div className="absolute right-0 mt-2 w-48 rounded-md shadow-lg py-1 bg-white ring-1 ring-black ring-opacity-5">
                        <Link
                          to="/profile"
                          className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                          onClick={() => setShowUserMenu(false)}
                        >
                          <div className="flex items-center">
                            <UserIcon className="h-4 w-4 mr-2" />
                            {user.email}
                          </div>
                        </Link>
                        <NavLink
                          to="/interview"
                          className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 aria-[current=page]:underline underline-offset-4"
                          onClick={() => setShowUserMenu(false)}
                        >
                          <MessagesSquare aria-hidden="true" className="h-4 w-4 mr-2" />
                          InterviewGPT
                        </NavLink>
                        <NavLink
                          to="/reapply"
                          className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 aria-[current=page]:underline underline-offset-4"
                          onClick={() => setShowUserMenu(false)}
                        >
                          <CalendarClock aria-hidden="true" className="h-4 w-4 mr-2" />
                          Reapply
                        </NavLink>
                        <button
                          onClick={handleLogout}
                          className="flex items-center w-full px-4 py-2 text-sm text-left text-gray-700 hover:bg-gray-100"
                        >
                          <LogOut className="h-4 w-4 mr-2" />
                          Sign out
                        </button>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex space-x-4">
                  <NavLink
                    to="/interview"
                    className="rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 aria-[current=page]:underline underline-offset-4"
                  >
                    InterviewGPT
                  </NavLink>
                  <Link
                    to="/login"
                    className="text-gray-700 hover:text-gray-900 px-3 py-2 rounded-md text-sm font-medium"
                  >
                    Login
                  </Link>
                  <Link
                    to="/register"
                    className="bg-[#861F41] text-white hover:bg-[#621531] px-3 py-2 rounded-md text-sm font-medium"
                  >
                    Register
                  </Link>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 min-[360px]:gap-2">
              <InstallApp />
              <ThemeSelector />
              {/* Mobile menu button */}
              <div className="flex items-center lg:hidden">
                <button
                  ref={triggerRef}
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={isMenuOpen}
                  onClick={() => setIsMenuOpen(true)}
                  className="inline-flex items-center justify-center p-2 rounded-md text-gray-700 hover:text-gray-900 hover:bg-gray-100 focus:outline-hidden focus:ring-2 focus:ring-inset focus:ring-indigo-500"
                >
                  <span className="sr-only">Open main menu</span>
                  <Menu className="size-6" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </nav>

      {/* Mobile menu */}
      {isMenuOpen && (
        <dialog
          ref={dialogRef}
          aria-label="Main menu"
          className="fixed inset-x-0 top-0 m-0 max-h-dvh w-full max-w-none overflow-y-auto overscroll-contain bg-white text-gray-900 shadow-xl backdrop:bg-black/40"
          onCancel={() => setIsMenuOpen(false)}
        >
          <div className="flex h-16 items-center justify-between border-b border-gray-200 px-4">
            <span className="font-semibold">Menu</span>
            <button type="button" className="p-2.5" aria-label="Close main menu" onClick={() => setIsMenuOpen(false)}>
              <X className="size-6" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-1 p-2 wrap-anywhere">
            <NavLink
              to="/interview"
              className="block px-3 py-2 text-base font-medium text-gray-700 hover:bg-gray-100 aria-[current=page]:underline underline-offset-4"
              onClick={() => setIsMenuOpen(false)}
            >
              InterviewGPT
            </NavLink>
            {user ? (
              <>
                <Link
                  to="/dashboard"
                  className={`block px-3 py-2 text-base font-medium ${
                    location.pathname === '/dashboard'
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  <span className="flex items-center">
                    <BarChart2 className="h-5 w-5 mr-3" />
                    Dashboard
                  </span>
                </Link>
                <Link
                  to="/saved-jobs"
                  aria-current={location.pathname === '/saved-jobs' ? 'page' : undefined}
                  className={`block px-3 py-2 text-base font-medium ${
                    location.pathname === '/saved-jobs'
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  <span className="flex items-center">
                    <Briefcase className="h-5 w-5 mr-3" />
                    Saved Jobs
                  </span>
                </Link>
                <Link
                  to="/add-application"
                  className={`block px-3 py-2 text-base font-medium ${
                    location.pathname === '/add-application'
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  <span className="flex items-center">
                    <FileText className="h-5 w-5 mr-3" />
                    Add Application
                  </span>
                </Link>
                <NavLink
                  to="/referrals"
                  className="block px-3 py-2 text-base font-medium text-gray-700 hover:bg-gray-100 aria-[current=page]:bg-gray-100 aria-[current=page]:text-gray-900"
                  onClick={() => setIsMenuOpen(false)}
                >
                  Referrals
                </NavLink>
                <Link
                  to="/jobgpt"
                  className={`block px-3 py-2 text-base font-medium ${
                    location.pathname === '/jobgpt'
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  JobGPT
                </Link>
                <Link
                  to="/resumegpt"
                  aria-current={location.pathname === '/resumegpt' ? 'page' : undefined}
                  className={`block px-3 py-2 text-base font-medium ${
                    location.pathname === '/resumegpt'
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-700 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                  onClick={() => setIsMenuOpen(false)}
                >
                  ResumeGPT
                </Link>
                <NavLink
                  to="/reapply"
                  className="flex items-center px-3 py-2 text-base font-medium text-gray-700 hover:bg-gray-100 aria-[current=page]:underline underline-offset-4"
                  onClick={() => setIsMenuOpen(false)}
                >
                  <CalendarClock aria-hidden="true" className="h-5 w-5 mr-3" />
                  Reapply
                </NavLink>
                <Link
                  to="/profile"
                  className="block px-3 py-2 text-base font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100"
                  onClick={() => setIsMenuOpen(false)}
                >
                  <span className="flex items-center">
                    <UserIcon className="h-5 w-5 mr-3" />
                    {user?.email || 'Profile'}
                  </span>
                </Link>
                <button
                  onClick={handleLogout}
                  className="block w-full text-left px-3 py-2 text-base font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100"
                >
                  <span className="flex items-center">
                    <LogOut className="h-5 w-5 mr-3" />
                    Logout
                  </span>
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="block px-3 py-2 text-base font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100"
                  onClick={() => setIsMenuOpen(false)}
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="block px-3 py-2 text-base font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-100"
                  onClick={() => setIsMenuOpen(false)}
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </dialog>
      )}
    </>
  );
}
