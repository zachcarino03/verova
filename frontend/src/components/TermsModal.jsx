import { STORAGE } from '../constants/storage';
import { useState } from 'react';
import { acceptTerms } from '../api';

/**
 * TermsModal — shown once on first login when terms_accepted_at is null.
 * Stores acceptance in Supabase via POST /api/user/accept-terms.
 * Also caches in localStorage so we don't re-show after a page refresh
 * before the backend confirms.
 */
export default function TermsModal({ onAccepted }) {
  const [loading, setLoading] = useState(false);

  const handleAccept = async () => {
    setLoading(true);
    try {
      await acceptTerms();
      localStorage.setItem(STORAGE.TERMS_ACCEPTED, '1');
      onAccepted();
    } catch (err) {
      console.error('[TermsModal] acceptTerms error:', err);
      // Still let them in — don't block on a network failure.
      // The backend will record it on their next request once connectivity returns.
      localStorage.setItem(STORAGE.TERMS_ACCEPTED, '1');
      onAccepted();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center z-[200] p-4">
      <div
        className="bg-[#0f0f1a] border border-white/[0.08] rounded-2xl p-8 max-w-md w-full animate-slide-up"
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-modal-title"
      >
        {/* Brand mark */}
        <div className="text-center mb-6">
          <span className="font-heading text-2xl text-[#f0ece4] tracking-tight">verova</span>
        </div>

        <h2
          id="terms-modal-title"
          className="font-heading text-xl text-[#f0ece4] text-center mb-3"
        >
          Before you begin
        </h2>

        <p className="text-sm text-white/40 font-body text-center leading-relaxed mb-6">
          By continuing, you agree to Verova's{' '}
          <a
            href="https://verova.co/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-400/80 hover:text-amber-400 transition-colors"
          >
            Terms of Service
          </a>
          {' '}and{' '}
          <a
            href="https://verova.co/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-400/80 hover:text-amber-400 transition-colors"
          >
            Privacy Policy
          </a>
          .
        </p>

        <button
          onClick={handleAccept}
          disabled={loading}
          className="w-full py-3 rounded-full bg-amber-400 text-[#0a0a0f] font-body font-medium text-sm hover:bg-amber-300 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'saving...' : 'I agree — continue'}
        </button>

        <p className="text-center text-white/20 text-xs font-body mt-4 leading-relaxed">
          You can review these documents at{' '}
          <a
            href="https://verova.co/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            verova.co/privacy
          </a>
          {' '}and{' '}
          <a
            href="https://verova.co/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            verova.co/terms
          </a>
          .
        </p>
      </div>
    </div>
  );
}
