"""Board definitions and shared formatting helpers for Ballest of Them All (App ID 3339810).

Recreated from will-ness-ai/ballest (tools/campaign_common.py).
"""

APP_ID = 3339810
FETCH_WINDOW = 100_000
WEEK_DAYS = 7

S1_TRACKS = [
    "Map_Track13",
    "Map_Track15",
    "Map_Track16",
    "Map_Track05",
    "Map_Track18",
    "Map_Track21",
    "Map_Track22",
    "Map_Track19",
]

S2_TRACKS = [
    "Map_Track_S2_Sampler",
    "Map_Track_S2_Longhaul",
    "Map_Track_S2_Pyramids",
    "Map_Track_S2_BigStairs",
    "Map_Track_S2_Checkerboard",
    "Map_Track_S2_Loopworks",
    "Map_Track_S2_TinyTower",
    "Map_Track_S2_Downhill",
    "Map_Track_S2_NightCondo",
    "Map_Track_S2_NightVents",
    "Map_Track_S2_NightWay",
    "Map_Track_S2_NightClimb",
]

LEADERBOARD_IDS = {
    "OverallLeaderboard": 17800972,
    "Map_Track13": 17800617,
    "Map_Track15": 17800873,
    "Map_Track16": 17800874,
    "Map_Track05": 17800870,
    "Map_Track18": 17800878,
    "Map_Track21": 17800881,
    "Map_Track22": 17800887,
    "Map_Track19": 17800880,
    "OverallLeaderboard_EASeason2": 20484546,
    "Map_Track_S2_Sampler": 20687737,
    "Map_Track_S2_Longhaul": 20687727,
    "Map_Track_S2_Pyramids": 20687736,
    "Map_Track_S2_BigStairs": 20687722,
    "Map_Track_S2_Checkerboard": 20687725,
    "Map_Track_S2_Loopworks": 20687729,
    "Map_Track_S2_TinyTower": 20687738,
    "Map_Track_S2_Downhill": 20687726,
    "Map_Track_S2_NightCondo": 20687732,
    "Map_Track_S2_NightVents": 20687734,
    "Map_Track_S2_NightWay": 20687735,
    "Map_Track_S2_NightClimb": 20687731,
}

BOARDS = (
    [("OverallLeaderboard", "Season 1")]
    + [(t, "Season 1") for t in S1_TRACKS]
    + [("OverallLeaderboard_EASeason2", "Season 2")]
    + [(t, "Season 2") for t in S2_TRACKS]
)

EVENT_BOARDS = {
    "Map_LethTrial_01": (20899741, "Leth Trial #1"),
}


def fmt_time(score: int) -> str:
    """Format Ballest leaderboard score (1/100,000th sec) as m:ss.mmm (or ss.mmm)."""
    total_ms = max(0, round(int(score) / 100))
    minutes, rem = divmod(total_ms, 60_000)
    seconds, ms = divmod(rem, 1_000)
    if minutes:
        return f"{minutes}:{seconds:02d}.{ms:03d}"
    return f"{seconds}.{ms:03d}"
