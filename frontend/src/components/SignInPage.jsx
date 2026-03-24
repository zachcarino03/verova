import { SignIn } from '@clerk/clerk-react';

export default function SignInPage() {
  const isInAppBrowser = /Instagram|FBAN|FBAV/i.test(navigator.userAgent);

  if (isInAppBrowser) {
    return (
      <div className="h-screen bg-[#0a0a0f] flex flex-col items-center justify-center text-center p-8">
        <h1 className="font-heading text-3xl text-[#f0ece4] mb-4">open in safari</h1>
        <p className="text-white/40 font-body text-sm mb-6">verova doesn't work in Instagram's browser. tap the three dots and choose "open in safari" or "open in browser"</p>
        <div className="text-amber-400 text-xs font-body">verova.co</div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen bg-[#0a0a0f] flex flex-col items-center justify-center font-body">
      <div className="mb-8 text-center">
        <h1 className="font-heading text-4xl text-[#f0ece4] tracking-tight">verova</h1>
        <p className="text-sm text-white/30 mt-2">your writing partner</p>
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
