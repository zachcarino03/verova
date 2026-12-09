import { useState, useCallback } from 'react';
import { voiceCheck } from '../../api';

// "Does this sound like me?" — scores the draft against what the user actually
// told Verova, shows which lines are theirs, and turns every generic line into a
// one-tap question back in the chat.

function ScoreRing({ score }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  const filled = (Math.max(0, Math.min(100, score)) / 100) * c;
  const tone = score >= 70 ? '#22c55e' : score >= 40 ? '#f59e0b' : '#f97316';
  return (
    <svg width="44" height="44" viewBox="0 0 40 40" aria-hidden="true" className="shrink-0">
      <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="3.5" />
      <circle
        cx="20" cy="20" r={r} fill="none" stroke={tone} strokeWidth="3.5" strokeLinecap="round"
        strokeDasharray={`${filled} ${c}`} transform="rotate(-90 20 20)"
        style={{ transition: 'stroke-dasharray 700ms ease-out' }}
      />
      <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="600" fill={tone}>{score}</text>
    </svg>
  );
}

export default function VoiceCheckSection({ document, documentType, projectId, onAskInChat }) {
  const [result, setResult] = useState(null);
  const [snapshot, setSnapshot] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(true);

  const run = useCallback(async () => {
    if (!document?.trim() || loading) return;
    setLoading(true);
    setError('');
    setOpen(true);
    try {
      const data = await voiceCheck(document, documentType, projectId);
      setResult(data);
      setSnapshot(document);
    } catch (err) {
      setError(err.userFacing ? err.message : "couldn't run the check right now — try again in a sec");
    } finally {
      setLoading(false);
    }
  }, [document, documentType, projectId, loading]);

  const stale = result && document.trim() !== snapshot.trim();
  const generic = result?.lines.filter(l => l.verdict === 'generic') ?? [];
  const yours = result?.lines.filter(l => l.verdict === 'yours') ?? [];

  const askAbout = (line) => {
    onAskInChat?.(`I want this line to sound more like me: "${line.quote}"\n\nAsk me: ${line.question}`);
  };

  // Idle: a single inviting button.
  if (!result && !loading && !error) {
    return (
      <div className="mt-8">
        <button
          onClick={run}
          className="voice-check-cta group flex items-center gap-2.5 px-3.5 py-2 rounded-full border border-amber-400/25 bg-amber-400/[0.06] hover:bg-amber-400/[0.12] text-amber-400/80 hover:text-amber-400 transition-all duration-200"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M1.5 7h1.5M4.5 4v6M7 2v10M9.5 4.5v5M12 6.5v1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <span className="text-[11px] font-body tracking-wide">does this sound like me?</span>
        </button>
      </div>
    );
  }

  return (
    <div className="mt-8 border-l-2 border-amber-400/30 pl-5" data-testid="voice-check">
      <div className="flex items-center gap-2">
        <button
          onClick={() => setOpen(v => !v)}
          className="flex items-center gap-2 text-amber-400/60 text-[10px] font-body uppercase tracking-widest hover:text-amber-400 transition-colors"
        >
          sounds like you?
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>
            <path d="M2 3.5l3 3 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {(stale || error) && !loading && (
          <button
            onClick={run}
            title="re-check the latest version"
            className="text-[9px] font-body uppercase tracking-widest px-2 py-0.5 rounded-full border border-amber-400/20 text-amber-400/60 hover:text-amber-400 hover:bg-amber-400/10 transition-all"
          >
            re-check
          </button>
        )}
      </div>

      {open && (
        <div className="mt-4">
          {loading && (
            <p className="text-white/25 text-xs font-body italic">reading it against everything you told me…</p>
          )}

          {!loading && error && (
            <p className="text-amber-300/60 text-xs font-body">{error}</p>
          )}

          {!loading && result && (
            <>
              <div className="flex items-center gap-3 mb-5">
                <ScoreRing score={result.score} />
                <p className="text-[12.5px] text-white/70 font-body leading-relaxed">{result.summary}</p>
              </div>

              {generic.length > 0 && (
                <div className="mb-5">
                  <div className="text-amber-400/50 text-[9px] uppercase tracking-widest font-body mb-2">could be anyone's</div>
                  <ul className="space-y-3">
                    {generic.map((l, i) => (
                      <li key={i} className="text-xs font-body leading-relaxed">
                        <div className="text-white/60 italic">“{l.quote}”</div>
                        <div className="text-amber-300/60 mt-1">{l.why}</div>
                        {l.question && onAskInChat && (
                          <button
                            onClick={() => askAbout(l)}
                            className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] text-left bg-amber-400/10 text-amber-400/80 hover:bg-amber-400/20 hover:text-amber-400 border border-amber-400/20 transition-all"
                          >
                            {l.question} <span aria-hidden="true">→</span>
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {yours.length > 0 && (
                <div>
                  <div className="text-green-400/50 text-[9px] uppercase tracking-widest font-body mb-2">definitely you</div>
                  <ul className="space-y-3">
                    {yours.map((l, i) => (
                      <li key={i} className="text-xs font-body leading-relaxed">
                        <div className="text-white/60 italic">“{l.quote}”</div>
                        <div className="text-green-300/60 mt-1">{l.why}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
