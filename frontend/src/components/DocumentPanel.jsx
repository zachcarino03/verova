import { useState, useEffect, useRef, useCallback } from 'react';
import { streamDocument, updateDocument, updateProjectFields, critiqueDocument } from '../api';
import { useVoice } from '../hooks/useVoice';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import { saveAs } from 'file-saver';
import Tooltip from './Tooltip';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { marked } from 'marked';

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
  const [fontSize, setFontSize] = useState(15);

  // Tiptap WYSIWYG editor
  const editor = useEditor({
    extensions: [
      StarterKit,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ],
    editable: true,
    editorProps: {
      attributes: {
        class: 'tiptap-doc outline-none min-h-[60vh] w-full',
        spellcheck: 'false',
      },
    },
    onUpdate({ editor }) {
      if (loadingEditorRef.current) return; // don't echo back programmatic loads
      userEditedRef.current = true;
      editorHtmlRef.current = editor.getHTML();
      setDocument(editor.getText());
    },
  });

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
  const loadingEditorRef = useRef(false); // guard against onUpdate echo during programmatic loads
  const savedTimerRef = useRef(null);
  const autoSaveTimerRef = useRef(null);
  const editorHtmlRef = useRef('');    // latest Tiptap HTML — used to persist manual formatting
  const userEditedRef = useRef(false); // true after any manual Tiptap edit
  const abortRef = useRef(null);
  const prevDocRef = useRef('');
  const newDocRef = useRef('');
  const generatedDocRef = useRef('');

  // Load document into Tiptap when streaming finishes or externally set (version restore).
  // Detects HTML (from manual edits) vs markdown (from AI) automatically.
  const loadIntoEditor = useCallback((text) => {
    if (!editor || !text?.trim()) return;
    loadingEditorRef.current = true;
    userEditedRef.current = false;
    editorHtmlRef.current = '';
    const html = text.trimStart().startsWith('<') ? text : marked.parse(text);
    editor.commands.setContent(html, false);
    loadingEditorRef.current = false;
  }, [editor]);

  // Load saved document into editor when initialDocument arrives from the backend (e.g. on page refresh).
  useEffect(() => {
    if (initialDocument) {
      setDocument(initialDocument);
      loadIntoEditor(initialDocument);
    }
  }, [initialDocument, loadIntoEditor]); // eslint-disable-line react-hooks/exhaustive-deps

  // After streaming ends, load the generated markdown into the WYSIWYG editor.
  useEffect(() => {
    if (!isStreaming && document && editor) {
      loadIntoEditor(document);
    }
  }, [isStreaming, editor]); // eslint-disable-line react-hooks/exhaustive-deps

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
          if (projectId && generatedDocRef.current) {
            updateProjectFields(projectId, { document_content: generatedDocRef.current }).catch(console.error);
          }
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

  // Auto-save document to project backend (debounced).
  // Saves Tiptap HTML when the user has manually edited (preserves bold, headings, etc.)
  // otherwise saves raw markdown/text from AI generation.
  useEffect(() => {
    if (!projectId || !document || isStreaming) return;
    clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      const content = userEditedRef.current && editorHtmlRef.current
        ? editorHtmlRef.current
        : document;
      updateProjectFields(projectId, { document_content: content }).catch(console.error);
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

  const handleCopy = () => {
    if (!document) return;
    navigator.clipboard.writeText(document);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadDocx = async () => {
    if (!editor) return;
    const html = editor.getHTML();
    const parsed = new DOMParser().parseFromString(html, 'text/html');

    // Recursively walk inline nodes, collecting TextRuns with bold/italic/strike
    const parseInline = (el, bold = false, italics = false, strike = false) => {
      const runs = [];
      for (const node of el.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (node.textContent) runs.push(new TextRun({ text: node.textContent, bold, italics, strike, size: 24, font: 'Georgia' }));
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const t = node.tagName;
          runs.push(...parseInline(node, bold || t === 'STRONG', italics || t === 'EM', strike || t === 'S'));
        }
      }
      return runs;
    };

    const children = [];
    let orderedIndex = 1;
    for (const node of parsed.body.childNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const t = node.tagName;
      if (t === 'H1') {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: node.textContent, bold: true, size: 40, font: 'Georgia' })] }));
      } else if (t === 'H2') {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text: node.textContent, bold: true, size: 32, font: 'Georgia' })] }));
      } else if (t === 'H3') {
        children.push(new Paragraph({ heading: HeadingLevel.HEADING_3, children: [new TextRun({ text: node.textContent, bold: true, size: 26, font: 'Georgia' })] }));
      } else if (t === 'P') {
        const runs = parseInline(node);
        children.push(new Paragraph({ children: runs.length ? runs : [new TextRun('')] }));
      } else if (t === 'UL') {
        for (const li of node.querySelectorAll('li')) {
          children.push(new Paragraph({ children: [new TextRun({ text: '• ', size: 24 }), ...parseInline(li)], indent: { left: 360 } }));
        }
      } else if (t === 'OL') {
        for (const li of node.querySelectorAll('li')) {
          children.push(new Paragraph({ children: [new TextRun({ text: `${orderedIndex++}. `, size: 24 }), ...parseInline(li)], indent: { left: 360 } }));
        }
      } else if (t === 'BLOCKQUOTE') {
        children.push(new Paragraph({ children: [new TextRun({ text: node.textContent, italics: true, size: 22, font: 'Georgia', color: '666666' })], indent: { left: 720 } }));
      } else if (t === 'HR') {
        children.push(new Paragraph({ thematicBreak: true }));
      }
    }

    const doc = new Document({ sections: [{ properties: {}, children }] });
    const blob = await Packer.toBlob(doc);
    saveAs(blob, `verova-${documentType.replace(' ', '-')}.docx`);
  };

  const handleDownloadPdf = () => {
    if (!editor) return;
    const html = editor.getHTML();
    const win = window.open('', '_blank');
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>verova — ${documentType}</title>
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=DM+Sans:wght@300;400;500&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'DM Sans', Georgia, serif; font-size: 12pt; line-height: 1.8; color: #111; padding: 1in; max-width: 8.5in; }
        h1 { font-family: 'Instrument Serif', Georgia, serif; font-size: 24pt; font-weight: bold; margin: 24pt 0 12pt; }
        h2 { font-family: 'Instrument Serif', Georgia, serif; font-size: 18pt; font-weight: bold; margin: 20pt 0 10pt; }
        h3 { font-family: 'Instrument Serif', Georgia, serif; font-size: 14pt; font-weight: bold; margin: 16pt 0 8pt; }
        p { margin-bottom: 12pt; }
        strong { font-weight: 600; }
        em { font-style: italic; }
        s { text-decoration: line-through; }
        ul { margin: 0 0 12pt 20pt; list-style-type: disc; }
        ol { margin: 0 0 12pt 20pt; list-style-type: decimal; }
        li { margin-bottom: 4pt; }
        blockquote { border-left: 3px solid #ccc; padding-left: 14pt; margin: 12pt 0; color: #555; font-style: italic; }
        hr { border: none; border-top: 1px solid #ddd; margin: 24pt 0; }
        @media print { body { padding: 0; } }
      </style>
    </head><body>${html}</body></html>`);
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 250);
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
          <Tooltip text="bold" position="bottom">
            <button
              onClick={() => editor?.chain().focus().toggleBold().run()}
              className={['w-7 h-7 rounded flex items-center justify-center text-xs font-bold transition-all',
                editor?.isActive('bold') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
              ].join(' ')}
            >B</button>
          </Tooltip>

          {/* Italic */}
          <Tooltip text="italic" position="bottom">
            <button
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              className={['w-7 h-7 rounded flex items-center justify-center text-xs italic transition-all',
                editor?.isActive('italic') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
              ].join(' ')}
            >I</button>
          </Tooltip>

          {/* Strikethrough */}
          <Tooltip text="strikethrough" position="bottom">
            <button
              onClick={() => editor?.chain().focus().toggleStrike().run()}
              className={['w-7 h-7 rounded flex items-center justify-center text-xs line-through transition-all',
                editor?.isActive('strike') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
              ].join(' ')}
            >S</button>
          </Tooltip>

          <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

          {/* Headings */}
          {[1, 2, 3].map((level) => (
            <Tooltip key={level} text={`heading ${level}`} position="bottom">
              <button
                onClick={() => editor?.chain().focus().toggleHeading({ level }).run()}
                className={['w-7 h-7 rounded flex items-center justify-center text-[10px] font-semibold transition-all',
                  editor?.isActive('heading', { level }) ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
                ].join(' ')}
              >H{level}</button>
            </Tooltip>
          ))}

          <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

          {/* Lists */}
          <Tooltip text="bullet list" position="bottom">
            <button
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              className={['w-7 h-7 rounded flex items-center justify-center transition-all',
                editor?.isActive('bulletList') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
              ].join(' ')}
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><circle cx="2" cy="4" r="1.2" fill="currentColor"/><circle cx="2" cy="8" r="1.2" fill="currentColor"/><circle cx="2" cy="12" r="1.2" fill="currentColor"/><path d="M5 4h7M5 8h7M5 12h7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
            </button>
          </Tooltip>
          <Tooltip text="numbered list" position="bottom">
            <button
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              className={['w-7 h-7 rounded flex items-center justify-center transition-all',
                editor?.isActive('orderedList') ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
              ].join(' ')}
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><text x="0.5" y="5.5" fontSize="4.5" fill="currentColor" fontFamily="sans-serif">1.</text><text x="0.5" y="9.5" fontSize="4.5" fill="currentColor" fontFamily="sans-serif">2.</text><text x="0" y="13.5" fontSize="4.5" fill="currentColor" fontFamily="sans-serif">3.</text><path d="M6 4h6M6 8h6M6 12h6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>
            </button>
          </Tooltip>

          <span className="w-px h-4 bg-white/[0.08] mx-1.5 shrink-0" />

          {/* Alignment */}
          {[
            { align: 'left',    icon: 'M2 4h10M2 7h7M2 10h10M2 13h7' },
            { align: 'center',  icon: 'M2 4h10M3.5 7h7M2 10h10M3.5 13h7' },
            { align: 'right',   icon: 'M2 4h10M5 7h7M2 10h10M5 13h7' },
            { align: 'justify', icon: 'M2 4h10M2 7h10M2 10h10M2 13h8' },
          ].map(({ align, icon }) => (
            <Tooltip key={align} text={`align ${align}`} position="bottom">
              <button
                onClick={() => editor?.chain().focus().setTextAlign(align).run()}
                className={['w-7 h-7 rounded flex items-center justify-center transition-all',
                  editor?.isActive({ textAlign: align }) ? 'bg-amber-400/15 text-amber-400' : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
                ].join(' ')}
              >
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                  <path d={icon} stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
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
                      <Tooltip text="compare with current version" position="bottom">
                        <button
                          onClick={() => {
                            const currentText = document;
                            const segments = computeWordDiff(currentText, v.content);
                            setDiffView({ segments, prevDoc: currentText });
                            setDocument(v.content);
                            loadIntoEditor(v.content);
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
              <div
                className="w-full font-body leading-[1.85] whitespace-pre-wrap select-text cursor-pointer"
                style={{ fontSize: `${fontSize}px` }}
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

            ) : isStreaming ? (
              /* Streaming — plain text with blink cursor */
              <div
                className="w-full font-body text-[#f0ece4]/85 leading-[1.85] whitespace-pre-wrap"
                style={{ fontSize: `${fontSize}px`, minHeight: '60vh' }}
              >
                {document}
                <span className="inline-block w-[2px] h-[1.1em] bg-amber-400 ml-[1px] align-middle animate-blink" />
              </div>

            ) : (
              /* WYSIWYG Tiptap editor — always formatted, click to edit inline */
              <div style={{ fontSize: `${fontSize}px` }}>
                <EditorContent editor={editor} />
              </div>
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
