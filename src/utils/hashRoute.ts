import type { NavSection } from '../components/Sidebar';

export type AppRoute =
  | { kind: 'section'; section: NavSection }
  | { kind: 'map'; pfid: string; returnTo: NavSection }
  | { kind: 'player'; steamId: string; returnTo: NavSection };

export interface ParsedHashState {
  route: AppRoute;
  campaignSlug: string | null;
  comparePair: { a: string | null; b: string | null };
  circuitBoardId: string | null;
}

const SIMPLE_SECTIONS = new Set<NavSection>([
  'overview',
  'maps',
  'circuit',
  'daily',
  'players',
  'compare',
  'campaigns',
  'prefabs',
  'profile',
]);

export function parseHashState(rawHash: string): ParsedHashState {
  const empty: ParsedHashState = {
    route: { kind: 'section', section: 'overview' },
    campaignSlug: null,
    comparePair: { a: null, b: null },
    circuitBoardId: null,
  };

  const cleaned = rawHash.replace(/^#\/?/, '').trim();
  if (!cleaned) return empty;

  const parts = cleaned.split('/').filter(Boolean);
  const head = decodeURIComponent(parts[0] || '').toLowerCase();

  if (head === 'map' && parts[1] && /^\d{5,15}$/.test(parts[1])) {
    return {
      ...empty,
      route: { kind: 'map', pfid: parts[1], returnTo: 'maps' },
    };
  }

  if (head === 'player' && parts[1] && /^\d{17}$/.test(parts[1])) {
    return {
      ...empty,
      route: { kind: 'player', steamId: parts[1], returnTo: 'players' },
    };
  }

  if (head === 'campaigns' || head === 'campaign') {
    const slug = parts[1] ? decodeURIComponent(parts[1]) : null;
    return {
      ...empty,
      route: { kind: 'section', section: 'campaigns' },
      campaignSlug: slug && /^[a-z0-9-]+$/i.test(slug) ? slug : null,
    };
  }

  if (head === 'circuit') {
    const board = parts[1] ? decodeURIComponent(parts[1]) : null;
    return {
      ...empty,
      route: { kind: 'section', section: 'circuit' },
      circuitBoardId: board && /^[A-Za-z0-9_]+$/.test(board) ? board : null,
    };
  }

  if (head === 'compare') {
    const a = parts[1] && /^\d{17}$/.test(parts[1]) ? parts[1] : null;
    const b = parts[2] && /^\d{17}$/.test(parts[2]) ? parts[2] : null;
    return {
      ...empty,
      route: { kind: 'section', section: 'compare' },
      comparePair: { a, b },
    };
  }

  if (SIMPLE_SECTIONS.has(head as NavSection)) {
    return {
      ...empty,
      route: { kind: 'section', section: head as NavSection },
    };
  }

  return empty;
}

export function buildHashUrl(state: {
  route: AppRoute;
  campaignSlug: string | null;
  comparePair: { a: string | null; b: string | null };
  circuitBoardId: string | null;
}): string {
  const { route, campaignSlug, comparePair, circuitBoardId } = state;

  if (route.kind === 'map') {
    return `#/map/${route.pfid}`;
  }
  if (route.kind === 'player') {
    return `#/player/${route.steamId}`;
  }

  switch (route.section) {
    case 'overview':
      return '#/overview';
    case 'campaigns':
      return campaignSlug ? `#/campaigns/${encodeURIComponent(campaignSlug)}` : '#/campaigns';
    case 'circuit':
      return circuitBoardId && circuitBoardId !== 'OverallLeaderboard_EASeason2'
        ? `#/circuit/${encodeURIComponent(circuitBoardId)}`
        : '#/circuit';
    case 'compare':
      if (comparePair.a && comparePair.b) {
        return `#/compare/${comparePair.a}/${comparePair.b}`;
      }
      if (comparePair.a) {
        return `#/compare/${comparePair.a}`;
      }
      if (comparePair.b) {
        return `#/compare/${comparePair.b}`;
      }
      return '#/compare';
    default:
      return `#/${route.section}`;
  }
}
