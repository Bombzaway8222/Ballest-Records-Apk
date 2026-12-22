import fs from 'node:fs';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BALLEST_APP_ID,
  fetchSteamCollection,
  fetchSteamPlayerSummary,
  fetchSteamWorkshopCatalogue,
  hasSteamApiKey,
  resolveSteamVanityUrl,
} from './steamDirect.ts';
import {
  fetchAllMaps,
  fetchCampaignDetail,
  fetchCampaigns,
  fetchCircuitBoard,
  fetchCreators,
  fetchDaily,
  fetchDailyStandings,
  fetchMapDetail,
  fetchOverview,
  fetchPlayerDetail,
  fetchPlayerMedalHunter,
  fetchPlayersIndex,
  fetchPlayerStats,
  getPlayerWorkshopStatusMap,
  getSnapshotStatus,
} from './steamSnapshotStore.ts';
import {
  buildSteamOpenIdUrl,
  consumeExchangeToken,
  consumeSteamAuthState,
  createExchangeToken,
  createSignedSessionToken,
  createSteamAuthState,
  deleteSteamSession,
  extractBearerToken,
  extractRawQueryParams,
  fetchSteamUserProfile,
  getSteamSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackErrorHtml,
  renderOAuthCallbackSuccessHtml,
  resolveRequestOrigin,
  verifySteamOpenIdAssertion,
} from './steamAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');

const globalSavedStore = globalThis as typeof globalThis & {
  __steamSavedMapsByUser?: Map<string, string[]>;
};
const savedMapsBySteamId: Map<string, string[]> = (globalSavedStore.__steamSavedMapsByUser ??=
  new Map<string, string[]>());

export const app = express();
app.set('trust proxy', 1);
app.use(express.json());

function parseRefresh(req: express.Request): boolean {
  return req.query.refresh === '1' || req.query.refresh === 'true';
}

app.get('/.well-known/assetlinks.json', (_req, res) => {
  const candidates = [
    path.resolve(process.cwd(), 'public', '.well-known', 'assetlinks.json'),
    path.resolve(process.cwd(), 'dist', '.well-known', 'assetlinks.json'),
    path.resolve(PROJECT_ROOT, 'public', '.well-known', 'assetlinks.json'),
    path.resolve(PROJECT_ROOT, 'dist', '.well-known', 'assetlinks.json'),
    path.resolve(PROJECT_ROOT, 'public', 'assets', 'aistudio', 'assetlinks_84c8b139.json'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    res.status(404).type('application/json').send('[]');
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(filePath, { dotfiles: 'allow' });
});

app.get('/api/overview', async (req, res) => {
  try {
    const data = await fetchOverview(parseRefresh(req));
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch overview' });
  }
});

app.get('/api/maps', async (req, res) => {
  try {
    const bypass = parseRefresh(req);
    const all = await fetchAllMaps(bypass);
    const q = String(req.query.q || '').trim().toLowerCase();
    const creator = String(req.query.creator || '').trim().toLowerCase();
    const filter = String(req.query.filter || 'all');
    const sort = String(req.query.sort || 'plays');
    const minRuns = Math.max(0, Number(req.query.minRuns || 0));
    const status = String(req.query.status || 'all');
    const rawSteamId = typeof req.query.steamId === 'string' ? req.query.steamId.trim() : '';
    const steamId = /^\d{17}$/.test(rawSteamId) ? rawSteamId : '';
    const randomPick = req.query.random === '1' || req.query.random === 'true';
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 60)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    let items = all;
    if (q) {
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.creator.toLowerCase().includes(q) ||
          m.pfid.includes(q)
      );
    }

    if (creator) {
      items = items.filter((m) => m.creator.toLowerCase().includes(creator));
    }

    if (Number.isFinite(minRuns) && minRuns > 0) {
      items = items.filter((m) => m.entryCount >= minRuns);
    }

    if (filter === 'unbeaten') {
      items = items.filter((m) => m.authorBeaten === 0 && m.entryCount > 0);
    } else if (filter === 'tight') {
      items = items.filter((m) => m.gap13 !== null && m.gap13 > 0 && m.entryCount >= 5);
    } else if (filter === 'quiet') {
      items = items.filter((m) => m.entryCount > 0 && m.entryCount <= 10);
    }

    if (steamId && status !== 'all') {
      const statusMap = getPlayerWorkshopStatusMap(steamId, bypass);
      if (status === 'unplayed') {
        items = items.filter((m) => !statusMap.has(m.pfid));
      } else if (status === 'completed') {
        items = items.filter((m) => statusMap.has(m.pfid));
      } else if (status === 'needAuthor') {
        items = items.filter((m) => {
          const entry = statusMap.get(m.pfid);
          return Boolean(entry && entry.earned !== 'author' && m.author && m.author > 0);
        });
      }
    }

    if (randomPick) {
      if (items.length === 0) {
        res.json({ item: null, total: 0 });
        return;
      }
      const picked = items[Math.floor(Math.random() * items.length)];
      res.json({ item: picked, total: items.length });
      return;
    }

    const sorted = [...items].sort((a, b) => {
      switch (sort) {
        case 'runs':
          return b.entryCount - a.entryCount;
        case 'newest':
          return b.created - a.created;
        case 'tight':
          return (a.gap13 ?? Number.MAX_SAFE_INTEGER) - (b.gap13 ?? Number.MAX_SAFE_INTEGER);
        case 'crowd':
          return (b.crowd ?? 0) - (a.crowd ?? 0);
        case 'plays':
        default:
          return b.sessions - a.sessions;
      }
    });

    res.json({
      total: sorted.length,
      totalCatalog: all.length,
      items: sorted.slice(offset, offset + limit),
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch maps' });
  }
});

app.get('/api/map/:pfid', async (req, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const detail = await fetchMapDetail(req.params.pfid, parseRefresh(req), limit);
    res.json(detail);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to fetch map';
    res.status(msg.includes('Invalid') ? 400 : 404).json({ error: msg });
  }
});

app.get('/api/circuit', async (req, res) => {
  try {
    const boardId = String(req.query.board || 'OverallLeaderboard_EASeason2');
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const data = await fetchCircuitBoard(boardId, parseRefresh(req), limit);
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch circuit board' });
  }
});

app.get('/api/daily', async (req, res) => {
  try {
    const date = req.query.date ? String(req.query.date) : undefined;
    const data = await fetchDaily(date, parseRefresh(req));
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch daily challenge' });
  }
});

app.get('/api/daily/standings', async (req, res) => {
  try {
    const data = await fetchDailyStandings(parseRefresh(req));
    res.json({ total: data.length, players: data });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch daily standings' });
  }
});

app.get('/api/players', async (req, res) => {
  try {
    const data = await fetchPlayersIndex(parseRefresh(req));
    const q = String(req.query.q || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'wrAll');
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
    const offset = Math.max(0, Number(req.query.offset || 0));

    let list = data.players;
    if (q) {
      list = list.filter(
        (p) => p.persona.toLowerCase().includes(q) || p.steamId.includes(q)
      );
    }

    const sorted = [...list].sort((a, b) => {
      switch (sort) {
        case 'wrCircuit':
          return b.wrCircuit - a.wrCircuit || b.podiumCircuit - a.podiumCircuit;
        case 'wrWorkshop':
          return b.wrWorkshop - a.wrWorkshop || b.podiumWorkshop - a.podiumWorkshop;
        case 'podiumAll':
          return b.podiumAll - a.podiumAll || b.wrAll - a.wrAll;
        case 'top5All':
          return b.top5All - a.top5All || b.podiumAll - a.podiumAll;
        case 'mapsFinished':
          return b.mapsFinished - a.mapsFinished || b.wrAll - a.wrAll;
        case 'wrAll':
        default:
          return b.wrAll - a.wrAll || b.podiumAll - a.podiumAll;
      }
    });

    res.json({
      tracks: data.tracks,
      maps: data.maps,
      totalPlayers: data.totalPlayers,
      filteredTotal: sorted.length,
      players: sorted.slice(offset, offset + limit),
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch players' });
  }
});

app.get('/api/player/:steamId/hunter', async (req, res) => {
  try {
    const data = await fetchPlayerMedalHunter(req.params.steamId, parseRefresh(req));
    res.json(data);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to load medal hunter data';
    res.status(msg.includes('Invalid') ? 400 : 404).json({ error: msg });
  }
});

app.get('/api/player/:steamId', async (req, res) => {
  try {
    const detail = await fetchPlayerDetail(req.params.steamId, parseRefresh(req));
    res.json(detail);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch player' });
  }
});

app.get('/api/campaigns', async (req, res) => {
  try {
    const list = await fetchCampaigns(parseRefresh(req));
    res.json({ total: list.length, campaigns: list });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch campaigns' });
  }
});

app.get('/api/campaign/:slug', async (req, res) => {
  try {
    const detail = await fetchCampaignDetail(req.params.slug, parseRefresh(req));
    res.json(detail);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch campaign' });
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    const rawSteamId = typeof req.query.steamId === 'string' ? req.query.steamId.trim() : '';
    const steamId = /^\d{17}$/.test(rawSteamId) ? rawSteamId : undefined;
    const data = await fetchPlayerStats(parseRefresh(req), steamId);
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to load player stats' });
  }
});

app.get('/api/creators', async (req, res) => {
  try {
    const all = await fetchCreators(parseRefresh(req));
    const q = String(req.query.q || '').trim().toLowerCase();
    const sort = String(req.query.sort || 'maps');
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));

    let list = all;
    if (q) {
      list = list.filter(
        (c) => c.persona.toLowerCase().includes(q) || c.steamId.includes(q)
      );
    }

    const sorted = [...list].sort((a, b) => {
      switch (sort) {
        case 'plays':
          return b.totalPlays - a.totalPlays || b.mapsCount - a.mapsCount;
        case 'runs':
          return b.totalRuns - a.totalRuns || b.mapsCount - a.mapsCount;
        case 'newest':
          return b.newestCreated - a.newestCreated;
        case 'maps':
        default:
          return b.mapsCount - a.mapsCount || b.totalPlays - a.totalPlays;
      }
    });

    res.json({
      totalCreators: all.length,
      filteredTotal: sorted.length,
      creators: sorted.slice(0, limit),
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch creators' });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q || q.length < 2) {
      res.json({ maps: [], players: [] });
      return;
    }
    const [maps, playersData] = await Promise.all([
      fetchAllMaps(false),
      fetchPlayersIndex(false),
    ]);
    const matchedMaps = maps
      .filter((m) => m.title.toLowerCase().includes(q) || m.creator.toLowerCase().includes(q) || m.pfid.includes(q))
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 6);
    const matchedPlayers = playersData.players
      .filter((p) => p.persona.toLowerCase().includes(q) || p.steamId.includes(q))
      .sort((a, b) => b.wrAll - a.wrAll || b.mapsFinished - a.mapsFinished)
      .slice(0, 6);
    res.json({ maps: matchedMaps, players: matchedPlayers });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Search failed' });
  }
});

// Direct Steam Web API & Snapshot Status Routes (recreated from will-ness-ai/ballest)
app.get('/api/steam/status', (_req, res) => {
  res.json(getSnapshotStatus());
});

app.get('/api/steam/workshop', async (req, res) => {
  try {
    const items = await fetchSteamWorkshopCatalogue(parseRefresh(req));
    res.json({ appId: BALLEST_APP_ID, total: items.length, items });
  } catch (err) {
    res.status(hasSteamApiKey() ? 502 : 503).json({
      error: err instanceof Error ? err.message : 'Failed to fetch Workshop catalogue from Steam',
    });
  }
});

app.get('/api/steam/collection/:id', async (req, res) => {
  try {
    const itemIds = await fetchSteamCollection(req.params.id);
    res.json({ collectionId: req.params.id, total: itemIds.length, itemIds });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to fetch Steam collection',
    });
  }
});

app.get('/api/steam/player/:steamId', async (req, res) => {
  try {
    const summary = await fetchSteamPlayerSummary(req.params.steamId);
    res.json(summary);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to fetch Steam player summary',
    });
  }
});

app.get('/api/steam/vanity/:name', async (req, res) => {
  try {
    const steamId = await resolveSteamVanityUrl(req.params.name);
    res.json({ vanity: req.params.name, steamId });
  } catch (err) {
    res.status(hasSteamApiKey() ? 404 : 503).json({
      error: err instanceof Error ? err.message : 'Failed to resolve Steam vanity URL',
    });
  }
});

// Cookieless Steam OpenID 2.0 + Steam Web API Auth Routes (Android WebView / TWA compatible)
app.get('/api/auth/url', (req, res) => {
  const requestedOrigin = typeof req.query['origin'] === 'string' ? req.query['origin'] : undefined;
  const origin = resolveRequestOrigin(req, requestedOrigin);
  const state = createSteamAuthState(origin);
  res.json({ url: buildSteamOpenIdUrl(state, origin), state });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const currentOrigin = resolveRequestOrigin(req);
  const rawQuery = req.originalUrl.includes('?')
    ? req.originalUrl.slice(req.originalUrl.indexOf('?') + 1)
    : '';
  const openidParams = extractRawQueryParams(rawQuery, req.query as Record<string, unknown>);
  const rawState = new URLSearchParams(rawQuery).get('state') || undefined;
  const state = rawState || (typeof req.query['state'] === 'string' ? req.query['state'] : undefined);
  const openidMode = openidParams['openid.mode'] || '';
  const openidError = openidParams['openid.error'] || '';

  if (openidMode === 'cancel') {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackErrorHtml('Steam sign-in was cancelled. No changes were made.', 'cancelled', currentOrigin));
    return;
  }

  if (openidMode === 'error' || openidError) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackErrorHtml(
          openidError ? `Steam returned an error: ${openidError}` : 'Steam returned an error during sign-in.',
          'steam_error',
          currentOrigin,
        ),
      );
    return;
  }

  if (
    !state ||
    !openidParams['openid.claimed_id'] ||
    !openidParams['openid.identity'] ||
    !openidParams['openid.sig'] ||
    !openidParams['openid.signed'] ||
    !openidParams['openid.return_to']
  ) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackErrorHtml(
          'Steam did not return all required sign-in parameters. Please return to the app and try signing in again.',
          'missing_params',
          currentOrigin,
        ),
      );
    return;
  }

  const stateResult = consumeSteamAuthState(state, currentOrigin);
  if (!stateResult.valid || !stateResult.origin) {
    res
      .status(400)
      .type('html')
      .send(
        renderOAuthCallbackErrorHtml(
          'Your Steam sign-in session expired or did not match this domain. Please return to the app and try again.',
          'invalid_state',
          currentOrigin,
        ),
      );
    return;
  }

  try {
    const verification = await verifySteamOpenIdAssertion(openidParams, stateResult.origin);
    if (!verification.steamId) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackErrorHtml(
            'Steam could not verify your sign-in response. Please return to the app and try again.',
            verification.reason || 'verification_failed',
            stateResult.origin,
          ),
        );
      return;
    }

    const user = await fetchSteamUserProfile(verification.steamId);
    const existingSaved = savedMapsBySteamId.get(verification.steamId) || [];
    user.savedMapPfids = [...existingSaved];

    const exchangeToken = createExchangeToken(user);
    res.type('html').send(renderOAuthCallbackSuccessHtml(exchangeToken, stateResult.origin));
  } catch (err) {
    console.error('Steam callback error:', err);
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackErrorHtml(
          'Steam sign-in ran into a server error. Please return to the app and try again.',
          'server_error',
          stateResult.origin,
        ),
      );
  }
});

app.post('/api/auth/exchange', (req, res) => {
  const originOk = req.headers.origin
    ? isAllowedRequestOrigin(req)
    : req.headers['x-requested-with'] === 'XMLHttpRequest';
  if (!originOk) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const exchangeToken = typeof req.body?.token === 'string' ? req.body.token : undefined;
  const user = consumeExchangeToken(exchangeToken);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired Steam sign-in token.' });
    return;
  }
  const persistedSaved = savedMapsBySteamId.get(user.steamId);
  if (persistedSaved) {
    user.savedMapPfids = [...persistedSaved];
  }
  const sessionToken = createSignedSessionToken(user);
  res.json({ authenticated: true, user, token: sessionToken });
});

app.post('/api/auth/verify', async (req, res) => {
  const originOk = req.headers.origin
    ? isAllowedRequestOrigin(req)
    : req.headers['x-requested-with'] === 'XMLHttpRequest';
  if (!originOk) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const requestedOrigin = typeof body['origin'] === 'string' ? body['origin'] : undefined;
  const currentOrigin = resolveRequestOrigin(req, requestedOrigin);
  const rawSearch = typeof body['rawSearch'] === 'string' ? body['rawSearch'] : '';
  const fallbackParams = (body['params'] || {}) as Record<string, unknown>;
  const openidParams = extractRawQueryParams(rawSearch, fallbackParams);
  const state =
    (rawSearch ? new URLSearchParams(rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch).get('state') : null) ||
    (typeof body['state'] === 'string' ? body['state'] : undefined);

  const stateResult = consumeSteamAuthState(state, currentOrigin);
  if (!stateResult.valid || !stateResult.origin) {
    res.status(400).json({ error: 'Invalid or expired Steam authentication state.' });
    return;
  }

  try {
    const verification = await verifySteamOpenIdAssertion(openidParams, stateResult.origin);
    if (!verification.steamId) {
      res.status(400).json({ error: 'Steam could not verify your sign-in response.' });
      return;
    }
    const user = await fetchSteamUserProfile(verification.steamId);
    const existingSaved = savedMapsBySteamId.get(verification.steamId) || [];
    user.savedMapPfids = [...existingSaved];
    const sessionToken = createSignedSessionToken(user);
    res.json({ authenticated: true, user, token: sessionToken });
  } catch (err) {
    console.error('Steam verify error:', err);
    res.status(500).json({ error: 'Steam verification failed.' });
  }
});

app.get('/api/auth/status', (req, res) => {
  const token = extractBearerToken(req);
  const user = getSteamSession(token);
  if (!user) {
    res.json({ authenticated: false, user: null });
    return;
  }
  const persistedSaved = savedMapsBySteamId.get(user.steamId);
  if (persistedSaved) {
    user.savedMapPfids = [...persistedSaved];
  }
  res.json({ authenticated: true, user });
});

app.post('/api/auth/logout', (req, res) => {
  const originOk = req.headers.origin
    ? isAllowedRequestOrigin(req)
    : req.headers['x-requested-with'] === 'XMLHttpRequest';
  if (!originOk) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const token = extractBearerToken(req);
  deleteSteamSession(token);
  res.json({ ok: true });
});

app.post('/api/profile/saved-maps', (req, res) => {
  const originOk = req.headers.origin
    ? isAllowedRequestOrigin(req)
    : req.headers['x-requested-with'] === 'XMLHttpRequest';
  if (!originOk) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const token = extractBearerToken(req);
  const user = getSteamSession(token);
  if (!user) {
    res.status(401).json({ error: 'Steam sign-in required' });
    return;
  }
  const pfid = typeof req.body?.pfid === 'string' ? req.body.pfid.trim() : '';
  if (!/^\d{5,15}$/.test(pfid)) {
    res.status(400).json({ error: 'Invalid Workshop map ID' });
    return;
  }
  const current = savedMapsBySteamId.get(user.steamId) || user.savedMapPfids || [];
  const exists = current.includes(pfid);
  const next = exists ? current.filter((id) => id !== pfid) : [pfid, ...current].slice(0, 100);
  savedMapsBySteamId.set(user.steamId, next);
  user.savedMapPfids = next;
  const updatedToken = createSignedSessionToken(user);
  res.json({ savedMapPfids: next, token: updatedToken });
});

export default app;
