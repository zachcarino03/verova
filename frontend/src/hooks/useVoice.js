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
  const keepAliveIntervalRef = useRef(null); // keeps Deepgram WS alive while paused

  const sttSupported =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia;

  // ---------------------------------------------------------------------------
  // STT — backend WebSocket proxy → Deepgram (key never in browser)
  // ---------------------------------------------------------------------------

  const stopListening = useCallback(() => {
    clearTimeout(sentenceTimerRef.current);
    clearInterval(keepAliveIntervalRef.current);
    keepAliveIntervalRef.current = null;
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
  const audioElRef = useRef(null);   // single persistent Audio element — pre-unlocked on iOS
  const currentUrlRef = useRef(null); // blob URL currently loaded into audioElRef
  const speakAbortRef = useRef(null);
  const speedRef = useRef(1.0);
  const [speedDisplay, setSpeedDisplay] = useState(1.0);
  const speechQueueRef = useRef([]);
  const isPlayingRef = useRef(false);

  // Create ONE persistent Audio element at mount time.
  // iOS Safari requires that .play() be called on the *same* element that was
  // unlocked during a user gesture — creating new Audio() after an async fetch
  // loses the gesture context and gets blocked.
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'auto';
    audioElRef.current = audio;
    return () => { audio.pause(); };
  }, []);

  // Unlock both AudioContext and the persistent Audio element on first user gesture.
  // Using a minimal silent WAV data-URL is the most reliable unlock strategy on iOS.
  const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  useEffect(() => {
    let unlocked = false;
    const unlock = () => {
      if (unlocked) return;
      unlocked = true;

      // Unlock AudioContext
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      }
      const ctx = audioCtxRef.current;
      try {
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {}
      if (ctx.state === 'suspended') ctx.resume();

      // Unlock the persistent Audio element synchronously within the gesture
      const audio = audioElRef.current;
      if (audio) {
        audio.src = SILENT_WAV;
        audio.volume = 0;
        audio.play().then(() => {
          audio.pause();
          audio.volume = 1;
          audio.src = '';
        }).catch(() => {
          audio.volume = 1;
          audio.src = '';
        });
      }
    };
    document.addEventListener('touchstart', unlock, { passive: true });
    document.addEventListener('click', unlock, { passive: true });
    return () => {
      document.removeEventListener('touchstart', unlock);
      document.removeEventListener('click', unlock);
    };
  }, []);

  const setSpeed = useCallback((newSpeed) => {
    const clamped = Math.min(2.0, Math.max(0.5, newSpeed));
    speedRef.current = clamped;
    setSpeedDisplay(clamped);
    if (audioElRef.current) audioElRef.current.playbackRate = clamped;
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

      const blob = await res.blob();
      if (controller.signal.aborted) { _drainQueueRef.current?.(); return; }

      // Revoke any previous blob URL before loading the new one
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current);
        currentUrlRef.current = null;
      }

      const url = URL.createObjectURL(blob);
      currentUrlRef.current = url;

      // Reuse the pre-unlocked Audio element — never create new Audio() here.
      // New Audio elements created after async await are NOT unlocked on iOS Safari.
      const audio = audioElRef.current;
      if (!audio) { _drainQueueRef.current?.(); return; }

      // Setting .src alone is not enough on Android Chrome — .load() must be
      // called explicitly to put the element back into a loadable state after
      // a previous playback or a src change. Without it, .play() may silently
      // no-op or reject on Android.
      audio.src = url;
      audio.load();
      audio.playbackRate = speedRef.current;

      const onDone = () => {
        audio.removeEventListener('ended', onDone);
        audio.removeEventListener('error', onDone);
        if (currentUrlRef.current === url) {
          URL.revokeObjectURL(url);
          currentUrlRef.current = null;
        }
        _drainQueueRef.current?.();
      };
      audio.addEventListener('ended', onDone, { once: true });
      audio.addEventListener('error', onDone, { once: true });

      try {
        await audio.play();
      } catch {
        // Last-resort: resume AudioContext and retry once
        try {
          if (audioCtxRef.current?.state === 'suspended') await audioCtxRef.current.resume();
          await audio.play();
        } catch {
          onDone();
        }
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
    const audio = audioElRef.current;
    if (audio) {
      audio.pause();
      audio.src = '';
    }
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }
    isPlayingRef.current = false;
    setIsSpeaking(false);
    onSpeakEndRef.current?.();
  }, []);

  const speak = useCallback((text) => {
    if (!text?.trim()) return;

    const clean = text
      .replace(/\*\*\*(.+?)\*\*\*/g, '$1')   // ***bold italic***
      .replace(/___(.+?)___/g, '$1')           // ___bold italic___
      .replace(/\*\*(.+?)\*\*/g, '$1')         // **bold**
      .replace(/__(.+?)__/g, '$1')             // __bold__
      .replace(/\*(.+?)\*/g, '$1')             // *italic*
      .replace(/_(.+?)_/g, '$1')               // _italic_
      .replace(/`{1,3}(.+?)`{1,3}/gs, '$1')   // `code` or ```code```
      .replace(/\[(.+?)\]\(.+?\)/g, '$1')      // [link text](url) → text only
      .replace(/^#{1,6}\s+/gm, '')             // # headings
      .replace(/^[-*+]\s+/gm, '')              // - bullet or * bullet
      .replace(/^\d+\.\s+/gm, '')              // 1. numbered list
      .replace(/^>\s+/gm, '')                  // > blockquote
      .replace(/[-]{3,}/g, '')                 // --- hr
      .trim();

    if (!clean) return;
    speechQueueRef.current.push(clean);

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
  // While paused, we send Deepgram KeepAlive messages every 8s so the WS connection
  // stays open — prevents the gray-then-yellow reconnect gap the user sees.
  const pauseSTT = useCallback(() => {
    sttPausedRef.current = true;
    clearInterval(keepAliveIntervalRef.current);
    keepAliveIntervalRef.current = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        try { wsRef.current.send(JSON.stringify({ type: 'KeepAlive' })); } catch { /* ignore */ }
      }
    }, 8000);
  }, []);

  const resumeSTT = useCallback((delayMs = 0) => {
    clearInterval(keepAliveIntervalRef.current);
    keepAliveIntervalRef.current = null;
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
