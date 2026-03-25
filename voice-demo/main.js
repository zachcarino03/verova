#!/usr/bin/env node
/**
 * Voice Interaction System (Node.js)
 * ====================================
 * ChatGPT-style voice interaction:
 *   - Continuously listens to the microphone
 *   - Uses energy-based VAD to detect speech vs silence
 *   - Buffers audio silently — nothing shown until sentence is done
 *   - Sends complete utterance to Whisper after a 300ms pause
 *   - Responds instantly once transcript arrives
 *
 * Architecture:
 *   AudioCapture  →  VoiceActivityDetector  →  Transcriber  →  Responder
 *   (mic stream)     (speech/silence state)     (Whisper API)   (your logic)
 *
 * Requirements:
 *   brew install sox            (macOS — required by the mic package)
 *   npm install                 (installs mic + openai from package.json)
 *
 * Usage:
 *   OPENAI_API_KEY=sk-... node main.js
 */

'use strict';

const mic           = require('mic');
const { EventEmitter } = require('events');
const { OpenAI }    = require('openai');


// ── Configuration ──────────────────────────────────────────────────────────────

const SAMPLE_RATE        = 16000;  // Hz — must match mic recording rate
const CHANNELS           = 1;     // Mono
const BITS               = 16;    // 16-bit PCM
const BYTES_PER_SAMPLE   = BITS / 8;

const FRAME_MS           = 30;    // ms per VAD frame
const FRAME_SAMPLES      = Math.floor(SAMPLE_RATE * FRAME_MS / 1000);  // 480 samples
const FRAME_BYTES        = FRAME_SAMPLES * BYTES_PER_SAMPLE;            // 960 bytes

const PAUSE_MS           = 300;   // ms of silence → utterance complete
const PAUSE_FRAMES       = Math.ceil(PAUSE_MS / FRAME_MS);             // 10 frames

const PRE_ROLL_FRAMES    = 8;     // frames before speech onset to include (avoids clipping)
const MIN_SPEECH_FRAMES  = 5;     // reject bursts shorter than this (clicks, noise)

// Energy VAD thresholds (RMS, 0.0–1.0 normalized range)
// Raise SPEECH_THRESHOLD if the mic picks up too much background noise.
// Lower it if it's missing quiet speech.
const SPEECH_THRESHOLD   = 0.015; // RMS above this = speech
const SILENCE_THRESHOLD  = 0.010; // RMS below this = silence (hysteresis prevents flutter)


// ── Component 1: Audio Capture ─────────────────────────────────────────────────

class AudioCapture extends EventEmitter {
  /**
   * Opens the default microphone via SoX, reads raw PCM, and emits fixed-size
   * frames ('frame' event) so the VAD always gets exactly FRAME_MS ms of audio.
   *
   * The mic stream from SoX delivers chunks of varying size. We carry over any
   * partial frame in _overflow until we have enough bytes to emit a full frame.
   */

  constructor() {
    super();

    this._micInstance = mic({
      rate:     String(SAMPLE_RATE),
      channels: String(CHANNELS),
      bitwidth: String(BITS),
      encoding: 'signed-integer',
      endian:   'little',
      fileType: 'raw',
      device:   'default',
    });

    this._overflow = Buffer.alloc(0); // partial frame carry-over between chunks

    const stream = this._micInstance.getAudioStream();

    stream.on('data', (chunk) => {
      // Prepend any leftover bytes from the previous chunk
      let buf = Buffer.concat([this._overflow, chunk]);

      // Emit as many complete FRAME_BYTES frames as we have
      while (buf.length >= FRAME_BYTES) {
        this.emit('frame', buf.subarray(0, FRAME_BYTES));
        buf = buf.subarray(FRAME_BYTES);
      }

      // Keep the partial remainder for the next chunk
      this._overflow = buf;
    });

    stream.on('error', (err) => {
      // SoX not installed, mic permission denied, etc.
      console.error('\n[audio error]', err.message);
      console.error('  → make sure SoX is installed: brew install sox');
      process.exit(1);
    });
  }

  start() { this._micInstance.start(); }
  stop()  { this._micInstance.stop();  }
}


// ── Component 2: Voice Activity Detector (energy-based) ───────────────────────

class VoiceActivityDetector {
  /**
   * Classifies each audio frame as speech or silence by measuring its RMS
   * (root mean square) energy — a simple but effective measure of loudness.
   *
   * State machine:
   *   IDLE  ──(RMS > SPEECH_THRESHOLD)──▶  SPEAKING
   *   SPEAKING  ──(PAUSE_FRAMES × silence)──▶  IDLE  + return utterance PCM
   *
   * Hysteresis: separate thresholds for entering and leaving speech prevents
   * rapid flickering at the boundary (the "hold" phenomenon in audio gates).
   *
   * Pre-roll: we keep a small rolling buffer of recent silent frames. When
   * speech starts, we prepend these frames so the first syllable isn't clipped.
   */

  constructor() {
    // Rolling buffer of the most recent PRE_ROLL_FRAMES frames (silent context)
    this._preRoll  = [];
    this._buffer   = [];   // frames for the current utterance
    this._silence  = 0;    // consecutive silent frames since last speech
    this._speaking = false;
  }

  /**
   * Feed one FRAME_BYTES buffer into the VAD.
   *
   * @param {Buffer} frame — raw 16-bit little-endian PCM
   * @returns {Buffer|null} — complete utterance PCM, or null if still listening
   */
  process(frame) {
    const rms      = this._rms(frame);
    const isSpeech = this._speaking
      ? rms > SILENCE_THRESHOLD   // hysteresis: harder to leave speech state
      : rms > SPEECH_THRESHOLD;   // require louder signal to enter speech state

    if (isSpeech) {
      // ── Speech frame ────────────────────────────────────────────────────────
      if (!this._speaking) {
        // Utterance just started — include pre-roll so the first syllable isn't cut
        this._speaking = true;
        this._buffer   = [...this._preRoll];
        this._silence  = 0;
        status('listening...');
      }
      this._buffer.push(frame);
      this._silence = 0;

    } else {
      // ── Silence frame ────────────────────────────────────────────────────────
      // Always update pre-roll with recent silent frames
      this._preRoll.push(frame);
      if (this._preRoll.length > PRE_ROLL_FRAMES) this._preRoll.shift();

      if (this._speaking) {
        // Include trailing silence in the utterance (natural pacing)
        this._buffer.push(frame);
        this._silence++;

        if (this._silence >= PAUSE_FRAMES) {
          // ── Pause threshold crossed — utterance complete ────────────────────
          this._speaking = false;
          const frames   = this._buffer;
          this._buffer   = [];
          this._silence  = 0;

          // Reject tiny bursts (button clicks, coughs, mic noise)
          if (frames.length < MIN_SPEECH_FRAMES) return null;

          status('processing...');
          return Buffer.concat(frames);  // hand off to Transcriber
        }
      }
    }

    return null; // still listening
  }

  /**
   * Compute RMS energy of a 16-bit little-endian PCM frame.
   * Returns a value in [0, 1] where 1 = maximum possible amplitude.
   */
  _rms(frame) {
    let sum = 0;
    for (let i = 0; i < frame.length - 1; i += 2) {
      // Read as signed 16-bit integer
      let sample = frame.readInt16LE(i) / 32768;
      sum += sample * sample;
    }
    return Math.sqrt(sum / (frame.length / 2));
  }
}


// ── Component 3: Transcription ─────────────────────────────────────────────────

class Transcriber {
  /**
   * Sends a raw PCM buffer to OpenAI Whisper and returns the transcript.
   *
   * Whisper expects a proper audio container (WAV, MP3, etc.) — not raw PCM.
   * We build a WAV file in memory (no disk I/O) by prepending the standard
   * 44-byte RIFF/WAVE header to our PCM bytes, then pass it to the API.
   */

  constructor() {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      console.error('[error] OPENAI_API_KEY environment variable is not set.');
      process.exit(1);
    }
    this._client = new OpenAI({ apiKey });
  }

  /**
   * @param {Buffer} pcm — raw 16-bit little-endian mono PCM at SAMPLE_RATE
   * @returns {Promise<string>} — transcript text, or empty string on failure
   */
  async transcribe(pcm) {
    const wav = this._buildWav(pcm);

    // Whisper needs a File-like object with a name so it can detect the format.
    // Node's OpenAI SDK accepts a Blob with a name property.
    const blob = new Blob([wav], { type: 'audio/wav' });
    Object.defineProperty(blob, 'name', { value: 'utterance.wav' });

    try {
      const result = await this._client.audio.transcriptions.create({
        model:       'whisper-1',
        file:        blob,
        language:    'en',    // remove this line to auto-detect the language
        temperature: 0,       // 0 = deterministic output, highest accuracy
      });
      return result.text.trim();
    } catch (err) {
      console.error(`\n[transcription error] ${err.message}`);
      return '';
    }
  }

  /**
   * Build a WAV file buffer from raw PCM by prepending the 44-byte RIFF header.
   * WAV format spec: http://soundfile.sapp.org/doc/WaveFormat/
   */
  _buildWav(pcm) {
    const header = Buffer.alloc(44);
    const dataSize = pcm.length;
    const byteRate = SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE;

    header.write('RIFF', 0);                             // ChunkID
    header.writeUInt32LE(36 + dataSize, 4);              // ChunkSize
    header.write('WAVE', 8);                             // Format
    header.write('fmt ', 12);                            // Subchunk1ID
    header.writeUInt32LE(16, 16);                        // Subchunk1Size (PCM = 16)
    header.writeUInt16LE(1, 20);                         // AudioFormat (1 = PCM)
    header.writeUInt16LE(CHANNELS, 22);                  // NumChannels
    header.writeUInt32LE(SAMPLE_RATE, 24);               // SampleRate
    header.writeUInt32LE(byteRate, 28);                  // ByteRate
    header.writeUInt16LE(CHANNELS * BYTES_PER_SAMPLE, 32); // BlockAlign
    header.writeUInt16LE(BITS, 34);                      // BitsPerSample
    header.write('data', 36);                            // Subchunk2ID
    header.writeUInt32LE(dataSize, 40);                  // Subchunk2Size

    return Buffer.concat([header, pcm]);
  }
}


// ── Component 4: Responder ─────────────────────────────────────────────────────

class Responder {
  /**
   * Called immediately after transcription completes — no lag.
   * The transcript is the complete, clean sentence (no partials, no streaming).
   *
   * Replace the body of respond() with your own logic:
   *   - Call an LLM (OpenAI, Anthropic, etc.) and stream back a reply
   *   - Trigger TTS to speak the response
   *   - Send the text to a WebSocket / chat UI
   *   - All of the above in sequence
   */

  respond(transcript) {
    console.log(`\n┌─ You said ─────────────────────────────────────`);
    console.log(`│  ${transcript}`);
    console.log(`└────────────────────────────────────────────────\n`);

    // ── Plug in your response logic here ────────────────────────────────────
    //
    // Example: echo back with a GPT-4o-mini LLM call
    //
    //   const response = await openai.chat.completions.create({
    //     model: 'gpt-4o-mini',
    //     messages: [{ role: 'user', content: transcript }],
    //   });
    //   const reply = response.choices[0].message.content;
    //   console.log(`Assistant: ${reply}\n`);
    //
    // Example: macOS text-to-speech (no API needed)
    //
    //   const { execSync } = require('child_process');
    //   execSync(`say "${transcript.replace(/"/g, '')}"`);
    //
    // ────────────────────────────────────────────────────────────────────────
  }
}


// ── Helpers ────────────────────────────────────────────────────────────────────

function status(msg) {
  process.stdout.write(`  [${msg}]          \r`);
}


// ── Main ───────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\nVoice Interaction System');
  console.log('─'.repeat(48));
  console.log(`  Sample rate   : ${SAMPLE_RATE} Hz`);
  console.log(`  Frame size    : ${FRAME_MS} ms`);
  console.log(`  Pause trigger : ${PAUSE_MS} ms of silence`);
  console.log(`  VAD threshold : RMS > ${SPEECH_THRESHOLD}`);
  console.log('─'.repeat(48));
  console.log('  Speak naturally. Transcription fires after');
  console.log('  a pause. Press Ctrl+C to exit.\n');

  const capture     = new AudioCapture();
  const vad         = new VoiceActivityDetector();
  const transcriber = new Transcriber();
  const responder   = new Responder();

  let transcribing = false; // prevent overlapping Whisper calls

  capture.on('frame', async (frame) => {
    if (transcribing) return; // ignore new speech while processing previous

    const utterance = vad.process(frame);

    if (utterance) {
      transcribing = true;
      const transcript = await transcriber.transcribe(utterance);
      if (transcript) {
        responder.respond(transcript);
      }
      transcribing = false;
      status('waiting for speech...');
    }
  });

  capture.start();
  status('waiting for speech...');

  process.on('SIGINT', () => {
    console.log('\n\n  Exiting.\n');
    capture.stop();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('[fatal]', err);
  process.exit(1);
});
