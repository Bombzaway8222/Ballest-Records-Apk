import crypto from 'node:crypto';
import type express from 'express';
import { fetchPlayerDetail } from './steamSnapshotStore.ts';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const EXCHANGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const NONCE_GUARD_TTL_MS = 60 * 1000; // 60 seconds dedupe for concurrent/duplicate callback hits
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface SteamUserProfile {
  steamId: string;
  persona: string;
  avatar: string | null;
  profileUrl: string;
  authSource: 'steam-web-api' | 'steam-openid';
  signedInAt: string;
  savedMapPfids: string[];
}

export interface OpenIdVerifyResult {
  steamId: string | null;
  reason?: string;
}

interface PendingEntry {
  origin?: string;
  expiresAt: number;
}

interface SessionEntry {
  user: SteamUserProfile;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __steamPendingStates?: Map<string, PendingEntry>;
  __steamUsedExchanges?: Map<string, number>;
  __steamSessions?: Map<string, SessionEntry>;
  __steamInFlightVerify?: Map<string, Promise<OpenIdVerifyResult>>;
  __steamVerifiedNonces?: Map<string, { steamId: string; expiresAt: number }>;
  __steamSigningSecret?: string;
};

const pendingStates = (globalStore.__steamPendingStates ??= new Map());
const usedExchanges = (globalStore.__steamUsedExchanges ??= new Map());
const sessions = (globalStore.__steamSessions ??= new Map());
const inFlightVerify = (globalStore.__steamInFlightVerify ??= new Map());
const verifiedNonces = (globalStore.__steamVerifiedNonces ??= new Map());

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
  const host =
    getHeaderFirstValue(req.headers['x-forwarded-host']) || getHeaderFirstValue(req.headers['host']);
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

export function extractBearerToken(req: express.Request): string | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return undefined;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token || undefined;
}

export function extractRawQueryParams(
  rawSearch: string,
  fallback?: Record<string, unknown>,
): Record<string, string> {
  const query = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
  const searchParams = new URLSearchParams(query);
  const result: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (key.startsWith('openid.')) {
      result[key] = value;
    }
  }
  if (Object.keys(result).length === 0 && fallback) {
    for (const [key, value] of Object.entries(fallback)) {
      if (key.startsWith('openid.') && typeof value === 'string') {
        result[key] = value;
      }
    }
  }
  return result;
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

export function createSteamAuthState(origin: string): string {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const id = crypto.randomBytes(24).toString('hex');
  const expiresAt = now + STATE_TTL_MS;
  pendingStates.set(id, { origin, expiresAt });

  const encoded = Buffer.from(
    JSON.stringify({ p: 'state', id, origin, exp: expiresAt }),
    'utf8',
  ).toString('base64url');
  return `${encoded}.${signPayload(encoded)}`;
}

export function consumeSteamAuthState(
  incomingState: string | undefined,
  currentOrigin: string,
): { valid: boolean; origin: string | null; stateId: string | null } {
  if (!incomingState) {
    return { valid: false, origin: null, stateId: null };
  }

  const parsed = verifySignedPayload<{
    p?: string;
    id: string;
    origin: string;
    exp: number;
  }>(incomingState);

  if (!parsed || parsed.p !== 'state' || parsed.exp <= Date.now()) {
    return { valid: false, origin: null, stateId: null };
  }

  if (parsed.origin !== currentOrigin) {
    return { valid: false, origin: null, stateId: null };
  }

  const stored = pendingStates.get(parsed.id);
  if (stored) {
    pendingStates.delete(parsed.id);
  }

  return { valid: true, origin: parsed.origin, stateId: parsed.id };
}

export function buildSteamOpenIdUrl(state: string, origin: string): string {
  const safeOrigin = new URL(origin).origin;
  const returnTo = `${safeOrigin}/auth/callback?state=${encodeURIComponent(state)}`;
  const realm = `${safeOrigin}/`;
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
): Promise<OpenIdVerifyResult> {
  const claimedId = typeof query['openid.claimed_id'] === 'string' ? query['openid.claimed_id'] : '';
  const identity = typeof query['openid.identity'] === 'string' ? query['openid.identity'] : '';
  const returnTo = typeof query['openid.return_to'] === 'string' ? query['openid.return_to'] : '';
  const signed = typeof query['openid.signed'] === 'string' ? query['openid.signed'] : '';
  const sig = typeof query['openid.sig'] === 'string' ? query['openid.sig'] : '';
  const nonce = typeof query['openid.response_nonce'] === 'string' ? query['openid.response_nonce'] : '';
  const assocHandle = typeof query['openid.assoc_handle'] === 'string' ? query['openid.assoc_handle'] : '';

  const idMatch = claimedId.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})\/?$/);
  const identityMatch = identity.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})\/?$/);
  if (!idMatch || !identityMatch || idMatch[1] !== identityMatch[1]) {
    console.warn('Steam OpenID verify rejected: invalid_claimed_id');
    return { steamId: null, reason: 'invalid_claimed_id' };
  }
  const steamId = idMatch[1];

  try {
    const expectedReturn = new URL(`${expectedOrigin}/auth/callback`);
    const actualReturn = new URL(returnTo);
    const actualPath = actualReturn.pathname.replace(/\/+$/, '');
    const expectedPath = expectedReturn.pathname.replace(/\/+$/, '');
    if (
      actualReturn.origin !== expectedReturn.origin ||
      actualPath !== expectedPath
    ) {
      console.warn('Steam OpenID verify rejected: return_to_mismatch', {
        expectedOrigin: expectedReturn.origin,
        actualOrigin: actualReturn.origin,
        expectedPath,
        actualPath,
      });
      return { steamId: null, reason: 'return_to_mismatch' };
    }
  } catch {
    console.warn('Steam OpenID verify rejected: malformed_return_to');
    return { steamId: null, reason: 'malformed_return_to' };
  }

  const signedFields = new Set(signed.split(',').map((s) => s.trim()).filter(Boolean));
  for (const requiredField of ['claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle']) {
    if (!signedFields.has(requiredField)) {
      console.warn('Steam OpenID verify rejected: missing_signed_field', requiredField);
      return { steamId: null, reason: 'missing_signed_fields' };
    }
  }

  if (!sig || !signed || !nonce || !assocHandle) {
    console.warn('Steam OpenID verify rejected: missing_openid_params');
    return { steamId: null, reason: 'missing_openid_params' };
  }

  // Prevent double-verification with the same OpenID nonce (Steam invalidates it after the first check).
  const now = Date.now();
  for (const [k, entry] of verifiedNonces.entries()) {
    if (entry.expiresAt <= now) verifiedNonces.delete(k);
  }
  const existingVerified = verifiedNonces.get(nonce);
  if (existingVerified && existingVerified.steamId === steamId) {
    return { steamId: existingVerified.steamId };
  }
  const inflight = inFlightVerify.get(nonce);
  if (inflight) {
    return inflight;
  }

  const verifyPromise = (async (): Promise<OpenIdVerifyResult> => {
    // Forward every openid.* parameter verbatim, overriding only openid.mode to check_authentication.
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key.startsWith('openid.') && key !== 'openid.mode' && typeof value === 'string') {
        params.set(key, value);
      }
    }
    if (!params.has('openid.ns')) {
      params.set('openid.ns', 'http://specs.openid.net/auth/2.0');
    }
    params.set('openid.mode', 'check_authentication');

    const verifyResp = await fetch('https://steamcommunity.com/openid/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
        Accept: 'text/plain',
      },
      body: params.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!verifyResp.ok) {
      console.warn('Steam OpenID verify rejected: steam_http', verifyResp.status);
      return { steamId: null, reason: 'steam_http_error' };
    }

    const body = await verifyResp.text();
    const lines = body.replace(/\r\n/g, '\n').split('\n');
    const isValid = lines.some((line) => /^is_valid\s*:\s*true$/i.test(line.trim()));
    if (!isValid) {
      console.warn('Steam OpenID verify rejected: is_valid_false');
      return { steamId: null, reason: 'steam_rejected' };
    }

    verifiedNonces.set(nonce, { steamId, expiresAt: Date.now() + NONCE_GUARD_TTL_MS });
    return { steamId };
  })();

  inFlightVerify.set(nonce, verifyPromise);
  try {
    return await verifyPromise;
  } finally {
    inFlightVerify.delete(nonce);
  }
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
    // Fall back to local Steam snapshot profile lookup
  }

  // Fallback 2: Local Steam snapshot player detail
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

export function createExchangeToken(user: SteamUserProfile): string {
  const jti = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + EXCHANGE_TTL_MS;
  const encoded = Buffer.from(
    JSON.stringify({ p: 'exchange', jti, user, exp }),
    'utf8',
  ).toString('base64url');
  return `${encoded}.${signPayload(encoded)}`;
}

export function consumeExchangeToken(token: string | undefined): SteamUserProfile | null {
  if (!token) return null;
  const now = Date.now();
  for (const [k, exp] of usedExchanges.entries()) {
    if (exp <= now) usedExchanges.delete(k);
  }

  const parsed = verifySignedPayload<{
    p?: string;
    jti: string;
    user: SteamUserProfile;
    exp: number;
  }>(token);

  if (!parsed || parsed.p !== 'exchange' || parsed.exp <= now || !parsed.user?.steamId) {
    return null;
  }
  if (usedExchanges.has(parsed.jti)) {
    return null;
  }
  usedExchanges.set(parsed.jti, parsed.exp);
  return parsed.user;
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
    JSON.stringify({ p: 'session', user, exp: expiresAt }),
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

  const verified = verifySignedPayload<{ p?: string; user: SteamUserProfile; exp: number }>(
    sessionToken,
  );
  if (!verified || verified.p !== 'session' || verified.exp <= Date.now() || !verified.user?.steamId) {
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

export const ANDROID_APP_PACKAGE = 'co.median.android.abdrloz';

export function renderOAuthCallbackSuccessHtml(
  exchangeToken: string,
  appOrigin: string,
): string {
  const safeOrigin = new URL(appOrigin).origin;
  const host = new URL(safeOrigin).host;
  const encodedToken = encodeURIComponent(exchangeToken);
  const webRedirectUrl = `/?steam_token=${encodedToken}`;
  const fullWebUrl = `${safeOrigin}${webRedirectUrl}`;
  const intentUrl = `intent://${host}/?steam_token=${encodedToken}#Intent;scheme=https;package=${ANDROID_APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent(fullWebUrl)};end`;

  const safeWebHref = escapeHtml(webRedirectUrl);
  const safeIntentHref = escapeHtml(intentUrl);
  const safeWebJs = JSON.stringify(webRedirectUrl).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>Signed In — Ballest Records</title>
    <style>
      *{box-sizing:border-box}
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0f17;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:24px}
      .overlay{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at top,#1e293b 0%,#0b0f17 65%);padding:24px}
      .card{max-width:420px;width:100%;background:#111827;border:1px solid #334155;border-radius:20px;padding:32px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.55)}
      .badge{width:56px;height:56px;margin:0 auto 16px;border-radius:999px;background:rgba(16,185,129,0.16);border:1px solid rgba(16,185,129,0.4);display:flex;align-items:center;justify-content:center;color:#34d399;font-size:28px;font-weight:700}
      h1{margin:0 0 8px;font-size:24px;letter-spacing:-0.01em}
      p{margin:0 0 26px;font-size:15px;color:#94a3b8;line-height:1.5}
      .actions{display:flex;flex-direction:column;gap:14px;align-items:center}
      .btn-primary{display:block;width:100%;padding:18px 22px;border-radius:14px;background:#f59e0b;color:#0b0f17;font-weight:800;text-decoration:none;font-size:17px;letter-spacing:0.01em;box-shadow:0 8px 24px rgba(245,158,11,0.3)}
      .btn-primary:active{transform:scale(0.98)}
      .btn-secondary{display:inline-block;padding:10px 18px;border-radius:10px;color:#cbd5e1;font-weight:500;text-decoration:underline;text-underline-offset:3px;font-size:14px}
    </style>
  </head>
  <body>
    <main class="overlay">
      <div class="card">
        <div class="badge" aria-hidden="true">&#10003;</div>
        <h1>Signed in with Steam</h1>
        <p id="status-text">Returning you to Ballest Records…</p>
        <div class="actions">
          <a id="open-app-btn" class="btn-primary" href="${safeIntentHref}" style="display:none">Tap to Return to App</a>
          <a id="continue-web-btn" class="btn-secondary" href="${safeWebHref}">Continue in Browser</a>
        </div>
      </div>
    </main>
    <script>
      (function () {
        var webUrl = ${safeWebJs};
        var ua = navigator.userAgent || '';
        var isAndroid = /Android/i.test(ua);
        var isStandalone = Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
        var isWebView = /; wv\\)/i.test(ua) || Boolean(window.navigator.standalone);
        var isAndroidMobileChrome = isAndroid && !isStandalone && !isWebView;

        if (isAndroidMobileChrome) {
          var appBtn = document.getElementById('open-app-btn');
          var statusEl = document.getElementById('status-text');
          if (appBtn) appBtn.style.display = 'block';
          if (statusEl) statusEl.textContent = 'Your Steam login is verified. Tap below to open the Ballest Records app.';
        } else {
          window.location.replace(webUrl);
        }
      })();
    </script>
  </body>
</html>`;
}

export function renderOAuthCallbackErrorHtml(
  errorMessage: string,
  errorCode = 'auth_failed',
): string {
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
