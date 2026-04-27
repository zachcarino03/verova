import { useCallback, useRef, useState } from 'react';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';

export function useGoogleDrive() {
  const tokenClientRef = useRef(null);
  const tokenRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [driveError, setDriveError] = useState(null);

  const ensureGIS = useCallback(() => {
    return new Promise((resolve) => {
      if (window.google?.accounts?.oauth2) { resolve(); return; }
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = resolve;
      document.head.appendChild(script);
    });
  }, []);

  const getToken = useCallback(() => {
    return new Promise(async (resolve, reject) => {
      const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
      if (!clientId) { reject(new Error('Google client ID not configured')); return; }
      await ensureGIS();
      if (!tokenClientRef.current) {
        tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPE,
          callback: (resp) => {
            if (resp.error) { reject(new Error(resp.error)); return; }
            tokenRef.current = resp.access_token;
            resolve(resp.access_token);
          },
        });
      }
      if (tokenRef.current) { resolve(tokenRef.current); return; }
      tokenClientRef.current.requestAccessToken({ prompt: '' });
    });
  }, [ensureGIS]);

  const saveToDrive = useCallback(async (htmlContent, title) => {
    setSaving(true);
    setSaved(false);
    setDriveError(null);
    try {
      const token = await getToken();
      const boundary = `verova_${Date.now()}`;
      const body = [
        `--${boundary}`,
        'Content-Type: application/json; charset=UTF-8',
        '',
        JSON.stringify({ name: title || 'Verova Document', mimeType: 'application/vnd.google-apps.document' }),
        `--${boundary}`,
        'Content-Type: text/html',
        '',
        htmlContent,
        `--${boundary}--`,
      ].join('\r\n');

      const res = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': `multipart/related; boundary=${boundary}`,
          },
          body,
        }
      );

      if (!res.ok) {
        if (res.status === 401) tokenRef.current = null;
        throw new Error('upload failed');
      }

      setSaved(true);
      setTimeout(() => setSaved(false), 5000);
    } catch (err) {
      if (err.message === 'popup_closed_by_user' || err.message === 'access_denied') return;
      setDriveError('could not save — try again');
      setTimeout(() => setDriveError(null), 4000);
    } finally {
      setSaving(false);
    }
  }, [getToken]);

  return { saveToDrive, saving, saved, driveError };
}
