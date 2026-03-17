const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

/**
 * Initialize conversation — gets the opening AI message.
 * Call on app mount if conversation is empty.
 * @returns {{ message: string, shouldStartDocument: boolean }}
 */
export async function initChat() {
  const res = await fetch(`${BASE_URL}/api/chat/init`, { method: 'POST' });
  if (!res.ok) throw new Error(`Init failed: ${res.status}`);
  return res.json();
}

/**
 * Send a user message and get the AI response.
 * @param {string} message
 * @returns {{ message: string, shouldStartDocument: boolean }}
 */
export async function sendMessage(message) {
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  });
  if (!res.ok) throw new Error(`Chat failed: ${res.status}`);
  return res.json();
}

/**
 * Reset conversation and profile — fresh start.
 */
export async function resetChat() {
  const res = await fetch(`${BASE_URL}/api/chat/reset`, { method: 'POST' });
  if (!res.ok) throw new Error(`Reset failed: ${res.status}`);
  return res.json();
}

/**
 * Load full conversation history from DB.
 * @returns {Array<{ id, role, content, timestamp }>}
 */
export async function fetchConversation() {
  const res = await fetch(`${BASE_URL}/api/conversation`);
  if (!res.ok) throw new Error(`Fetch conversation failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

/**
 * Fetch the current user profile.
 * @returns {object} profile
 */
export async function fetchProfile() {
  const res = await fetch(`${BASE_URL}/api/profile`);
  if (!res.ok) throw new Error(`Fetch profile failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Voice / TTS
// ---------------------------------------------------------------------------

/**
 * Fetch synthesized speech audio for a text string.
 * Returns a Blob (audio/mpeg) or null if TTS is unavailable.
 * @param {string} text
 * @returns {Promise<Blob|null>}
 */
export async function speakText(text) {
  if (!text?.trim()) return null;
  try {
    const res = await fetch(`${BASE_URL}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return null;
    return res.blob();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Document streaming
// ---------------------------------------------------------------------------

/**
 * Stream a new document generation, calling callbacks as events arrive.
 *
 * @param {object} opts
 * @param {string} opts.documentType   - "essay" | "cover letter" | "resume" | "bio"
 * @param {function} opts.onToken      - called with each text token string
 * @param {function} [opts.onStart]    - called when stream begins
 * @param {function} [opts.onDone]     - called when stream completes
 * @param {function} [opts.onError]    - called with error message string
 */
export async function streamDocument({ documentType, onToken, onStart, onDone, onError }) {
  await _streamSSE({
    url: `${BASE_URL}/api/stream-document`,
    body: { documentType },
    onToken,
    onStart,
    onDone,
    onError,
  });
}

/**
 * Stream a document update based on a user instruction.
 *
 * @param {object} opts
 * @param {string} opts.instruction     - e.g. "make it less formal"
 * @param {string} opts.currentDocument - the existing document text
 * @param {string} opts.documentType    - "essay" | "cover letter" | "resume" | "bio"
 * @param {function} opts.onToken
 * @param {function} [opts.onStart]
 * @param {function} [opts.onDone]
 * @param {function} [opts.onError]
 */
export async function updateDocument({
  instruction,
  currentDocument,
  documentType,
  onToken,
  onStart,
  onDone,
  onError,
  signal,
}) {
  await _streamSSE({
    url: `${BASE_URL}/api/update-document`,
    body: { instruction, currentDocument, documentType },
    onToken,
    onStart,
    onDone,
    onError,
    signal,
  });
}

// ---------------------------------------------------------------------------
// Internal SSE reader
// ---------------------------------------------------------------------------

/**
 * Makes a POST request and reads the SSE response stream,
 * dispatching events to the provided callbacks.
 */
async function _streamSSE({ url, body, onToken, onStart, onDone, onError, signal }) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') return;
    throw err;
  }

  if (!res.ok) {
    const msg = `Stream request failed: ${res.status}`;
    onError?.(msg);
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  signal?.addEventListener('abort', () => reader.cancel());

  const decoder = new TextDecoder();
  let buffer = '';

  try {
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // SSE messages are separated by double newlines
    const parts = buffer.split('\n\n');
    buffer = parts.pop(); // keep incomplete last chunk

    for (const part of parts) {
      const lines = part.trim().split('\n');
      let eventName = 'message';
      let dataStr = '';

      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr = line.slice(5).trim();
        }
      }

      if (!dataStr) continue;

      let data;
      try {
        data = JSON.parse(dataStr);
      } catch {
        continue;
      }

      switch (eventName) {
        case 'start':
          onStart?.(data);
          break;
        case 'token':
          onToken?.(data.text);
          break;
        case 'done':
          onDone?.(data);
          break;
        case 'error':
          onError?.(data.message);
          break;
      }
    }
  }
  } catch (err) {
    if (err.name === 'AbortError') return;
    throw err;
  }
}
