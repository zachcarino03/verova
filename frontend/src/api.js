const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

// Set by App.jsx via setGetToken — avoids using window.Clerk directly
let _getToken = async () => null;
export function setGetToken(fn) { _getToken = fn; }

async function authHeaders() {
  try {
    const token = await _getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export async function initChat(projectId = null, starter = undefined) {
  const res = await fetch(`${BASE_URL}/api/chat/init`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    body: JSON.stringify({ projectId, ...(starter ? { starter } : {}) }),
  });
  if (!res.ok) throw new Error(`Init failed: ${res.status}`);
  return res.json();
}

export async function sendMessageStream(message, projectId = null, { onToken, onDone, onSuggestions, onError, onPdfTruncated, attachment, originalEmail } = {}) {
  await _streamSSE({
    url: `${BASE_URL}/api/chat`,
    body: { message, projectId, ...(attachment ? { attachment } : {}), ...(originalEmail ? { originalEmail } : {}) },
    onToken,
    onDone,
    onSuggestions,
    onError,
    onMessage: (data) => { if (data.type === 'pdf_truncated') onPdfTruncated?.(); },
  });
}

export async function suggestCompletion(input, projectId = null) {
  try {
    const res = await fetch(`${BASE_URL}/api/chat/suggest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...await authHeaders() },
      body: JSON.stringify({ input, projectId }),
    });
    if (!res.ok) return '';
    const { suggestion } = await res.json();
    return suggestion || '';
  } catch {
    return '';
  }
}

export async function sendOnboardingMessage(message, step, history, { onToken, onDone, onError } = {}) {
  await _streamSSE({
    url: `${BASE_URL}/api/chat/onboarding`,
    body: { message, step, history },
    onToken,
    onDone,
    onError,
  });
}

export async function resetChat(projectId = null) {
  const res = await fetch(`${BASE_URL}/api/chat/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    body: JSON.stringify({ projectId }),
  });
  if (!res.ok) throw new Error(`Reset failed: ${res.status}`);
  return res.json();
}

export async function fetchConversation(projectId = null) {
  const url = projectId
    ? `${BASE_URL}/api/conversation?projectId=${projectId}`
    : `${BASE_URL}/api/conversation`;
  const res = await fetch(url, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Fetch conversation failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export async function fetchProfile() {
  const res = await fetch(`${BASE_URL}/api/profile`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Fetch profile failed: ${res.status}`);
  return res.json();
}

export async function updateProfileKey(key, value) {
  const res = await fetch(`${BASE_URL}/api/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    body: JSON.stringify({ key, value }),
  });
  if (!res.ok) throw new Error(`Update profile failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export async function fetchProjects() {
  const res = await fetch(`${BASE_URL}/api/projects`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Fetch projects failed: ${res.status}`);
  return res.json();
}

export async function createProject(data) {
  const res = await fetch(`${BASE_URL}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(`Create project failed: ${res.status}`);
  return res.json();
}

export async function fetchProject(id) {
  const res = await fetch(`${BASE_URL}/api/projects/${id}`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Fetch project failed: ${res.status}`);
  return res.json();
}

export async function updateProjectFields(id, fields) {
  const res = await fetch(`${BASE_URL}/api/projects/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    body: JSON.stringify(fields),  // fields may include document_content
  });
  if (!res.ok) throw new Error(`Update project failed: ${res.status}`);
  return res.json();
}

export async function fetchSubscription() {
  try {
    const res = await fetch(`${BASE_URL}/api/subscription`, { headers: await authHeaders() });
    if (!res.ok) return { plan: 'free' };
    return res.json();
  } catch {
    return { plan: 'free' };
  }
}

export async function fetchBillingPortalUrl() {
  const res = await fetch(`${BASE_URL}/api/subscription/portal`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Fetch billing portal failed: ${res.status}`);
  return res.json();
}

export async function deleteProject(id) {
  const res = await fetch(`${BASE_URL}/api/projects/${id}`, {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(`Delete project failed: ${res.status}`);
  return res.json();
}

export async function fetchArchivedProjects() {
  const res = await fetch(`${BASE_URL}/api/projects/archived`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Fetch archived projects failed: ${res.status}`);
  return res.json();
}

export async function shareProject(id) {
  const res = await fetch(`${BASE_URL}/api/projects/${id}/share`, {
    method: 'POST',
    headers: await authHeaders(),
  });
  if (!res.ok) throw new Error(`Share project failed: ${res.status}`);
  return res.json();
}

export async function fetchSharedProject(token) {
  const res = await fetch(`${BASE_URL}/api/shared/${encodeURIComponent(token)}`);
  if (!res.ok) throw new Error(`Fetch shared project failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Voice / TTS
// ---------------------------------------------------------------------------

export async function critiqueDocument(documentContent, documentType) {
  const res = await fetch(`${BASE_URL}/api/critique-document`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    body: JSON.stringify({ documentContent, documentType }),
  });
  if (!res.ok) throw new Error(`Critique failed: ${res.status}`);
  return res.json();
}

// Raw material for the proof-of-authorship record (interview + timestamps).
export async function fetchAuthorship(projectId) {
  const res = await fetch(`${BASE_URL}/api/projects/${projectId}/authorship`, {
    headers: { ...await authHeaders() },
  });
  if (!res.ok) throw new Error(`Fetch authorship failed: ${res.status}`);
  return res.json();
}

// "Sounds like you" check — which lines trace back to the user's own words
// and which read as generic, each with a question to fix it.
export async function voiceCheck(documentContent, documentType, projectId = null) {
  const res = await fetch(`${BASE_URL}/api/voice-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    body: JSON.stringify({ documentContent, documentType, projectId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Voice check failed: ${res.status}`), { userFacing: !!data.error });
  return data;
}

export async function speakText(text) {
  if (!text?.trim()) return null;
  try {
    const res = await fetch(`${BASE_URL}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...await authHeaders() },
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

export async function streamDocument({ projectId = null, documentType, originalEmail, onToken, onStart, onDone, onError }) {
  await _streamSSE({
    url: `${BASE_URL}/api/stream-document`,
    body: { projectId, documentType, ...(originalEmail ? { originalEmail } : {}) },
    onToken, onStart, onDone, onError,
  });
}

export async function updateDocument({
  projectId = null, instruction, currentDocument, documentType, originalEmail,
  onToken, onStart, onDone, onError, signal,
}) {
  await _streamSSE({
    url: `${BASE_URL}/api/update-document`,
    body: { projectId, instruction, currentDocument, documentType, ...(originalEmail ? { originalEmail } : {}) },
    onToken, onStart, onDone, onError, signal,
  });
}

export async function rewriteInVoice({
  pastedText, context, projectId = null,
  onToken, onStart, onDone, onError, signal,
}) {
  await _streamSSE({
    url: `${BASE_URL}/api/rewrite-in-voice`,
    body: { pastedText, ...(context ? { context } : {}), projectId },
    onToken, onStart, onDone, onError, signal,
  });
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// User / Legal
// ---------------------------------------------------------------------------

export async function fetchMe() {
  const res = await fetch(`${BASE_URL}/api/user/me`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`fetchMe failed: ${res.status}`);
  return res.json();
}

export async function markOnboardingDone() {
  try {
    await fetch(`${BASE_URL}/api/user/onboarding-done`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...await authHeaders() },
    });
  } catch {}
}

export async function dismissArchiveNotice() {
  const res = await fetch(`${BASE_URL}/api/user/dismiss-archive-notice`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
  });
  if (!res.ok) throw new Error(`dismissArchiveNotice failed: ${res.status}`);
  return res.json();
}

export async function acceptTerms() {
  const res = await fetch(`${BASE_URL}/api/user/accept-terms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...await authHeaders() },
  });
  if (!res.ok) throw new Error(`acceptTerms failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------

export async function fetchAdminStats() {
  const res = await fetch(`${BASE_URL}/api/admin/stats`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Admin stats failed: ${res.status}`);
  return res.json();
}

export async function fetchAdminUsage() {
  const res = await fetch(`${BASE_URL}/api/admin/usage`, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`Admin usage failed: ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------------------
// Internal SSE reader
// ---------------------------------------------------------------------------

async function _streamSSE({ url, body, onToken, onStart, onDone, onSuggestions, onError, onMessage, signal }) {
  let res;
  let lastFetchErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, 2500));
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await authHeaders() },
        body: JSON.stringify(body),
        signal,
      });
      lastFetchErr = null;
      break;
    } catch (err) {
      if (err.name === 'AbortError') return;
      lastFetchErr = err;
    }
  }
  if (lastFetchErr) throw lastFetchErr;

  if (!res.ok) {
    // Prefer the server's human-readable error (e.g. "Couldn't read that PDF")
    // over a bare status code so the user knows what to do next.
    let msg = `Stream request failed: ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch { /* non-JSON body — keep the generic message */ }
    onError?.(msg);
    throw Object.assign(new Error(msg), { status: res.status, userFacing: msg !== `Stream request failed: ${res.status}` });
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
      const parts = buffer.split('\n\n');
      buffer = parts.pop();

      for (const part of parts) {
        const lines = part.trim().split('\n');
        let eventName = 'message';
        let dataStr = '';

        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataStr = line.slice(5).trim();
        }

        if (!dataStr) continue;
        let data;
        try { data = JSON.parse(dataStr); } catch { continue; }

        switch (eventName) {
          case 'start':   onStart?.(data);         break;
          case 'token':   onToken?.(data.text);    break;
          case 'done':    onDone?.(data);          break;
          // Arrives after 'done' — the server no longer holds the turn open for it.
          case 'suggestions': onSuggestions?.(data.suggestions ?? []); break;
          case 'error':   onError?.(data.message); break;
          case 'message': onMessage?.(data);       break;
        }
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    throw err;
  }
}
