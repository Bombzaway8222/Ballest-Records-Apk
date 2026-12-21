"""One-time interactive helper to mint STEAM_REFRESH_TOKEN for collector/steam_collector.py.

Run locally on your computer (never commit the printed token or save it inside the repo):
  pip install -r collector/requirements.txt
  python collector/mint_token.py
"""

import asyncio
import getpass
import warnings

warnings.filterwarnings("ignore")

try:
    import steam
except ImportError as exc:
    raise SystemExit(
        f"Missing steamio ({exc}). Install with: pip install -r collector/requirements.txt"
    ) from exc


async def main() -> None:
    username = input("Steam username: ").strip()
    password = getpass.getpass("Steam password: ")
    client = steam.Client()

    @client.event
    async def on_ready() -> None:
        token = getattr(client, "refresh_token", None) or getattr(
            getattr(client, "http", None), "refresh_token", None
        )
        print("\nLogin succeeded! Set this as STEAM_REFRESH_TOKEN in your environment:\n")
        print(token or "(No refresh token returned)")
        await client.close()

    async with client:
        await client.login(username=username, password=password)


if __name__ == "__main__":
    asyncio.run(main())
