import { useState, useRef, useCallback, useEffect } from 'react';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';
const DEEPGRAM_KEY = import.meta.env.VITE_DEEPGRAM_API_KEY;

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

  const wsRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const micStreamRef = useRef(null);
  const onSilenceRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);

  const sttSupported = !!DEEPGRAM_KEY &&
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia;

  const revokeAudioUrl = useCallback(() => {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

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

    setIsListening(false);
    setTranscript('');
  }, []);

  const onCommitRef = useRef(null); // fires on every speech_final (regardless of silenceMs)

  const startListening = useCallback(async ({ silenceMs = 400, onSilence, onCommit } = {}) => {
    if (!sttSupported || isListening) return;

    onSilenceRef.current = onSilence;
    onCommitRef.current = onCommit;

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = micStream;

      const params = new URLSearchParams({
        model: 'nova-2',
        language: 'en-US',
        interim_results: 'true',
        smart_format: 'true',
        endpointing: String(silenceMs),
      });

      const ws = new WebSocket(
        `wss://api.deepgram.com/v1/listen?${params}`,
        ['token', DEEPGRAM_KEY]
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
          if (text) setTranscript(text);

          // speech_final = Deepgram detected end of utterance
          if (data.speech_final && text?.trim()) {
            onCommitRef.current?.(text.trim()); // always fires — used for accumulation
            onSilenceRef.current?.(text.trim()); // only fires if silenceMs was set
            setTranscript(''); // clear for next utterance
          }
        } catch { /* ignore parse errors */ }
      };

      ws.onerror = () => stopListening();
      ws.onclose = () => { setIsListening(false); setTranscript(''); };

    } catch (err) {
      console.error('[mic error]', err);
    }
  }, [sttSupported, isListening, stopListening]);

  // ---------------------------------------------------------------------------
  // TTS — ElevenLabs
  // ---------------------------------------------------------------------------

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    revokeAudioUrl();
    setIsSpeaking(false);
    onSpeakEnd?.();
  }, [revokeAudioUrl, onSpeakEnd]);

  const speak = useCallback(async (text) => {
    if (!text?.trim()) return;
    stopSpeaking();

    try {
      setIsSpeaking(true);
      onSpeakStart?.();

      const res = await fetch(`${BASE_URL}/api/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) {
        setIsSpeaking(false);
        onSpeakEnd?.();
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;

      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => { revokeAudioUrl(); setIsSpeaking(false); onSpeakEnd?.(); };
      audio.onerror = () => { revokeAudioUrl(); setIsSpeaking(false); onSpeakEnd?.(); };

      audio.play().catch(() => {
        revokeAudioUrl();
        setIsSpeaking(false);
        onSpeakEnd?.();
      });
    } catch (err) {
      console.warn('[TTS] error:', err);
      setIsSpeaking(false);
      onSpeakEnd?.();
    }
  }, [stopSpeaking, revokeAudioUrl, onSpeakStart, onSpeakEnd]);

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
    supported: { stt: sttSupported, tts: true },
  };
}
