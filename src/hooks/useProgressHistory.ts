import { useCallback, useEffect, useState } from 'react';
import type { ProgressSnapshotEntry } from '../types/ballest';

const STORAGE_PREFIX = 'ballest_progress_history_v1_';
const MAX_ENTRIES = 30;

function readHistory(steamId: string): ProgressSnapshotEntry[] {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${steamId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (e): e is ProgressSnapshotEntry =>
          e && typeof e.asOf === 'string' && typeof e.wrAll === 'number',
      )
      .slice(-MAX_ENTRIES);
  } catch {
    return [];
  }
}

function writeHistory(steamId: string, entries: ProgressSnapshotEntry[]): void {
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${steamId}`,
      JSON.stringify(entries.slice(-MAX_ENTRIES)),
    );
  } catch {
    // Ignore storage errors
  }
}

function snapshotKey(asOf: string): string {
  // Deduplicate by snapshot timestamp (or calendar day if timestamp is identical)
  return asOf.slice(0, 16);
}

export function useProgressHistory(steamId: string | null | undefined) {
  const [entries, setEntries] = useState<ProgressSnapshotEntry[]>(() =>
    typeof window !== 'undefined' && steamId ? readHistory(steamId) : [],
  );

  useEffect(() => {
    if (!steamId || typeof window === 'undefined') {
      setEntries([]);
      return;
    }
    setEntries(readHistory(steamId));
  }, [steamId]);

  const recordSnapshot = useCallback(
    (entry: ProgressSnapshotEntry) => {
      if (!steamId || !entry.asOf) return;
      const incomingKey = snapshotKey(entry.asOf);
      setEntries((prev) => {
        const current = prev.length > 0 ? prev : readHistory(steamId);
        const existingIdx = current.findIndex((e) => snapshotKey(e.asOf) === incomingKey);
        let next: ProgressSnapshotEntry[];
        if (existingIdx >= 0) {
          const existing = current[existingIdx];
          // Skip redundant state update if values are identical
          if (
            existing.overallRank === entry.overallRank &&
            existing.wrAll === entry.wrAll &&
            existing.authorMedals === entry.authorMedals &&
            existing.podiumAll === entry.podiumAll &&
            existing.mapsFinished === entry.mapsFinished &&
            existing.circuitRuns === entry.circuitRuns &&
            existing.wrRank === entry.wrRank &&
            existing.authorRank === entry.authorRank &&
            existing.podiumRank === entry.podiumRank &&
            existing.activeRank === entry.activeRank
          ) {
            return prev;
          }
          next = current.map((e, i) => (i === existingIdx ? entry : e));
        } else {
          next = [...current, entry]
            .sort((a, b) => a.asOf.localeCompare(b.asOf))
            .slice(-MAX_ENTRIES);
        }
        writeHistory(steamId, next);
        return next;
      });
    },
    [steamId],
  );

  const clearHistory = useCallback(() => {
    if (!steamId) return;
    setEntries([]);
    try {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${steamId}`);
    } catch {
      // Ignore storage errors
    }
  }, [steamId]);

  const latest = entries.length > 0 ? entries[entries.length - 1] : null;
  const previous = entries.length > 1 ? entries[entries.length - 2] : null;

  return { entries, latest, previous, recordSnapshot, clearHistory };
}
