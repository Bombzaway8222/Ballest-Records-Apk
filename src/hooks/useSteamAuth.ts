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

const PROFILE_STORAGE_KEY = 'ballest_steam_profile';
const OAUTH_STATE_STORAGE_KEY = 'ballest_steam_oauth_state';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  cancelled: 'Steam sign-in was cancelled. No changes were made.',
  steam_error: 'Steam returned an error during sign-in. Please try again.',
  missing_params: 'Steam did not return all required sign-in parameters. Please try again.',
  invalid_state: 'Your Steam sign-in session expired or did not match this domain. Please try again.',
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
        signedInAt:
          typeof parsed.signedInAt === 'string' ? parsed.signedInAt : new Date().toISOString(),
        savedMapPfids: Array.isArray(parsed.savedMapPfids)
          ? parsed.savedMapPfids.filter(
              (id): id is string => typeof id === 'string' && /^\d{5,15}$/.test(id),
            )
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

function saveOAuthState(state: string): void {
  try {
    window.localStorage.setItem(OAUTH_STATE_STORAGE_KEY, state);
  } catch {
    // Ignore storage errors
  }
}

function consumeOAuthState(): string | null {
  try {
    const value = window.localStorage.getItem(OAUTH_STATE_STORAGE_KEY);
    window.localStorage.removeItem(OAUTH_STATE_STORAGE_KEY);
    return value;
  } catch {
    return null;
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

function cleanAddressBar(targetPath?: string): void {
  const nextPath = targetPath ?? window.location.pathname;
  window.history.replaceState({}, '', `${nextPath}${window.location.hash}`);
}

export function useSteamAuth() {
  const [user, setUser] = useState<SteamAuthUser | null>(() =>
    typeof window !== 'undefined' ? readStoredProfile() : null,
  );
  const [checking, setChecking] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Active Bearer token stays strictly in JS memory (never written to cookies or localStorage).
  const authTokenRef = useRef<string | null>(null);
  const handledCallbackRef = useRef(false);

  const persistUser = useCallback((next: SteamAuthUser | null) => {
    setUser(next);
    writeStoredProfile(next);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || handledCallbackRef.current) return;
    handledCallbackRef.current = true;

    const handleInitialAuth = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const isCallbackPath = window.location.pathname.replace(/\/+$/, '') === '/auth/callback';

        // 1. Server callback redirected back with short-lived cookieless exchange token
        if (params.has('auth_exchange')) {
          const exchangeToken = params.get('auth_exchange') || '';
          cleanAddressBar('/');
          consumeOAuthState();

          if (!exchangeToken) {
            setAuthError(AUTH_ERROR_MESSAGES.missing_params);
            return;
          }

          const res = await fetch('/api/auth/exchange', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({ token: exchangeToken }),
          });
          const data = (await res.json().catch(() => null)) as {
            authenticated?: boolean;
            user?: SteamAuthUser;
            token?: string;
            error?: string;
          } | null;

          if (res.ok && data?.authenticated && data.user && data.token) {
            authTokenRef.current = data.token;
            // Preserve any locally bookmarked maps if the server memory reset
            const existing = readStoredProfile();
            const mergedSaved = Array.from(
              new Set([
                ...(data.user.savedMapPfids || []),
                ...(existing?.steamId === data.user.steamId ? existing.savedMapPfids : []),
              ]),
            ).slice(0, 100);
            persistUser({ ...data.user, savedMapPfids: mergedSaved });
            setAuthError(null);
          } else {
            setAuthError(data?.error || AUTH_ERROR_MESSAGES.verification_failed);
          }
          return;
        }

        // 2. Direct OpenID query parameters returned to /auth/callback (or root) when SPA intercepts
        if (isCallbackPath || params.has('openid.claimed_id') || params.has('openid.mode')) {
          const openidMode = params.get('openid.mode');
          const steamError = params.get('openid.error') || params.get('error');
          const claimedId = params.get('openid.claimed_id');
          const returnedState = params.get('state');
          const savedState = consumeOAuthState();

          const openidParams: Record<string, string> = {};
          params.forEach((value, key) => {
            if (key.startsWith('openid.')) {
              openidParams[key] = value;
            }
          });

          cleanAddressBar('/');

          if (openidMode === 'cancel') {
            setAuthError(AUTH_ERROR_MESSAGES.cancelled);
            return;
          }
          if (steamError || openidMode === 'error') {
            setAuthError(
              steamError
                ? `Steam returned an error: ${steamError}`
                : AUTH_ERROR_MESSAGES.steam_error,
            );
            return;
          }
          if (!claimedId || !returnedState || !openidParams['openid.sig']) {
            setAuthError(AUTH_ERROR_MESSAGES.missing_params);
            return;
          }
          if (savedState && savedState !== returnedState) {
            setAuthError(AUTH_ERROR_MESSAGES.invalid_state);
            return;
          }

          const res = await fetch('/api/auth/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({
              origin: window.location.origin,
              state: returnedState,
              params: openidParams,
            }),
          });
          const ct = res.headers.get('content-type') || '';
          if (!ct.includes('application/json')) {
            setAuthError(
              'Steam sign-in verification requires the live backend server. Please try again on the hosted app.',
            );
            return;
          }
          const data = (await res.json().catch(() => null)) as {
            authenticated?: boolean;
            user?: SteamAuthUser;
            token?: string;
            error?: string;
          } | null;

          if (res.ok && data?.authenticated && data.user && data.token) {
            authTokenRef.current = data.token;
            const existing = readStoredProfile();
            const mergedSaved = Array.from(
              new Set([
                ...(data.user.savedMapPfids || []),
                ...(existing?.steamId === data.user.steamId ? existing.savedMapPfids : []),
              ]),
            ).slice(0, 100);
            persistUser({ ...data.user, savedMapPfids: mergedSaved });
            setAuthError(null);
          } else {
            setAuthError(data?.error || AUTH_ERROR_MESSAGES.verification_failed);
          }
          return;
        }

        // 3. Friendly error code redirected from server callback HTML
        if (params.has('auth_error')) {
          const code = params.get('auth_error') || 'auth_failed';
          setAuthError(AUTH_ERROR_MESSAGES[code] || AUTH_ERROR_MESSAGES.auth_failed);
          consumeOAuthState();
          params.delete('auth_error');
          const cleanSearch = params.toString();
          window.history.replaceState(
            {},
            '',
            `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
          );
          return;
        }

        // 4. Normal launch: hydrate directly from localStorage (no cookie check needed!)
        const cached = readStoredProfile();
        if (cached) {
          setUser(cached);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : AUTH_ERROR_MESSAGES.auth_failed);
      } finally {
        setChecking(false);
      }
    };

    handleInitialAuth();
  }, [persistUser]);

  const signInWithSteam = useCallback(async () => {
    setAuthError(null);
    setConnecting(true);
    try {
      const originParam = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/auth/url?origin=${originParam}`);
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        throw new Error('Steam sign-in requires the live backend server.');
      }
      const { url, state } = (await res.json()) as { url: string; state?: string };
      if (!url || !isValidSteamLoginUrl(url)) {
        throw new Error('Received an invalid Steam sign-in URL.');
      }
      if (state) {
        saveOAuthState(state);
      }

      // Full-page same-window redirect — zero popups, zero cookies required.
      window.location.href = url;
    } catch (err) {
      setConnecting(false);
      setAuthError(err instanceof Error ? err.message : 'Steam sign-in failed.');
    }
  }, []);

  const signOut = useCallback(async () => {
    const token = authTokenRef.current;
    authTokenRef.current = null;
    consumeOAuthState();
    persistUser(null);

    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
        });
      } catch {
        // Ignore network errors during sign-out; local state is already cleared
      }
    }
  }, [persistUser]);

  const toggleSaveMap = useCallback(
    async (pfid: string) => {
      if (!user) {
        signInWithSteam();
        return;
      }
      if (!/^\d{5,15}$/.test(pfid)) return;

      // Always update localStorage immediately so bookmarks work reliably in Android WebView
      const current = user.savedMapPfids || [];
      const exists = current.includes(pfid);
      const optimisticNext = exists
        ? current.filter((id) => id !== pfid)
        : [pfid, ...current].slice(0, 100);
      persistUser({ ...user, savedMapPfids: optimisticNext });

      const token = authTokenRef.current;
      if (!token) return;

      try {
        const res = await fetch('/api/profile/saved-maps', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({ pfid }),
        });
        if (res.ok) {
          const data = (await res.json()) as { savedMapPfids: string[]; token?: string };
          if (data.token) {
            authTokenRef.current = data.token;
          }
          persistUser({ ...user, savedMapPfids: data.savedMapPfids });
        }
      } catch {
        // Keep optimistic localStorage bookmark if offline or server unreachable
      }
    },
    [user, signInWithSteam, persistUser],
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
