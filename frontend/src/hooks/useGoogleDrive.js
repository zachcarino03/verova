import { useCallback, useEffect, useRef, useState } from 'react';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';

export function useGoogleDrive() {
  const tokenClientRef = useRef(null);
  const tokenRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [driveError, setDriveError] = useState(null);

  // Preload GIS script and init token client on mount so the OAuth popup
  // fires synchronously within the user-gesture context when Drive is clicked.
  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) return;

    const init = () => {
      if (tokenClientRef.current) return;
      tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: () => {},
      });
    };

    if (window.google?.accounts?.oauth2) {
      init();
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = init;
      document.head.appendChild(script);
    }
  }, []);

  const getToken = useCallback(() => {
    return new Promise((resolve, reject) => {
      const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
      if (!clientId) { reject(new Error('Google client ID not configured')); return; }
      if (!tokenClientRef.current) { reject(new Error('Google sign-in not ready — try again')); return; }

      tokenClientRef.current.callback = (resp) => {
        if (resp.error) { reject(new Error(resp.error)); return; }
        tokenRef.current = resp.access_token;
        resolve(resp.access_token);
      };

      if (tokenRef.current) { resolve(tokenRef.current); return; }
      tokenClientRef.current.requestAccessToken({ prompt: 'select_account' });
    });
  }, []);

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

      const { id } = await res.json();
      window.open(`https://docs.google.com/document/d/${id}/edit`, '_blank');
      setSaved(true);
      setTimeout(() => setSaved(false), 5000);
    } catch (err) {
      const silent = ['popup_closed_by_user', 'access_denied', 'popup_blocked_by_browser'];
      if (silent.includes(err.message)) return;
      setDriveError(err.message || 'could not save — try again');
      setTimeout(() => setDriveError(null), 4000);
    } finally {
      setSaving(false);
    }
  }, [getToken]);

  return { saveToDrive, saving, saved, driveError };
}
