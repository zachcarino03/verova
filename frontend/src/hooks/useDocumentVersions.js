import { useState, useRef, useCallback, useEffect } from 'react';
import { STORAGE } from '../constants/storage';

export function useDocumentVersions(projectId) {
  const [versions, setVersions] = useState([]);
  const [showHistory, setShowHistory] = useState(false);
  const [previewVersion, setPreviewVersion] = useState(null);
  const [versionMenuOpen, setVersionMenuOpen] = useState(null);
  const [renamingVersionId, setRenamingVersionId] = useState(null);
  const [renameLabel, setRenameLabel] = useState('');
  const [versionToast, setVersionToast] = useState(false);
  const versionToastTimerRef = useRef(null);

  useEffect(() => {
    if (!projectId) return;
    try {
      const saved = localStorage.getItem(STORAGE.versions(projectId));
      if (saved) setVersions(JSON.parse(saved));
    } catch {}
  }, [projectId]);

  const saveVersion = useCallback((text, label) => {
    if (!text?.trim() || !projectId) return;
    const snapshot = { id: Date.now(), label: label || 'version', content: text, savedAt: new Date().toISOString() };
    setVersions(prev => {
      const next = [snapshot, ...prev].slice(0, 20);
      localStorage.setItem(STORAGE.versions(projectId), JSON.stringify(next));
      return next;
    });
    clearTimeout(versionToastTimerRef.current);
    setVersionToast(true);
    versionToastTimerRef.current = setTimeout(() => setVersionToast(false), 3000);
  }, [projectId]);

  const renameVersion = useCallback((id, label) => {
    if (!projectId) return;
    setVersions(prev => {
      const next = prev.map(v => v.id === id ? { ...v, label } : v);
      localStorage.setItem(STORAGE.versions(projectId), JSON.stringify(next));
      return next;
    });
    setRenamingVersionId(null);
    setRenameLabel('');
    setVersionMenuOpen(null);
  }, [projectId]);

  const deleteVersion = useCallback((id) => {
    if (!projectId) return;
    setVersions(prev => {
      const next = prev.filter(v => v.id !== id);
      localStorage.setItem(STORAGE.versions(projectId), JSON.stringify(next));
      return next;
    });
    setVersionMenuOpen(null);
  }, [projectId]);

  const copyVersion = useCallback((v, labelFallback) => {
    if (!projectId) return;
    const copy = {
      id: Date.now(),
      label: `copy of ${labelFallback || v.label}`,
      content: v.content,
      savedAt: new Date().toISOString(),
    };
    setVersions(prev => {
      const next = [prev[0], copy, ...prev.slice(1)].slice(0, 20);
      localStorage.setItem(STORAGE.versions(projectId), JSON.stringify(next));
      return next;
    });
    setVersionMenuOpen(null);
  }, [projectId]);

  return {
    versions,
    showHistory, setShowHistory,
    previewVersion, setPreviewVersion,
    versionMenuOpen, setVersionMenuOpen,
    renamingVersionId, setRenamingVersionId,
    renameLabel, setRenameLabel,
    versionToast, setVersionToast,
    versionToastTimerRef,
    saveVersion,
    renameVersion,
    deleteVersion,
    copyVersion,
  };
}
