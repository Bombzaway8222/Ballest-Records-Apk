import crypto from 'node:crypto';
import type express from 'express';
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
  origin: string;
  expiresAt: number;
}

interface SessionEntry {
  user: SteamUserProfile;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __steamPendingStates?: Map<string, PendingStateEntry>;
  __steamSessions?: Map<string, SessionEntry>;
  __steamSigningSecret?: string;
};

const pendingStates = (globalStore.__steamPendingStates ??= new Map());
const sessions = (globalStore.__steamSessions ??= new Map());

function getSigningSecret(): string {
  const configured = process.env['SESSION_SECRET']?.trim() || process.env['STEAM_API_KEY']?.trim();
  if (configured) return configured;
  if (!globalStore.__steamSigningSecret) {
    globalStore.__steamSigningSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalStore.__steamSigningSecret;
}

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

function getHeaderFirstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return (value[0] || '').split(',')[0].trim();
  return (value || '').split(',')[0].trim();
}

export function isHttpsRequest(req: express.Request): boolean {
  const proto = getHeaderFirstValue(req.headers['x-forwarded-proto']).toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  if (req.secure) return true;
  const host = getHeaderFirstValue(req.headers['x-forwarded-host']) || getHeaderFirstValue(req.headers['host']);
  if (host && !/^localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/i.test(host)) {
    return true;
  }
  return process.env['NODE_ENV'] === 'production';
}

export function deriveRequestOrigin(req: express.Request): string {
  const host =
    getHeaderFirstValue(req.headers['x-forwarded-host']) ||
    getHeaderFirstValue(req.headers['host']);
  if (host) {
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    try {
      return new URL(`${proto}://${host}`).origin;
    } catch {
      // Fall through to configured app URL
    }
  }
  return getExpectedOrigin();
}

/**
 * Resolves the active origin dynamically from the live request (and optionally
 * the client's window.location.origin), only accepting requestedOrigin when it
 * strictly matches the request host or configured APP_URL.
 */
export function resolveRequestOrigin(
  req: express.Request,
  requestedOrigin?: string,
): string {
  const derived = deriveRequestOrigin(req);
  const configured = getExpectedOrigin();
  if (requestedOrigin) {
    try {
      const parsed = new URL(requestedOrigin);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        (parsed.origin === derived || parsed.origin === configured)
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed origin parameter
    }
  }
  return derived;
}

export function isAllowedRequestOrigin(req: express.Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return false;
  const derived = deriveRequestOrigin(req);
  const configured = getExpectedOrigin();
  return originHeader === derived || originHeader === configured;
}

export function setAuthCookie(
  res: express.Response,
  req: express.Request,
  name: string,
  value: string,
  maxAgeSeconds: number,
): void {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    'HttpOnly',
    'SameSite=None',
    'Partitioned',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(
  res: express.Response,
  req: express.Request,
  name: string,
): void {
  setAuthCookie(res, req, name, '', 0);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function signPayload(data: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(data, 'utf8')
    .digest('base64url');
}

function verifySignedPayload<T>(token: string): T | null {
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const signature = token.slice(dotIdx + 1);
  const expected = signPayload(encoded);
  const actualBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function createSteamAuthState(origin: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const id = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(24).toString('hex');
  const nonceHash = sha256Hex(nonce);
  const expiresAt = now + STATE_TTL_MS;

  pendingStates.set(id, { nonceHash, origin, expiresAt });

  const encoded = Buffer.from(
    JSON.stringify({ id, nonceHash, origin, exp: expiresAt }),
    'utf8',
  ).toString('base64url');
  const state = `${encoded}.${signPayload(encoded)}`;
  return { state, nonce };
}

export function consumeSteamAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  currentOrigin: string,
): { valid: boolean; origin: string | null } {
  if (!incomingState || !cookieNonce) {
    return { valid: false, origin: null };
  }

  const parsed = verifySignedPayload<{
    id: string;
    nonceHash: string;
    origin: string;
    exp: number;
  }>(incomingState);

  if (parsed && parsed.exp > Date.now()) {
    const stored = pendingStates.get(parsed.id);
    if (stored) {
      pendingStates.delete(parsed.id); // Single-use when same instance
    }
    if (parsed.origin !== currentOrigin) {
      return { valid: false, origin: null };
    }
    const expectedBuf = Buffer.from(parsed.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    const valid =
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);
    return { valid, origin: valid ? parsed.origin : null };
  }

  return { valid: false, origin: null };
}

export function buildSteamOpenIdUrl(state: string, origin: string): string {
  const safeOrigin = new URL(origin).origin;
  const returnTo = `${safeOrigin}/auth/callback?state=${encodeURIComponent(state)}`;
  const realm = safeOrigin;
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
  expectedOrigin: string,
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
    const expectedReturn = new URL(`${expectedOrigin}/auth/callback`);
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
      Accept: 'text/plain',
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

export function createSignedSessionToken(user: SteamUserProfile): string {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const expiresAt = now + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ user, exp: expiresAt }),
    'utf8',
  ).toString('base64url');
  const token = `${payload}.${signPayload(payload)}`;
  sessions.set(token, { user, expiresAt });
  return token;
}

export function getSteamSession(sessionToken: string | undefined): SteamUserProfile | null {
  if (!sessionToken) return null;

  const entry = sessions.get(sessionToken);
  if (entry) {
    if (entry.expiresAt <= Date.now()) {
      sessions.delete(sessionToken);
      return null;
    }
    return entry.user;
  }

  // Stateless fallback across serverless cold starts / multiple instances
  const verified = verifySignedPayload<{ user: SteamUserProfile; exp: number }>(sessionToken);
  if (!verified || verified.exp <= Date.now() || !verified.user?.steamId) {
    return null;
  }
  return verified.user;
}

export function deleteSteamSession(sessionToken: string | undefined): void {
  if (sessionToken) sessions.delete(sessionToken);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  errorCode = 'auth_failed',
): string {
  if (success) {
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="refresh" content="1;url=/?auth=success" />
    <title>Signed In — Ballest Records</title>
    <style>
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0f17;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box}
      .card{max-width:420px;width:100%;background:#111827;border:1px solid #1f2937;border-radius:16px;padding:24px;text-align:center}
      h1{margin:0 0 8px;font-size:20px}
      p{margin:0 0 20px;font-size:14px;color:#94a3b8;line-height:1.5}
      a{display:inline-block;padding:10px 18px;border-radius:10px;background:#f59e0b;color:#0b0f17;font-weight:600;text-decoration:none;font-size:14px}
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Signed in with Steam</h1>
      <p>Returning you to Ballest Records…</p>
      <a href="/?auth=success">Continue to App</a>
    </main>
    <script>
      window.location.replace('/?auth=success');
    </script>
  </body>
</html>`;
  }

  const safeMsg = escapeHtml(errorMessage || 'Steam sign-in failed. Please try again.');
  const returnHref = `/?auth_error=${encodeURIComponent(errorCode)}`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Steam Sign-In Issue — Ballest Records</title>
    <style>
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0f17;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box}
      .card{max-width:420px;width:100%;background:#111827;border:1px solid #7f1d1d;border-radius:16px;padding:24px;text-align:center}
      h1{margin:0 0 10px;font-size:20px;color:#fecaca}
      p{margin:0 0 22px;font-size:14px;color:#cbd5e1;line-height:1.5}
      a{display:inline-block;padding:11px 20px;border-radius:10px;background:#f59e0b;color:#0b0f17;font-weight:600;text-decoration:none;font-size:14px}
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Steam Sign-In Failed</h1>
      <p>${safeMsg}</p>
      <a href="${escapeHtml(returnHref)}">Return to App</a>
    </main>
  </body>
</html>`;
}
