import { useCallback, useEffect, useRef, useState } from 'react';

export interface SteamAuthUser {
  steamId: string;
  persona: string;
  avatar: string | null;
  profileUrl: string;
  authSource: 'steam-web-api' | 'steam-openid';
  signedInAt: string;
  savedMapPfids: string[];
}

function isTrustedOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export function useSteamAuth() {
  const [user, setUser] = useState<SteamAuthUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { authenticated: boolean; user: SteamAuthUser | null };
        setUser(data.authenticated ? data.user : null);
      } else {
        setUser(null);
      }
    } catch {
      // Ignore transient network errors during status check
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(null);
        refreshStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(event.data.error || 'Steam sign-in failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [refreshStatus, stopPolling]);

  const signInWithSteam = useCallback(async () => {
    setAuthError(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include' });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('Steam sign-in requires the live backend server.');
      }
      const { url } = (await res.json()) as { url: string };

      const popup = window.open(url, 'steam_openid_popup', 'width=650,height=700');
      if (!popup) {
        setConnecting(false);
        setAuthError('Please allow popups for this site to sign in with Steam.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await refreshStatus();
      }, 500);
    } catch (err) {
      setConnecting(false);
      setAuthError(err instanceof Error ? err.message : 'Steam sign-in failed.');
    }
  }, [refreshStatus, stopPolling]);

  const signOut = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      setUser(null);
    }
  }, []);

  const toggleSaveMap = useCallback(
    async (pfid: string) => {
      if (!user) {
        signInWithSteam();
        return;
      }
      const res = await fetch('/api/profile/saved-maps', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pfid }),
      });
      if (res.ok) {
        const data = (await res.json()) as { savedMapPfids: string[] };
        setUser((prev) => (prev ? { ...prev, savedMapPfids: data.savedMapPfids } : prev));
      }
    },
    [user, signInWithSteam]
  );

  return {
    user,
    checking,
    connecting,
    authError,
    clearAuthError: () => setAuthError(null),
    signInWithSteam,
    signOut,
    toggleSaveMap,
  };
}
