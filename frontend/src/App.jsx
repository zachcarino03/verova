import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import HomePage from './components/HomePage';
import ProjectView from './components/ProjectView';
import SharedProjectView from './components/SharedProjectView';
import SignInPage from './components/SignInPage';
import AdminDashboard from './components/AdminDashboard';
import { setGetToken } from './api';
import { setVoiceGetToken } from './hooks/useVoice';

// Apply saved theme before first render
if (localStorage.getItem('verova_theme') === 'light') {
  document.documentElement.classList.add('light');
}

export default function App() {
  const { isSignedIn, isLoaded, getToken } = useAuth();

  // Set synchronously so child components have the token before their effects fire
  if (isSignedIn && getToken) { setGetToken(getToken); setVoiceGetToken(getToken); }

  // Shared project pages are public — allow access before auth check
  if (window.location.pathname.startsWith('/shared/')) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/shared/:token" element={<SharedProjectView />} />
        </Routes>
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

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/project/:id" element={<ProjectView />} />
        <Route path="/shared/:token" element={<SharedProjectView />} />
        <Route path="/admin" element={<AdminDashboard />} />
      </Routes>
    </BrowserRouter>
  );
}
