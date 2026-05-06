import { useEffect } from 'react';
import { SignIn } from '@clerk/clerk-react';

export default function SignInPage() {
  useEffect(() => {
    const wasLight = document.documentElement.classList.contains('light');
    document.documentElement.classList.remove('light');
    return () => { if (wasLight) document.documentElement.classList.add('light'); };
  }, []);

  const isInAppBrowser = /Instagram|FBAN|FBAV/i.test(navigator.userAgent);

  if (isInAppBrowser) {
    return (
      <div style={{ height: '100dvh', background: '#0a0a0f', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '32px' }}>
        <h1 className="font-heading" style={{ fontSize: '28px', color: '#f0ece4', marginBottom: '16px' }}>open in browser</h1>
        <p style={{ color: 'rgba(240,236,228,0.4)', fontSize: '14px', marginBottom: '24px', lineHeight: 1.6 }}>verova doesn't work in Meta's browser. tap the three dots and choose "open in safari" or "open in browser"</p>
        <div style={{ color: '#f5a623', fontSize: '12px', fontFamily: 'DM Sans, sans-serif' }}>verova.co</div>
      </div>
    );
  }

  return (
    <div style={{ height: '100dvh', width: '100vw', background: '#0a0a0f', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'hidden' }}>

      {/* Lava blobs */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 }}>
        <div style={{ position: 'absolute', width: '700px', height: '700px', left: '-10%', top: '-20%', borderRadius: '50%', background: '#f5a623', opacity: 0.07, filter: 'blur(160px)', animation: 'float 24s ease-in-out infinite' }} />
        <div style={{ position: 'absolute', width: '600px', height: '600px', right: '-10%', top: '25%', borderRadius: '50%', background: '#a78bfa', opacity: 0.06, filter: 'blur(160px)', animation: 'float 30s ease-in-out infinite', animationDelay: '-8s' }} />
        <div style={{ position: 'absolute', width: '500px', height: '500px', left: '30%', bottom: '-15%', borderRadius: '50%', background: '#f5a623', opacity: 0.05, filter: 'blur(160px)', animation: 'float 20s ease-in-out infinite', animationDelay: '-15s' }} />
      </div>

      {/* Grain overlay */}
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1, opacity: 0.032, backgroundImage: "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E\")", backgroundSize: '128px 128px' }} />

      {/* Brand */}
      <div style={{ marginBottom: '40px', textAlign: 'center', position: 'relative', zIndex: 2 }}>
        <h1 className="font-heading" style={{ fontSize: '52px', color: '#f0ece4', letterSpacing: '-0.04em', lineHeight: 1, margin: 0 }}>verova</h1>
        <div style={{ width: '1px', height: '28px', background: 'linear-gradient(to bottom, rgba(245,166,35,0.35), transparent)', margin: '16px auto' }} />
        <p style={{ color: 'rgba(240,236,228,0.28)', fontSize: '13px', fontFamily: 'DM Sans, sans-serif', letterSpacing: '0.04em' }}>your writing partner</p>
      </div>

      {/* Clerk card */}
      <div style={{ position: 'relative', zIndex: 2 }}>
        <SignIn
          routing="hash"
          appearance={{
            variables: {
              colorPrimary: '#f5a623',
              colorBackground: '#0f0f1a',
              colorInputBackground: '#1a1a2e',
              colorInputText: '#f0ece4',
              colorText: '#f0ece4',
              colorTextSecondary: 'rgba(240,236,228,0.4)',
              colorNeutral: '#f0ece4',
              borderRadius: '14px',
              fontFamily: 'DM Sans, sans-serif',
            },
            elements: {
              card: 'shadow-[0_32px_80px_rgba(0,0,0,0.6)] border border-white/[0.07]',
              headerTitle: 'font-heading text-[#f0ece4]',
              headerSubtitle: 'text-white/40',
              socialButtonsBlockButton: 'border-white/[0.08] hover:border-white/20 bg-white/[0.04] hover:bg-white/[0.07]',
              dividerLine: 'bg-white/[0.06]',
              dividerText: 'text-white/20',
              formFieldInput: 'border-white/[0.08] focus:border-amber-400/50',
              footerActionLink: 'text-amber-400 hover:text-amber-300',
            },
          }}
        />
      </div>
    </div>
  );
}
