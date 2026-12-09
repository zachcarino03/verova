// Builds the "proof of authorship" record: a printable page showing the
// interview the draft came from (the student's own words, timestamped), the
// version history, and the final draft. It documents the process — it is not
// an AI-detection score and doesn't claim to be one.

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const fmt = (d) => {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const words = (t) => (t || '').trim().split(/\s+/).filter(Boolean).length;

const paragraphs = (text) => esc(text)
  .split(/\n{2,}/)
  .map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`)
  .join('');

export function renderAuthorshipHtml({ record, versions = [], documentText = '' }) {
  const { project, stats, interview } = record;
  const title = project.title || 'Untitled';
  const docType = project.documentType || 'document';

  const transcript = interview.map(m => `
    <div class="msg ${m.role === 'user' ? 'me' : 'ai'}">
      <div class="who">${m.role === 'user' ? 'Student' : 'Verova (interviewer)'} <span>${esc(fmt(m.at))}</span></div>
      <div class="body">${paragraphs(m.content)}</div>
    </div>`).join('');

  const versionRows = versions.length
    ? versions.slice().reverse().map(v => `
      <tr><td>${esc(v.label || 'version')}</td><td>${esc(fmt(v.savedAt))}</td><td class="num">${words(v.content)} words</td></tr>`).join('')
    : '<tr><td colspan="3" class="muted">No saved versions on this device.</td></tr>';

  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>Authorship record — ${esc(title)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; color: #1c1714; background: #f5f1ea; line-height: 1.55; }
  .page { max-width: 760px; margin: 0 auto; padding: 48px 40px 64px; background: #fff; min-height: 100vh; }
  .brand { font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: #b8860b; font-weight: 600; }
  h1 { font-family: Georgia, serif; font-size: 30px; margin: 10px 0 4px; }
  .sub { color: #6b625a; font-size: 14px; }
  .note { margin: 22px 0 28px; padding: 14px 16px; background: #fbf6ec; border-left: 3px solid #d4a017; font-size: 13px; color: #4a423b; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 34px; }
  .stat { border: 1px solid #eae3d7; border-radius: 10px; padding: 12px; }
  .stat b { display: block; font-size: 22px; font-family: Georgia, serif; }
  .stat span { font-size: 11px; color: #7a7067; text-transform: uppercase; letter-spacing: .08em; }
  h2 { font-family: Georgia, serif; font-size: 19px; margin: 34px 0 12px; padding-bottom: 6px; border-bottom: 1px solid #eae3d7; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td { padding: 7px 4px; border-bottom: 1px solid #f0ebe2; }
  td.num { text-align: right; color: #6b625a; }
  .muted { color: #8a8077; font-style: italic; }
  .msg { margin: 0 0 12px; padding: 10px 14px; border-radius: 10px; font-size: 13.5px; page-break-inside: avoid; }
  .msg.me { background: #fbf6ec; border: 1px solid #efe3c6; }
  .msg.ai { background: #f6f6f8; border: 1px solid #ebebf0; color: #4a4650; }
  .who { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; margin-bottom: 4px; }
  .who span { font-weight: 400; color: #8a8077; text-transform: none; letter-spacing: 0; margin-left: 6px; }
  .body p + p { margin-top: 8px; }
  .draft { font-family: Georgia, serif; font-size: 14.5px; line-height: 1.75; }
  .draft p { margin-bottom: 12px; }
  .foot { margin-top: 40px; font-size: 11px; color: #8a8077; }
  .print { position: fixed; top: 18px; right: 18px; background: #1c1714; color: #f5f1ea; border: 0; padding: 10px 16px; border-radius: 999px; font-size: 13px; cursor: pointer; }
  @media (max-width: 600px) { .stats { grid-template-columns: repeat(2, 1fr); } .page { padding: 32px 20px; } }
  @media print { body { background: #fff; } .page { padding: 0; } .print { display: none; } }
</style></head><body>
<button class="print" onclick="window.print()">Save as PDF</button>
<div class="page">
  <div class="brand">Verova · Authorship record</div>
  <h1>${esc(title)}</h1>
  <div class="sub">${esc(docType)} · started ${esc(fmt(project.createdAt))} · last edited ${esc(fmt(project.updatedAt))}</div>

  <div class="note">
    This record shows how this ${esc(docType)} was made: the interview where the student described their own
    experiences, in their own words, and the drafts that followed. It documents the writing process.
    It is not an AI-detection score.
  </div>

  <div class="stats">
    <div class="stat"><b>${stats.userMessages}</b><span>answers given</span></div>
    <div class="stat"><b>${stats.userWords.toLocaleString()}</b><span>words they said</span></div>
    <div class="stat"><b>${stats.documentWords.toLocaleString()}</b><span>words in draft</span></div>
    <div class="stat"><b>${stats.activeDays}</b><span>days worked</span></div>
  </div>

  <h2>Version history</h2>
  <table>${versionRows}</table>

  <h2>Final draft</h2>
  <div class="draft">${paragraphs(documentText) || '<p class="muted">No draft yet.</p>'}</div>

  <h2>Interview transcript</h2>
  ${transcript || '<p class="muted">No interview recorded for this project.</p>'}

  <div class="foot">Generated by Verova on ${esc(fmt(new Date()))}. Timestamps come from Verova's servers.</div>
</div>
</body></html>`;
}

// Must be called synchronously from a click handler: the window is opened
// before any await so popup blockers allow it.
export function openAuthorshipReport(loadRecord) {
  const win = window.open('', '_blank');
  if (!win) return Promise.reject(Object.assign(new Error('Allow pop-ups to open the authorship record.'), { userFacing: true }));
  win.document.write('<!DOCTYPE html><title>Building record…</title><body style="font-family:sans-serif;padding:40px;color:#6b625a">Building your authorship record…</body>');

  return loadRecord()
    .then((args) => {
      win.document.open();
      win.document.write(renderAuthorshipHtml(args));
      win.document.close();
      win.focus();
    })
    .catch((err) => {
      win.close();
      throw err;
    });
}
