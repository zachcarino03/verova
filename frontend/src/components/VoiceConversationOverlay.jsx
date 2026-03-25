/**
 * VoiceConversationOverlay
 * Full-screen ambient UI shown during voice conversation mode.
 * Handles the listening → speaking → listening turn-taking cycle.
 */
export default function VoiceConversationOverlay({
  isSpeaking,
  isListening,
  isAITyping,
  transcript,
  lastAIMessage,
  stopSpeaking,
  onEnd,
}) {
  const orbState = isSpeaking ? 'speaking' : isListening ? 'listening' : 'idle';

  const label = isSpeaking
    ? 'verova is talking...'
    : isAITyping
      ? 'thinking...'
      : isListening
        ? 'listening...'
        : 'waiting...';

  const displayText = isListening && transcript
    ? transcript
    : !isListening && lastAIMessage
      ? lastAIMessage
      : null;

  return (
    <div className="fixed inset-0 z-50 bg-[#0a0a0f]/95 backdrop-blur-md flex flex-col items-center justify-center animate-fade-in">

      {/* Orb */}
      <button
        onClick={() => isSpeaking && stopSpeaking()}
        className={[
          'w-24 h-24 rounded-full transition-all duration-500 focus:outline-none',
          orbState === 'speaking'
            ? 'bg-amber-400 animate-orb-speak cursor-pointer'
            : orbState === 'listening'
              ? 'bg-amber-400/80 animate-orb-listen cursor-default'
              : 'bg-white/[0.08] cursor-default',
        ].join(' ')}
        aria-label={isSpeaking ? 'tap to interrupt' : undefined}
      >
        {/* Inner icon varies by state */}
        <div className="flex items-center justify-center w-full h-full">
          {orbState === 'speaking' ? (
            /* Sound bars when speaking */
            <span className="flex gap-[3px] items-end h-6">
              {[
                { delay: '0ms', h: '40%' },
                { delay: '120ms', h: '100%' },
                { delay: '60ms', h: '65%' },
                { delay: '200ms', h: '80%' },
                { delay: '150ms', h: '50%' },
              ].map(({ delay, h }, i) => (
                <span
                  key={i}
                  className="w-[3px] bg-[#0a0a0f] rounded-full animate-soundbar"
                  style={{ animationDelay: delay, height: h }}
                />
              ))}
            </span>
          ) : orbState === 'listening' ? (
            /* Mic icon when listening */
            <svg width="22" height="26" viewBox="0 0 11 13" fill="none" className="text-[#0a0a0f]">
              <rect x="3.5" y="0.5" width="4" height="7" rx="2" stroke="currentColor" strokeWidth="1.3" fill="currentColor" fillOpacity="0.2"/>
              <path d="M1 6.5c0 2.485 2.015 4.5 4.5 4.5s4.5-2.015 4.5-4.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
              <line x1="5.5" y1="11" x2="5.5" y2="12.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
            </svg>
          ) : (
            /* Dim dot when idle/thinking */
            <span className="w-3 h-3 rounded-full bg-white/30" />
          )}
        </div>
      </button>

      {isSpeaking && (
        <p className="text-white/30 text-[10px] font-body mt-3">tap to interrupt</p>
      )}

      {/* State label */}
      <p className="text-white/40 text-sm font-body mt-6 tracking-wide">{label}</p>

      {/* Live transcript / last AI message */}
      {displayText && (
        <p className={[
          'max-w-sm text-center font-body text-sm leading-relaxed mt-4 px-8 transition-all duration-300',
          isListening ? 'text-amber-400/80' : 'text-white/30',
        ].join(' ')}>
          {displayText.length > 180 ? '...' + displayText.slice(-180) : displayText}
        </p>
      )}

      {/* End conversation button */}
      <button
        onClick={onEnd}
        className="mt-16 px-6 py-2.5 rounded-full border border-white/[0.12] text-white/30 text-sm font-body hover:border-white/30 hover:text-white/55 transition-all duration-200"
      >
        end conversation
      </button>
    </div>
  );
}
