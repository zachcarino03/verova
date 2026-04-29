import { useEffect } from 'react';
import { SignIn } from '@clerk/clerk-react';

export default function SignInPage() {
  // Always show dark bg on sign-in regardless of theme
  useEffect(() => {
    const wasLight = document.documentElement.classList.contains('light');
    document.documentElement.classList.remove('light');
    return () => { if (wasLight) document.documentElement.classList.add('light'); };
  }, []);

  const isInAppBrowser = /Instagram|FBAN|FBAV/i.test(navigator.userAgent);

  if (isInAppBrowser) {
    return (
      <div className="h-screen bg-[#0a0a0f] flex flex-col items-center justify-center text-center p-8">
        <h1 className="font-heading text-3xl text-[#f0ece4] mb-4">open in browser</h1>
        <p className="text-white/40 font-body text-sm mb-6">verova doesn't work in Meta's browser. tap the three dots and choose "open in safari" or "open in browser"</p>
        <div className="text-amber-400 text-xs font-body">verova.co</div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-[#0a0a0f] flex flex-col items-center justify-center font-body relative overflow-hidden">
      {/* Ambient glow */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[60%] w-[600px] h-[600px] rounded-full bg-amber-400/[0.04] blur-[120px]" />
      </div>

      <div className="mb-10 text-center relative">
        <h1 className="font-heading text-5xl text-[#f0ece4] tracking-[-0.04em] leading-none">verova</h1>
        <div className="w-px h-6 bg-gradient-to-b from-amber-400/30 to-transparent mx-auto mt-4 mb-4" />
        <p className="text-sm text-white/30 font-body">your writing partner</p>
      </div>

      <SignIn
        routing="hash"
        appearance={{
          variables: {
            colorPrimary: '#f5a623',
            colorBackground: '#141420',
            colorInputBackground: '#1a1a2e',
            colorInputText: '#f0ece4',
            colorText: '#f0ece4',
            colorTextSecondary: 'rgba(240,236,228,0.4)',
            colorNeutral: '#f0ece4',
            borderRadius: '12px',
            fontFamily: 'DM Sans, sans-serif',
          },
          elements: {
            card: 'shadow-2xl border border-white/[0.08]',
            headerTitle: 'font-heading text-[#f0ece4]',
            headerSubtitle: 'text-white/40',
            socialButtonsBlockButton: 'border-white/[0.08] hover:border-white/20 bg-white/[0.04] hover:bg-white/[0.08]',
            dividerLine: 'bg-white/[0.06]',
            dividerText: 'text-white/20',
            formFieldInput: 'border-white/[0.08] focus:border-amber-400/50',
            footerActionLink: 'text-amber-400 hover:text-amber-300',
          },
        }}
      />
    </div>
  );
}
