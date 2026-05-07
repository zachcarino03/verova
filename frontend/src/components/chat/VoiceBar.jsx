export default function VoiceBar({ isListening, isSpeaking, isTyping, transcript, micError, onStop }) {
  return (
    <div
      className={[
        'flex items-center gap-3 px-4 py-3 rounded-2xl',
        'bg-[#0e0e18] border transition-all duration-200',
        isListening && !isSpeaking
          ? 'border-amber-400/50 shadow-[0_0_24px_rgba(245,166,35,0.10)]'
          : 'border-white/[0.07]',
      ].join(' ')}
    >
      {/* Waveform bars */}
      <span className="flex gap-[3px] items-end h-4 shrink-0">
        {[
          { delay: '0ms' }, { delay: '120ms' }, { delay: '60ms' }, { delay: '200ms' },
        ].map(({ delay }, i) => (
          <span
            key={i}
            className={[
              'w-[3px] rounded-full transition-all duration-300',
              isListening && !isSpeaking
                ? 'bg-amber-400 animate-soundbar'
                : isSpeaking
                  ? 'bg-amber-400/60 animate-soundbar'
                  : 'bg-white/20',
            ].join(' ')}
            style={{ animationDelay: delay, height: isListening && !isSpeaking ? `${[60,100,80,90][i]}%` : '35%' }}
          />
        ))}
      </span>

      {/* Status / live transcript */}
      <p className={[
        'flex-1 text-sm font-body leading-relaxed select-none',
        micError ? 'text-red-400/70' : transcript && !isSpeaking ? 'text-amber-400/90' : 'text-white/25',
      ].join(' ')}>
        {micError === 'denied'
          ? 'mic blocked — check browser & system permissions'
          : micError === 'unavailable'
          ? 'mic is silent — try restarting Chrome or your computer (a virtual audio device may be intercepting it)'
          : isSpeaking ? 'verova is talking...' : isTyping ? 'thinking...' : transcript || 'listening...'}
      </p>

      {/* Stop button — white square-in-circle like ChatGPT */}
      <button
        onClick={onStop}
        className="shrink-0 w-8 h-8 rounded-full bg-white/90 hover:bg-white flex items-center justify-center transition-all duration-200"
        aria-label="End voice conversation"
      >
        <span className="w-3 h-3 rounded-sm bg-[#0a0a0f]" />
      </button>
    </div>
  );
}
