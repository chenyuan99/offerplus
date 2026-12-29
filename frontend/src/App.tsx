import ProviderCallback from './pages/auth/ProviderCallback';
import { providerReturn } from './lib/signInAttempt';
import { lazy, Suspense, useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { ConnectExtension, SavedJobs } from './pages/Extension';
import { Dashboard } from './pages/Dashboard';
import { Reapply } from './pages/Reapply';
import Login from './pages/auth/Login';
import RegisterPage from './pages/RegisterPage';
import CheckEmail from './pages/auth/CheckEmail';
import Callback from './pages/auth/Callback';
import { Profile } from './pages/Profile';
import { Companies } from './pages/Companies';
import { CompanyDetail } from './pages/CompanyDetail';
import { OpportunityRoute } from './pages/OpportunityRoute';
import { privatePage, usePageUsage } from './career/usage';
import { AddApplication } from './pages/AddApplication';
import EditApplication from './pages/EditApplication';
import { Privacy } from './pages/Privacy';
import { Support } from './pages/Support';
import { Terms } from './pages/Terms';
import { OwlfferGallery } from './pages/owlffer';
import { McpDocs } from './pages/McpDocs';
import { H1B } from './pages/H1B';
import { Rice } from './pages/Rice';
import { Hardware } from './pages/Hardware';
import { Internship as InternshipPage } from './pages/Internship';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { Landing } from './components/Landing';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { supabase, type User as SupabaseUser } from './lib/supabase';
import { useCallbackDestination } from './components/auth/signInReturn';
import ProtectedRoute from './components/auth/ProtectedRoute';
import { OwlfferLoader } from './components/OwlfferLoader';

const InterviewPages = lazy(() => import('./interview/InterviewPages'));
const Referrals = lazy(() => import('./pages/Referrals'));

// Public Route wrapper component - redirects to dashboard if logged in
const PublicRoute = ({ children }: { children: React.ReactNode }) => {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const navigate = useNavigate();
  const destination = useCallbackDestination();

  useEffect(() => {
    // Check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user || null);
      setLoading(false);
    });

    // Listen for auth state changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [navigate]);

  //= openspec/changes/animate-account-loading/specs/account-loading/spec.md#requirement-public-startup
  //# The public route guard SHALL show loading text immediately and a delayed hello pose during session lookup.
  if (loading) {
    return (
      <OwlfferLoader
        mood="hello"
        message="Loading OfferPlus…"
        size="large"
        className="min-h-[60vh]"
      />
    );
  }

  // The cached landing page can load offline. Session verification on the
  // dashboard requires a connection and could otherwise sign the user out.
  const offlineHome = globalThis.location.pathname === '/' && !navigator.onLine;
  if (user && !offlineHome) {
    return <Navigate to={destination} replace />;
  }

  return <>{children}</>;
};

function AppContent() {
  usePageUsage();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-gray-100 flex flex-col">
      <Navbar 
        isMenuOpen={isMenuOpen} 
        setIsMenuOpen={setIsMenuOpen}
      />
      <main className="grow pt-16">
        <div className="container mx-auto px-4 py-8">
          <Routes>
            {/* Public routes */}
            <Route path="/" element={
              <PublicRoute>
                <Landing />
              </PublicRoute>
            } />
            <Route path="/login" element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            } />
            <Route path="/register" element={
              <PublicRoute>
                <RegisterPage />
              </PublicRoute>
            } />
            <Route path="/auth/apple" element={<ProviderCallback />} />
            <Route path="/auth/callback" element={providerReturn(new URL(window.location.href)) ? <ProviderCallback /> : <Callback />} />
            <Route path="/auth/update-password" element={<Callback />} />
            <Route path="/check-email" element={
              <PublicRoute>
                <CheckEmail />
              </PublicRoute>
            } />
            <Route path="/interview/*" element={
              <Suspense fallback={<p>Loading exercises…</p>}><InterviewPages /></Suspense>
            } />
            <Route path="/owlffer" element={<OwlfferGallery />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/support" element={<Support />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/docs/mcp" element={<McpDocs />} />
            <Route path="/h1b" element={<H1B />} />
              <Route path="/Rice" element={<Rice />} />
            <Route path="/hardware" element={<Hardware />} />

            <Route path="/extension/connect" element={<ConnectExtension />} />
            <Route path="/referrals" element={
              <ProtectedRoute>
                <Suspense fallback={<OwlfferLoader mood="waiting" message="Loading referrals…" />}>
                  <Referrals />
                </Suspense>
              </ProtectedRoute>
            } />
            <Route path="/saved-jobs" element={<ProtectedRoute><SavedJobs /></ProtectedRoute>} />
            <Route path="/reapply" element={<ProtectedRoute><Reapply /></ProtectedRoute>} />
            {/* Protected routes */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Profile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/companies"
              element={
                <ProtectedRoute>
                  <Companies />
                </ProtectedRoute>
              }
            />
            <Route
              path="/company/:companyName"
              element={
                <ProtectedRoute>
                  <CompanyDetail />
                </ProtectedRoute>
              }
            />
            <Route
              path="/jobgpt"
              element={
                <ProtectedRoute>
                  <OpportunityRoute tool="jobgpt" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/resumegpt"
              element={
                <ProtectedRoute>
                  <OpportunityRoute tool="resumegpt" />
                </ProtectedRoute>
              }
            />
            <Route path="/job-postings" element={<Navigate to="/saved-jobs" replace />} />
            <Route path="/JobPostings" element={<Navigate to="/saved-jobs" replace />} />
            <Route
              path="/add-application"
              element={
                <ProtectedRoute>
                  <AddApplication />
                </ProtectedRoute>
              }
            />
            <Route
              path="/edit/:id"
              element={
                <ProtectedRoute>
                  <EditApplication />
                </ProtectedRoute>
              }
            />
            <Route
              path="/internships"
              element={
                <ProtectedRoute>
                  <InternshipPage />
                </ProtectedRoute>
              }
            />
            {/* A saved return path can outlive a feature rollout. */}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <Router>
      <HelmetProvider>
        {/* Auth state is now managed by Supabase directly */}
          <AppContent />
          <Analytics beforeSend={privatePage} />
          <SpeedInsights />
        {/* End of auth wrapper */}
      </HelmetProvider>
    </Router>
  );
}

export default App;
