import { useEffect, useMemo, useState } from 'react';
import { Boxes, ExternalLink, Heart, Search, X } from 'lucide-react';
import type { PrefabItem } from '../types/ballest';
import { formatRelativeTimestamp } from '../utils/format';

interface PrefabsViewProps {
  refreshSignal: number;
  onSelectPlayer: (steamId: string) => void;
}

type PrefabSort = 'favorites' | 'newest' | 'pieces' | 'smallest' | 'az';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PrefabsView({ refreshSignal, onSelectPlayer }: PrefabsViewProps) {
  const [items, setItems] = useState<PrefabItem[]>([]);
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState('all');
  const [sort, setSort] = useState<PrefabSort>('favorites');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const qs = refreshSignal > 0 ? '?refresh=1' : '';
    fetch(`/api/prefabs${qs}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json: { items: PrefabItem[] }) => {
        if (active) setItems(json.items || []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load prefabs');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSignal]);

  const tags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const tag of item.tags) {
        const clean = tag.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ tag, count }));
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (selectedTag !== 'all' && !item.tags.some((t) => t.toLowerCase() === selectedTag.toLowerCase())) {
        return false;
      }
      if (q) {
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.uploader.name.toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sort) {
        case 'newest':
          return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
        case 'pieces':
          return b.pieces - a.pieces || b.favorites - a.favorites;
        case 'smallest':
          return a.bytes - b.bytes;
        case 'az':
          return a.name.localeCompare(b.name);
        case 'favorites':
        default:
          return b.favorites - a.favorites || b.pieces - a.pieces;
      }
    });
  }, [items, query, selectedTag, sort]);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <Boxes className="w-5 h-5 text-amber-400 shrink-0" />
            <span>Community Prefabs</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {items.length > 0
              ? `${items.length.toLocaleString()} shared building blocks & kits from the Ballest Records library`
              : 'Shared building blocks, signs, and track kits for map builders'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <a
            href="https://ballestrecords.com/prefabs/make"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 font-medium transition-colors"
          >
            <span>Make Your Own</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://ballestrecords.com/prefabs/new"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-[#111827] text-slate-200 hover:border-slate-500 font-medium transition-colors"
          >
            <span>Upload</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href="https://ballestrecords.com/prefabs/guide"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-[#111827] text-slate-400 hover:text-slate-200 hover:border-slate-600 font-medium transition-colors"
          >
            <span>How-To Guide</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedTag('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              selectedTag === 'all'
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({items.length})
          </button>
          {tags.map(({ tag, count }) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                selectedTag === tag
                  ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                  : 'bg-[#111827] border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {tag} ({count})
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search prefabs or creators..."
              className="w-full h-9 pl-8 pr-7 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500/70"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear prefab search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as PrefabSort)}
            aria-label="Sort prefabs"
            className="h-9 px-3 bg-[#111827] border border-slate-800 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-amber-500/70"
          >
            <option value="favorites">Most Favorited</option>
            <option value="newest">Recently Updated</option>
            <option value="pieces">Most Pieces</option>
            <option value="smallest">Smallest Size</option>
            <option value="az">A to Z</option>
          </select>
        </div>
      </div>

      {error ? (
        <div className="border border-red-900/60 bg-red-950/20 rounded-lg p-6 text-sm text-red-200">
          {error}
        </div>
      ) : loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-40 rounded-lg bg-[#111827] border border-slate-800/80" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800/80 rounded-lg p-10 text-center space-y-3">
          <p className="text-sm text-slate-400">No prefabs match your filters.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSelectedTag('all');
            }}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-800 text-slate-100 hover:bg-slate-700"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <article
              key={item.slug}
              className="bg-[#111827] border border-slate-800/80 hover:border-slate-600 rounded-lg p-4 flex flex-col justify-between gap-3 transition-colors min-w-0"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <a
                    href={`https://ballestrecords.com/prefab/${encodeURIComponent(item.slug)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-display text-base font-bold text-slate-100 hover:text-amber-300 transition-colors leading-snug line-clamp-2"
                  >
                    {item.name}
                  </a>
                  <span
                    className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-amber-400 shrink-0"
                    title={`${item.favorites} favorites`}
                  >
                    <Heart className="w-3.5 h-3.5" />
                    {item.favorites}
                  </span>
                </div>

                <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span>by</span>
                  {item.uploader.isPlayer && item.uploader.steamId ? (
                    <button
                      type="button"
                      onClick={() => onSelectPlayer(item.uploader.steamId)}
                      className="text-slate-200 hover:text-amber-300 font-medium transition-colors"
                    >
                      {item.uploader.name}
                    </button>
                  ) : (
                    <span className="text-slate-300 font-medium">{item.uploader.name}</span>
                  )}
                  <span className="text-slate-600">·</span>
                  <span className="font-mono tabular-nums">{item.pieces.toLocaleString()} pieces</span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono tabular-nums">{formatBytes(item.bytes)}</span>
                </div>

                {item.description && (
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                )}

                {item.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {item.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTag(tag)}
                        className="px-2 py-0.5 text-[10px] font-medium rounded bg-slate-800/80 text-slate-300 hover:text-amber-300 transition-colors"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Updated {formatRelativeTimestamp(item.updatedAt || item.createdAt)}</span>
                <a
                  href={`https://ballestrecords.com/prefab/${encodeURIComponent(item.slug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-medium"
                >
                  <span>Open &amp; Download</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
