import { useState, useRef } from 'react';

// mammoth and jszip are ~300KB of parser that only matters once someone actually
// drops a .docx/.pptx in, so they load on demand instead of in the entry chunk.

const MAX_CHARS = 100000;

async function extractDocxText(file) {
  const arrayBuffer = await file.arrayBuffer();
  const { default: mammoth } = await import('mammoth');
  const result = await mammoth.extractRawText({ arrayBuffer });
  return result.value.trim();
}

async function extractPptxText(file) {
  const arrayBuffer = await file.arrayBuffer();
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(arrayBuffer);
  const slideFiles = Object.keys(zip.files)
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)[0]);
      const nb = parseInt(b.match(/\d+/)[0]);
      return na - nb;
    });

  const texts = [];
  for (const name of slideFiles) {
    const xml = await zip.files[name].async('text');
    const matches = xml.match(/<a:t[^>]*>([^<]*)<\/a:t>/g) || [];
    const slideText = matches
      .map(m => m.replace(/<[^>]+>/g, ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (slideText) texts.push(slideText);
  }
  return texts.join('\n\n');
}

export default function RewritePanel({ onRewriteRequest, isStreaming }) {
  const [pastedText, setPastedText] = useState('');
  const [context, setContext] = useState('');
  const [fileError, setFileError] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const fileInputRef = useRef(null);

  const charCount = pastedText.length;
  const overLimit = charCount > MAX_CHARS;
  const canSubmit = pastedText.trim().length > 0 && !overLimit && !isStreaming && !isExtracting;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onRewriteRequest({ pastedText: pastedText.trim(), context: context.trim() || undefined });
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!fileInputRef.current) return;
    fileInputRef.current.value = '';
    if (!file) return;

    setFileError('');
    setIsExtracting(true);
    try {
      let text = '';
      if (file.name.endsWith('.docx')) {
        text = await extractDocxText(file);
      } else if (file.name.endsWith('.pptx')) {
        text = await extractPptxText(file);
      } else {
        setFileError('only .docx and .pptx files are supported');
        return;
      }
      if (!text) {
        setFileError('no text found in this file');
        return;
      }
      setPastedText(text.slice(0, MAX_CHARS));
      if (text.length > MAX_CHARS) {
        setFileError(`file text was trimmed to ${MAX_CHARS.toLocaleString()} characters`);
      }
    } catch {
      setFileError('could not read file — make sure it\'s a valid .docx or .pptx');
    } finally {
      setIsExtracting(false);
    }
  };

  return (
    <div className="flex flex-col h-full px-4 py-6 gap-4">
      {/* Header */}
      <div>
        <h2 className="text-sm font-body font-medium text-white/70">rewrite in my voice</h2>
        <p className="text-[11px] font-body text-white/30 mt-0.5 leading-relaxed">
          paste anything — verova rewrites it to sound like you, without changing any facts
        </p>
      </div>

      {/* Paste area */}
      <div className="flex-1 flex flex-col gap-1 min-h-0">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] font-body text-white/25">text to rewrite</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isStreaming || isExtracting}
            className={[
              'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-body transition-all duration-150',
              'bg-white/[0.04] border border-white/[0.07] text-white/40',
              isStreaming || isExtracting
                ? 'opacity-40 cursor-not-allowed'
                : 'hover:bg-white/[0.08] hover:text-white/65 hover:border-white/[0.12] cursor-pointer',
            ].join(' ')}
          >
            <svg width="11" height="11" viewBox="0 0 14 14" fill="none">
              <path d="M7 1v8M4 4l3-3 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
              <path d="M1 10v1.5A1.5 1.5 0 002.5 13h9A1.5 1.5 0 0013 11.5V10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
            </svg>
            {isExtracting ? 'reading...' : 'upload .docx / .pptx'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.pptx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
        <textarea
          value={pastedText}
          onChange={e => { setPastedText(e.target.value); setFileError(''); }}
          placeholder="paste the text you want rewritten..."
          disabled={isStreaming || isExtracting}
          className={[
            'flex-1 resize-none rounded-xl px-4 py-3 text-sm font-body leading-relaxed',
            'bg-[#0e0e18] border text-[#f0ece4]/85 placeholder-white/20 outline-none',
            'transition-colors duration-200',
            overLimit
              ? 'border-red-400/50'
              : 'border-white/[0.07] focus:border-amber-400/35 focus:shadow-[0_0_0_3px_rgba(245,166,35,0.05)]',
            isStreaming || isExtracting ? 'opacity-50 cursor-not-allowed' : '',
          ].join(' ')}
        />
        <div className="flex justify-between items-center px-1">
          <span className={['text-[10px] font-body tabular-nums', overLimit ? 'text-red-400/70' : 'text-white/20'].join(' ')}>
            {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()}
          </span>
          {fileError ? (
            <span className="text-[10px] font-body text-amber-400/60">{fileError}</span>
          ) : overLimit ? (
            <span className="text-[10px] font-body text-red-400/70">too long — trim it down</span>
          ) : null}
        </div>
      </div>

      {/* Context field */}
      <div className="flex flex-col gap-1.5">
        <label className="text-[11px] font-body text-white/30">
          what's this for? <span className="text-white/18">(optional)</span>
        </label>
        <input
          type="text"
          value={context}
          onChange={e => setContext(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleSubmit()}
          placeholder="e.g. LinkedIn post, college app intro, email..."
          disabled={isStreaming}
          maxLength={500}
          className={[
            'px-3 py-2.5 rounded-xl text-sm font-body',
            'bg-[#0e0e18] border border-white/[0.07] text-[#f0ece4]/85 placeholder-white/20 outline-none',
            'focus:border-amber-400/35 transition-colors duration-200',
            isStreaming ? 'opacity-50 cursor-not-allowed' : '',
          ].join(' ')}
        />
      </div>

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={!canSubmit}
        className={[
          'w-full py-3 rounded-xl text-sm font-body font-medium transition-all duration-200',
          canSubmit
            ? 'bg-amber-400 text-[#0a0a0f] hover:bg-amber-300 active:scale-[0.98] shadow-[0_0_24px_rgba(245,166,35,0.15)]'
            : 'bg-white/[0.05] text-white/20 cursor-not-allowed',
        ].join(' ')}
      >
        {isStreaming ? 'rewriting...' : 'rewrite in my voice'}
      </button>
    </div>
  );
}
