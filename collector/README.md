# Direct Steam Collector

Recreates the direct-from-Steam collection pipeline from `will-ness-ai/ballest` for **Ballest of Them All** (App ID `3339810`), writing a standalone JSON snapshot (`collector/data/snapshot.json`) without requiring Postgres.

## 1. Install dependencies (Python 3.11+)

```bash
pip install -r collector/requirements.txt
```

## 2. Mint a Steam refresh token (one time, locally)

```bash
python collector/mint_token.py
```

Copy the printed token into your environment as `STEAM_REFRESH_TOKEN`. Never commit it.

## 3. Run the collector

```bash
export STEAM_REFRESH_TOKEN="your_refresh_token"
export STEAM_API_KEY="your_steam_web_api_key"

# Circuit Season 1 & 2 + Events + incremental Workshop updates
python collector/steam_collector.py

# Force re-reading every Workshop Map leaderboard
python collector/steam_collector.py --full

# Circuit + Event boards only
python collector/steam_collector.py --circuit-only
```

Optional Daily challenge lookup requires `BALLEST_API_KEY` and `BALLEST_DAILY_URL` from the game developers.
