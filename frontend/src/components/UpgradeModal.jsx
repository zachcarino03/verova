import { useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { useAppStore } from '../store';
import { fetchSubscription, fetchBillingPortalUrl } from '../api';
import { openProCheckout } from '../lib/paddle';

export default function UpgradeModal() {
  const { user } = useUser();
  const { isPro, subscription, showUpgradeModal, setShowUpgradeModal, setIsPro, setSubscription } = useAppStore();
  const [portalLoading, setPortalLoading] = useState(false);

  if (!showUpgradeModal) return null;

  async function handleUpgradeClick() {
    await openProCheckout({
      email: user?.primaryEmailAddress?.emailAddress,
      clerkUserId: user?.id,
      onCompleted: async () => {
        // Plan actually changes via Paddle webhook — poll once shortly after
        // checkout completes rather than trusting client-side checkout state.
        const sub = await fetchSubscription();
        setIsPro(sub.plan === 'pro');
        setSubscription(sub);
      },
    });
  }

  async function handleManageBillingClick() {
    setPortalLoading(true);
    try {
      const { url } = await fetchBillingPortalUrl();
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      // No Paddle customer on this account yet (e.g. still on a legacy
      // subscription) — nothing to open.
    } finally {
      setPortalLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={() => setShowUpgradeModal(false)}>
      <div className="bg-[#0f0f1a] border border-white/[0.07] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto animate-slide-up shadow-[0_32px_80px_rgba(0,0,0,0.6)]" onClick={e => e.stopPropagation()}>
        <div className="h-px bg-gradient-to-r from-transparent via-amber-400/40 to-transparent" />
        <div className="p-5 sm:p-8">
          {isPro ? (
            <>
              <div className="text-center mb-8">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/25 mb-5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(245,166,35,0.6)]" />
                  <span className="text-amber-400 text-xs font-body font-medium tracking-wide">active subscription</span>
                </div>
                <h2 className="font-heading text-2xl sm:text-3xl text-[#f0ece4] tracking-[-0.025em] mb-2">you're on Pro</h2>
                <p className="text-white/35 text-sm font-body">
                  {subscription.legacy
                    ? "we've switched payment providers"
                    : subscription.current_period_ends_at
                      ? `renews ${new Date(subscription.current_period_ends_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`
                      : 'your plan is active'}
                </p>
              </div>
              {subscription.legacy && (
                <div className="bg-amber-400/[0.06] border border-amber-400/20 rounded-xl p-5 mb-6">
                  <p className="text-white/60 text-sm font-body leading-relaxed">
                    verova moved to a new payment provider, so your old subscription is no longer being billed.
                    enjoy Verova Pro on us in the meantime — sorry for the inconvenience, and thank you for being an early supporter.
                  </p>
                </div>
              )}
              <div className="bg-white/[0.025] border border-white/[0.06] rounded-xl p-5 mb-6">
                <div className="text-[10px] text-white/30 font-body uppercase tracking-widest mb-4">what's included</div>
                <ul className="space-y-3">
                  {['unlimited projects', 'full voice on everything', 'verova remembers you always', 'priority responses', 'all future pro features'].map(f => (
                    <li key={f} className="flex items-center gap-2.5 text-sm text-white/60 font-body">
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 6l3 3 5-5" stroke="#f5a623" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex gap-2.5">
                <button onClick={() => setShowUpgradeModal(false)} className="flex-1 py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium hover:bg-amber-300 transition-all">looks good</button>
                {!subscription.legacy && (
                  <button onClick={handleManageBillingClick} disabled={portalLoading} className="px-5 py-2.5 rounded-full border border-white/[0.08] text-white/35 text-sm font-body hover:text-white/55 hover:border-white/15 transition-all disabled:opacity-50">
                    {portalLoading ? 'loading...' : 'manage billing'}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <h2 className="font-heading text-2xl sm:text-3xl text-[#f0ece4] text-center tracking-[-0.025em] mb-2">plans that grow with you</h2>
              <p className="text-white/30 text-sm text-center font-body mb-8">start free. upgrade when you're ready.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white/[0.025] border border-white/[0.06] rounded-xl p-5 sm:p-6">
                  <div className="text-white/35 text-[10px] font-body uppercase tracking-widest mb-3">Free</div>
                  <div className="font-heading text-4xl text-[#f0ece4] mb-1">$0</div>
                  <div className="text-white/25 text-xs font-body mb-6">forever</div>
                  <ul className="space-y-3 mb-6">
                    {['3 complete projects', 'full voice experience', 'download .docx, .pdf, .txt', 'verova learns who you are'].map(f => (
                      <li key={f} className="flex items-center gap-2 text-sm text-white/45 font-body">
                        <span className="w-1 h-1 rounded-full bg-white/20 shrink-0" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <button onClick={() => setShowUpgradeModal(false)} className="w-full py-2.5 rounded-full border border-white/[0.07] text-white/35 text-sm font-body hover:border-white/15 hover:text-white/55 transition-all">stay on free</button>
                </div>
                <div className="bg-white/[0.02] border border-amber-400/28 rounded-xl p-5 sm:p-6 relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-amber-400 to-transparent" />
                  <div className="text-amber-400 text-[10px] font-body uppercase tracking-widest mb-3">Pro</div>
                  <div className="font-heading text-4xl text-[#f0ece4] mb-1">$10</div>
                  <div className="text-white/25 text-xs font-body mb-6">/month</div>
                  <ul className="space-y-3 mb-6">
                    {['unlimited projects', 'full voice on everything', 'verova remembers you always', 'priority responses', 'all future pro features'].map(f => (
                      <li key={f} className="flex items-center gap-2 text-sm text-white/65 font-body">
                        <span className="w-1 h-1 rounded-full bg-amber-400 shrink-0" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  <button
                    onClick={handleUpgradeClick}
                    className="block w-full py-2.5 rounded-full bg-amber-400 text-[#0a0a0f] text-sm font-body font-medium text-center hover:bg-amber-300 transition-all shadow-[0_0_24px_rgba(245,166,35,0.2)]"
                  >
                    upgrade to Pro
                  </button>
                </div>
              </div>
              <p className="text-center text-white/18 text-xs font-body mt-5">no credit card required for free tier · cancel anytime</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
