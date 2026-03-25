import { useState } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import HomePage from './components/HomePage';
import ProjectView from './components/ProjectView';
import SignInPage from './components/SignInPage';
import OnboardingTour from './components/OnboardingTour';
import { setGetToken } from './api';
import { setVoiceGetToken } from './hooks/useVoice';

export default function App() {
  const { isSignedIn, isLoaded, getToken } = useAuth();
  const [showTour, setShowTour] = useState(() => !localStorage.getItem('verova_tour_done'));

  // Set synchronously so child components have the token before their effects fire
  if (isSignedIn && getToken) { setGetToken(getToken); setVoiceGetToken(getToken); }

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
      {showTour && <OnboardingTour onComplete={() => setShowTour(false)} />}
      <Routes>
        <Route path="/" element={
          <HomePage onShowTour={() => {
            localStorage.removeItem('verova_tour_done');
            setShowTour(true);
          }} />
        } />
        <Route path="/project/:id" element={<ProjectView />} />
      </Routes>
    </BrowserRouter>
  );
}
