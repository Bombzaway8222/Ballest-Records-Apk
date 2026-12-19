/**
 * Ballest of Them All stores leaderboard times in 100,000ths of a second.
 * E.g. 4378800 -> 43.788s ("0:43.788"), 2972317 -> 29.723s.
 */
export function formatTimeScore(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score) || score <= 0) {
    return '—';
  }
  const totalSeconds = score / 100_000;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds - mins * 60;
  if (mins > 0) {
    return `${mins}:${secs.toFixed(3).padStart(6, '0')}`;
  }
  return `${secs.toFixed(3)}s`;
}

/**
 * Formats seconds (e.g. author time or medal threshold) to display time.
 */
export function formatSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return '—';
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  if (mins > 0) {
    return `${mins}:${secs.toFixed(3).padStart(6, '0')}`;
  }
  return `${secs.toFixed(3)}s`;
}

/**
 * Formats gap from leader or previous place.
 */
export function formatDelta(score: number, reference: number | null | undefined, isPoints = false): string {
  if (reference === null || reference === undefined || !Number.isFinite(reference)) {
    return '—';
  }
  const diff = Math.abs(score - reference);
  if (diff === 0) return '0';
  if (isPoints) {
    return `-${diff.toLocaleString()}`;
  }
  const seconds = diff / 100_000;
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds - mins * 60;
    return `+${mins}:${secs.toFixed(3).padStart(6, '0')}`;
  }
  return `+${seconds.toFixed(3)}s`;
}

export function formatPoints(points: number | null | undefined): string {
  if (points === null || points === undefined || !Number.isFinite(points)) return '—';
  return points.toLocaleString();
}

export function formatCompactNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString();
}

/**
 * Deterministic marble hue (0-359) derived from Steam ID string.
 */
export function steamIdToHue(steamId: string): number {
  let hash = 0;
  for (let i = 0; i < steamId.length; i++) {
    hash = (hash * 31 + steamId.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

/**
 * Extracts readable ball material name from Unreal asset path.
 * E.g. "/Game/Art/Materials/Instances/Ball/MI_BallPurpleDark.MI_BallPurpleDark" -> "Purple Dark"
 */
export function formatBallSkin(skin: string | null | undefined): string {
  if (!skin) return 'Standard';
  const lastSegment = skin.split('.').pop() || skin;
  const cleaned = lastSegment
    .replace(/^MI_Ball/i, '')
    .replace(/^MI_/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim();
  return cleaned || 'Standard';
}

export function formatRelativeTimestamp(isoOrSeconds: string | number | null | undefined): string {
  if (!isoOrSeconds) return 'Unknown';
  const date = typeof isoOrSeconds === 'number'
    ? new Date(isoOrSeconds * 1000)
    : new Date(isoOrSeconds);
  if (Number.isNaN(date.getTime())) return String(isoOrSeconds);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatPercentile(rank: number, field: number): string | null {
  if (!Number.isFinite(rank) || !Number.isFinite(field) || rank <= 0 || field <= 0) {
    return null;
  }
  const pct = (rank / field) * 100;
  if (pct <= 0.1) return 'top 0.1%';
  if (pct < 1) return `top ${pct.toFixed(1)}%`;
  if (pct < 10) return `top ${pct.toFixed(1)}%`;
  return `top ${Math.min(100, Math.ceil(pct))}%`;
}

