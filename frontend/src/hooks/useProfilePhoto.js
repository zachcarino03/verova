import { useState, useRef, useCallback, useEffect } from 'react';
import { STORAGE } from '../constants/storage';

export function useProfilePhoto(projectId, documentType) {
  const [profilePhoto, setProfilePhoto] = useState(null);
  const [photoPosition, setPhotoPosition] = useState({ x: null, y: 0 });
  const [photoSide, setPhotoSide] = useState('right');
  const photoInputRef = useRef(null);
  const docContentRef = useRef(null);
  const isDraggingPhotoRef = useRef(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });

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
  }, [projectId, documentType]);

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

  return {
    profilePhoto, setProfilePhoto,
    photoPosition, setPhotoPosition,
    photoSide, setPhotoSide,
    photoInputRef,
    docContentRef,
    isDraggingPhotoRef,
    handlePhotoUpload,
    handlePhotoDragStart,
    handlePhotoTouchStart,
  };
}
