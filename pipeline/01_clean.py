"""Step 2 of the pipeline: load games.csv + moves.csv, join, derive every
field the story needs, filter to the in-scope population, and write
pipeline/intermediate/moves_clean.{parquet,csv.gz}.

Run: python pipeline/01_clean.py
"""
import re
import sys

import numpy as np
import pandas as pd

import config as cfg


def band_series(ratings: pd.Series) -> pd.Series:
    bins = [lo for lo, hi, name in cfg.RATING_BANDS] + [cfg.RATING_BANDS[-1][1] + 1]
    labels = [name for lo, hi, name in cfg.RATING_BANDS]
    return pd.cut(ratings, bins=bins, labels=labels, right=False, include_lowest=True)


def parse_base_seconds(time_control: str):
    if not isinstance(time_control, str) or time_control == "-":
        return np.nan
    base, _, _ = time_control.partition("+")
    try:
        return float(base)
    except ValueError:
        return np.nan


# SAN destination-square regex: strip promotion/check/mate/annotation suffixes,
# then the move ends in a square like "e4", "d5", "h1".
_SAN_SQUARE_RE = re.compile(r"([a-h][1-8])(?:=[QRBN])?[+#]?[!?]*$")


def dest_square_series(san: pd.Series, side: pd.Series) -> pd.Series:
    san = san.astype(str)
    out = pd.Series(index=san.index, dtype=object)

    castle_king = san.str.match(r"^O-O[+#]?[!?]*$")
    castle_queen = san.str.match(r"^O-O-O[+#]?[!?]*$")
    out[castle_king & (side == "white")] = "g1"
    out[castle_king & (side == "black")] = "g8"
    out[castle_queen & (side == "white")] = "c1"
    out[castle_queen & (side == "black")] = "c8"

    remaining_mask = ~(castle_king | castle_queen)
    extracted = san[remaining_mask].str.extract(_SAN_SQUARE_RE, expand=True)[0]
    out[remaining_mask] = extracted
    return out


def main():
    print("Loading games.csv ...")
    games = pd.read_csv(cfg.RAW_GAMES_CSV)
    n_games_raw = len(games)
    games["base_seconds"] = games["time_control"].apply(parse_base_seconds)

    n_no_clock = games["base_seconds"].isna().sum()
    games_clock = games.dropna(subset=["base_seconds"]).copy()
    print(f"games.csv: {n_games_raw} games loaded; {n_no_clock} dropped (no fixed clock, e.g. '-' correspondence); {len(games_clock)} kept")

    game_lookup = games_clock.set_index("game_id")[["white_elo", "black_elo", "base_seconds"]]

    cfg.INTERMEDIATE_DIR.mkdir(parents=True, exist_ok=True)

    total_rows_in = 0
    dropped_no_game = 0
    dropped_out_of_band = 0
    dropped_no_eval = 0
    kept_total = 0

    cleaned_chunks = []

    print("Streaming moves.csv in chunks ...")
    reader = pd.read_csv(cfg.RAW_MOVES_CSV, chunksize=cfg.MOVES_CHUNK_SIZE)
    for chunk_idx, chunk in enumerate(reader):
        total_rows_in += len(chunk)

        chunk = chunk.join(game_lookup, on="game_id", how="left")
        no_game_mask = chunk["white_elo"].isna()
        dropped_no_game += int(no_game_mask.sum())
        chunk = chunk[~no_game_mask].copy()

        chunk["mover_rating"] = np.where(chunk["side"] == "white", chunk["white_elo"], chunk["black_elo"])
        chunk["mover_band"] = band_series(chunk["mover_rating"])

        out_of_band_mask = chunk["mover_band"].isna()
        dropped_out_of_band += int(out_of_band_mask.sum())
        chunk = chunk[~out_of_band_mask].copy()

        no_eval_mask = chunk["cp_loss"].isna()
        dropped_no_eval += int(no_eval_mask.sum())
        chunk = chunk[~no_eval_mask].copy()

        # cp_loss already derived from consecutive evals (verified in Step 1);
        # cap per spec in case of mate-score spikes.
        chunk["cp_loss"] = chunk["cp_loss"].clip(upper=cfg.CP_LOSS_CAP)
        chunk["eval_cp"] = chunk["eval_cp"].clip(lower=-cfg.MATE_CP_CAP, upper=cfg.MATE_CP_CAP)

        chunk["clock_share"] = chunk["clock_s"] / chunk["base_seconds"]
        clock_share_clipped = chunk["clock_share"].clip(lower=0, upper=1.0)
        chunk["clock_bin"] = np.minimum((clock_share_clipped * cfg.N_CLOCK_BINS).astype(int), cfg.N_CLOCK_BINS - 1)

        chunk["is_capture"] = chunk["san"].astype(str).str.contains("x", regex=False)
        chunk["dest_square"] = dest_square_series(chunk["san"], chunk["side"])

        chunk["is_blunder"] = chunk["cp_loss"] >= cfg.BLUNDER_CP_LOSS
        chunk["is_severe"] = chunk["cp_loss"] >= cfg.SEVERE_CP_LOSS

        chunk["phase"] = chunk["move_number"].apply(cfg.phase_of)

        keep_cols = [
            "game_id", "ply", "move_number", "side", "san", "dest_square",
            "eval_cp", "clock_s", "cp_loss", "mover_rating", "mover_band",
            "clock_share", "clock_bin", "is_capture", "is_blunder", "is_severe",
            "phase",
        ]
        cleaned_chunks.append(chunk[keep_cols])
        kept_total += len(chunk)
        print(f"  chunk {chunk_idx}: {len(chunk)} kept (running total {kept_total})")

    moves_clean = pd.concat(cleaned_chunks, ignore_index=True)
    moves_clean["mover_band"] = moves_clean["mover_band"].astype(str)

    print("\n=== Filter summary ===")
    print(f"moves.csv rows read:                 {total_rows_in}")
    print(f"  dropped (game had no fixed clock): {dropped_no_game}")
    print(f"  dropped (mover rating outside 800-1799): {dropped_out_of_band}")
    print(f"  dropped (no engine evaluation):     {dropped_no_eval}")
    print(f"  kept:                                {kept_total}")
    print(f"games kept with evaluated moves:     {moves_clean['game_id'].nunique()}")

    try:
        moves_clean.to_parquet(cfg.MOVES_CLEAN_PATH_PARQUET, index=False)
        if cfg.MOVES_CLEAN_PATH_CSV_GZ.exists():
            cfg.MOVES_CLEAN_PATH_CSV_GZ.unlink()
        print(f"\nWrote {cfg.MOVES_CLEAN_PATH_PARQUET} ({len(moves_clean)} rows)")
    except Exception as e:
        print(f"\nParquet write failed ({e}); falling back to CSV.gz")
        if cfg.MOVES_CLEAN_PATH_PARQUET.exists():
            cfg.MOVES_CLEAN_PATH_PARQUET.unlink()
        moves_clean.to_csv(cfg.MOVES_CLEAN_PATH_CSV_GZ, index=False, compression="gzip")
        print(f"Wrote {cfg.MOVES_CLEAN_PATH_CSV_GZ} ({len(moves_clean)} rows)")

    # Also persist the filtered game-level table (only games retained above),
    # restricted to games that still have at least one evaluated in-band move.
    kept_game_ids = set(moves_clean["game_id"].unique())
    games_final = games_clock[games_clock["game_id"].isin(kept_game_ids)].copy()
    games_final.to_csv(cfg.INTERMEDIATE_DIR / "games_clean.csv", index=False)
    print(f"Wrote {cfg.INTERMEDIATE_DIR / 'games_clean.csv'} ({len(games_final)} games)")


if __name__ == "__main__":
    main()
