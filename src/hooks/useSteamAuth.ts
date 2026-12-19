import { useCallback, useEffect, useState } from 'react';

export interface SteamAuthUser {
  steamId: string;
  persona: string;
  avatar: string | null;
  profileUrl: string;
  authSource: 'steam-web-api' | 'steam-openid';
  signedInAt: string;
  savedMapPfids: string[];
}

const PROFILE_STORAGE_KEY = 'ballest_steam_profile';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  cancelled: 'Steam sign-in was cancelled. No changes were made.',
  steam_error: 'Steam returned an error during sign-in. Please try again.',
  missing_params: 'Steam did not return all required sign-in parameters. Please try again.',
  invalid_state:
    'Your Steam sign-in session expired or cookies were blocked. Please try again.',
  verification_failed: 'Steam could not verify your sign-in response. Please try again.',
  server_error: 'Steam sign-in ran into a server error. Please try again.',
  auth_failed: 'Steam sign-in failed. Please try again.',
};

function readStoredProfile(): SteamAuthUser | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SteamAuthUser>;
    if (
      typeof parsed?.steamId === 'string' &&
      /^\d{17}$/.test(parsed.steamId) &&
      typeof parsed.persona === 'string'
    ) {
      return {
        steamId: parsed.steamId,
        persona: parsed.persona,
        avatar: typeof parsed.avatar === 'string' ? parsed.avatar : null,
        profileUrl:
          typeof parsed.profileUrl === 'string' && /^https:\/\//.test(parsed.profileUrl)
            ? parsed.profileUrl
            : `https://steamcommunity.com/profiles/${parsed.steamId}/`,
        authSource: parsed.authSource === 'steam-web-api' ? 'steam-web-api' : 'steam-openid',
        signedInAt: typeof parsed.signedInAt === 'string' ? parsed.signedInAt : new Date().toISOString(),
        savedMapPfids: Array.isArray(parsed.savedMapPfids)
          ? parsed.savedMapPfids.filter((id): id is string => typeof id === 'string' && /^\d{5,15}$/.test(id))
          : [],
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredProfile(profile: SteamAuthUser | null): void {
  try {
    if (profile) {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } else {
      window.localStorage.removeItem(PROFILE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function isValidSteamLoginUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.origin === 'https://steamcommunity.com' && parsed.pathname === '/openid/login';
  } catch {
    return false;
  }
}

export function useSteamAuth() {
  const [user, setUser] = useState<SteamAuthUser | null>(() =>
    typeof window !== 'undefined' ? readStoredProfile() : null,
  );
  const [checking, setChecking] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { authenticated: boolean; user: SteamAuthUser | null };
        if (data.authenticated && data.user) {
          setUser(data.user);
          writeStoredProfile(data.user);
        } else {
          setUser(null);
          writeStoredProfile(null);
        }
      }
      // On non-JSON responses (static host / offline), keep the cached public profile.
    } catch {
      // Ignore transient network errors during status check and keep cached profile.
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const isCallbackPath = window.location.pathname.replace(/\/+$/, '') === '/auth/callback';

      if (isCallbackPath) {
        const mode = params.get('openid.mode');
        const steamError = params.get('openid.error') || params.get('error');
        if (mode === 'cancel') {
          setAuthError(AUTH_ERROR_MESSAGES.cancelled);
        } else if (steamError || mode === 'error') {
          setAuthError(AUTH_ERROR_MESSAGES.steam_error);
        } else {
          setAuthError(
            'Steam sign-in could not complete because the server callback was missing required parameters.',
          );
        }
        window.history.replaceState({}, '', '/');
      } else if (params.has('auth_error')) {
        const code = params.get('auth_error') || 'auth_failed';
        setAuthError(AUTH_ERROR_MESSAGES[code] || AUTH_ERROR_MESSAGES.auth_failed);
        params.delete('auth_error');
        const cleanSearch = params.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
        );
      } else if (params.get('auth') === 'success') {
        setAuthError(null);
        params.delete('auth');
        const cleanSearch = params.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
        );
      }
    }

    refreshStatus();
  }, [refreshStatus]);

  const signInWithSteam = useCallback(async () => {
    setAuthError(null);
    setConnecting(true);
    try {
      const originParam = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/auth/url?origin=${originParam}`, {
        credentials: 'include',
      });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('Steam sign-in requires the live backend server.');
      }
      const { url } = (await res.json()) as { url: string };
      if (!url || !isValidSteamLoginUrl(url)) {
        throw new Error('Received an invalid Steam sign-in URL.');
      }

      // Full-page same-window redirect works reliably in Android WebView, TWA, and standalone PWAs.
      window.location.href = url;
    } catch (err) {
      setConnecting(false);
      setAuthError(err instanceof Error ? err.message : 'Steam sign-in failed.');
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } finally {
      setUser(null);
      writeStoredProfile(null);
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
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ pfid }),
      });
      if (res.ok) {
        const data = (await res.json()) as { savedMapPfids: string[] };
        setUser((prev) => {
          if (!prev) return prev;
          const next = { ...prev, savedMapPfids: data.savedMapPfids };
          writeStoredProfile(next);
          return next;
        });
      } else if (res.status === 401) {
        setUser(null);
        writeStoredProfile(null);
        setAuthError('Your Steam session expired. Please sign in again to bookmark maps.');
      }
    },
    [user, signInWithSteam],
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
