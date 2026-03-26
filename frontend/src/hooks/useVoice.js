import { useState, useRef, useCallback, useEffect } from 'react';

let _getToken = async () => null;
export function setVoiceGetToken(fn) { _getToken = fn; }

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const WS_URL = BASE_URL.replace(/^http/, 'ws');

/**
 * useVoice — Deepgram streaming STT (via backend WS proxy) + Deepgram Aura TTS (via backend proxy).
 *
 * startListening({ silenceMs, onSilence })
 *   silenceMs  — ms of silence before Deepgram fires speech_final (default 400)
 *   onSilence  — callback(transcript) when utterance ends
 */
export function useVoice({ onSpeakStart, onSpeakEnd } = {}) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');

  const onSpeakStartRef = useRef(onSpeakStart);
  const onSpeakEndRef = useRef(onSpeakEnd);
  useEffect(() => { onSpeakStartRef.current = onSpeakStart; }, [onSpeakStart]);
  useEffect(() => { onSpeakEndRef.current = onSpeakEnd; }, [onSpeakEnd]);

  const wsRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const micStreamRef = useRef(null);
  const onSilenceRef = useRef(null);
  const sttPausedRef = useRef(false); // gates audio chunks sent to Deepgram

  const sttSupported =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia;

  // ---------------------------------------------------------------------------
  // STT — backend WebSocket proxy → Deepgram (key never in browser)
  // ---------------------------------------------------------------------------

  const stopListening = useCallback(() => {
    clearTimeout(sentenceTimerRef.current);
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current = null;

    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        try { wsRef.current.send(JSON.stringify({ type: 'CloseStream' })); } catch { /* ignore */ }
      }
      wsRef.current.close();
      wsRef.current = null;
    }

    micStreamRef.current?.getTracks().forEach(t => t.stop());
    micStreamRef.current = null;

    interimBufferRef.current = '';
    setIsListening(false);
    setTranscript('');
  }, []);

  const onCommitRef = useRef(null);
  const onSpeechRef = useRef(null);
  const interimBufferRef = useRef('');
  const sentenceTimerRef = useRef(null);

  const startListening = useCallback(async ({ silenceMs = 400, onSilence, onCommit, onSpeech } = {}) => {
    if (!sttSupported || isListening) return;

    onSilenceRef.current = onSilence;
    onCommitRef.current = onCommit;
    onSpeechRef.current = onSpeech;

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      micStreamRef.current = micStream;

      const params = new URLSearchParams({
        model: 'nova-2',
        language: 'en-US',
        interim_results: 'true',
        smart_format: 'true',
        endpointing: String(silenceMs),
      });

      const ws = new WebSocket(`${WS_URL}/api/stt?${params}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsListening(true);
        setTranscript('');

        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : 'audio/webm';

        const mr = new MediaRecorder(micStream, { mimeType });
        mediaRecorderRef.current = mr;

        mr.ondataavailable = (e) => {
          if (!sttPausedRef.current && ws.readyState === WebSocket.OPEN && e.data.size > 0) {
            ws.send(e.data);
          }
        };

        mr.start(100);
      };

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.type !== 'Results') return;

          const text = data.channel?.alternatives?.[0]?.transcript;
          if (text) {
            onSpeechRef.current?.();
            if (data.is_final) {
              interimBufferRef.current += ' ' + text;
              setTranscript(interimBufferRef.current.trim());

              // Sentence-boundary fast-commit: smart_format adds punctuation to is_final
              // results. If the phrase ends with . ? ! commit after 350ms instead of
              // waiting the full endpointing silence — makes responses feel instant.
              clearTimeout(sentenceTimerRef.current);
              if (/[.!?]+\s*$/.test(text.trim())) {
                sentenceTimerRef.current = setTimeout(() => {
                  const full = interimBufferRef.current.trim();
                  if (!full) return;
                  interimBufferRef.current = '';
                  setTranscript('');
                  onCommitRef.current?.(full);
                  onSilenceRef.current?.(full);
                }, 350);
              }
            } else {
              setTranscript((interimBufferRef.current + ' ' + text).trim());
            }
          }

          if (data.speech_final) {
            // Cancel any pending sentence timer — speech_final is the authoritative commit.
            clearTimeout(sentenceTimerRef.current);
            // interimBufferRef already has this text if is_final was also true (the common case).
            // Re-adding text here would double every transcript, so only add if is_final was false.
            if (!data.is_final && text) interimBufferRef.current += ' ' + text;
            const full = interimBufferRef.current.trim();
            interimBufferRef.current = '';
            setTranscript('');
            if (full) {
              onCommitRef.current?.(full);
              onSilenceRef.current?.(full);
            }
          }
        } catch { /* ignore parse errors */ }
      };

      ws.onerror = (e) => { console.error('[useVoice] STT WS error', e); stopListening(); };
      ws.onclose = (e) => { if (e.code !== 1000) console.warn('[useVoice] STT WS closed', e.code, e.reason); setIsListening(false); setTranscript(''); };

    } catch (err) {
      console.error('[mic error]', err);
    }
  }, [sttSupported, isListening, stopListening]);

  // ---------------------------------------------------------------------------
  // TTS — Deepgram Aura via backend proxy (fast, key stays server-side)
  // ---------------------------------------------------------------------------

  const audioCtxRef = useRef(null);
  const sourceRef = useRef(null);
  const audioFallbackRef = useRef(null); // { audio, url } when AudioContext decode fails
  const speakAbortRef = useRef(null);
  const speedRef = useRef(1.0);
  const [speedDisplay, setSpeedDisplay] = useState(1.0);
  const speechQueueRef = useRef([]);
  const isPlayingRef = useRef(false);

  // Unlock AudioContext on first user gesture — required for iOS Safari autoplay policy.
  // Playing a real (silent) 1-sample buffer is more reliable than just resume() on iOS.
  useEffect(() => {
    const unlock = () => {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      // Play a 1-sample silent buffer — this fully unlocks iOS AudioContext
      try {
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {}
      if (ctx.state === 'suspended') ctx.resume();
    };
    document.addEventListener('touchstart', unlock, { once: true, passive: true });
    document.addEventListener('click', unlock, { once: true, passive: true });
    return () => {
      document.removeEventListener('touchstart', unlock);
      document.removeEventListener('click', unlock);
    };
  }, []);

  const setSpeed = useCallback((newSpeed) => {
    const clamped = Math.min(2.0, Math.max(0.5, newSpeed));
    speedRef.current = clamped;
    setSpeedDisplay(clamped);
    if (sourceRef.current) sourceRef.current.playbackRate.value = clamped;
  }, []);

  const _drainQueueRef = useRef(null);

  const _playNext = useCallback(async (text) => {
    speakAbortRef.current?.abort();
    const controller = new AbortController();
    speakAbortRef.current = controller;

    try {
      const clerkToken = await _getToken();
      const res = await fetch(`${BASE_URL}/api/speak`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(clerkToken ? { Authorization: `Bearer ${clerkToken}` } : {}),
        },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });

      if (!res.ok || controller.signal.aborted) { _drainQueueRef.current?.(); return; }

      const arrayBuffer = await res.arrayBuffer();
      if (controller.signal.aborted) { _drainQueueRef.current?.(); return; }

      // Lazily create AudioContext if the unlock gesture happened before this hook mounted
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') await ctx.resume();

      // Use .slice(0) so the original arrayBuffer stays intact for the fallback path
      let audioBuffer = null;
      try {
        audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      } catch {
        // decodeAudioData can fail on some mobile Chrome builds — fall back to <audio>
      }

      if (controller.signal.aborted) { _drainQueueRef.current?.(); return; }

      if (audioBuffer) {
        // AudioContext path — required for iOS, also works everywhere else
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.playbackRate.value = speedRef.current;
        source.connect(ctx.destination);
        sourceRef.current = source;
        const onDone = () => { sourceRef.current = null; _drainQueueRef.current?.(); };
        source.onended = onDone;
        source.start(0);
      } else {
        // Fallback: blob URL + <audio> element (works on Android Chrome when AudioContext decode fails)
        const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.playbackRate = speedRef.current;
        audioFallbackRef.current = { audio, url };
        const onDone = () => {
          URL.revokeObjectURL(url);
          audioFallbackRef.current = null;
          _drainQueueRef.current?.();
        };
        audio.onended = onDone;
        audio.onerror = onDone;
        audio.play().catch(onDone);
      }
    } catch (err) {
      if (err.name !== 'AbortError') _drainQueueRef.current?.();
    }
  }, []);

  const _drainQueue = useCallback(() => {
    if (speechQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      setIsSpeaking(false);
      onSpeakEndRef.current?.();
      return;
    }
    const next = speechQueueRef.current.shift();
    _playNext(next);
  }, [_playNext]);

  useEffect(() => { _drainQueueRef.current = _drainQueue; }, [_drainQueue]);

  const stopSpeaking = useCallback(() => {
    speechQueueRef.current = [];
    speakAbortRef.current?.abort();
    try { sourceRef.current?.stop(); } catch {}
    sourceRef.current = null;
    if (audioFallbackRef.current) {
      audioFallbackRef.current.audio.pause();
      URL.revokeObjectURL(audioFallbackRef.current.url);
      audioFallbackRef.current = null;
    }
    isPlayingRef.current = false;
    setIsSpeaking(false);
    onSpeakEndRef.current?.();
  }, []);

  const speak = useCallback((text) => {
    if (!text?.trim()) return;

    speechQueueRef.current.push(text.trim());

    if (!isPlayingRef.current) {
      isPlayingRef.current = true;
      setIsSpeaking(true);
      onSpeakStartRef.current?.();
      _drainQueue();
    }
  }, [_drainQueue]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  // Pause/resume audio sent to Deepgram — used to silence the STT while Verova speaks
  // so her voice through the speaker never gets mistaken for user input (echo prevention).
  const pauseSTT = useCallback(() => { sttPausedRef.current = true; }, []);
  const resumeSTT = useCallback((delayMs = 0) => {
    if (delayMs > 0) {
      setTimeout(() => { sttPausedRef.current = false; }, delayMs);
    } else {
      sttPausedRef.current = false;
    }
  }, []);

  return {
    isListening,
    isSpeaking,
    transcript,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    pauseSTT,
    resumeSTT,
    speed: speedDisplay,
    setSpeed,
    supported: { stt: sttSupported, tts: true },
  };
}
