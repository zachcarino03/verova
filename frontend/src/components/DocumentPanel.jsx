import { STORAGE } from '../constants/storage';
import { useState, useEffect, useRef, useCallback } from 'react';
import { streamDocument, updateDocument, rewriteInVoice, updateProjectFields, critiqueDocument, shareProject, deleteProject } from '../api';
import { useGoogleDrive } from '../hooks/useGoogleDrive';
import { Document, Packer, Paragraph, TextRun, ImageRun, AlignmentType, HorizontalPositionRelativeFrom, HorizontalPositionAlign, VerticalPositionRelativeFrom, TextWrappingType, TextWrappingSide } from 'docx';
import { saveAs } from 'file-saver';
import Tooltip from './Tooltip';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { marked } from 'marked';
import fastDiff from 'fast-diff';
import RefineInputSection from './document/RefineInputSection';
import EmailPanelSection from './document/EmailPanelSection';
import FormattingToolbar from './document/FormattingToolbar';
import ShareExportPanel from './document/ShareExportPanel';

const DOC_TYPES = ['essay', 'cover letter', 'resume', 'bio', 'email response', 'rewrite', 'other'];

// Word-level diff — returns array of { type: 'equal'|'added'|'removed', text: string }
function computeWordDiff(oldText, newText) {
  return fastDiff(oldText, newText).map(([op, text]) => ({
    type: op === fastDiff.EQUAL ? 'equal' : op === fastDiff.INSERT ? 'added' : 'removed',
    text,
  }));
}

export default function DocumentPanel({
  documentType,
  onDocumentTypeChange,
  triggerGenerate,
  onStreamingChange,
  onGenerateHandled,
  triggerRewrite,
  onRewriteHandled,
  voiceInstruction,
  onDocumentChange,
  projectId,
  initialDocument,
  onImproveRequest,
  onOriginalEmailChange,
  onClearDocument,
  project,
  onPinToggle,
  onDelete,
  showPhotoUpload,
  onRequestPhotoUpload,
}) {
  const [document, setDocument] = useState(initialDocument || '');
  const [isStreaming, setIsStreaming] = useState(false);
  const [status, setStatus] = useState('idle');
  const [originalEmail, setOriginalEmail] = useState(() => {
    if (!projectId) return '';
    try { return localStorage.getItem(STORAGE.emailSource(projectId)) || ''; } catch { return ''; }
  });
  const [emailPanelHeight, setEmailPanelHeight] = useState(160); // px, draggable
  const emailDragRef = useRef(false);
  const emailDragStartYRef = useRef(0);
  const emailDragStartHRef = useRef(0);
  const toolbarScrollRef = useRef(null);
  const [updateInput, setUpdateInput] = useState('');
  const [showUpdateBox, setShowUpdateBox] = useState(false);
  const [diffView, setDiffView] = useState(null); // { segments, prevDoc } | null
  const [thinProfileWarning, setThinProfileWarning] = useState(false);
  const [critique, setCritique] = useState(null);
  const [critiqueLoading, setCritiqueLoading] = useState(false);
  const [critiqueOpen, setCritiqueOpen] = useState(true);
  const [critiqueDocSnapshot, setCritiqueDocSnapshot] = useState(''); // doc when critique was last generated
  const [copied, setCopied] = useState(false);
  const [versions, setVersions] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(null);
  const [versionMenuOpen, setVersionMenuOpen] = useState(null); // version id
  const [renamingVersionId, setRenamingVersionId] = useState(null);
  const [renameLabel, setRenameLabel] = useState('');
  const [versionToast, setVersionToast] = useState(false);
  const versionToastTimerRef = useRef(null);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [shareLinkLoading, setShareLinkLoading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [clearUndo, setClearUndo] = useState(null); // { content, html } for undo
  const clearUndoTimerRef = useRef(null);
  const [showDriveToast, setShowDriveToast] = useState(false);
  const driveToastTimerRef = useRef(null);
  const { saveToDrive, saving: driveSaving, saved: driveSaved, driveError } = useGoogleDrive();

  // Profile photo — resume only
  const [profilePhoto, setProfilePhoto] = useState(null); // base64 data URL | null
  const [photoPosition, setPhotoPosition] = useState({ x: null, y: 0 }); // null x = top-right
  const [photoSide, setPhotoSide] = useState('right'); // for export alignment
  const photoInputRef = useRef(null);
  const docContentRef = useRef(null); // ref to the max-w-2xl container
  const isDraggingPhotoRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });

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
      setDocument(editor.isEmpty ? '' : editor.getText());
    },
  });

  // Load persisted critique from localStorage on mount
  useEffect(() => {
    if (!projectId) return;
    try {
      const saved = localStorage.getItem(STORAGE.critique(projectId));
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
      const saved = localStorage.getItem(STORAGE.versions(projectId));
      if (saved) setVersions(JSON.parse(saved));
    } catch {}
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load profile photo from localStorage on mount
  useEffect(() => {
    if (!projectId || documentType !== 'resume') { setProfilePhoto(null); return; }
    try {
      const saved = localStorage.getItem(STORAGE.photo(projectId));
      if (saved) {
        const { src, pos, side } = JSON.parse(saved);
        setProfilePhoto(src || null);
        if (pos) setPhotoPosition(pos);
        if (side) setPhotoSide(side);
      }
    } catch {}
  }, [projectId, documentType]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist originalEmail to localStorage when it changes + notify parent
  const handleOriginalEmailChange = useCallback((val) => {
    setOriginalEmail(val);
    onOriginalEmailChange?.(val);
    if (projectId) {
      try { localStorage.setItem(STORAGE.emailSource(projectId), val); } catch {}
    }
  }, [projectId, onOriginalEmailChange]);

  // Notify parent of initial originalEmail on mount
  useEffect(() => { onOriginalEmailChange?.(originalEmail); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Drag-to-resize for the original email panel
  useEffect(() => {
    const onMove = (clientY) => {
      if (!emailDragRef.current) return;
      const delta = clientY - emailDragStartYRef.current;
      const next = Math.min(400, Math.max(72, emailDragStartHRef.current + delta));
      setEmailPanelHeight(next);
    };
    const onUp = () => { emailDragRef.current = false; window.document.body.style.cursor = ''; window.document.body.style.userSelect = ''; };
    const onMouseMove = (e) => onMove(e.clientY);
    const onTouchMove = (e) => onMove(e.touches[0].clientY);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onUp);
    };
  }, []);

  const saveVersion = useCallback((text, label) => {
    if (!text?.trim() || !projectId) return;
    const snapshot = { id: Date.now(), label: label || 'version', content: text, savedAt: new Date().toISOString() };
    setVersions(prev => {
      const next = [snapshot, ...prev].slice(0, 20); // keep latest 20
      localStorage.setItem(STORAGE.versions(projectId), JSON.stringify(next));
      return next;
    });
    // Show version-saved toast for 3 seconds
    clearTimeout(versionToastTimerRef.current);
    setVersionToast(true);
    versionToastTimerRef.current = setTimeout(() => setVersionToast(false), 3000);
  }, [projectId]);

  const bottomRef = useRef(null);
  const docScrollRef = useRef(null);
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

  // Wheel-to-horizontal scroll for mouse/trackpad users on the unified toolbar
  useEffect(() => {
    const el = toolbarScrollRef.current;
    if (!el) return;
    const fn = (e) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', fn, { passive: false });
    return () => el.removeEventListener('wheel', fn);
  }, []);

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

  // Auto-scroll while streaming — scroll the container, not the page
  useEffect(() => {
    if (isStreaming && docScrollRef.current) {
      docScrollRef.current.scrollTop = docScrollRef.current.scrollHeight;
    }
  }, [document, isStreaming]);

  // Auto-open file picker when photo upload UI appears and no photo exists yet
  useEffect(() => {
    if (showPhotoUpload && !profilePhoto && photoInputRef.current && documentType === 'resume') {
      setTimeout(() => photoInputRef.current?.click(), 100);
    }
  }, [showPhotoUpload]); // eslint-disable-line react-hooks/exhaustive-deps

  // Watch for generate trigger from App
  useEffect(() => {
    if (!triggerGenerate) return;
    onGenerateHandled?.();
    startGeneration();
  }, [triggerGenerate]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!triggerRewrite) return;
    onRewriteHandled?.();
    handleRewrite(triggerRewrite);
  }, [triggerRewrite]); // eslint-disable-line react-hooks/exhaustive-deps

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
        localStorage.setItem(STORAGE.critique(projectId), JSON.stringify({ critique: result, snapshot: text }));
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
        originalEmail: originalEmail || undefined,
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
          clearTimeout(driveToastTimerRef.current);
          setShowDriveToast(true);
          driveToastTimerRef.current = setTimeout(() => setShowDriveToast(false), 10000);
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
        originalEmail: originalEmail || undefined,
        signal: controller.signal,
        onToken: (text) => {
          newDocRef.current += text;
          setDocument(prev => prev + text);
        },
        onDone: () => {
          setStreamingState(false);
          markSaved();
          saveVersion(newDocRef.current, `refined: ${instruction.slice(0, 40)}`);
          fetchCritique(newDocRef.current);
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

  const handleRewrite = useCallback(async ({ pastedText, context }) => {
    if (isStreaming) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    prevDocRef.current = pastedText;
    newDocRef.current = '';

    setDiffView(null);
    setThinProfileWarning(false);
    setDocument('');
    setStreamingState(true);
    setStatus('streaming');

    try {
      await rewriteInVoice({
        pastedText,
        context,
        projectId,
        signal: controller.signal,
        onToken: (text) => {
          newDocRef.current += text;
          setDocument(prev => prev + text);
        },
        onDone: ({ thinProfile }) => {
          setStreamingState(false);
          markSaved();
          saveVersion(newDocRef.current, 'rewrite');
          const segments = computeWordDiff(pastedText, newDocRef.current);
          const hasChanges = segments.some(s => s.type !== 'equal');
          if (hasChanges) setDiffView({ segments, prevDoc: pastedText });
          if (thinProfile) setThinProfileWarning(true);
          if (projectId && newDocRef.current) {
            updateProjectFields(projectId, { document_content: newDocRef.current }).catch(console.error);
          }
        },
        onError: (msg) => {
          if (controller.signal.aborted) return;
          console.error('[rewrite error]', msg);
          setStreamingState(false);
          setStatus('error');
        },
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('[rewrite error]', err);
      setStreamingState(false);
      setStatus('error');
    }
  }, [isStreaming, projectId, setStreamingState, markSaved, saveVersion]);

  const handleCopyShareLink = useCallback(async () => {
    if (!projectId || shareLinkLoading) return;
    setShareLinkLoading(true);
    try {
      const { token } = await shareProject(projectId);
      const url = `${window.location.origin}/shared/${token}`;
      await navigator.clipboard.writeText(url);
      setShareLinkCopied(true);
      setTimeout(() => setShareLinkCopied(false), 2500);
    } catch (err) {
      console.error('[share link error]', err);
    } finally {
      setShareLinkLoading(false);
    }
  }, [projectId, shareLinkLoading]);

  const handleCopy = () => {
    if (!document) return;
    navigator.clipboard.writeText(document);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveToDrive = useCallback(() => {
    if (!editor) return;
    let html = editor.getHTML();
    if (profilePhoto && documentType === 'resume') {
      const side = photoSide === 'left' ? 'left' : 'right';
      const margin = side === 'right' ? '0 0 12pt 12pt' : '0 12pt 12pt 0';
      const photoTag = `<img src="${profilePhoto}" style="width:90pt;height:90pt;border-radius:50%;float:${side};margin:${margin};" />`;
      html = photoTag + html;
    }
    const title = project?.title || `verova — ${documentType}`;
    saveToDrive(html, title);
  }, [editor, project, documentType, profilePhoto, photoSide, saveToDrive]);

  const handlePhotoUpload = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) return;
    if (file.size > 4 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const src = ev.target.result;
      setProfilePhoto(src);
      setPhotoPosition({ x: null, y: 0 });
      setPhotoSide('right');
      if (projectId) {
        try { localStorage.setItem(STORAGE.photo(projectId), JSON.stringify({ src, pos: { x: null, y: 0 }, side: 'right' })); } catch {}
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }, [projectId]);

  const handlePhotoDragStart = useCallback((e) => {
    e.preventDefault();
    isDraggingPhotoRef.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    dragOffsetRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const handlePhotoTouchStart = useCallback((e) => {
    const touch = e.touches[0];
    isDraggingPhotoRef.current = true;
    const rect = e.currentTarget.getBoundingClientRect();
    dragOffsetRef.current = { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
  }, []);

  // Drag listeners for photo repositioning
  useEffect(() => {
    const move = (clientX, clientY) => {
      if (!isDraggingPhotoRef.current || !docContentRef.current) return;
      const r = docContentRef.current.getBoundingClientRect();
      const x = Math.max(0, Math.min(clientX - r.left - dragOffsetRef.current.x, r.width - 80));
      const y = Math.max(0, Math.min(clientY - r.top - dragOffsetRef.current.y, r.height - 80));
      setPhotoPosition({ x, y });
    };
    const end = (clientX) => {
      if (!isDraggingPhotoRef.current) return;
      isDraggingPhotoRef.current = false;
      if (docContentRef.current) {
        const r = docContentRef.current.getBoundingClientRect();
        const x = clientX - r.left - dragOffsetRef.current.x;
        const side = x < r.width / 2 ? 'left' : 'right';
        setPhotoSide(side);
        setPhotoPosition(prev => {
          if (projectId) {
            try { localStorage.setItem(STORAGE.photo(projectId), JSON.stringify({ src: profilePhoto, pos: prev, side })); } catch {}
          }
          return prev;
        });
      }
    };
    const onMouseMove = (e) => move(e.clientX, e.clientY);
    const onMouseUp = (e) => end(e.clientX);
    const onTouchMove = (e) => { const t = e.touches[0]; move(t.clientX, t.clientY); };
    const onTouchEnd = (e) => { const t = e.changedTouches[0]; end(t.clientX); };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, [projectId, profilePhoto]);

  const dataUrlToBuffer = (dataUrl) => {
    const base64 = dataUrl.split(',')[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  };

  const handleDownloadDocx = async (filename) => {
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
          for (const r of parseInline(node, bold || t === 'STRONG', italics || t === 'EM', strike || t === 'S')) runs.push(r);
        }
      }
      return runs;
    };

    const FONT = 'Calibri';
    const BODY_SIZE = 24; // 12pt
    const spacing = { after: 160, line: 276, lineRule: 'auto' };

    const children = [];

    // Inject profile photo as a floating image so it matches the user's placement in the editor
    if (profilePhoto && documentType === 'resume') {
      const imgType = profilePhoto.startsWith('data:image/png') ? 'png' : 'jpg';
      const contentWidthPx = docContentRef.current?.clientWidth || 600;
      // 6.5 inches of usable content width (8.5" - 2×1" margins) in EMU
      const scale = 5943600 / contentWidthPx;
      const yOffsetEMU = Math.round((photoPosition.y ?? 0) * scale);
      const isLeft = photoSide === 'left';
      children.push(new Paragraph({
        spacing: { after: 0 },
        children: [new ImageRun({
          type: imgType,
          data: dataUrlToBuffer(profilePhoto),
          transformation: { width: 107, height: 107 },
          floating: {
            horizontalPosition: {
              relative: HorizontalPositionRelativeFrom.MARGIN,
              align: isLeft ? HorizontalPositionAlign.LEFT : HorizontalPositionAlign.RIGHT,
            },
            verticalPosition: {
              relative: VerticalPositionRelativeFrom.TOP_MARGIN,
              offset: yOffsetEMU,
            },
            wrap: {
              type: TextWrappingType.SQUARE,
              side: TextWrappingSide.BOTH_SIDES,
            },
            margins: {
              top: 0,
              bottom: 114300,
              left: isLeft ? 0 : 114300,
              right: isLeft ? 114300 : 0,
            },
            allowOverlap: false,
          },
        })],
      }));
    }

    let orderedIndex = 1;
    for (const node of parsed.body.childNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const t = node.tagName;
      if (t === 'H1') {
        children.push(new Paragraph({
          children: [new TextRun({ text: node.textContent, bold: true, size: 36, font: FONT })],
          spacing: { before: 240, after: 120 },
        }));
      } else if (t === 'H2') {
        children.push(new Paragraph({
          children: [new TextRun({ text: node.textContent, bold: true, size: 28, font: FONT })],
          spacing: { before: 200, after: 100 },
        }));
      } else if (t === 'H3') {
        children.push(new Paragraph({
          children: [new TextRun({ text: node.textContent, bold: true, size: 24, font: FONT })],
          spacing: { before: 160, after: 80 },
        }));
      } else if (t === 'P') {
        const runs = parseInline(node);
        children.push(new Paragraph({ children: runs.length ? runs : [new TextRun('')], spacing }));
      } else if (t === 'UL') {
        for (const li of node.querySelectorAll('li')) {
          children.push(new Paragraph({
            children: [new TextRun({ text: '\u2022\t', size: BODY_SIZE, font: FONT }), ...parseInline(li)],
            indent: { left: 360, hanging: 360 },
            spacing: { after: 80 },
          }));
        }
      } else if (t === 'OL') {
        for (const li of node.querySelectorAll('li')) {
          children.push(new Paragraph({
            children: [new TextRun({ text: `${orderedIndex++}.\t`, size: BODY_SIZE, font: FONT }), ...parseInline(li)],
            indent: { left: 360, hanging: 360 },
            spacing: { after: 80 },
          }));
        }
      } else if (t === 'BLOCKQUOTE') {
        children.push(new Paragraph({
          children: [new TextRun({ text: node.textContent, italics: true, size: BODY_SIZE, font: FONT, color: '666666' })],
          indent: { left: 720 },
          spacing,
        }));
      } else if (t === 'HR') {
        children.push(new Paragraph({ thematicBreak: true }));
      }
    }

    const doc = new Document({
      sections: [{
        properties: {
          page: {
            margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 }, // 1 inch margins
          },
        },
        children,
      }],
      styles: {
        default: {
          document: {
            run: { font: FONT, size: BODY_SIZE },
          },
        },
      },
    });
    const blob = await Packer.toBlob(doc);
    saveAs(blob, `${filename || `verova-${documentType.replace(' ', '-')}`}.docx`);
    if (projectId && project?.status !== 'completed') updateProjectFields(projectId, { status: 'completed' }).catch(() => {});
  };

  const handleDownloadPdf = (filename) => {
    if (!editor) return;
    const html = editor.getHTML();
    const win = window.open('', '_blank');

    let photoTag = '';
    if (profilePhoto && documentType === 'resume') {
      // Map pixel position from the preview panel to pt in the print layout.
      // Content width is 6.5in = 468pt; use the same scale for both axes.
      const contentWidthPx = docContentRef.current?.clientWidth || 600;
      const scale = 468 / contentWidthPx;
      const topPt = Math.round((photoPosition.y ?? 0) * scale);
      const sizePt = Math.round(80 * scale); // photo is w-20 (80px) in the preview
      const hPos = photoPosition.x != null
        ? `left:${Math.round(photoPosition.x * scale)}pt;`
        : `right:0;`;
      photoTag = `<img src="${profilePhoto}" style="position:absolute;top:${topPt}pt;${hPos}width:${sizePt}pt;height:${sizePt}pt;border-radius:50%;z-index:10;" />`;
    }

    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>${filename || documentType}</title>
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: Georgia, 'Times New Roman', serif; font-size: 12pt; line-height: 1.7; color: #111; }
        .page { padding: 1in; max-width: 8.5in; position: relative; }
        h1 { font-size: 22pt; font-weight: bold; margin: 0 0 14pt; }
        h2 { font-size: 16pt; font-weight: bold; margin: 18pt 0 8pt; }
        h3 { font-size: 13pt; font-weight: bold; margin: 14pt 0 6pt; }
        p { margin-bottom: 10pt; }
        strong { font-weight: bold; }
        em { font-style: italic; }
        s { text-decoration: line-through; }
        ul { margin: 0 0 10pt 22pt; list-style-type: disc; }
        ol { margin: 0 0 10pt 22pt; list-style-type: decimal; }
        li { margin-bottom: 4pt; }
        blockquote { border-left: 3px solid #ccc; padding-left: 14pt; margin: 10pt 0; color: #555; font-style: italic; }
        hr { border: none; border-top: 1px solid #ddd; margin: 20pt 0; }
      </style>
    </head><body><div class="page">${photoTag}${html}</div></body></html>`);
    win.document.close();
    win.focus();
    win.print();
    win.close();
    if (projectId && project?.status !== 'completed') updateProjectFields(projectId, { status: 'completed' }).catch(() => {});
  };

  const handleDownload = (filename) => {
    if (!document) return;
    const blob = new Blob([document], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = `${filename || `verova-${documentType.replace(' ', '-')}`}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    if (projectId && project?.status !== 'completed') updateProjectFields(projectId, { status: 'completed' }).catch(() => {});
  };

  const isEmpty = !document && !isStreaming;

  return (
    <div className="flex flex-col h-full bg-[#0f0f1a] relative">

      {/* Unified scrollable toolbar — single row, horizontal scroll to see all */}
      <div
        ref={toolbarScrollRef}
        className="border-b border-white/[0.06] shrink-0 flex items-center gap-1 px-4 py-2 overflow-x-auto scrollbar-hide"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >

        {/* Doc type pills */}
        <div id="tour-doc-types" className="flex gap-1.5 shrink-0">
          {DOC_TYPES.map(type => (
            <Tooltip key={type} text={`write a ${type}`} position="bottom">
              <button
                onClick={() => !isStreaming && onDocumentTypeChange?.(type)}
                disabled={isStreaming}
                className={[
                  'px-3 py-1 rounded-full text-xs font-body capitalize transition-all duration-200 whitespace-nowrap shrink-0',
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

        {/* Status indicator */}
        {status === 'streaming' && (
          <span className="shrink-0 flex items-center gap-1.5 text-xs text-amber-400/80 font-body ml-2 mr-1">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
            updating...
          </span>
        )}
        {status === 'saved' && (
          <span className="shrink-0 text-xs text-white/30 font-body ml-2 mr-1 transition-opacity duration-500">saved ✓</span>
        )}
        {status === 'error' && (
          <span className="shrink-0 text-xs text-red-400/70 font-body ml-2 mr-1">error — try again</span>
        )}

        {/* Diff accept/undo */}
        {diffView && !isStreaming && (
          <>
            <span className="w-px h-4 bg-white/[0.08] mx-2 shrink-0" />
            <Tooltip text="keep these changes" position="bottom">
              <button
                onClick={() => setDiffView(null)}
                className="px-3 py-1 rounded-full text-xs font-body bg-green-500/15 text-green-400 hover:bg-green-500/25 transition-all duration-200 shrink-0"
              >
                accept
              </button>
            </Tooltip>
            <Tooltip text="revert to previous version" position="bottom">
              <button
                onClick={() => { setDocument(diffView.prevDoc); setDiffView(null); }}
                className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200 shrink-0"
              >
                undo
              </button>
            </Tooltip>
          </>
        )}

        {/* Action buttons — refine, share, clear, generate */}
        {document && !isStreaming && !diffView && (
          <>
            <span className="w-px h-4 bg-white/[0.08] mx-2 shrink-0" />
            <Tooltip text="give an edit instruction" position="bottom">
              <button
                id="tour-refine"
                onClick={() => setShowUpdateBox(v => !v)}
                className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08] transition-all duration-200 shrink-0"
              >
                refine
              </button>
            </Tooltip>
            <span className="w-px h-4 bg-white/[0.08] mx-2 shrink-0" />
            <Tooltip text="share & export" position="bottom">
              <button
                id="tour-export"
                onClick={() => { setShowSharePanel(v => !v); setDeleteConfirm(false); }}
                className={[
                  'flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-body transition-all duration-200 shrink-0',
                  showSharePanel
                    ? 'bg-amber-400/15 text-amber-400 border border-amber-400/25'
                    : 'bg-white/[0.05] text-white/40 hover:text-white/70 hover:bg-white/[0.08]',
                ].join(' ')}
              >
                <svg width="11" height="11" viewBox="0 0 14 14" fill="none">
                  <circle cx="11" cy="2.5" r="1.5" stroke="currentColor" strokeWidth="1.3"/>
                  <circle cx="11" cy="11.5" r="1.5" stroke="currentColor" strokeWidth="1.3"/>
                  <circle cx="3" cy="7" r="1.5" stroke="currentColor" strokeWidth="1.3"/>
                  <path d="M4.4 6.2 9.6 3.3M4.4 7.8l5.2 2.9" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/>
                </svg>
                share
              </button>
            </Tooltip>
            <span className="w-px h-4 bg-white/[0.08] mx-2 shrink-0" />
            <Tooltip text="clear document (keeps chat)" position="bottom">
              <button
                onClick={() => {
                  const snapshot = { content: document, html: editor?.getHTML() ?? '' };
                  setDocument('');
                  setCritique(null);
                  setDiffView(null);
                  if (editor) { loadingEditorRef.current = true; editor.commands.clearContent(); loadingEditorRef.current = false; }
                  if (projectId) updateProjectFields(projectId, { document_content: '' }).catch(console.error);
                  onClearDocument?.();
                  clearTimeout(clearUndoTimerRef.current);
                  setClearUndo(snapshot);
                  clearUndoTimerRef.current = setTimeout(() => setClearUndo(null), 5000);
                }}
                className="px-3 py-1 rounded-full text-xs font-body bg-white/[0.05] text-white/30 hover:text-red-400/60 hover:bg-red-400/[0.06] transition-all duration-200 shrink-0"
              >
                clear
              </button>
            </Tooltip>
            {clearUndo && (
              <button
                onClick={() => {
                  clearTimeout(clearUndoTimerRef.current);
                  setDocument(clearUndo.content);
                  if (editor) { loadingEditorRef.current = true; editor.commands.setContent(clearUndo.html); loadingEditorRef.current = false; }
                  if (projectId) updateProjectFields(projectId, { document_content: clearUndo.content }).catch(console.error);
                  setClearUndo(null);
                }}
                className="px-3 py-1 rounded-full text-xs font-body bg-amber-400/10 text-amber-400/80 hover:bg-amber-400/20 hover:text-amber-400 border border-amber-400/20 transition-all duration-200 shrink-0 animate-fade-in"
              >
                undo ↩
              </button>
            )}
          </>
        )}

        {!isStreaming && (
          <>
            <span className="w-px h-4 bg-white/[0.08] mx-2 shrink-0" />
            <Tooltip text={document ? 'rewrite from scratch' : 'generate your document'} position="bottom">
              <button
                id="tour-regenerate"
                onClick={startGeneration}
                className="px-3 py-1 rounded-full text-xs font-body bg-amber-400/10 text-amber-400/80 hover:bg-amber-400/20 hover:text-amber-400 transition-all duration-200 border border-amber-400/20 shrink-0"
              >
                {document ? 'regenerate' : 'generate'}
              </button>
            </Tooltip>
          </>
        )}

        {/* History */}
        {versions.length > 0 && (
          <>
            <span className="w-px h-4 bg-white/[0.08] mx-2 shrink-0" />
            <div className="relative shrink-0">
              <Tooltip text="browse saved versions" position="bottom">
                <button
                  id="tour-history"
                  onClick={() => { setShowHistory(v => !v); setPreviewVersion(null); }}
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

              {versionToast && (
                <button
                  onClick={() => { setVersionToast(false); setShowHistory(true); setPreviewVersion(null); }}
                  className="absolute bottom-full right-0 mb-2 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-body bg-[#1a1a2e] border border-amber-400/25 text-amber-400/80 hover:border-amber-400/50 hover:text-amber-400 transition-all duration-200 shadow-lg animate-fade-in"
                >
                  <svg width="9" height="9" viewBox="0 0 12 12" fill="none">
                    <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.3"/>
                    <path d="M6 3.5v2.75l1.5 1.25" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  version saved — view history
                </button>
              )}

              {/* Drive toast — appears after generation */}
              {showDriveToast && !driveSaved && !driveSaving && (
                <button
                  onClick={() => { handleSaveToDrive(); setShowDriveToast(false); }}
                  className="absolute bottom-full right-0 mb-2 whitespace-nowrap flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-body bg-[#1a1a2e] border border-white/[0.12] text-white/50 hover:text-white/75 hover:border-white/25 transition-all duration-200 shadow-lg animate-fade-in"
                >
                  <svg width="11" height="10" viewBox="0 0 87 78" fill="none">
                    <path d="M28.5 0L0 48.5L14.25 73.5L42.75 24.5L28.5 0Z" fill="currentColor" fillOpacity="0.7"/>
                    <path d="M58.5 0L87 48.5L72.75 73.5L44.25 24.5L58.5 0Z" fill="currentColor" fillOpacity="0.5"/>
                    <path d="M0 48.5H87L72.75 73.5H14.25L0 48.5Z" fill="currentColor" fillOpacity="0.9"/>
                  </svg>
                  open in Google Drive
                  <button
                    onClick={(e) => { e.stopPropagation(); clearTimeout(driveToastTimerRef.current); setShowDriveToast(false); }}
                    className="ml-1 text-white/25 hover:text-white/50 transition-colors"
                  >
                    ×
                  </button>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Formatting toolbar — below unified toolbar, only when document exists and not streaming */}
      <FormattingToolbar
        document={document}
        isStreaming={isStreaming}
        editor={editor}
        fontSize={fontSize}
        setFontSize={setFontSize}
        documentType={documentType}
        onRequestPhotoUpload={onRequestPhotoUpload}
        showPhotoUpload={showPhotoUpload}
      />

      {/* Share & Export panel */}
      <ShareExportPanel
        showSharePanel={showSharePanel}
        setShowSharePanel={setShowSharePanel}
        deleteConfirm={deleteConfirm}
        setDeleteConfirm={setDeleteConfirm}
        document={document}
        editor={editor}
        project={project}
        documentType={documentType}
        handleCopyShareLink={handleCopyShareLink}
        shareLinkLoading={shareLinkLoading}
        shareLinkCopied={shareLinkCopied}
        handleCopy={handleCopy}
        copied={copied}
        handleDownloadDocx={handleDownloadDocx}
        handleDownloadPdf={handleDownloadPdf}
        handleDownload={handleDownload}
        handleSaveToDrive={handleSaveToDrive}
        saving={driveSaving}
        saved={driveSaved}
        driveError={driveError}
        onPinToggle={onPinToggle}
        onDelete={onDelete}
        projectId={projectId}
      />

      {/* Version history panel */}
      {/* Version history overlay */}
      {showHistory && versions.length > 0 && (
        <div className="absolute inset-0 z-20 flex animate-fade-in" style={{ top: 0 }}>
          {/* Version list sidebar */}
          <div className={[
            'shrink-0 bg-[#0a0a0f] border-r border-white/[0.06] flex-col h-full',
            previewVersion ? 'hidden md:flex md:w-64' : 'flex w-full md:w-64',
          ].join(' ')}>
            <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
              <span className="text-xs font-body text-white/50 uppercase tracking-widest">version history</span>
              <button onClick={() => { setShowHistory(false); setPreviewVersion(null); }} className="text-white/30 hover:text-white/60 transition-colors">
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto scrollbar-hide py-2">
              {versions.map((v, i) => {
                const d = new Date(v.savedAt);
                const timeStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
                const isSelected = previewVersion?.id === v.id;
                const menuOpen = versionMenuOpen === v.id;
                return (
                  <div
                    key={v.id}
                    className={[
                      'group relative flex items-stretch border-l-2 transition-colors',
                      isSelected
                        ? 'bg-white/[0.06] border-amber-400/60'
                        : 'border-transparent hover:bg-white/[0.03]',
                    ].join(' ')}
                  >
                    <button
                      onClick={() => setPreviewVersion(v)}
                      className="flex-1 text-left px-5 py-3 min-w-0"
                    >
                      {renamingVersionId === v.id ? (
                        <input
                          autoFocus
                          value={renameLabel}
                          onChange={e => setRenameLabel(e.target.value)}
                          onBlur={() => {
                            if (renameLabel.trim()) {
                              setVersions(prev => {
                                const next = prev.map(ver => ver.id === v.id ? { ...ver, label: renameLabel.trim() } : ver);
                                localStorage.setItem(STORAGE.versions(projectId), JSON.stringify(next));
                                return next;
                              });
                            }
                            setRenamingVersionId(null);
                          }}
                          onKeyDown={e => {
                            if (e.key === 'Enter') e.target.blur();
                            if (e.key === 'Escape') { setRenamingVersionId(null); }
                          }}
                          onClick={e => e.stopPropagation()}
                          className="w-full bg-transparent border-b border-amber-400/40 text-xs font-body text-white/80 outline-none pb-0.5"
                        />
                      ) : (
                        <p className="text-xs font-body text-white/70 truncate">{i === 0 ? 'latest version' : v.label}</p>
                      )}
                      <p className="text-[10px] font-body text-white/25 mt-0.5">{timeStr}</p>
                    </button>

                    {/* Three-dot menu button */}
                    <div className="shrink-0 flex items-center pr-2">
                      <div className="relative">
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            setVersionMenuOpen(menuOpen ? null : v.id);
                          }}
                          className={[
                            'p-1.5 rounded transition-all',
                            menuOpen
                              ? 'opacity-100 text-white/60 bg-white/[0.06]'
                              : 'opacity-0 group-hover:opacity-100 text-white/40 hover:text-white/70 hover:bg-white/[0.06]',
                          ].join(' ')}
                        >
                          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor">
                            <circle cx="6" cy="2" r="1.2"/>
                            <circle cx="6" cy="6" r="1.2"/>
                            <circle cx="6" cy="10" r="1.2"/>
                          </svg>
                        </button>

                        {menuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-40"
                              onClick={() => setVersionMenuOpen(null)}
                            />
                            <div className="absolute right-0 top-full mt-1 z-50 w-36 bg-[#111118] border border-white/[0.08] rounded-lg shadow-xl py-1 overflow-hidden">
                              <button
                                onClick={e => {
                                  e.stopPropagation();
                                  setRenameLabel(i === 0 ? 'latest version' : v.label);
                                  setRenamingVersionId(v.id);
                                  setVersionMenuOpen(null);
                                }}
                                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-body text-white/50 hover:bg-white/[0.04] hover:text-white/70 transition-colors text-left"
                              >
                                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M8.5 1.5l2 2-6 6H2.5v-2l6-6z"/>
                                </svg>
                                rename
                              </button>
                              <button
                                onClick={e => {
                                  e.stopPropagation();
                                  const copy = {
                                    id: Date.now(),
                                    label: `copy of ${i === 0 ? 'latest version' : v.label}`,
                                    content: v.content,
                                    savedAt: new Date().toISOString(),
                                  };
                                  setVersions(prev => {
                                    const next = [prev[0], copy, ...prev.slice(1)].slice(0, 20);
                                    localStorage.setItem(STORAGE.versions(projectId), JSON.stringify(next));
                                    return next;
                                  });
                                  setVersionMenuOpen(null);
                                }}
                                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-body text-white/50 hover:bg-white/[0.04] hover:text-white/70 transition-colors text-left"
                              >
                                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                                  <rect x="4" y="4" width="7" height="7" rx="1"/>
                                  <path d="M1 8V2a1 1 0 011-1h6"/>
                                </svg>
                                make copy
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Preview panel */}
          <div className={[
            'flex-col bg-[#0f0f1a] overflow-hidden flex-1',
            previewVersion ? 'flex' : 'hidden md:flex',
          ].join(' ')}>
            {previewVersion ? (
              <>
                <div className="px-6 py-3 border-b border-white/[0.06] shrink-0 flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Mobile back to version list */}
                    <button
                      onClick={() => setPreviewVersion(null)}
                      className="md:hidden text-white/40 hover:text-white/70 transition-colors shrink-0"
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </button>
                    <span className="text-xs font-body text-white/40 truncate">
                      {previewVersion.label} · {new Date(previewVersion.savedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => { setShowHistory(false); setPreviewVersion(null); }}
                      className="px-3 py-1.5 rounded-full text-xs font-body text-white/40 hover:text-white/60 bg-white/[0.05] hover:bg-white/[0.08] transition-all"
                    >
                      back to latest
                    </button>
                    <button
                      onClick={() => {
                        const segments = computeWordDiff(document, previewVersion.content);
                        setDiffView({ segments, prevDoc: document });
                        setDocument(previewVersion.content);
                        loadIntoEditor(previewVersion.content);
                        setShowHistory(false);
                        setPreviewVersion(null);
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-body bg-amber-400/15 text-amber-400 hover:bg-amber-400/25 transition-all"
                    >
                      restore this version
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto py-8 px-8 scrollbar-hide">
                  <div
                    className="max-w-2xl mx-auto font-body text-[#f0ece4]/80 leading-[1.85] whitespace-pre-wrap text-sm"
                  >
                    {computeWordDiff(document, previewVersion.content).map((seg, i) => (
                      <span
                        key={i}
                        className={
                          seg.type === 'added'
                            ? 'bg-green-500/20 text-green-300 rounded-sm'
                            : seg.type === 'removed'
                              ? 'line-through text-red-400/40 bg-red-500/10 rounded-sm'
                              : ''
                        }
                      >
                        {seg.text}
                      </span>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center">
                <p className="text-white/20 text-sm font-body">select a version to preview</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Refine input */}
      <RefineInputSection
        showUpdateBox={showUpdateBox}
        updateInput={updateInput}
        setUpdateInput={setUpdateInput}
        handleUpdate={handleUpdate}
        isStreaming={isStreaming}
        onClose={() => setShowUpdateBox(false)}
      />

      {/* Original email panel — shown only for email response projects */}
      <EmailPanelSection
        documentType={documentType}
        originalEmail={originalEmail}
        handleOriginalEmailChange={handleOriginalEmailChange}
        emailPanelHeight={emailPanelHeight}
        emailDragRef={emailDragRef}
        emailDragStartYRef={emailDragStartYRef}
        emailDragStartHRef={emailDragStartHRef}
        setEmailPanelHeight={setEmailPanelHeight}
      />

      {/* Document body */}
      <div id="tour-document" ref={docScrollRef} className="flex-1 overflow-y-auto scrollbar-show" style={{ padding: '36px 28px 80px', background: 'var(--ds-bg)', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
        {thinProfileWarning && documentType === 'rewrite' && (
          <div className="mb-4 flex items-start justify-between gap-2 px-3 py-2.5 rounded-xl bg-amber-400/[0.06] border border-amber-400/15">
            <p className="text-[11px] font-body text-amber-400/60 leading-relaxed">
              heads up — your voice profile is still pretty thin. the more you chat with verova on other projects, the better these rewrites will sound.
            </p>
            <button
              onClick={() => setThinProfileWarning(false)}
              className="shrink-0 mt-0.5 text-amber-400/40 hover:text-amber-400/70 transition-colors"
              aria-label="Dismiss"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
              </svg>
            </button>
          </div>
        )}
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
              {documentType === 'email response' ? <>your reply will<br />appear here...</> : <>your story will<br />appear here...</>}
            </p>
            <p className="font-body text-xs text-white/15 mt-4 max-w-[200px] leading-relaxed pointer-events-none">
              {documentType === 'email response' ? 'paste the email above, then chat with verova' : 'keep talking — verova is listening'}
            </p>
            <div className="w-px h-16 bg-gradient-to-t from-transparent to-amber-400/20 mt-6 pointer-events-none" />
          </div>
        ) : (
          <div ref={docContentRef} className="ds-paper relative">

            {/* Profile photo — resume only, draggable */}
            {documentType === 'resume' && showPhotoUpload && (
              <>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
                {profilePhoto ? (
                  <div
                    style={{
                      position: 'absolute',
                      top: photoPosition.y ?? 0,
                      ...(photoPosition.x != null ? { left: photoPosition.x } : { right: 0 }),
                      cursor: isDraggingPhotoRef.current ? 'grabbing' : 'grab',
                      zIndex: 10,
                      userSelect: 'none',
                    }}
                    onMouseDown={handlePhotoDragStart}
                    onTouchStart={handlePhotoTouchStart}
                  >
                    <div className="group relative">
                      <img
                        src={profilePhoto}
                        alt="profile photo"
                        className="w-20 h-20 rounded-full object-cover ring-1 ring-white/[0.12]"
                        draggable={false}
                      />
                      <div className="absolute inset-0 rounded-full bg-[#0a0a0f]/60 opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex flex-col items-center justify-center gap-1.5 pointer-events-none">
                        <span className="text-[8px] font-body text-white/60 uppercase tracking-widest">drag to move</span>
                      </div>
                      {/* Change / remove controls — below the circle */}
                      <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-150 pointer-events-auto" onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}>
                        <button
                          onClick={() => photoInputRef.current?.click()}
                          className="text-[8px] font-body text-white/40 hover:text-white/70 uppercase tracking-widest transition-colors whitespace-nowrap"
                        >
                          change
                        </button>
                        <span className="text-white/20 text-[8px]">·</span>
                        <button
                          onClick={() => {
                            setProfilePhoto(null);
                            if (projectId) { try { localStorage.removeItem(STORAGE.photo(projectId)); } catch {} }
                          }}
                          className="text-[8px] font-body text-red-400/50 hover:text-red-400 uppercase tracking-widest transition-colors"
                        >
                          remove
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => photoInputRef.current?.click()}
                    style={{ position: 'absolute', top: 0, right: 0, zIndex: 10 }}
                    className="w-20 h-20 rounded-full border border-dashed border-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-white/20 hover:text-white/40 hover:border-white/[0.25] transition-all duration-200"
                  >
                    <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
                      <circle cx="10" cy="7.5" r="3.5" stroke="currentColor" strokeWidth="1.2"/>
                      <path d="M2.5 18c0-4 3.4-7 7.5-7s7.5 3 7.5 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/>
                    </svg>
                    <span className="text-[8px] font-body uppercase tracking-widest leading-none">add photo</span>
                  </button>
                )}
              </>
            )}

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
            {(critique || critiqueLoading) && !isStreaming && !!document.trim() && (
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
                  {/* Improve button — ask Verova for targeted questions to reach 10/10 */}
                  {critique && onImproveRequest && (
                    <button
                      onClick={() => onImproveRequest(document, critique, documentType)}
                      title="ask verova to help improve this to a 10/10"
                      className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9px] font-body uppercase tracking-widest bg-amber-400/10 text-amber-400/70 hover:bg-amber-400/20 hover:text-amber-400 transition-all duration-200 border border-amber-400/20"
                    >
                      improve ↑
                    </button>
                  )}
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
                        {/* Information needed */}
                        {critique.informationNeeded?.length > 0 && (
                          <div className="mb-4">
                            <ul className="space-y-1.5">
                              {critique.informationNeeded.map((item, i) => (
                                <li key={i} className="flex gap-2 text-[12.5px] text-white/70 font-body leading-relaxed">
                                  <span className="text-white/40 shrink-0 mt-px">•</span>
                                  {item}
                                </li>
                              ))}
                            </ul>
                          </div>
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
