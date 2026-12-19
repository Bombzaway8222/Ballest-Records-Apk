import crypto from 'node:crypto';
import fs from 'node:fs';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
  fetchPlayersIndex,
  fetchPrefabs,
} from './src/server/ballestScraper.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  buildSteamOpenIdUrl,
  consumeSteamAuthState,
  createSteamAuthState,
  deleteSteamSession,
  fetchSteamUserProfile,
  getSteamSession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSteamSession,
  verifySteamOpenIdAssertion,
} from './src/server/steamAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

const globalSavedStore = globalThis as typeof globalThis & {
  __steamSavedMapsByUser?: Map<string, string[]>;
};
const savedMapsBySteamId: Map<string, string[]> = (globalSavedStore.__steamSavedMapsByUser ??=
  new Map<string, string[]>());

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function parseRefresh(req: express.Request): boolean {
  return req.query.refresh === '1' || req.query.refresh === 'true';
}

app.get('/.well-known/assetlinks.json', (_req, res) => {
  const candidates = [
    path.resolve(__dirname, 'public', '.well-known', 'assetlinks.json'),
    path.resolve(__dirname, 'dist', '.well-known', 'assetlinks.json'),
    path.resolve(__dirname, 'public', 'assets', 'aistudio', 'assetlinks_2848c8da.json'),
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
    const all = await fetchAllMaps(parseRefresh(req));
    const q = String(req.query.q || '').trim().toLowerCase();
    const filter = String(req.query.filter || 'all');
    const sort = String(req.query.sort || 'plays');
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

    if (filter === 'unbeaten') {
      items = items.filter((m) => m.authorBeaten === 0 && m.entryCount > 0);
    } else if (filter === 'tight') {
      items = items.filter((m) => m.gap13 !== null && m.gap13 > 0 && m.entryCount >= 5);
    } else if (filter === 'quiet') {
      items = items.filter((m) => m.entryCount > 0 && m.entryCount <= 10);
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
    const detail = await fetchMapDetail(req.params.pfid, parseRefresh(req));
    res.json(detail);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to fetch map' });
  }
});

app.get('/api/circuit', async (req, res) => {
  try {
    const boardId = String(req.query.board || 'OverallLeaderboard_EASeason2');
    const data = await fetchCircuitBoard(boardId, parseRefresh(req));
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

app.get('/api/prefabs', async (req, res) => {
  try {
    const items = await fetchPrefabs(parseRefresh(req));
    res.json({ total: items.length, items });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch prefabs' });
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

// Steam OpenID 2.0 + Steam Web API Auth Routes
app.get('/api/auth/url', (_req, res) => {
  const { state, nonce } = createSteamAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_OPTIONS,
    maxAge: 10 * 60 * 1000,
  });
  res.json({ url: buildSteamOpenIdUrl(state) });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_OPTIONS);

  if (!consumeSteamAuthState(state, stateNonce)) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Invalid or expired Steam authentication state.'));
    return;
  }

  try {
    const steamId = await verifySteamOpenIdAssertion(req.query as Record<string, unknown>);
    if (!steamId) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Steam OpenID verification was cancelled or invalid.'));
      return;
    }

    const user = await fetchSteamUserProfile(steamId);
    const existingSaved = savedMapsBySteamId.get(steamId) || [];
    user.savedMapPfids = [...existingSaved];

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSteamSession(sessionId, user);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Steam callback error:', err);
    res
      .status(500)
      .type('html')
      .send(renderOAuthCallbackHtml(false, 'Steam sign-in failed. Please try again.'));
  }
});

app.get('/api/auth/status', (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const user = getSteamSession(sid);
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
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSteamSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.post('/api/profile/saved-maps', (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const user = getSteamSession(sid);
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
  res.json({ savedMapPfids: next });
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ballest Records Reader running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
