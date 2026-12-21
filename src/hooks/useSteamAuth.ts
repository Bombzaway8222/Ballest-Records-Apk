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
  invalid_claimed_id: 'Steam returned an invalid player identifier. Please try again.',
  return_to_mismatch:
    'The Steam return URL did not match this app domain. Please sign in again from the main app URL.',
  missing_signed_fields: 'Steam response was missing required signed fields. Please try again.',
  missing_openid_params: 'Steam response was missing required verification parameters. Please try again.',
  steam_http_error: 'Could not reach Steam to verify your sign-in. Please try again in a moment.',
  steam_rejected: 'Steam rejected this sign-in verification. Please try signing in again.',
  verification_failed: 'Steam could not verify your sign-in response. Please try again.',
  popup_blocked: 'Your browser blocked the Steam sign-in window. Please allow popups and try again.',
  server_error: 'Steam sign-in ran into a server error. Please try again.',
  auth_failed: 'Steam sign-in failed. Please try again.',
};

// Module-level dedupe so React StrictMode double-effects never send the same
// OpenID nonce or exchange token to verification twice.
const inFlightAuthByKey = new Map<
  string,
  Promise<{ user?: SteamAuthUser; token?: string; error?: string }>
>();
const completedAuthKeys = new Set<string>();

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

function runOnceByKey(
  key: string,
  task: () => Promise<{ user?: SteamAuthUser; token?: string; error?: string }>,
): Promise<{ user?: SteamAuthUser; token?: string; error?: string }> {
  const existing = inFlightAuthByKey.get(key);
  if (existing) return existing;
  const promise = task().finally(() => {
    inFlightAuthByKey.delete(key);
    completedAuthKeys.add(key);
  });
  inFlightAuthByKey.set(key, promise);
  return promise;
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
  const popupRef = useRef<Window | null>(null);
  const popupTimerRef = useRef<number | null>(null);

  const persistUser = useCallback((next: SteamAuthUser | null) => {
    setUser(next);
    writeStoredProfile(next);
  }, []);

  const clearPopupTimer = useCallback(() => {
    if (popupTimerRef.current !== null) {
      window.clearInterval(popupTimerRef.current);
      popupTimerRef.current = null;
    }
  }, []);

  const exchangeSteamToken = useCallback(
    async (exchangeToken: string): Promise<boolean> => {
      const dedupeKey = `exchange:${exchangeToken}`;
      if (completedAuthKeys.has(dedupeKey)) return false;

      consumeOAuthState();
      const result = await runOnceByKey(dedupeKey, async () => {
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
          return { user: data.user, token: data.token };
        }
        return { error: data?.error || AUTH_ERROR_MESSAGES.verification_failed };
      });

      if (result.user && result.token) {
        authTokenRef.current = result.token;
        const existing = readStoredProfile();
        const mergedSaved = Array.from(
          new Set([
            ...(result.user.savedMapPfids || []),
            ...(existing?.steamId === result.user.steamId ? existing.savedMapPfids : []),
          ]),
        ).slice(0, 100);
        persistUser({ ...result.user, savedMapPfids: mergedSaved });
        setAuthError(null);
        return true;
      }
      if (result.error) {
        setAuthError(result.error);
      }
      return false;
    },
    [persistUser],
  );

  // Listen for same-origin postMessage from Steam sign-in popup (used inside preview iframe).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;
      const payload = event.data as { type?: string; token?: string; error?: string } | null;
      if (!payload || typeof payload.type !== 'string') return;

      if (payload.type === 'STEAM_AUTH_SUCCESS' && typeof payload.token === 'string' && payload.token) {
        clearPopupTimer();
        popupRef.current = null;
        setConnecting(false);
        void exchangeSteamToken(payload.token);
      } else if (payload.type === 'STEAM_AUTH_ERROR') {
        clearPopupTimer();
        popupRef.current = null;
        setConnecting(false);
        const code = typeof payload.error === 'string' ? payload.error : 'auth_failed';
        setAuthError(AUTH_ERROR_MESSAGES[code] || AUTH_ERROR_MESSAGES.auth_failed);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearPopupTimer();
    };
  }, [clearPopupTimer, exchangeSteamToken]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;

    const handleInitialAuth = async () => {
      try {
        const rawSearch = window.location.search;
        const params = new URLSearchParams(rawSearch);
        const isCallbackPath = window.location.pathname.replace(/\/+$/, '') === '/auth/callback';

        // 1. Server callback / Android intent:// redirected back with short-lived cookieless exchange token
        if (params.has('steam_token') || params.has('auth_exchange')) {
          const exchangeToken = params.get('steam_token') || params.get('auth_exchange') || '';

          if (!exchangeToken) {
            cleanAddressBar('/');
            if (!cancelled) setAuthError(AUTH_ERROR_MESSAGES.missing_params);
            return;
          }
          try {
            await exchangeSteamToken(exchangeToken);
          } finally {
            // Only clear URL parameters after the exchange request finishes.
            cleanAddressBar('/');
          }
          return;
        }

        // 2. Direct OpenID query parameters returned to /auth/callback (or root) when SPA intercepts
        if (isCallbackPath || params.has('openid.claimed_id') || params.has('openid.mode')) {
          const openidMode = params.get('openid.mode');
          const steamError = params.get('openid.error') || params.get('error');
          const claimedId = params.get('openid.claimed_id');
          const returnedState = params.get('state');
          const nonce = params.get('openid.response_nonce') || params.get('openid.sig') || rawSearch;
          const dedupeKey = `openid:${nonce}`;

          if (completedAuthKeys.has(dedupeKey)) {
            return;
          }

          if (openidMode === 'cancel') {
            consumeOAuthState();
            cleanAddressBar('/');
            if (!cancelled) setAuthError(AUTH_ERROR_MESSAGES.cancelled);
            return;
          }
          if (steamError || openidMode === 'error') {
            consumeOAuthState();
            cleanAddressBar('/');
            if (!cancelled) {
              setAuthError(
                steamError
                  ? `Steam returned an error: ${steamError}`
                  : AUTH_ERROR_MESSAGES.steam_error,
              );
            }
            return;
          }

          const openidParams: Record<string, string> = {};
          params.forEach((value, key) => {
            if (key.startsWith('openid.')) {
              openidParams[key] = value;
            }
          });

          if (!claimedId || !returnedState || !openidParams['openid.sig'] || !openidParams['openid.return_to']) {
            consumeOAuthState();
            cleanAddressBar('/');
            if (!cancelled) setAuthError(AUTH_ERROR_MESSAGES.missing_params);
            return;
          }

          const savedState = consumeOAuthState();
          if (savedState && savedState !== returnedState) {
            cleanAddressBar('/');
            if (!cancelled) setAuthError(AUTH_ERROR_MESSAGES.invalid_state);
            return;
          }

          try {
            // Send complete, unmodified rawSearch and openid.* params BEFORE cleaning the URL.
            const result = await runOnceByKey(dedupeKey, async () => {
              const res = await fetch('/api/auth/verify', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Requested-With': 'XMLHttpRequest',
                },
                body: JSON.stringify({
                  origin: window.location.origin,
                  state: returnedState,
                  rawSearch,
                  params: openidParams,
                }),
              });
              const ct = res.headers.get('content-type') || '';
              if (!ct.includes('application/json')) {
                return {
                  error:
                    'Steam sign-in verification requires the live backend server. Please try again on the hosted app.',
                };
              }
              const data = (await res.json().catch(() => null)) as {
                authenticated?: boolean;
                user?: SteamAuthUser;
                token?: string;
                error?: string;
              } | null;
              if (res.ok && data?.authenticated && data.user && data.token) {
                return { user: data.user, token: data.token };
              }
              return { error: data?.error || AUTH_ERROR_MESSAGES.verification_failed };
            });

            if (cancelled) return;
            if (result.user && result.token) {
              authTokenRef.current = result.token;
              const existing = readStoredProfile();
              const mergedSaved = Array.from(
                new Set([
                  ...(result.user.savedMapPfids || []),
                  ...(existing?.steamId === result.user.steamId ? existing.savedMapPfids : []),
                ]),
              ).slice(0, 100);
              persistUser({ ...result.user, savedMapPfids: mergedSaved });
              setAuthError(null);
            } else if (result.error) {
              setAuthError(result.error);
            }
          } finally {
            // Clean OpenID query parameters only after verification finishes.
            cleanAddressBar('/');
          }
          return;
        }

        // 3. Friendly error code redirected from server callback HTML
        if (params.has('auth_error')) {
          const code = params.get('auth_error') || 'auth_failed';
          consumeOAuthState();
          params.delete('auth_error');
          const cleanSearch = params.toString();
          window.history.replaceState(
            {},
            '',
            `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
          );
          if (!cancelled) {
            setAuthError(AUTH_ERROR_MESSAGES[code] || AUTH_ERROR_MESSAGES.auth_failed);
          }
          return;
        }

        // 4. Normal launch: hydrate directly from localStorage (no cookie check needed!)
        const cached = readStoredProfile();
        if (cached && !cancelled) {
          setUser(cached);
        }
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : AUTH_ERROR_MESSAGES.auth_failed);
        }
      } finally {
        if (!cancelled) {
          setChecking(false);
        }
      }
    };

    handleInitialAuth();

    return () => {
      cancelled = true;
    };
  }, [exchangeSteamToken, persistUser]);

  const signInWithSteam = useCallback(async () => {
    setAuthError(null);
    setConnecting(true);

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }

    // Open a blank popup synchronously inside the click gesture when running inside an iframe
    // (Steam sends X-Frame-Options: DENY, so top-level iframe navigation is blocked).
    let popup: Window | null = null;
    if (inIframe) {
      popup = window.open('about:blank', 'steam_openid_popup', 'width=640,height=740');
      if (!popup) {
        setConnecting(false);
        setAuthError(AUTH_ERROR_MESSAGES.popup_blocked);
        return;
      }
      popupRef.current = popup;
    }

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

      if (popup && !popup.closed) {
        popup.location.replace(url);
        clearPopupTimer();
        popupTimerRef.current = window.setInterval(() => {
          if (!popupRef.current || popupRef.current.closed) {
            clearPopupTimer();
            popupRef.current = null;
            setConnecting(false);
          }
        }, 500);
        return;
      }

      // Standalone browser / mobile tab / installed PWA: same-window navigation.
      window.location.href = url;
    } catch (err) {
      if (popup && !popup.closed) {
        popup.close();
      }
      popupRef.current = null;
      clearPopupTimer();
      setConnecting(false);
      setAuthError(err instanceof Error ? err.message : 'Steam sign-in failed.');
    }
  }, [clearPopupTimer]);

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
