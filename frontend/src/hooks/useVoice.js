import { useState, useRef, useCallback, useEffect } from 'react';

let _getToken = async () => null;
export function setVoiceGetToken(fn) { _getToken = fn; }

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

// Module-level token cache — one 60s token shared across all hook instances.
let _dgToken = null;
let _dgTokenExpiry = 0;

async function getDeepgramToken() {
  if (_dgToken && Date.now() < _dgTokenExpiry) return _dgToken;
  try {
    const clerkToken = await _getToken();
    const res = await fetch(`${BASE_URL}/api/deepgram-token`, {
      headers: clerkToken ? { Authorization: `Bearer ${clerkToken}` } : {},
    });
    if (!res.ok) { console.error('[useVoice] deepgram-token fetch failed', res.status); return null; }
    const { token } = await res.json();
    _dgToken = token;
    _dgTokenExpiry = Date.now() + 55_000;
    return token;
  } catch {
    return null;
  }
}

/**
 * useVoice — Deepgram streaming STT + ElevenLabs TTS.
 *
 * startListening({ silenceMs, onSilence })
 *   silenceMs  — ms of silence before Deepgram fires speech_final (default 400)
 *   onSilence  — callback(transcript) when utterance ends
 *
 * Deepgram keeps the connection open between utterances — no stop/restart needed.
 * The connection is only closed when stopListening() is called explicitly.
 */
export function useVoice({ onSpeakStart, onSpeakEnd } = {}) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');

  // Keep callbacks in refs so speak/stopSpeaking are stable across renders
  // even if the caller passes new inline arrow functions each render.
  const onSpeakStartRef = useRef(onSpeakStart);
  const onSpeakEndRef = useRef(onSpeakEnd);
  useEffect(() => { onSpeakStartRef.current = onSpeakStart; }, [onSpeakStart]);
  useEffect(() => { onSpeakEndRef.current = onSpeakEnd; }, [onSpeakEnd]);

  const wsRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const micStreamRef = useRef(null);
  const onSilenceRef = useRef(null);

  const sttSupported =
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia;

  // ---------------------------------------------------------------------------
  // STT — Deepgram WebSocket
  // ---------------------------------------------------------------------------

  const stopListening = useCallback(() => {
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

  const onCommitRef = useRef(null); // fires on every speech_final (regardless of silenceMs)
  const onSpeechRef = useRef(null);  // fires on any detected speech (for interruption)
  const interimBufferRef = useRef('');

  const startListening = useCallback(async ({ silenceMs = 400, onSilence, onCommit, onSpeech } = {}) => {
    if (!sttSupported || isListening) return;

    onSilenceRef.current = onSilence;
    onCommitRef.current = onCommit;
    onSpeechRef.current = onSpeech;

    try {
      // echoCancellation filters out audio playing through speakers (e.g. verova's own voice)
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

      const dgToken = await getDeepgramToken();
      if (!dgToken) {
        console.error('[useVoice] getDeepgramToken returned null — check backend /api/deepgram-token');
        micStreamRef.current?.getTracks().forEach(t => t.stop());
        micStreamRef.current = null;
        return;
      }
      const ws = new WebSocket(
        `wss://api.deepgram.com/v1/listen?${params}`,
        ['token', dgToken]
      );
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
          if (ws.readyState === WebSocket.OPEN && e.data.size > 0) {
            ws.send(e.data);
          }
        };

        mr.start(100); // send audio chunks every 100ms
      };

      ws.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);
          if (data.type !== 'Results') return;

          const text = data.channel?.alternatives?.[0]?.transcript;
          if (text) {
            onSpeechRef.current?.(); // user's voice detected — caller can interrupt TTS
            if (data.is_final) {
              interimBufferRef.current += ' ' + text;
              setTranscript(interimBufferRef.current.trim());
            } else {
              setTranscript((interimBufferRef.current + ' ' + text).trim());
            }
          }

          // speech_final = Deepgram detected end of utterance.
          // Note: the final result sometimes has an empty transcript — use
          // interimBufferRef as fallback so we never silently drop a send.
          if (data.speech_final) {
            const full = (interimBufferRef.current + ' ' + (text || '')).trim();
            interimBufferRef.current = '';
            setTranscript('');
            if (full) {
              onCommitRef.current?.(full); // always fires — used for accumulation
              onSilenceRef.current?.(full); // only fires if silenceMs was set
            }
          }
        } catch { /* ignore parse errors */ }
      };

      ws.onerror = (e) => { console.error('[useVoice] Deepgram WS error', e); stopListening(); };
      ws.onclose = (e) => { if (e.code !== 1000) console.warn('[useVoice] Deepgram WS closed', e.code, e.reason); setIsListening(false); setTranscript(''); };

    } catch (err) {
      console.error('[mic error]', err);
    }
  }, [sttSupported, isListening, stopListening]);

  // ---------------------------------------------------------------------------
  // TTS — OpenAI via backend proxy
  // ---------------------------------------------------------------------------

  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const speakAbortRef = useRef(null);
  const speedRef = useRef(1.0);
  const [speedDisplay, setSpeedDisplay] = useState(1.0);
  const iosUnlockedRef = useRef(false);
  const speechQueueRef = useRef([]);   // queued sentence strings
  const isPlayingRef = useRef(false);  // true while a sentence is fetching/playing

  const setSpeed = useCallback((newSpeed) => {
    const clamped = Math.min(2.0, Math.max(0.5, newSpeed));
    speedRef.current = clamped;
    setSpeedDisplay(clamped);
    if (audioRef.current) audioRef.current.playbackRate = clamped;
  }, []);

  const revokeAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  // Forward declaration so _playNext can reference _drainQueue
  const _drainQueueRef = useRef(null);

  const _playNext = useCallback(async (text) => {
    speakAbortRef.current?.abort();
    const controller = new AbortController();
    speakAbortRef.current = controller;

    try {
      const dgToken = await getDeepgramToken();
      if (!dgToken) { _drainQueueRef.current?.(); return; }
      const res = await fetch(
        'https://api.deepgram.com/v1/speak?model=aura-asteria-en&encoding=mp3',
        {
          method: 'POST',
          headers: { Authorization: `Token ${dgToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal: controller.signal,
        }
      );

      if (!res.ok || controller.signal.aborted) { _drainQueueRef.current?.(); return; }

      const blob = await res.blob();
      if (controller.signal.aborted) { _drainQueueRef.current?.(); return; }

      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;

      const audio = new Audio(url);
      audioRef.current = audio;
      audio.playbackRate = speedRef.current;
      const onDone = () => { revokeAudioUrl(); _drainQueueRef.current?.(); };
      audio.onended = onDone;
      audio.onerror = onDone;
      audio.play().catch(onDone);
    } catch (err) {
      if (err.name !== 'AbortError') _drainQueueRef.current?.();
    }
  }, [revokeAudioUrl]);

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

  // Keep the ref in sync so _playNext can call _drainQueue without a circular dep
  useEffect(() => { _drainQueueRef.current = _drainQueue; }, [_drainQueue]);

  const stopSpeaking = useCallback(() => {
    speechQueueRef.current = [];
    speakAbortRef.current?.abort();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    revokeAudioUrl();
    isPlayingRef.current = false;
    setIsSpeaking(false);
    onSpeakEndRef.current?.();
  }, [revokeAudioUrl]);

  const speak = useCallback((text) => {
    if (!text?.trim()) return;

    // iOS audio context unlock
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (isIOS && !iosUnlockedRef.current) {
      new Audio().play().catch(() => {});
      iosUnlockedRef.current = true;
    }

    speechQueueRef.current.push(text.trim());

    if (!isPlayingRef.current) {
      isPlayingRef.current = true;
      setIsSpeaking(true);
      onSpeakStartRef.current?.();
      _drainQueue();
    }
  }, [_drainQueue]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    isListening,
    isSpeaking,
    transcript,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    speed: speedDisplay,
    setSpeed,
    supported: { stt: sttSupported, tts: true },
  };
}
