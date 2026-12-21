"""Standalone direct-from-Steam leaderboard collector for Ballest of Them All (App ID 3339810).

Recreated from will-ness-ai/ballest (tools/steampy_collect.py & tools/steampy_common.py),
writing a clean JSON snapshot at collector/data/snapshot.json with zero database required.

Required environment variables:
  STEAM_REFRESH_TOKEN  — minted once via collector/mint_token.py (Steam CM login)
  STEAM_API_KEY        — Steam Web API key (Workshop catalogue & player names/avatars)

Optional environment variables (for Daily challenge schedule lookup):
  BALLEST_API_KEY      — game developers' Daily API key
  BALLEST_DAILY_URL    — game developers' Daily API URL prefix (date appended)

Usage:
  python collector/steam_collector.py          # incremental Workshop + full Circuit/Events
  python collector/steam_collector.py --full   # force reading every Workshop Map board
  python collector/steam_collector.py --circuit-only
"""

from __future__ import annotations

import asyncio
import contextlib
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
STEAM_API = "https://api.steampowered.com"
REQUEST_TIMEOUT = 60
WORKSHOP_GIVE_UP = 10


def _load_env(name: str) -> str:
    return os.environ.get(name, "").strip()


def _query_files_page(api_key: str, cursor: str) -> dict:
    q = urllib.parse.urlencode(
        {
            "key": api_key,
            "appid": b.APP_ID,
            "query_type": 1,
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


def fetch_workshop_catalogue(api_key: str) -> list[dict]:
    maps: list[dict] = []
    seen: set[str] = set()
    cursor = "*"
    total = None
    while True:
        resp = _query_files_page(api_key, cursor)
        if total is None:
            total = int(resp.get("total", 0))
        batch = resp.get("publishedfiledetails") or []
        for it in batch:
            pfid = it.get("publishedfileid")
            if not pfid or pfid in seen:
                continue
            seen.add(pfid)
            try:
                meta = json.loads(it.get("metadata") or "{}")["ballest"]
                board = meta["leaderboard_name_current"]
                medals = [float(t) for t in meta["medal_times_by_index"]]
            except (KeyError, TypeError, ValueError, json.JSONDecodeError):
                continue
            votes = it.get("vote_data") or {}
            maps.append(
                {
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
            )
        nxt = resp.get("next_cursor")
        if not batch or not nxt or nxt == cursor or len(seen) >= total:
            break
        cursor = nxt
    return maps


def resolve_names(api_key: str, steam_ids: set[str]) -> dict[str, dict]:
    out: dict[str, dict] = {}
    ids = sorted(sid for sid in steam_ids if sid.isdigit() and len(sid) == 17)
    for i in range(0, len(ids), 100):
        chunk = ids[i : i + 100]
        q = urllib.parse.urlencode({"key": api_key, "steamids": ",".join(chunk)})
        url = f"{STEAM_API}/ISteamUser/GetPlayerSummaries/v2/?{q}"
        try:
            with urllib.request.urlopen(url, timeout=30) as resp:  # noqa: S310
                players = json.load(resp).get("response", {}).get("players", [])
            for p in players:
                out[p["steamid"]] = {
                    "persona": p.get("personaname", p["steamid"]),
                    "avatar": p.get("avatarmedium") or p.get("avatarfull") or None,
                    "profileUrl": p.get("profileurl") or f"https://steamcommunity.com/profiles/{p['steamid']}/",
                }
        except Exception as err:
            print(f"  [warn] GetPlayerSummaries chunk failed: {err}")
        time.sleep(0.25)
    return out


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
    if not SNAPSHOT_PATH.exists():
        return {}
    try:
        return json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


async def run_collector(*, full: bool = False, circuit_only: bool = False) -> None:
    refresh_token = _load_env("STEAM_REFRESH_TOKEN")
    api_key = _load_env("STEAM_API_KEY")
    daily_url = _load_env("BALLEST_DAILY_URL")
    daily_key = _load_env("BALLEST_API_KEY")

    if not refresh_token:
        sys.exit("Missing STEAM_REFRESH_TOKEN. Mint one with collector/mint_token.py.")
    if not api_key:
        sys.exit("Missing STEAM_API_KEY.")

    prev = load_previous_snapshot()
    prev_maps = {m["pfid"]: m for m in prev.get("workshop", []) if "pfid" in m}
    prev_players = dict(prev.get("players", {}))

    catalogue: list[dict] = []
    if not circuit_only:
        print("Fetching Workshop catalogue from Steam Web API...")
        catalogue = fetch_workshop_catalogue(api_key)
        print(f"  Found {len(catalogue)} Workshop maps.")

    client = steam.Client()
    lock = asyncio.Lock()
    ready = asyncio.Event()

    @client.event
    async def on_ready():
        ready.set()

    login_task = asyncio.create_task(client.start(refresh_token=refresh_token))
    try:
        await asyncio.wait_for(ready.wait(), timeout=90)
        print("Connected to Steam CM.")

        all_ids: set[str] = set()
        circuit_boards: dict[str, dict] = {}
        for name, group in b.BOARDS:
            lid = b.LEADERBOARD_IDS[name]
            try:
                total, rows = await fetch_board(client, lock, lid)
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

        events: dict[str, dict] = {}
        for name, (lid, title) in b.EVENT_BOARDS.items():
            try:
                total, rows = await fetch_board(client, lock, lid)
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

        workshop_out: list[dict] = []
        if not circuit_only:
            streak = 0
            for item in catalogue:
                p = prev_maps.get(item["pfid"], {})
                moved = (p.get("sessions"), p.get("subs")) != (item["sessions"], item["subs"])
                lid = p.get("leaderboardId")
                rows = p.get("rows", [])
                entry_count = p.get("entryCount", 0)
                if (full or moved or not lid) and streak < WORKSHOP_GIVE_UP:
                    try:
                        if not lid:
                            lid = await find_map_board_id(client, lock, item["board"])
                        if lid:
                            entry_count, rows = await fetch_board(client, lock, int(lid))
                            all_ids.update(r["steamId"] for r in rows)
                        streak = 0
                    except Exception as err:
                        streak += 1
                        print(f"  [warn] Map {item['pfid']} failed: {err}")
                if item.get("cid"):
                    all_ids.add(item["cid"])
                workshop_out.append({**item, "leaderboardId": lid, "entryCount": entry_count, "rows": rows})

        daily_out = prev.get("daily")
        if daily_url and daily_key:
            today = datetime.now(UTC).date().isoformat()
            challenge = fetch_daily_meta(daily_url, daily_key, today)
            if challenge:
                lid = int(challenge["leaderboard_id"])
                total, rows = await fetch_board(client, lock, lid)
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
        if missing_ids:
            print(f"Resolving {len(missing_ids)} player profiles via Steam Web API...")
            prev_players.update(resolve_names(api_key, missing_ids))

        snapshot = {
            "appId": b.APP_ID,
            "source": "steam-direct",
            "fetchedAt": datetime.now(UTC).isoformat(),
            "circuit": circuit_boards,
            "events": events,
            "workshop": workshop_out if not circuit_only else prev.get("workshop", []),
            "daily": daily_out,
            "players": prev_players,
        }

        OUT_DIR.mkdir(parents=True, exist_ok=True)
        tmp = SNAPSHOT_PATH.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(snapshot), encoding="utf-8")
        tmp.replace(SNAPSHOT_PATH)
        print(f"Wrote Steam snapshot to {SNAPSHOT_PATH}")
    finally:
        await client.close()
        login_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await login_task


if __name__ == "__main__":
    args = set(sys.argv[1:])
    asyncio.run(run_collector(full="--full" in args, circuit_only="--circuit-only" in args))
