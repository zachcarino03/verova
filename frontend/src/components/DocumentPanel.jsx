import { useState, useEffect, useRef, useCallback } from 'react';
import { streamDocument, updateDocument, updateProjectFields, critiqueDocument } from '../api';
import { useVoice } from '../hooks/useVoice';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { saveAs } from 'file-saver';
import Tooltip from './Tooltip';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const DOC_TYPES = ['essay', 'cover letter', 'resume', 'bio'];

// Word-level diff — returns array of { type: 'equal'|'added'|'removed', text: string }
function computeWordDiff(oldText, newText) {
  const tokenize = (s) => s.match(/[^\s]+|\s+/g) ?? [];
  const A = tokenize(oldText);
  const B = tokenize(newText);

  if (A.length * B.length > 300000) {
    return [{ type: 'added', text: newText }];
  }

  const m = A.length, n = B.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = A[i-1] === B[j-1]
        ? dp[i-1][j-1] + 1
        : Math.max(dp[i-1][j], dp[i][j-1]);
    }
  }

  const ops = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && A[i-1] === B[j-1]) {
      ops.push({ type: 'equal', text: A[i-1] }); i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j-1] >= dp[i-1][j])) {
      ops.push({ type: 'added', text: B[j-1] }); j--;
    } else {
      ops.push({ type: 'removed', text: A[i-1] }); i--;
    }
  }
  return ops.reverse();
}

export default function DocumentPanel({
  documentType,
  onDocumentTypeChange,
  triggerGenerate,
  onStreamingChange,
  onGenerateHandled,
  voiceInstruction,
  onDocumentChange,
  transcribeMode,
  onTranscribeModeChange,
  projectId,
  initialDocument,
}) {
  const [document, setDocument] = useState(initialDocument || '');
  useEffect(() => {
    if (initialDocument && !document) {
      setDocument(initialDocument);
    }
  }, [initialDocument]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [status, setStatus] = useState('idle');
  const [updateInput, setUpdateInput] = useState('');
  const [showUpdateBox, setShowUpdateBox] = useState(false);
  const [diffView, setDiffView] = useState(null); // { segments, prevDoc } | null
  const [critique, setCritique] = useState(null);
  const [critiqueLoading, setCritiqueLoading] = useState(false);
  const [critiqueOpen, setCritiqueOpen] = useState(true);
  const [critiqueDocSnapshot, setCritiqueDocSnapshot] = useState(''); // doc when critique was last generated
  const [copied, setCopied] = useState(false);
  const [versions, setVersions] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  // Formatting toolbar state
  const [editMode, setEditMode] = useState(false);   // false = rendered markdown view
  const [fontSize, setFontSize] = useState(15);
  const [textAlign, setTextAlign] = useState('left');

  // Load persisted critique from localStorage on mount
  useEffect(() => {
    if (!projectId) return;
    try {
      const saved = localStorage.getItem(`critique_${projectId}`);
      if (saved) {
        const { critique: c, snapshot } = JSON.parse(saved);
        setCritique(c);
        setCritiqueDocSnapshot(snapshot);
        setCritiqueOpen(true);
      }
    } catch {}
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load version history from localStorage
  useEffect(() => {
    if (!projectId) return;
    try {
      const saved = localStorage.getItem(`versions_${projectId}`);
      if (saved) setVersions(JSON.parse(saved));
    } catch {}
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveVersion = useCallback((text, label) => {
    if (!text?.trim() || !projectId) return;
    const snapshot = { id: Date.now(), label: label || 'version', content: text, savedAt: new Date().toISOString() };
    setVersions(prev => {
      const next = [snapshot, ...prev].slice(0, 20); // keep latest 20
      localStorage.setItem(`versions_${projectId}`, JSON.stringify(next));
      return next;
    });
  }, [projectId]);

  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const savedTimerRef = useRef(null);
  const autoSaveTimerRef = useRef(null);
  const abortRef = useRef(null);
  const prevDocRef = useRef('');
  const newDocRef = useRef('');
  const generatedDocRef = useRef('');

  // Separate useVoice instance for transcribe mode
  const { isListening: isTranscribing, startListening: startTranscribeSTT, stopListening: stopTranscribeSTT } = useVoice();

  // Start/stop transcription when transcribeMode toggles
  useEffect(() => {
    if (transcribeMode) {
      setDiffView(null);
      startTranscribeSTT({
        silenceMs: 1000,
        onSilence: (text) => {
          setDocument(prev => prev ? prev + ' ' + text : text);
        },
      });
    } else {
      stopTranscribeSTT();
    }
  }, [transcribeMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-scroll while streaming
  useEffect(() => {
    if (isStreaming) bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [document, isStreaming]);

  // Watch for generate trigger from App
  useEffect(() => {
    if (!triggerGenerate) return;
    onGenerateHandled?.();
    startGeneration();
  }, [triggerGenerate]); // eslint-disable-line react-hooks/exhaustive-deps

  const setStreamingState = useCallback((val) => {
    setIsStreaming(val);
    onStreamingChange?.(val);
  }, [onStreamingChange]);

  const markSaved = useCallback(() => {
    setStatus('saved');
    clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setStatus('idle'), 2500);
  }, []);

  const fetchCritique = useCallback(async (text) => {
    if (!text?.trim()) return;
    setCritique(null);
    setCritiqueLoading(true);
    setCritiqueOpen(true);
    try {
      const result = await critiqueDocument(text, documentType);
      setCritique(result);
      setCritiqueDocSnapshot(text);
      if (projectId) {
        localStorage.setItem(`critique_${projectId}`, JSON.stringify({ critique: result, snapshot: text }));
      }
    } catch (err) {
      console.error('[critique error]', err);
    } finally {
      setCritiqueLoading(false);
    }
  }, [documentType, projectId]);

  const startGeneration = useCallback(async () => {
    if (isStreaming) return;
    setDiffView(null);
    setEditMode(false);
    setDocument('');
    setCritique(null);
    generatedDocRef.current = '';
    setStreamingState(true);
    setStatus('streaming');

    try {
      await streamDocument({
        projectId,
        documentType,
        onToken: (text) => {
          generatedDocRef.current += text;
          setDocument(prev => prev + text);
        },
        onDone: () => {
          setStreamingState(false);
          markSaved();
          saveVersion(generatedDocRef.current, 'generated');
          fetchCritique(generatedDocRef.current);
        },
        onError: (msg) => {
          console.error('[stream error]', msg);
          setStreamingState(false);
          setStatus('error');
        },
      });
    } catch (err) {
      console.error('[generation error]', err);
      setStreamingState(false);
      setStatus('error');
    }
  }, [isStreaming, documentType, setStreamingState, markSaved, fetchCritique, saveVersion]);

  // Report doc presence to App
  useEffect(() => {
    onDocumentChange?.(!!document);
  }, [document]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-save document to project backend (debounced)
  useEffect(() => {
    if (!projectId || !document || isStreaming) return;
    clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      updateProjectFields(projectId, { document_content: document }).catch(console.error);
    }, 1500);
    return () => clearTimeout(autoSaveTimerRef.current);
  }, [document, projectId, isStreaming]);

  // Auto-trigger update from voice instruction
  useEffect(() => {
    if (!voiceInstruction?.text || !document) return;
    handleUpdateWithText(voiceInstruction.text);
  }, [voiceInstruction]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUpdateWithText = useCallback(async (instruction) => {
    if (!instruction || !document) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    // Snapshot the current doc for diff
    prevDocRef.current = document;
    newDocRef.current = '';

    setDiffView(null);
    setShowUpdateBox(false);
    setDocument('');
    setStreamingState(true);
    setStatus('streaming');

    try {
      await updateDocument({
        projectId,
        instruction,
        currentDocument: prevDocRef.current,
        documentType,
        signal: controller.signal,
        onToken: (text) => {
          newDocRef.current += text;
          setDocument(prev => prev + text);
        },
        onDone: () => {
          setStreamingState(false);
          markSaved();
          saveVersion(newDocRef.current, `refined: ${instruction.slice(0, 40)}`);
          // Compute and show diff
          const segments = computeWordDiff(prevDocRef.current, newDocRef.current);
          const hasChanges = segments.some(s => s.type !== 'equal');
          if (hasChanges) setDiffView({ segments, prevDoc: prevDocRef.current });
        },
        onError: (msg) => {
          if (controller.signal.aborted) return;
          console.error('[update error]', msg);
          setStreamingState(false);
          setStatus('error');
        },
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('[update error]', err);
      setStreamingState(false);
      setStatus('error');
    }
  }, [document, documentType, setStreamingState, markSaved, saveVersion]);

  const handleUpdate = useCallback(async () => {
    const instruction = updateInput.trim();
    if (!instruction) return;
    setUpdateInput('');
    await handleUpdateWithText(instruction);
  }, [updateInput, handleUpdateWithText]);

  // ── Toolbar formatting helpers ──────────────────────────────────────────────
  // Wrap selected text in the textarea with a markdown marker (e.g. **bold**)
  const applyInline = useCallback((marker) => {
    if (!editMode) { setEditMode(true); return; }
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end   = ta.selectionEnd;
    const sel   = document.slice(start, end) || 'text';
    const next  = document.slice(0, start) + marker + sel + marker + document.slice(end);
    setDocument(next);
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(start + marker.length, start + marker.length + sel.length);
    }, 0);
  }, [editMode, document]);

  // Prepend a block marker to the current line (e.g. ## for headings)
  const applyBlock = useCallback((prefix) => {
    if (!editMode) { setEditMode(true); return; }
    const ta = textareaRef.current;
    if (!ta) return;
    const pos       = ta.selectionStart;
    const lineStart = document.lastIndexOf('\n', pos - 1) + 1;
    // Remove any existing heading/blockquote prefix first
    const stripped  = document.slice(lineStart).replace(/^(#{1,3} |> |- )/, '');
    const next      = document.slice(0, lineStart) + prefix + stripped;
    // Replace only the current line (everything after lineStart)
    const lineEnd   = document.indexOf('\n', pos);
    const full      = document.slice(0, lineStart) + prefix + stripped +
                      (lineEnd === -1 ? '' : document.slice(lineEnd));
    setDocument(full);
    setTimeout(() => { ta.focus(); ta.setSelectionRange(lineStart + prefix.length, lineStart + prefix.length); }, 0);
  }, [editMode, document]);

  const handleCopy = () => {
    if (!document) return;
    navigator.clipboard.writeText(document);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadDocx = async () => {
    if (!document) return;
    const paragraphs = document.split('\n').map(line =>
      new Paragraph({ children: [new TextRun({ text: line, size: 24, font: 'Georgia' })] })
    );
    const doc = new Document({ sections: [{ properties: {}, children: paragraphs }] });
    const blob = await Packer.toBlob(doc);
    saveAs(blob, `verova-${documentType.replace(' ', '-')}.docx`);
  };

  const handleDownloadPdf = async () => {
    if (!document) return;
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    const margin = 72;
    const maxWidth = doc.internal.pageSize.getWidth() - margin * 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    const lines = doc.splitTextToSize(document, maxWidth);
    doc.text(lines, margin, margin);
    doc.save(`verova-${documentType.replace(' ', '-')}.pdf`);
  };

  const handleDownload = () => {
    if (!document) return;
    const blob = new Blob([document], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = `verova-${documentType.replace(' ', '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isEmpty = !document && !isStreaming;

  return (
    <div className="flex flex-col h-full bg-[#0f0f1a]">

      {/* Header */}
      <div className="px-6 py-4 border-b border-white/[0.06] shrink-0 flex items-center gap-4 overflow-x-auto scrollbar-hide">

        {/* Doc type pills */}
        <div id="tour-doc-types" className="flex gap-1.5 flex-nowrap shrink-0">
          {DOC_TYPES.map(type => (
            <Tooltip key={type} text={`write a ${type}`} position="bottom">
              <button
                onClick={() => !isStreaming && onDocumentTypeChange?.(type)}
                disabled={isStreaming}
                className={[
                  'px-3 py-1 rounded-full text-xs font-body capitalize transition-all duration-200',
                  documentType === type
                    ? 'bg-amber-400 text-[#0a0a0f] font-medium'
                    : 'bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08]',
                  isStreaming ? 'cursor-not-allowed' : 'cursor-pointer',
                ].join(' ')}
              >
                {type}
              </button>
            </Tooltip>
          ))}
        </div>

        {/* Status + actions — pushed to the far right */}
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          {status === 'streaming' && (
            <span className="flex items-center gap-1.5 text-xs text-amber-400/80 font-body">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              updating...
            </span>
          )}
          {status === 'saved' && (
            <span className="text-xs text-white/30 font-body transition-opacity duration-500">saved ✓</span>
          )}
          {status === 'error' && (
            <span className="text-xs text-red-400/70 font-body">error — try again</span>
          )}

          {/* Transcribe mode indicator */}
          {transcribeMode && (
            <span className="flex items-center gap-1.5 text-xs text-blue-400/80 font-body">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
              {isTranscribing ? 'transcribing...' : 'transcribe mode'}
            </span>
          )}

          {/* Diff accept/undo */}
          {diffView && !isStreaming && (
            <>
              <Tooltip text="keep these changes" position="bottom">
                <button
                  onClick={() => setDiffView(null)}
                  className="px-3 py-1 rounded-full text-xs font-body bg-green-500/15 text-green-400 hover:bg-green-500/25 transition-all duration-200"
                >
                  accept
                </button>
              </Tooltip>
              <Tooltip text="revert to previous version" position="bottom">
                <button
                  onClick={() => { setDocument(diffView.prevDoc); setDiffView(null); }}
                  className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200"
                >
                  undo
                </button>
              </Tooltip>
            </>
          )}

          {document && !isStreaming && !diffView && (
            <>
              {/* Edit group */}
              <div className="flex items-center gap-1">
                <Tooltip text="give an edit instruction" position="bottom">
                  <button
                    id="tour-refine"
                    onClick={() => setShowUpdateBox(v => !v)}
                    className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200"
                  >
                    refine
                  </button>
                </Tooltip>
              </div>

              <span className="text-white/[0.12] text-xs select-none">|</span>

              {/* Export group */}
              <div id="tour-export" className="flex items-center gap-1">
                <Tooltip text="copy text to clipboard" position="bottom">
                  <button
                    onClick={handleCopy}
                    className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200"
                  >
                    {copied ? 'copied ✓' : 'copy'}
                  </button>
                </Tooltip>
                <Tooltip text="download as Word doc" position="bottom">
                  <button
                    onClick={handleDownloadDocx}
                    className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200"
                  >
                    .docx
                  </button>
                </Tooltip>
                <Tooltip text="download as PDF" position="bottom">
                  <button
                    onClick={handleDownloadPdf}
                    className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200"
                  >
                    .pdf
                  </button>
                </Tooltip>
                <Tooltip text="download as plain text" position="bottom">
                  <button
                    onClick={handleDownload}
                    className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200"
                  >
                    .txt
                  </button>
                </Tooltip>
              </div>

              <span className="text-white/[0.12] text-xs select-none">|</span>
            </>
          )}

          {document && !isStreaming && (
            <Tooltip text="speak your edits out loud" position="bottom">
              <button
                id="tour-transcribe"
                onClick={() => onTranscribeModeChange?.(!transcribeMode)}
                className={[
                  'px-3 py-1 rounded-full text-xs font-body transition-all duration-200 border',
                  transcribeMode
                    ? 'bg-blue-400/15 border-blue-400/40 text-blue-400'
                    : 'bg-white/[0.05] border-white/[0.06] text-white/40 hover:text-white/70 hover:bg-white/[0.08]',
                ].join(' ')}
              >
                transcribe
              </button>
            </Tooltip>
          )}

          {!isStreaming && (
            <Tooltip text={document ? 'rewrite from scratch' : 'generate your document'} position="bottom">
              <button
                id="tour-regenerate"
                onClick={startGeneration}
                className="px-3 py-1 rounded-full text-xs font-body bg-amber-400/10 text-amber-400/80 hover:bg-amber-400/20 hover:text-amber-400 transition-all duration-200 border border-amber-400/20"
              >
                {document ? 'regenerate' : 'generate'}
              </button>
            </Tooltip>
          )}

          {versions.length > 0 && (
            <>
              <span className="text-white/[0.12] text-xs select-none">|</span>
              <Tooltip text="browse saved versions" position="bottom">
                <button
                  onClick={() => setShowHistory(v => !v)}
                  className={[
                    'flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-body transition-all duration-200',
                    showHistory
                      ? 'bg-white/[0.08] text-white/60'
                      : 'bg-white/[0.05] text-white/30 hover:text-white/55 hover:bg-white/[0.07]',
                  ].join(' ')}
                >
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                    <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.3"/>
                    <path d="M6 3.5v2.75l1.5 1.25" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  history
                </button>
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {/* Formatting toolbar — shown when document exists */}
      {document && !isStreaming && (
        <div className="px-5 py-2 border-b border-white/[0.04] shrink-0 flex items-center gap-0.5 bg-[#0a0a0f]/60 overflow-x-auto scrollbar-hide animate-fade-in">

          {/* Bold */}
          <Tooltip text={editMode ? 'bold' : 'switch to edit to format'} position="bottom">
            <button
              onClick={() => applyInline('**')}
              className="w-7 h-7 rounded flex items-center justify-center text-xs font-bold text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-all"
            >B</button>
          </Tooltip>

          {/* Italic */}
          <Tooltip text={editMode ? 'italic' : 'switch to edit to format'} position="bottom">
            <button
              onClick={() => applyInline('*')}
              className="w-7 h-7 rounded flex items-center justify-center text-xs italic text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-all"
            >I</button>
          </Tooltip>

          <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

          {/* Headings */}
          {['H1','H2','H3'].map((h, i) => (
            <Tooltip key={h} text={`heading ${i + 1}`} position="bottom">
              <button
                onClick={() => applyBlock('#'.repeat(i + 1) + ' ')}
                className="w-7 h-7 rounded flex items-center justify-center text-[10px] font-semibold text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-all"
              >{h}</button>
            </Tooltip>
          ))}

          <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

          {/* Alignment */}
          {[
            { align: 'left',   icon: 'M3 5h10M3 8h7M3 11h10M3 14h7' },
            { align: 'center', icon: 'M3 5h10M4.5 8h7M3 11h10M4.5 14h7' },
            { align: 'right',  icon: 'M3 5h10M6 8h7M3 11h10M6 14h7' },
          ].map(({ align, icon }) => (
            <Tooltip key={align} text={`align ${align}`} position="bottom">
              <button
                onClick={() => setTextAlign(align)}
                className={[
                  'w-7 h-7 rounded flex items-center justify-center transition-all',
                  textAlign === align ? 'text-amber-400 bg-amber-400/10' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]',
                ].join(' ')}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                  <path d={icon} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
                </svg>
              </button>
            </Tooltip>
          ))}

          <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

          {/* Font size */}
          <Tooltip text="font size" position="bottom">
            <select
              value={fontSize}
              onChange={e => setFontSize(Number(e.target.value))}
              className="h-7 px-1.5 rounded bg-white/[0.04] text-white/50 text-[11px] font-body border border-white/[0.06] hover:bg-white/[0.07] focus:outline-none cursor-pointer transition-all"
            >
              {[12, 13, 14, 15, 16, 17, 18, 20, 22, 24].map(s => (
                <option key={s} value={s}>{s}px</option>
              ))}
            </select>
          </Tooltip>

          {/* Edit / Preview toggle — pushed to far right */}
          <Tooltip text={editMode ? 'switch to formatted preview' : 'switch to edit mode'} position="bottom">
            <button
              onClick={() => setEditMode(v => !v)}
              className={[
                'ml-auto flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-body transition-all',
                editMode
                  ? 'bg-amber-400/10 text-amber-400 border border-amber-400/20'
                  : 'bg-white/[0.04] text-white/35 border border-white/[0.06] hover:text-white/60 hover:bg-white/[0.07]',
              ].join(' ')}
            >
              {editMode ? (
                <>
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M1 6s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4z" stroke="currentColor" strokeWidth="1.2"/><circle cx="6" cy="6" r="1.5" fill="currentColor"/></svg>
                  preview
                </>
              ) : (
                <>
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M2 9.5L9.5 2M7 2h2.5v2.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  edit
                </>
              )}
            </button>
          </Tooltip>
        </div>
      )}

      {/* Version history panel */}
      {showHistory && versions.length > 0 && (
        <div className="border-b border-white/[0.06] shrink-0 bg-[#0a0a0f] max-h-56 overflow-y-auto scrollbar-hide animate-fade-in">
          <div className="px-6 py-3">
            <div className="text-[10px] text-white/25 uppercase tracking-widest font-body mb-3">version history</div>
            <div className="space-y-1">
              {versions.map((v) => {
                const d = new Date(v.savedAt);
                const timeStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
                return (
                  <div key={v.id} className="flex items-center justify-between gap-3 py-1.5 px-3 rounded-lg hover:bg-white/[0.04] transition-colors group">
                    <div className="min-w-0">
                      <p className="text-xs text-white/50 font-body truncate">{v.label}</p>
                      <p className="text-[10px] text-white/20 font-body">{timeStr}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Tooltip text="preview this version" position="bottom">
                        <button
                          onClick={() => {
                            setDocument(v.content);
                            setDiffView(null);
                            setShowHistory(false);
                          }}
                          className="px-2.5 py-1 rounded-full text-[10px] font-body bg-white/[0.06] text-white/40 hover:text-white/70 hover:bg-white/[0.10] transition-all"
                        >
                          restore
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Refine input */}
      {showUpdateBox && (
        <div className="px-6 py-3 border-b border-white/[0.06] shrink-0 flex gap-2">
          <input
            type="text"
            value={updateInput}
            onChange={e => setUpdateInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleUpdate()}
            placeholder='e.g. "make it less formal" or "add more about my design work"'
            autoFocus
            className="flex-1 bg-transparent text-[#f0ece4] text-sm placeholder-white/20 outline-none font-body"
          />
          <button
            onClick={handleUpdate}
            disabled={!updateInput.trim()}
            className="px-3 py-1 rounded-full text-xs font-body bg-amber-400 text-[#0a0a0f] disabled:opacity-30 hover:bg-amber-300 transition-all duration-200"
          >
            apply
          </button>
        </div>
      )}

      {/* Document body */}
      <div id="tour-document" className="flex-1 overflow-y-auto px-8 py-8 scrollbar-show">
        {isEmpty ? (
          <div className="h-full relative flex flex-col items-center justify-center text-center select-none cursor-text"
            onClick={() => document === '' && setDocument('\u200B')}
          >
            <textarea
              value=""
              onChange={() => {}}
              className="absolute inset-0 w-full h-full opacity-0 cursor-text resize-none"
              onKeyDown={(e) => {
                if (e.key.length === 1) setDocument(e.key);
              }}
            />
            <div className="w-px h-16 bg-gradient-to-b from-transparent to-amber-400/20 mb-6" />
            <p className="font-heading text-2xl text-white/10 leading-snug pointer-events-none">
              your story will<br />appear here...
            </p>
            <p className="font-body text-xs text-white/15 mt-4 max-w-[200px] leading-relaxed pointer-events-none">
              keep talking — verova is listening
            </p>
            <div className="w-px h-16 bg-gradient-to-t from-transparent to-amber-400/20 mt-6 pointer-events-none" />
          </div>
        ) : (
          <div className="max-w-2xl mx-auto relative">

            {/* Diff view — shown after AI edits, until user accepts/undoes */}
            {diffView && !isStreaming ? (
              /* Diff view — shown after AI edits */
              <div
                className="w-full font-body leading-[1.85] whitespace-pre-wrap select-text cursor-pointer"
                style={{ fontSize: `${fontSize}px`, textAlign }}
                onClick={() => setDiffView(null)}
                title="Click to accept changes"
              >
                {diffView.segments.map((seg, i) => (
                  <span
                    key={i}
                    className={
                      seg.type === 'added'
                        ? 'bg-green-500/20 text-green-300 rounded-sm'
                        : seg.type === 'removed'
                          ? 'line-through text-red-400/50 bg-red-500/10 rounded-sm'
                          : 'text-[#f0ece4]/90'
                    }
                  >
                    {seg.text}
                  </span>
                ))}
              </div>

            ) : isStreaming || editMode ? (
              /* Edit mode — plain textarea (also used while streaming) */
              <textarea
                ref={textareaRef}
                value={document}
                onChange={e => !isStreaming && setDocument(e.target.value)}
                readOnly={isStreaming}
                spellCheck={false}
                className={[
                  'w-full bg-transparent font-body text-[#f0ece4]/90',
                  'leading-[1.85] resize-none outline-none scrollbar-hide',
                  isStreaming ? 'cursor-default select-none' : 'cursor-text',
                ].join(' ')}
                style={{ minHeight: '60vh', fieldSizing: 'content', fontSize: `${fontSize}px`, textAlign }}
              />

            ) : (
              /* Preview mode — rendered markdown, like ChatGPT output */
              <div
                className="w-full cursor-text"
                style={{ fontSize: `${fontSize}px`, textAlign }}
                onClick={() => setEditMode(true)}
              >
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({node, ...p}) => <h1 className="font-heading text-[1.75em] font-bold text-[#f0ece4] mb-4 mt-8 leading-tight" {...p} />,
                    h2: ({node, ...p}) => <h2 className="font-heading text-[1.35em] font-semibold text-[#f0ece4] mb-3 mt-6 leading-snug" {...p} />,
                    h3: ({node, ...p}) => <h3 className="font-heading text-[1.1em] font-semibold text-[#f0ece4]/90 mb-2 mt-5 leading-snug" {...p} />,
                    p: ({node, ...p}) => <p className="text-[#f0ece4]/85 leading-[1.85] mb-4" {...p} />,
                    strong: ({node, ...p}) => <strong className="font-semibold text-[#f0ece4]" {...p} />,
                    em: ({node, ...p}) => <em className="italic text-[#f0ece4]/85" {...p} />,
                    ul: ({node, ...p}) => <ul className="list-disc list-outside pl-5 mb-4 space-y-1 text-[#f0ece4]/85" {...p} />,
                    ol: ({node, ...p}) => <ol className="list-decimal list-outside pl-5 mb-4 space-y-1 text-[#f0ece4]/85" {...p} />,
                    li: ({node, ...p}) => <li className="leading-[1.75]" {...p} />,
                    blockquote: ({node, ...p}) => <blockquote className="border-l-2 border-amber-400/40 pl-4 my-4 text-[#f0ece4]/55 italic" {...p} />,
                    hr: ({node, ...p}) => <hr className="border-white/[0.08] my-8" {...p} />,
                    a: ({node, ...p}) => <a className="text-amber-400/80 underline underline-offset-2 hover:text-amber-400" {...p} />,
                    code: ({node, inline, ...p}) => inline
                      ? <code className="bg-white/[0.07] text-amber-300/80 px-1 py-0.5 rounded text-[0.9em] font-mono" {...p} />
                      : <code className="block bg-white/[0.05] text-[#f0ece4]/70 p-4 rounded-lg my-4 text-[0.85em] font-mono overflow-x-auto" {...p} />,
                  }}
                >
                  {document}
                </ReactMarkdown>
              </div>
            )}

            {isStreaming && (
              <span className="inline-block w-[2px] h-[1.1em] bg-amber-400 ml-[1px] align-middle animate-blink" />
            )}

            {/* Verova's take — critique section */}
            {(critique || critiqueLoading) && !isStreaming && (
              <div className="mt-10 border-l-2 border-amber-400/30 pl-5">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCritiqueOpen(v => !v)}
                    className="flex items-center gap-2 text-amber-400/60 text-[10px] font-body uppercase tracking-widest hover:text-amber-400 transition-colors"
                  >
                    verova's take
                    <svg
                      width="10" height="10" viewBox="0 0 10 10" fill="none"
                      className={`transition-transform duration-200 ${critiqueOpen ? 'rotate-180' : ''}`}
                    >
                      <path d="M2 3.5l3 3 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {critique && document && document.trim() !== critiqueDocSnapshot.trim() && (
                    <button
                      onClick={() => fetchCritique(document)}
                      title="document changed — refresh verova's take"
                      className="text-amber-400/40 hover:text-amber-400 transition-colors"
                    >
                      <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                        <path d="M9.5 5.5A4 4 0 1 1 5.5 1.5a4 4 0 0 1 3.2 1.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                        <path d="M7 1l2 2-2 2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </button>
                  )}
                </div>

                {critiqueOpen && (
                  <div className="mt-4">
                    {critiqueLoading ? (
                      <p className="text-white/25 text-xs font-body italic">analyzing your writing...</p>
                    ) : critique && (
                      <>
                        {/* Score + verdict */}
                        <div className="flex items-baseline gap-2 mb-3">
                          <span className="font-heading text-5xl text-[#f0ece4] leading-none">{critique.score}</span>
                          <span className="text-white/25 text-sm font-body">/10</span>
                        </div>
                        {critique.verdict && (
                          <p className="text-white/60 text-sm font-body leading-relaxed mb-5">{critique.verdict}</p>
                        )}

                        {/* Strengths */}
                        {critique.strengths?.length > 0 && (
                          <div className="mb-4">
                            <div className="text-green-400/50 text-[9px] uppercase tracking-widest font-body mb-2">what's working</div>
                            <ul className="space-y-1.5">
                              {critique.strengths.map((s, i) => (
                                <li key={i} className="flex gap-2 text-xs text-green-300/60 font-body leading-relaxed">
                                  <span className="text-green-400/40 shrink-0 mt-px">+</span>
                                  {s}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Weaknesses */}
                        {critique.weaknesses?.length > 0 && (
                          <div>
                            <div className="text-amber-400/50 text-[9px] uppercase tracking-widest font-body mb-2">what to strengthen</div>
                            <ul className="space-y-1.5">
                              {critique.weaknesses.map((w, i) => (
                                <li key={i} className="flex gap-2 text-xs text-amber-300/60 font-body leading-relaxed">
                                  <span className="text-amber-400/40 shrink-0 mt-px">→</span>
                                  {w}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            <div ref={bottomRef} className="h-16" />
          </div>
        )}
      </div>
    </div>
  );
}
