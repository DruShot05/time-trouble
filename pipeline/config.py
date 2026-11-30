"""Thresholds, bands, paths, and definitions shared by the pipeline."""

from pathlib import Path

PIPELINE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PIPELINE_DIR.parent
RAW_GAMES_CSV = PROJECT_ROOT / "data" / "games.csv"
RAW_MOVES_CSV = PROJECT_ROOT / "data" / "moves.csv"
INTERMEDIATE_DIR = PIPELINE_DIR / "intermediate"
MOVES_CLEAN_PATH_PARQUET = INTERMEDIATE_DIR / "moves_clean.parquet"
MOVES_CLEAN_PATH_CSV_GZ = INTERMEDIATE_DIR / "moves_clean.csv.gz"
SITE_DATA_DIR = PROJECT_ROOT / "site" / "data"
VALIDATION_MD = PIPELINE_DIR / "validation.md"

RATING_BANDS = [
    (800, 999, "800-999"),
    (1000, 1199, "1000-1199"),
    (1200, 1399, "1200-1399"),
    (1400, 1599, "1400-1599"),
    (1600, 1799, "1600-1799"),
]
BAND_ORDER = [band[2] for band in RATING_BANDS]
BAND_MIN = 800
BAND_MAX = 1799

BAND_COLORS = {
    "800-999": "#9ECAE1",
    "1000-1199": "#6BAED6",
    "1200-1399": "#3182BD",
    "1400-1599": "#1F5F99",
    "1600-1799": "#0B3C6E",
}

BLUNDER_CP_LOSS = 100
SEVERE_CP_LOSS = 300
MATE_CP_CAP = 1000
CP_LOSS_CAP = 1000

CLOCK_LE_THRESHOLD = 0.10
CLOCK_GT_THRESHOLD = 0.50
N_CLOCK_BINS = 10


def clock_bin_label(i: int) -> str:
    lo, hi = i * 10, (i + 1) * 10
    return f"{lo}-{hi}%"


PHASE_OPENING_MAX = 12
PHASE_MIDDLEGAME_MAX = 35


def phase_of(move_number: int) -> str:
    if move_number <= PHASE_OPENING_MAX:
        return "opening"
    if move_number <= PHASE_MIDDLEGAME_MAX:
        return "middlegame"
    return "endgame"


FIRST_SEVERE_BIN_WIDTH = 5
FIRST_SEVERE_MAX_BIN_START = 60
OPENING_MIN_GAMES = 200
SMALL_SAMPLE_MIN_MOVES = 500
SMALL_SAMPLE_MIN_GAMES = 60
MOVES_CHUNK_SIZE = 200_000
