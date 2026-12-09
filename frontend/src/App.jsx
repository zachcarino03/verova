import { useState, useEffect, lazy, Suspense } from 'react';
import { STORAGE } from './constants/storage';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import HomePage from './components/HomePage';
// Route-level code splitting: the editor (Tiptap, markdown, diffing) and the
// admin dashboard only download when someone opens them, so the home page
// loads fast on a phone.
const ProjectView = lazy(() => import('./components/ProjectView'));
const SharedProjectView = lazy(() => import('./components/SharedProjectView'));
import SignInPage from './components/SignInPage';
const AdminDashboard = lazy(() => import('./components/AdminDashboard'));
import TermsModal from './components/TermsModal';
import UpgradeModal from './components/UpgradeModal';
import PageTransition from './components/PageTransition';
import { setGetToken, fetchMe } from './api';
import { setVoiceGetToken } from './hooks/useVoice';

// Shown for the split second a lazy route chunk is downloading.
function RouteFallback() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--ds-bg, #0a0a0f)' }}>
      <div className="skeleton-shimmer" style={{ width: 120, height: 6, borderRadius: 999 }} />
    </div>
  );
}

// AnimatedRoutes must live inside BrowserRouter so useLocation works
function AnimatedRoutes() {
  const location = useLocation();
  return (
    <PageTransition>
      <Suspense fallback={<RouteFallback />}>
        <Routes location={location}>
          <Route path="/" element={<HomePage />} />
          <Route path="/project/:id" element={<ProjectView />} />
          <Route path="/shared/:token" element={<SharedProjectView />} />
          <Route path="/admin" element={<AdminDashboard />} />
        </Routes>
      </Suspense>
    </PageTransition>
  );
}

// Apply saved theme before first render
if (localStorage.getItem(STORAGE.THEME) === 'light') {
  document.documentElement.classList.add('light');
} else if (localStorage.getItem(STORAGE.IS_PRO) === '1') {
  document.documentElement.classList.add('gold');
}

export default function App() {
  const { isSignedIn, isLoaded, getToken } = useAuth();
  // null = unknown, false = needs terms, true = accepted
  const [termsAccepted, setTermsAccepted] = useState(
    () => localStorage.getItem('verova_terms_accepted') === '1' ? true : null
  );

  // Set synchronously so child components have the token before their effects fire
  if (isSignedIn && getToken) { setGetToken(getToken); setVoiceGetToken(getToken); }

  // Once signed in and token is available, check if the user has accepted terms
  useEffect(() => {
    if (!isSignedIn || !isLoaded) return;
    // Already confirmed locally — skip the network call
    if (localStorage.getItem('verova_terms_accepted') === '1') {
      setTermsAccepted(true);
      return;
    }
    fetchMe()
      .then(user => {
        if (user.terms_accepted_at) {
          localStorage.setItem('verova_terms_accepted', '1');
          setTermsAccepted(true);
        } else {
          setTermsAccepted(false);
        }
      })
      .catch(() => {
        // On error, don't block the user — show the modal to be safe
        setTermsAccepted(false);
      });
  }, [isSignedIn, isLoaded]);

  // Shared project pages are public — allow access before auth check
  if (window.location.pathname.startsWith('/shared/')) {
    return (
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/shared/:token" element={<SharedProjectView />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }


  if (!isLoaded) {
    return (
      <div className="h-screen w-screen bg-[#0a0a0f] flex items-center justify-center">
        <span className="text-white/20 text-sm font-body">loading...</span>
      </div>
    );
  }

  if (!isSignedIn) {
    return <SignInPage />;
  }

  // Still checking terms status — show a neutral loading screen rather than
  // flashing the app UI before the modal renders
  if (termsAccepted === null) {
    return (
      <div className="h-screen w-screen bg-[#0a0a0f] flex items-center justify-center">
        <span className="text-white/20 text-sm font-body">loading...</span>
      </div>
    );
  }

  if (termsAccepted === false) {
    return <TermsModal onAccepted={() => setTermsAccepted(true)} />;
  }

  return (
    <BrowserRouter>
      <AnimatedRoutes />
      <UpgradeModal />
    </BrowserRouter>
  );
}
