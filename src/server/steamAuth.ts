import crypto from 'node:crypto';
import { fetchPlayerDetail } from './ballestScraper.ts';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export interface SteamUserProfile {
  steamId: string;
  persona: string;
  avatar: string | null;
  profileUrl: string;
  authSource: 'steam-web-api' | 'steam-openid';
  signedInAt: string;
  savedMapPfids: string[];
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

interface SessionEntry {
  user: SteamUserProfile;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __steamPendingStates?: Map<string, PendingStateEntry>;
  __steamSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__steamPendingStates ??= new Map());
const sessions = (globalStore.__steamSessions ??= new Map());

export function getAppUrl(): string {
  const vercelHost = process.env['VERCEL_PROJECT_PRODUCTION_URL'] || process.env['VERCEL_URL'];
  const raw =
    process.env['APP_URL'] ||
    (vercelHost ? `https://${vercelHost}` : 'http://localhost:3000');
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  return Boolean(originHeader && originHeader === getExpectedOrigin());
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createSteamAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeSteamAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
}

export function buildSteamOpenIdUrl(state: string): string {
  const returnTo = `${getRedirectUri('/auth/callback')}?state=${encodeURIComponent(state)}`;
  const realm = getAppUrl();
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': returnTo,
    'openid.realm': realm,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  return `https://steamcommunity.com/openid/login?${params.toString()}`;
}

export async function verifySteamOpenIdAssertion(
  query: Record<string, unknown>,
): Promise<string | null> {
  const claimedId = typeof query['openid.claimed_id'] === 'string' ? query['openid.claimed_id'] : '';
  const identity = typeof query['openid.identity'] === 'string' ? query['openid.identity'] : '';
  const returnTo = typeof query['openid.return_to'] === 'string' ? query['openid.return_to'] : '';
  const signed = typeof query['openid.signed'] === 'string' ? query['openid.signed'] : '';

  const idMatch = claimedId.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})\/?$/);
  const identityMatch = identity.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})\/?$/);
  if (!idMatch || !identityMatch || idMatch[1] !== identityMatch[1]) {
    return null;
  }
  const steamId = idMatch[1];

  try {
    const expectedReturn = new URL(getRedirectUri('/auth/callback'));
    const actualReturn = new URL(returnTo);
    const actualPath = actualReturn.pathname.replace(/\/+$/, '');
    const expectedPath = expectedReturn.pathname.replace(/\/+$/, '');
    if (actualReturn.origin !== expectedReturn.origin || actualPath !== expectedPath) {
      return null;
    }
  } catch {
    return null;
  }

  const signedFields = new Set(signed.split(',').map((s) => s.trim()));
  for (const requiredField of ['claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle']) {
    if (!signedFields.has(requiredField)) {
      return null;
    }
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith('openid.') && typeof value === 'string') {
      params.set(key, key === 'openid.mode' ? 'check_authentication' : value);
    }
  }
  if (!params.has('openid.sig') || !params.has('openid.signed')) {
    return null;
  }

  const verifyResp = await fetch('https://steamcommunity.com/openid/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'text/plain',
    },
    body: params.toString(),
    signal: AbortSignal.timeout(10_000),
  });

  if (!verifyResp.ok) return null;
  const body = await verifyResp.text();
  if (!/^is_valid\s*:\s*true$/m.test(body)) {
    return null;
  }
  return steamId;
}

export async function fetchSteamUserProfile(steamId: string): Promise<SteamUserProfile> {
  const apiKey = process.env['STEAM_API_KEY']?.trim();
  const defaultProfileUrl = `https://steamcommunity.com/profiles/${steamId}/`;

  if (apiKey) {
    try {
      const apiUrl = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(apiKey)}&steamids=${encodeURIComponent(steamId)}`;
      const res = await fetch(apiUrl, { signal: AbortSignal.timeout(8_000) });
      if (res.ok) {
        const data = (await res.json()) as {
          response?: {
            players?: Array<{
              steamid: string;
              personaname: string;
              profileurl?: string;
              avatarfull?: string;
              avatarmedium?: string;
            }>;
          };
        };
        const player = data.response?.players?.[0];
        if (player) {
          return {
            steamId,
            persona: player.personaname || steamId,
            avatar: player.avatarfull || player.avatarmedium || null,
            profileUrl: player.profileurl || defaultProfileUrl,
            authSource: 'steam-web-api',
            signedInAt: new Date().toISOString(),
            savedMapPfids: [],
          };
        }
      }
    } catch {
      // Fall back to Steam XML / Ballest player detail if Steam Web API is unreachable
    }
  }

  // Fallback 1: Steam public community XML (no key required)
  try {
    const xmlRes = await fetch(`https://steamcommunity.com/profiles/${steamId}/?xml=1`, {
      headers: { 'User-Agent': 'BallestRecordsReader/1.0' },
      signal: AbortSignal.timeout(8_000),
    });
    if (xmlRes.ok) {
      const xml = await xmlRes.text();
      const nameMatch = xml.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/);
      const avatarMatch = xml.match(/<avatarMedium><!\[CDATA\[([\s\S]*?)\]\]><\/avatarMedium>/);
      if (nameMatch?.[1]) {
        return {
          steamId,
          persona: nameMatch[1].trim(),
          avatar: avatarMatch?.[1]?.trim() || null,
          profileUrl: defaultProfileUrl,
          authSource: 'steam-openid',
          signedInAt: new Date().toISOString(),
          savedMapPfids: [],
        };
      }
    }
  } catch {
    // Fall back to Ballest Records profile lookup
  }

  // Fallback 2: Ballest Records player detail
  try {
    const detail = await fetchPlayerDetail(steamId);
    return {
      steamId,
      persona: detail.persona || steamId,
      avatar: detail.avatar || null,
      profileUrl: detail.profileUrl || defaultProfileUrl,
      authSource: 'steam-openid',
      signedInAt: new Date().toISOString(),
      savedMapPfids: [],
    };
  } catch {
    return {
      steamId,
      persona: steamId,
      avatar: null,
      profileUrl: defaultProfileUrl,
      authSource: 'steam-openid',
      signedInAt: new Date().toISOString(),
      savedMapPfids: [],
    };
  }
}

export function saveSteamSession(sessionId: string, user: SteamUserProfile): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, { user, expiresAt: now + SESSION_TTL_MS });
}

export function getSteamSession(sessionId: string | undefined): SteamUserProfile | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry.user;
}

export function deleteSteamSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Steam authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Steam authentication successful. This window will close automatically.'
    : 'Steam authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Steam Sign-In</title></head>
  <body style="font-family:system-ui,sans-serif;background:#0b0f17;color:#f1f5f9;padding:24px;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
