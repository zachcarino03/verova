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
  const [micError, setMicError] = useState(null); // 'denied' | 'unavailable' | null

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
  const startingRef = useRef(false); // guard against concurrent startListening calls

  const startListening = useCallback(async ({ silenceMs = 400, onSilence, onCommit, onSpeech } = {}) => {
    if (!sttSupported || isListening || startingRef.current) return;
    startingRef.current = true;

    onSilenceRef.current = onSilence;
    onCommitRef.current = onCommit;
    onSpeechRef.current = onSpeech;
    setMicError(null);

    try {
      // Prefer built-in mic > other real mics > system default.
      // Skip virtual audio drivers (Zoom, BlackHole) that return silence.
      const VIRTUAL_RE = /virtual|zoom|blackhole|loopback|soundflower|cable|vb-audio/i;
      const BUILTIN_RE = /built-in|macbook|internal|laptop/i;
      let audioConstraint = true;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter(d => d.kind === 'audioinput');
        const real = inputs.filter(d => d.label && !VIRTUAL_RE.test(d.label));
        const preferred = real.find(d => BUILTIN_RE.test(d.label)) ?? real[0];
        if (preferred) audioConstraint = { deviceId: { ideal: preferred.deviceId } };
      } catch { /* enumerateDevices may need permission first — fallback to default */ }

      const micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      micStreamRef.current = micStream;

      // Detect silent mic (e.g. Zoom's virtual audio driver intercepting capture).
      // Resume the AudioContext first so the analyser actually processes audio.
      try {
        const ac = new AudioContext();
        await ac.resume();
        const src = ac.createMediaStreamSource(micStream);
        const analyser = ac.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        await new Promise(r => setTimeout(r, 400));
        const buf = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteTimeDomainData(buf); // time-domain: 128=silence, deviation=audio
        const level = Math.max(...buf.map(v => Math.abs(v - 128)));
        src.disconnect();
        ac.close();
        if (level === 0) {
          setMicError('unavailable');
          stopListening();
          return;
        }
      } catch { /* ignore — non-fatal, MediaRecorder still runs */ }

      const sttToken = await _getToken();
      if (!sttToken) {
        setMicError('unavailable');
        startingRef.current = false;
        return;
      }

      const params = new URLSearchParams({
        model: 'nova-2',
        language: 'en-US',
        interim_results: 'true',
        smart_format: 'true',
        endpointing: String(silenceMs),
        token: sttToken,
      });

      const ws = new WebSocket(`${WS_URL}/api/stt?${params}`);
      wsRef.current = ws;

      ws.onopen = () => {
        startingRef.current = false;
        setIsListening(true);
        setTranscript('');

        // Chrome: audio/webm;codecs=opus (explicit, matches the original working code)
        // Safari: audio/mp4 (WebM throws NotSupportedError on Safari, so fall back)
        // Other:  no constraint, let browser choose
        const mimeType =
          MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' :
          MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' :
          null;

        const mr = mimeType
          ? new MediaRecorder(micStream, { mimeType })
          : new MediaRecorder(micStream);
        mediaRecorderRef.current = mr;

        mr.ondataavailable = (e) => {
          if (!sttPausedRef.current && ws.readyState === WebSocket.OPEN && e.data.size > 0) {
            ws.send(e.data);
          }
        };

        // Don't start yet — wait for the backend to confirm Deepgram is open
        // (the 'Ready' message). This guarantees the WebM container header
        // is the very first chunk Deepgram receives, fixing silent Chrome STT.
      };

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);

          // Backend signals that Deepgram is connected — safe to start audio now.
          if (data.type === 'Ready') {
            mediaRecorderRef.current?.start(100);
            return;
          }

          if (data.type === 'Error') { console.error('[useVoice] Deepgram error', data); return; }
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
      ws.onclose = (e) => {
        startingRef.current = false;
        if (e.code !== 1000) console.warn('[useVoice] STT WS closed', e.code, e.reason);
        // Stop any lingering MediaRecorder so it doesn't keep reading the mic stream
        // after the WS drops. Without this, Chrome blocks a new recorder on the same
        // stream when auto-restart creates one (concurrent-recorder restriction).
        if (mediaRecorderRef.current) {
          try { mediaRecorderRef.current.stop(); } catch { /* ignore */ }
          mediaRecorderRef.current = null;
        }
        // Release the mic stream so getUserMedia can acquire it cleanly on reconnect.
        micStreamRef.current?.getTracks().forEach(t => t.stop());
        micStreamRef.current = null;
        setIsListening(false);
        setTranscript('');
      };

    } catch (err) {
      startingRef.current = false;
      console.error('[mic error]', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setMicError('denied');
      } else {
        setMicError('unavailable');
      }
    }
  }, [sttSupported, isListening, stopListening]);

  // ---------------------------------------------------------------------------
  // TTS — OpenAI nova via backend proxy with pre-fetch pipeline
  //
  // Pre-fetch: the moment speak(text) is called, we kick off the HTTP request
  // immediately. By the time the previous sentence finishes playing, the next
  // blob is already in memory — eliminating the inter-sentence gap.
  //
  // Queue items: { abortController, blobPromise }
  // ---------------------------------------------------------------------------

  const audioCtxRef = useRef(null);
  const audioElRef = useRef(null);   // single persistent Audio element — pre-unlocked on iOS
  const currentUrlRef = useRef(null);
  const speedRef = useRef(1.0);
  const [speedDisplay, setSpeedDisplay] = useState(1.0);
  const speechQueueRef = useRef([]); // { abortController, blobPromise }[]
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
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const AC = window.AudioContext || (/** @type {any} */ (window)).webkitAudioContext;
        audioCtxRef.current = new AC();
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

  // Pre-fetch a single sentence — returns a blobPromise immediately.
  // The fetch starts in the background; caller awaits the promise when ready to play.
  const _prefetch = useCallback(async (text, controller) => {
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
    if (!res.ok) throw new Error(`TTS ${res.status}`);
    return res.blob();
  }, []);

  const _drainQueueRef = useRef(null);

  const _playBlob = useCallback(async (blobPromise, controller) => {
    let blob;
    try {
      blob = await blobPromise;
    } catch (err) {
      if (err.name !== 'AbortError') _drainQueueRef.current?.();
      return;
    }

    if (controller.signal.aborted) { _drainQueueRef.current?.(); return; }

    const audio = audioElRef.current;
    if (!audio) { _drainQueueRef.current?.(); return; }

    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }

    const url = URL.createObjectURL(blob);
    currentUrlRef.current = url;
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
      try {
        if (audioCtxRef.current?.state === 'suspended') await audioCtxRef.current.resume();
        await audio.play();
      } catch {
        onDone();
      }
    }
  }, []);

  const _drainQueue = useCallback(() => {
    if (speechQueueRef.current.length === 0) {
      isPlayingRef.current = false;
      setIsSpeaking(false);
      onSpeakEndRef.current?.();
      return;
    }
    const { blobPromise, abortController } = speechQueueRef.current.shift();
    _playBlob(blobPromise, abortController);
  }, [_playBlob]);

  useEffect(() => { _drainQueueRef.current = _drainQueue; }, [_drainQueue]);

  const stopSpeaking = useCallback(() => {
    // Abort all pending fetches and silence the resulting AbortError rejections —
    // if we just abort and clear the queue, those promises have no handler and
    // the browser reports them as unhandled rejections (Sentry AbortError noise).
    speechQueueRef.current.forEach(({ abortController, blobPromise }) => {
      abortController.abort();
      blobPromise.catch(() => {});
    });
    speechQueueRef.current = [];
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

    // Kick off the HTTP request immediately — don't wait for the previous sentence to finish.
    const abortController = new AbortController();
    const blobPromise = _prefetch(clean, abortController);
    // Attach a noop catch so the browser doesn't fire onunhandledrejection if this
    // fetch fails (e.g. TTS 429) while the promise is still sitting in the queue
    // waiting for _playBlob to dequeue and await it. _playBlob still handles the
    // error properly via its own try/catch when it awaits the same promise object.
    blobPromise.catch(() => {});
    speechQueueRef.current.push({ blobPromise, abortController });

    if (!isPlayingRef.current) {
      isPlayingRef.current = true;
      setIsSpeaking(true);
      onSpeakStartRef.current?.();
      _drainQueue();
    }
  }, [_prefetch, _drainQueue]);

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

  // Butt-in monitor — watches raw mic audio level while STT is paused.
  // Calls onButtIn() only after sustained user voice (avoids false triggers
  // from brief sounds or room noise bleeding in from speakers).
  const buttInStopRef = useRef(null);

  const startButtInMonitor = useCallback(({ threshold = 14, minDurationMs = 450, onButtIn } = {}) => {
    if (!micStreamRef.current || buttInStopRef.current) return;
    let sustainedMs = 0;
    const POLL_MS = 80;
    let ac, src, analyser, timer;
    try {
      ac = new AudioContext();
      src = ac.createMediaStreamSource(micStreamRef.current);
      analyser = ac.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      timer = setInterval(() => {
        analyser.getByteTimeDomainData(buf);
        const level = Math.max(...buf.map(v => Math.abs(v - 128)));
        if (level >= threshold) {
          sustainedMs += POLL_MS;
          if (sustainedMs >= minDurationMs) {
            sustainedMs = 0;
            onButtIn?.();
          }
        } else {
          sustainedMs = Math.max(0, sustainedMs - POLL_MS * 0.5);
        }
      }, POLL_MS);
      buttInStopRef.current = () => {
        clearInterval(timer);
        try { src.disconnect(); ac.close(); } catch { /* ignore */ }
        buttInStopRef.current = null;
      };
    } catch { /* non-fatal — monitor is best-effort */ }
  }, []);

  const stopButtInMonitor = useCallback(() => {
    buttInStopRef.current?.();
  }, []);

  return {
    isListening,
    isSpeaking,
    transcript,
    micError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    pauseSTT,
    resumeSTT,
    startButtInMonitor,
    stopButtInMonitor,
    speed: speedDisplay,
    setSpeed,
    supported: { stt: sttSupported, tts: true },
  };
}
