import Tooltip from '../Tooltip';

export default function ChatInput({
  input,
  setInput,
  onKeyDown,
  inputRef,
  disabled,
  isSpeaking,
  isStreaming,
  pttActive,
  attachment,
  setAttachment,
  fileError,
  fileInputRef,
  onAttachClick,
  onSend,
  suggestion,
  supported,
  onEnterVoiceMode,
  voiceSpeed,
  onSpeedChange,
  isMuted,
  onToggleMute,
  isMobile,
  micError,
}) {
  return (
    <>
      <div
        className={[
          'flex items-end gap-2 px-4 py-3 rounded-2xl',
          'bg-[#0e0e18] border transition-all duration-200',
          disabled
            ? 'border-white/[0.03] opacity-60'
            : pttActive
              ? 'border-amber-400/60 shadow-[0_0_0_3px_rgba(245,166,35,0.10)]'
              : 'border-white/[0.07] focus-within:border-amber-400/35 focus-within:shadow-[0_0_0_3px_rgba(245,166,35,0.05)]',
        ].join(' ')}
      >
        <textarea
          ref={inputRef}
          value={input}
          onChange={e => { setInput(e.target.value); }}
          onKeyDown={onKeyDown}
          disabled={disabled}
          placeholder={
            isSpeaking ? 'verova is talking...' :
            isStreaming ? 'writing your document...' :
            'say something...'
          }
          rows={2}
          className={[
            'flex-1 bg-transparent text-sm placeholder-white/20',
            'resize-none outline-none leading-relaxed font-body',
            'max-h-56 overflow-y-auto scrollbar-hide text-[#f0ece4]',
          ].join(' ')}
          style={{ fieldSizing: 'content' }}
        />

        {/* Paperclip / attach button */}
        <Tooltip text="attach a file, image, or PDF" position="top">
          <button
            id="tour-attach"
            onClick={onAttachClick}
            disabled={disabled}
            className={[
              'shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-all duration-200',
              attachment ? 'text-amber-400/80 bg-amber-400/10' : 'text-white/25 hover:text-white/50 hover:bg-white/[0.05]',
              disabled ? 'opacity-40 cursor-not-allowed' : '',
            ].join(' ')}
            aria-label="Attach file"
          >
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
              <path d="M12 6.5L6.5 12a3.5 3.5 0 0 1-5-5L7 1.5a2 2 0 0 1 2.83 2.83L4.33 9.83a.5.5 0 0 1-.71-.71L9 3.75" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </Tooltip>

        {/* PTT waveform — shown while backtick is held */}
        {pttActive && (
          <span className="shrink-0 flex gap-[3px] items-end h-4">
            {[{ delay: '0ms' }, { delay: '120ms' }, { delay: '60ms' }, { delay: '200ms' }].map(({ delay }, i) => (
              <span
                key={i}
                className="w-[3px] rounded-full bg-amber-400 animate-soundbar"
                style={{ animationDelay: delay, height: `${[60, 100, 80, 90][i]}%` }}
              />
            ))}
          </span>
        )}

        {/* Send button */}
        <button
          id="tour-send"
          onClick={onSend}
          disabled={disabled || (!input.trim() && !attachment)}
          className={[
            'shrink-0 w-7 h-7 rounded-full flex items-center justify-center',
            'transition-all duration-200',
            disabled || (!input.trim() && !attachment)
              ? 'bg-white/[0.05] text-white/20 cursor-not-allowed'
              : 'bg-amber-400 text-[#0a0a0f] hover:bg-amber-300 hover:shadow-[0_0_12px_rgba(245,166,35,0.4)]',
          ].join(' ')}
          aria-label="Send"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M6 10V2M2 6l4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {/* Inline suggestion ghost */}
      {suggestion && !disabled && (
        <div className="mt-1 flex items-center gap-2 px-1 animate-fade-in">
          <span className="text-[11px] font-body text-white/20 italic truncate flex-1">{suggestion}</span>
          <span className="shrink-0 text-[10px] font-body text-white/15 border border-white/[0.08] rounded px-1 py-0.5 leading-none">
            Tab ↹
          </span>
        </div>
      )}

      {/* Voice conversation button — prominent row below input */}
      {supported.stt && (
        <>
          <button
            id="tour-mic"
            onClick={onEnterVoiceMode}
            disabled={disabled}
            className={[
              'mt-2 w-full flex items-center justify-center gap-2 py-2 rounded-xl',
              'border transition-all duration-200 font-body text-xs',
              disabled
                ? 'border-white/[0.04] text-white/15 cursor-not-allowed'
                : 'border-white/[0.06] text-white/30 hover:border-amber-400/30 hover:text-amber-400/70 hover:bg-amber-400/[0.04]',
            ].join(' ')}
          >
            <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
              <path d="M2 2h7a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5l-2 2V3a1 1 0 0 1 1-1z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
              <path d="M11 5h1a1 1 0 0 1 1 1v3.5L11.5 11H8.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            voice conversation
          </button>
          {micError === 'denied' && (
            <p className="text-center text-red-400/60 text-[10px] mt-1.5 font-body">
              microphone access blocked — check your browser and system settings
            </p>
          )}
          {micError === 'unavailable' && (
            <p className="text-center text-red-400/60 text-[10px] mt-1.5 font-body">
              mic is silent — try restarting Chrome or your computer (a virtual audio device may be intercepting it)
            </p>
          )}
        </>
      )}

      <p className="text-center text-white/15 text-[10px] mt-2 font-body">
        {window.innerWidth < 768
          ? 'tap send to chat'
          : <>enter to send · shift+enter for new line{supported.stt ? ' · hold ` to dictate' : ''}</>
        }
      </p>
    </>
  );
}
