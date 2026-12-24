"""Standalone direct-from-Steam leaderboard collector for Ballest of Them All (App ID 3339810).

Recreated from will-ness-ai/ballest (tools/steampy_collect.py & tools/steampy_common.py),
writing a clean JSON snapshot at collector/data/snapshot.json with zero database required.

Rate-limit policy (keeps Steam requests tiny — a few thousand/day instead of hundreds of thousands):
  - New Workshop tracks: checked immediately every run (stops as soon as it reaches already-known maps,
    usually 1-2 Steam Web API requests total).
  - Existing Workshop boards, Circuit boards, Events, and player profiles: refreshed at most once
    every 2 hours (FULL_SYNC_INTERVAL_SECONDS), with polite request spacing and a per-run cap on
    moved Workshop boards.

Required environment variables:
  STEAM_REFRESH_TOKEN  — minted once via collector/mint_token.py (Steam CM login)
  STEAM_API_KEY        — Steam Web API key (Workshop catalogue & player names/avatars)

Optional environment variables (for Daily challenge schedule lookup):
  BALLEST_API_KEY      — game developers' Daily API key
  BALLEST_DAILY_URL    — game developers' Daily API URL prefix (date appended)

Usage:
  python collector/steam_collector.py              # smart mode: new tracks always, full sync every 2h
  python collector/steam_collector.py --new-only   # lightweight check for brand-new tracks only
  python collector/steam_collector.py --full       # force reading every Workshop Map board
  python collector/steam_collector.py --circuit-only
"""

from __future__ import annotations

import asyncio
import contextlib
import gzip
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import warnings
from datetime import UTC, datetime
from pathlib import Path

warnings.filterwarnings("ignore")

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boards as b

try:
    import steam
    from steam.protobufs import leaderboards
except ImportError as exc:
    sys.exit(
        f"Missing steamio dependency ({exc}). Install with: pip install -r collector/requirements.txt"
    )

OUT_DIR = Path(__file__).resolve().parent / "data"
SNAPSHOT_PATH = OUT_DIR / "snapshot.json"
SNAPSHOT_GZ_PATH = OUT_DIR / "snapshot.json.gz"
STEAM_API = "https://api.steampowered.com"
REQUEST_TIMEOUT = 60
WORKSHOP_GIVE_UP = 10

# Rate-limiting defaults: stay well under Steam limits while ensuring a 2-hour cron schedule
# never skips a run due to runner jitter or execution duration.
FULL_SYNC_INTERVAL_SECONDS = 90 * 60
WORKSHOP_REQUEST_DELAY_SECONDS = 0.15
CIRCUIT_REQUEST_DELAY_SECONDS = 0.25
PLAYER_LOOKUP_DELAY_SECONDS = 0.5
MAX_MOVED_WORKSHOP_PER_RUN = 400


def _load_env(name: str) -> str:
    return os.environ.get(name, "").strip()


def _parse_iso(ts: str | None) -> float:
    if not ts:
        return 0.0
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()
    except (ValueError, TypeError):
        return 0.0


def _query_files_page(api_key: str, cursor: str) -> dict:
    q = urllib.parse.urlencode(
        {
            "key": api_key,
            "appid": b.APP_ID,
            "query_type": 1,  # RankedByPublicationDate (newest first)
            "numperpage": 100,
            "cursor": cursor,
            "return_metadata": 1,
            "return_playtime_stats": b.WEEK_DAYS,
            "return_vote_data": 1,
        }
    )
    url = f"{STEAM_API}/IPublishedFileService/QueryFiles/v1/?{q}"
    with urllib.request.urlopen(url, timeout=60) as resp:  # noqa: S310 (fixed https Steam API)
        return json.load(resp)["response"]


def _parse_map_item(it: dict) -> dict | None:
    pfid = it.get("publishedfileid")
    if not pfid:
        return None
    try:
        meta = json.loads(it.get("metadata") or "{}")["ballest"]
        board = meta["leaderboard_name_current"]
        medals = [float(t) for t in meta["medal_times_by_index"]]
    except (KeyError, TypeError, ValueError, json.JSONDecodeError):
        return None
    votes = it.get("vote_data") or {}
    return {
        "pfid": str(pfid),
        "title": it.get("title") or meta.get("level_display_name") or str(pfid),
        "creator": meta.get("creator_name", ""),
        "cid": str(it.get("creator") or ""),
        "preview": it.get("preview_url") or "",
        "created": int(it.get("time_created") or 0),
        "medals": medals,
        "board": board,
        "sessions": int(it.get("lifetime_playtime_sessions") or 0),
        "subs": int(it.get("lifetime_subscriptions") or 0),
        "weekPlays": int((it.get("playtime_stats") or {}).get("num_sessions") or 0),
        "votesUp": int(votes.get("votes_up") or 0),
        "votesDown": int(votes.get("votes_down") or 0),
        "voteScore": float(votes.get("score") or 0),
    }


def fetch_workshop_catalogue(
    api_key: str,
    *,
    known_ids: set[str] | None = None,
    stop_when_known: bool = False,
) -> tuple[list[dict], int]:
    """Fetch Workshop maps newest-first.

    When stop_when_known=True, stops as soon as a full page contains only already-known
    pfids (typically 1-2 requests total to detect newly uploaded tracks).
    """
    maps: list[dict] = []
    seen: set[str] = set()
    cursor = "*"
    total = None
    web_calls = 0

    while True:
        resp = _query_files_page(api_key, cursor)
        web_calls += 1
        if total is None:
            total = int(resp.get("total", 0))
        batch = resp.get("publishedfiledetails") or []
        found_new_on_page = False
        for it in batch:
            pfid = str(it.get("publishedfileid") or "")
            if not pfid or pfid in seen:
                continue
            seen.add(pfid)
            if known_ids is None or pfid not in known_ids:
                found_new_on_page = True
            parsed = _parse_map_item(it)
            if parsed:
                maps.append(parsed)
        if stop_when_known and known_ids and not found_new_on_page:
            break
        nxt = resp.get("next_cursor")
        if not batch or not nxt or nxt == cursor or len(seen) >= total:
            break
        cursor = nxt
        time.sleep(0.15)
    return maps, web_calls


def resolve_names(api_key: str, steam_ids: set[str]) -> tuple[dict[str, dict], int]:
    out: dict[str, dict] = {}
    ids = sorted(sid for sid in steam_ids if sid.isdigit() and len(sid) == 17)
    web_calls = 0
    for i in range(0, len(ids), 100):
        chunk = ids[i : i + 100]
        q = urllib.parse.urlencode({"key": api_key, "steamids": ",".join(chunk)})
        url = f"{STEAM_API}/ISteamUser/GetPlayerSummaries/v2/?{q}"
        try:
            with urllib.request.urlopen(url, timeout=30) as resp:  # noqa: S310
                web_calls += 1
                players = json.load(resp).get("response", {}).get("players", [])
            for p in players:
                out[p["steamid"]] = {
                    "persona": p.get("personaname", p["steamid"]),
                    "avatar": p.get("avatarmedium") or p.get("avatarfull") or None,
                    "profileUrl": p.get("profileurl") or f"https://steamcommunity.com/profiles/{p['steamid']}/",
                }
        except Exception as err:
            print(f"  [warn] GetPlayerSummaries chunk failed: {err}")
        if i + 100 < len(ids):
            time.sleep(PLAYER_LOOKUP_DELAY_SECONDS)
    return out, web_calls


def fetch_daily_meta(daily_url: str, daily_key: str, day_str: str) -> dict | None:
    req = urllib.request.Request(  # noqa: S310
        f"{daily_url}{day_str}",
        headers={"BallestAPIKey": daily_key, "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:  # noqa: S310
            body = json.load(resp)
    except (urllib.error.HTTPError, OSError, json.JSONDecodeError):
        return None
    if not isinstance(body, dict) or not body.get("ok") or not body.get("found"):
        return None
    return body.get("challenge") or None


async def _send(client: steam.Client, lock: asyncio.Lock, msg):
    async with lock:
        async with asyncio.timeout(REQUEST_TIMEOUT):
            return await client._state.ws.send_proto_and_wait(msg)  # noqa: SLF001


async def fetch_board(client: steam.Client, lock: asyncio.Lock, lid: int) -> tuple[int, list[dict]]:
    total = None
    entries: list[dict] = []
    start = 1
    while True:
        resp = await _send(
            client,
            lock,
            leaderboards.CMsgClientLbsGetLbEntries(
                leaderboard_id=lid,
                app_id=b.APP_ID,
                range_start=start,
                range_end=start + b.FETCH_WINDOW - 1,
                leaderboard_data_request=0,
                steamids=[],
            ),
        )
        if resp.result != steam.Result.OK:
            raise RuntimeError(f"LBSGetLBEntries failed: {resp.result!r}")
        if total is None:
            total = int(resp.leaderboard_entry_count)
        batch = list(resp.entries)
        for e in batch:
            entries.append(
                {
                    "rank": int(e.global_rank),
                    "steamId": str(e.steam_id_user),
                    "score": int(e.score),
                    "time": b.fmt_time(e.score),
                    "ugcId": str(e.ugc_id or 0),
                }
            )
        if not batch or len(entries) >= total:
            break
        start = len(entries) + 1
    return total or len(entries), entries


async def find_board_id(client: steam.Client, lock: asyncio.Lock, name: str) -> int:
    # Steam requires routing_app_id to resolve Ballest leaderboards by name.
    msg = leaderboards.CMsgClientLbsFindOrCreateLb(
        app_id=b.APP_ID,
        leaderboard_name=name,
        create_if_not_found=False,
    )
    msg.header.routing_app_id = b.APP_ID
    resp = await _send(client, lock, msg)
    if resp.result != steam.Result.OK:
        raise RuntimeError(f"LBSFindOrCreateLB failed: {resp.result!r}")
    return int(resp.leaderboard_id)


async def find_map_board_id(client: steam.Client, lock: asyncio.Lock, board_name: str) -> int:
    lid = await find_board_id(client, lock, board_name)
    if lid:
        return lid
    prefix, sep, name = board_name.partition("_Climb_")
    if sep:
        for candidate in (f"{prefix}{sep} {name}", f"{prefix}{sep}{name} "):
            lid = await find_board_id(client, lock, candidate)
            if lid:
                return lid
    return 0


def load_previous_snapshot() -> dict:
    loaded: list[tuple[float, float, dict]] = []
    for candidate, is_gz in ((SNAPSHOT_PATH, False), (SNAPSHOT_GZ_PATH, True)):
        if not candidate.exists():
            continue
        try:
            mtime = candidate.stat().st_mtime
            if is_gz:
                with gzip.open(candidate, "rt", encoding="utf-8") as fh:
                    data = json.load(fh)
            else:
                data = json.loads(candidate.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                loaded.append((_parse_iso(data.get("fetchedAt")), mtime, data))
        except (OSError, json.JSONDecodeError, EOFError):
            continue
    if not loaded:
        return {}
    loaded.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return loaded[0][2]


def write_snapshot(snapshot: dict, *, use_gzip: bool = False) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(snapshot, separators=(",", ":"))
    if use_gzip:
        tmp = SNAPSHOT_GZ_PATH.with_suffix(".gz.tmp")
        with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as fh:
            fh.write(payload)
        tmp.replace(SNAPSHOT_GZ_PATH)
        if SNAPSHOT_PATH.exists():
            with contextlib.suppress(OSError):
                SNAPSHOT_PATH.unlink()
        size_mb = SNAPSHOT_GZ_PATH.stat().st_size / (1024 * 1024)
        print(f"Wrote gzipped Steam snapshot to {SNAPSHOT_GZ_PATH} ({size_mb:.2f} MB)")
    else:
        tmp = SNAPSHOT_PATH.with_suffix(".json.tmp")
        tmp.write_text(payload, encoding="utf-8")
        tmp.replace(SNAPSHOT_PATH)
        size_mb = SNAPSHOT_PATH.stat().st_size / (1024 * 1024)
        print(f"Wrote Steam snapshot to {SNAPSHOT_PATH} ({size_mb:.2f} MB)")


async def run_collector(
    *,
    full: bool = False,
    circuit_only: bool = False,
    new_only: bool = False,
    use_gzip: bool = False,
    force_sync: bool = False,
) -> None:
    refresh_token = _load_env("STEAM_REFRESH_TOKEN")
    api_key = _load_env("STEAM_API_KEY")
    daily_url = _load_env("BALLEST_DAILY_URL")
    daily_key = _load_env("BALLEST_API_KEY")

    if not refresh_token:
        sys.exit("Missing STEAM_REFRESH_TOKEN. Mint one with collector/mint_token.py.")
    if not api_key and not circuit_only:
        print("No STEAM_API_KEY set — running in --circuit-only mode using STEAM_REFRESH_TOKEN only.")
        circuit_only = True

    prev = load_previous_snapshot()
    prev_maps = {m["pfid"]: m for m in prev.get("workshop", []) if "pfid" in m}
    prev_players = dict(prev.get("players", {}))

    now_dt = datetime.now(UTC)
    now_ts = now_dt.timestamp()
    last_full_ts = _parse_iso(prev.get("lastFullSyncAt") or prev.get("fetchedAt"))
    full_sync_due = (
        full
        or force_sync
        or not prev_maps
        or (now_ts - last_full_ts >= FULL_SYNC_INTERVAL_SECONDS)
    )

    # Smart default: if the last full incremental sync was < 90m ago, only check for new tracks.
    effective_new_only = bool(new_only or (not circuit_only and not full_sync_due))
    if effective_new_only and not new_only and prev_maps:
        mins_left = max(1, int((FULL_SYNC_INTERVAL_SECONDS - (now_ts - last_full_ts)) / 60))
        print(
            f"Last full sync was <90m ago (next full sync in ~{mins_left}m). "
            "Running lightweight new-tracks check only."
        )

    web_calls = 0
    cm_calls = 0

    catalogue: list[dict] = []
    new_maps: list[dict] = []
    if not circuit_only and api_key:
        if effective_new_only and prev_maps:
            print("Checking Steam Web API for newly uploaded Workshop tracks...")
            recent, wc = fetch_workshop_catalogue(
                api_key,
                known_ids=set(prev_maps.keys()),
                stop_when_known=True,
            )
            web_calls += wc
            new_maps = [m for m in recent if m["pfid"] not in prev_maps]
            print(f"  Found {len(new_maps)} new Workshop track(s) in {wc} request(s).")
            if not new_maps:
                # Nothing new and full sync is not due yet — skip Steam CM login and file rewrite!
                print("  No new tracks; keeping existing snapshot untouched.")
                print(f"Steam calls this run: web_api={web_calls}, cm_boards={cm_calls}")
                return
        else:
            print("Fetching Workshop catalogue from Steam Web API...")
            catalogue, wc = fetch_workshop_catalogue(api_key)
            web_calls += wc
            print(f"  Found {len(catalogue)} Workshop maps in {wc} request(s).")

    client = steam.Client()
    lock = asyncio.Lock()
    ready = asyncio.Event()

    @client.event
    async def on_ready():
        ready.set()

    login_err: list[BaseException] = []

    async def _login_steam():
        try:
            async with client:
                await client.login(refresh_token=refresh_token)
        except asyncio.CancelledError:
            raise
        except BaseException as exc:
            login_err.append(exc)
            print(f"  [login error] {type(exc).__name__}: {exc}")

    login_task = asyncio.create_task(_login_steam())
    try:
        for _ in range(180):
            if ready.is_set():
                break
            if login_task.done():
                detail = f" ({login_err[0]})" if login_err else ""
                raise RuntimeError(f"Steam login closed before ready{detail}")
            await asyncio.sleep(0.5)
        if not ready.is_set():
            raise TimeoutError("Timed out waiting for Steam CM login (90s)")
        print("Connected to Steam CM.")

        all_ids: set[str] = set()
        circuit_boards: dict[str, dict] = dict(prev.get("circuit", {}))
        events: dict[str, dict] = dict(prev.get("events", {}))

        if not effective_new_only:
            circuit_boards = {}
            for name, group in b.BOARDS:
                lid = b.LEADERBOARD_IDS[name]
                try:
                    total, rows = await fetch_board(client, lock, lid)
                    cm_calls += 1
                    circuit_boards[name] = {
                        "boardId": name,
                        "group": group,
                        "leaderboardId": lid,
                        "entryCount": total,
                        "rows": rows,
                    }
                    all_ids.update(r["steamId"] for r in rows)
                    print(f"  Circuit {name:30s} total={total:6d} pulled={len(rows)}")
                except Exception as err:
                    print(f"  [warn] Circuit {name} failed: {err}")
                await asyncio.sleep(CIRCUIT_REQUEST_DELAY_SECONDS)

            events = {}
            for name, (lid, title) in b.EVENT_BOARDS.items():
                try:
                    total, rows = await fetch_board(client, lock, lid)
                    cm_calls += 1
                    events[name] = {
                        "boardId": name,
                        "title": title,
                        "leaderboardId": lid,
                        "entryCount": total,
                        "rows": rows,
                    }
                    all_ids.update(r["steamId"] for r in rows)
                    print(f"  Event   {name:30s} total={total:6d} pulled={len(rows)}")
                except Exception as err:
                    print(f"  [warn] Event {name} failed: {err}")
                await asyncio.sleep(CIRCUIT_REQUEST_DELAY_SECONDS)

        workshop_out: list[dict] = list(prev.get("workshop", []))
        if effective_new_only and new_maps:
            new_entries: list[dict] = []
            for item in new_maps:
                lid = None
                rows: list[dict] = []
                entry_count = 0
                try:
                    lid = await find_map_board_id(client, lock, item["board"])
                    cm_calls += 1
                    if lid:
                        entry_count, rows = await fetch_board(client, lock, int(lid))
                        cm_calls += 1
                        all_ids.update(r["steamId"] for r in rows)
                except Exception as err:
                    print(f"  [warn] New map {item['pfid']} failed: {err}")
                if item.get("cid"):
                    all_ids.add(item["cid"])
                new_entries.append({**item, "leaderboardId": lid, "entryCount": entry_count, "rows": rows})
                await asyncio.sleep(WORKSHOP_REQUEST_DELAY_SECONDS)
            workshop_out = new_entries + workshop_out
        elif not circuit_only:
            # Prioritize brand-new maps, missing leaderboard IDs, and most recently played maps
            # while capping moved board refreshes per run to keep Steam traffic gentle.
            needs_refresh: list[str] = []
            for item in catalogue:
                p = prev_maps.get(item["pfid"], {})
                moved = (p.get("sessions"), p.get("subs")) != (item["sessions"], item["subs"])
                if full or not p.get("leaderboardId") or moved:
                    needs_refresh.append(item["pfid"])

            if not full and len(needs_refresh) > MAX_MOVED_WORKSHOP_PER_RUN:
                by_pfid = {m["pfid"]: m for m in catalogue}
                needs_refresh.sort(
                    key=lambda pid: (
                        pid not in prev_maps,
                        by_pfid[pid].get("weekPlays", 0),
                        by_pfid[pid].get("created", 0),
                    ),
                    reverse=True,
                )
                refresh_set = set(needs_refresh[:MAX_MOVED_WORKSHOP_PER_RUN])
                print(
                    f"  Throttling Workshop refreshes to {MAX_MOVED_WORKSHOP_PER_RUN} of "
                    f"{len(needs_refresh)} changed map(s); the rest will update next cycle."
                )
            else:
                refresh_set = set(needs_refresh)

            workshop_out = []
            streak = 0
            for idx, item in enumerate(catalogue, start=1):
                p = prev_maps.get(item["pfid"], {})
                lid = p.get("leaderboardId")
                rows = p.get("rows", [])
                entry_count = p.get("entryCount", 0)
                if item["pfid"] in refresh_set and streak < WORKSHOP_GIVE_UP:
                    try:
                        if not lid:
                            lid = await find_map_board_id(client, lock, item["board"])
                            cm_calls += 1
                        if lid:
                            entry_count, rows = await fetch_board(client, lock, int(lid))
                            cm_calls += 1
                            all_ids.update(r["steamId"] for r in rows)
                        streak = 0
                    except Exception as err:
                        streak += 1
                        print(f"  [warn] Map {item['pfid']} failed: {err}")
                    await asyncio.sleep(WORKSHOP_REQUEST_DELAY_SECONDS)
                if item.get("cid"):
                    all_ids.add(item["cid"])
                workshop_out.append({**item, "leaderboardId": lid, "entryCount": entry_count, "rows": rows})
                if idx % 200 == 0 or idx == len(catalogue):
                    print(f"  Workshop progress: {idx}/{len(catalogue)}")

        daily_out = prev.get("daily")
        if not effective_new_only and daily_url and daily_key:
            today = now_dt.date().isoformat()
            challenge = fetch_daily_meta(daily_url, daily_key, today)
            if challenge:
                lid = int(challenge["leaderboard_id"])
                total, rows = await fetch_board(client, lock, lid)
                cm_calls += 1
                all_ids.update(r["steamId"] for r in rows)
                daily_out = {
                    "date": str(challenge["date"]),
                    "board": str(challenge["leaderboard_name"]),
                    "leaderboardId": lid,
                    "pfid": str(challenge["published_file_id"]),
                    "title": str(challenge["level_display_name"]),
                    "startsAt": str(challenge["starts_at"]),
                    "endsAt": str(challenge["ends_at"]),
                    "entryCount": total,
                    "rows": rows,
                }
                print(f"  Daily   {today:30s} total={total:6d} pulled={len(rows)}")

        missing_ids = all_ids - set(prev_players.keys())
        if missing_ids and api_key:
            print(f"Resolving {len(missing_ids)} new player profile(s) via Steam Web API...")
            resolved, wc = resolve_names(api_key, missing_ids)
            web_calls += wc
            prev_players.update(resolved)
        elif missing_ids:
            print(f"Skipping Web API profile lookup (no STEAM_API_KEY); {len(missing_ids)} IDs kept in snapshot.")

        snapshot = {
            "appId": b.APP_ID,
            "source": "steam-direct",
            "fetchedAt": now_dt.isoformat(),
            "lastNewTrackCheckAt": now_dt.isoformat(),
            "lastFullSyncAt": prev.get("lastFullSyncAt") if effective_new_only else now_dt.isoformat(),
            "circuit": circuit_boards,
            "events": events,
            "workshop": workshop_out,
            "daily": daily_out,
            "players": prev_players,
        }

        write_snapshot(snapshot, use_gzip=use_gzip)
        print(f"Steam calls this run: web_api={web_calls}, cm_boards={cm_calls}")
    finally:
        with contextlib.suppress(BaseException):
            await client.close()
        login_task.cancel()
        with contextlib.suppress(BaseException):
            await login_task


if __name__ == "__main__":
    args = set(sys.argv[1:])
    asyncio.run(
        run_collector(
            full="--full" in args,
            circuit_only="--circuit-only" in args,
            new_only="--new-only" in args,
            use_gzip="--gzip" in args,
            force_sync="--sync" in args,
        )
    )
