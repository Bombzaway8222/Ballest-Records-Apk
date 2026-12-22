import { useCallback, useEffect, useState } from 'react';
import type { PinnedRival } from '../types/ballest';

const STORAGE_KEY = 'ballest_rivals_v1';
const MAX_RIVALS = 8;

function readRivals(): PinnedRival[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PinnedRival =>
          item &&
          typeof item.steamId === 'string' &&
          /^\d{17}$/.test(item.steamId) &&
          typeof item.persona === 'string',
      )
      .slice(0, MAX_RIVALS)
      .map((item) => ({
        steamId: item.steamId,
        persona: item.persona,
        avatar: typeof item.avatar === 'string' ? item.avatar : null,
        pinnedAt: typeof item.pinnedAt === 'string' ? item.pinnedAt : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

function writeRivals(rivals: PinnedRival[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rivals.slice(0, MAX_RIVALS)));
  } catch {
    // Ignore storage errors (privacy mode / quota)
  }
}

export function useRivals() {
  const [rivals, setRivals] = useState<PinnedRival[]>(() =>
    typeof window !== 'undefined' ? readRivals() : [],
  );

  // Sync across tabs/windows
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setRivals(readRivals());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const isRival = useCallback(
    (steamId: string | null | undefined) =>
      Boolean(steamId && rivals.some((r) => r.steamId === steamId)),
    [rivals],
  );

  const toggleRival = useCallback(
    (player: { steamId: string; persona: string; avatar?: string | null }) => {
      if (!/^\d{17}$/.test(player.steamId)) return;
      setRivals((prev) => {
        const exists = prev.some((r) => r.steamId === player.steamId);
        const next = exists
          ? prev.filter((r) => r.steamId !== player.steamId)
          : [
              {
                steamId: player.steamId,
                persona: player.persona || player.steamId,
                avatar: player.avatar ?? null,
                pinnedAt: new Date().toISOString(),
              },
              ...prev,
            ].slice(0, MAX_RIVALS);
        writeRivals(next);
        return next;
      });
    },
    [],
  );

  const removeRival = useCallback((steamId: string) => {
    setRivals((prev) => {
      const next = prev.filter((r) => r.steamId !== steamId);
      writeRivals(next);
      return next;
    });
  }, []);

  return { rivals, isRival, toggleRival, removeRival, maxRivals: MAX_RIVALS };
}
