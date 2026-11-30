"""Step 2 of the pipeline: turn pipeline/intermediate/moves_clean.* into the
small aggregate files the site reads. Every file is written under
site/data/ and kept under 2MB.

Run: python pipeline/02_aggregate.py (after 01_clean.py)
"""
import json

import numpy as np
import pandas as pd

import config as cfg


def load_moves():
    pq = cfg.MOVES_CLEAN_PATH_PARQUET
    gz = cfg.MOVES_CLEAN_PATH_CSV_GZ
    if pq.exists():
        try:
            return pd.read_parquet(pq)
        except (ImportError, ValueError, OSError) as error:
            if not gz.exists():
                raise
            print(f"Could not read {pq.name} ({error}); using {gz.name} instead")
    if gz.exists():
        return pd.read_csv(gz)
    raise FileNotFoundError(
        "No cleaned move file found. Run python 01_clean.py before aggregation."
    )


def move_bin_label(move_number: int) -> str:
    if move_number > cfg.FIRST_SEVERE_MAX_BIN_START:
        return f"{cfg.FIRST_SEVERE_MAX_BIN_START + 1}+"
    lo = ((move_number - 1) // cfg.FIRST_SEVERE_BIN_WIDTH) * cfg.FIRST_SEVERE_BIN_WIDTH + 1
    hi = lo + cfg.FIRST_SEVERE_BIN_WIDTH - 1
    return f"{lo}-{hi}"


def move_bin_sort_key(label: str) -> int:
    if label.endswith("+"):
        return 10_000
    return int(label.split("-")[0])


def main():
    cfg.SITE_DATA_DIR.mkdir(parents=True, exist_ok=True)
    moves = load_moves()
    games = pd.read_csv(cfg.INTERMEDIATE_DIR / "games_clean.csv")
    moves["mover_band"] = pd.Categorical(moves["mover_band"], categories=cfg.BAND_ORDER, ordered=True)

    # ---------------------------------------------------------------- summary.json
    n_games = games["game_id"].nunique()
    n_moves = len(moves)
    per_band_counts = moves.groupby("mover_band", observed=True).size().reindex(cfg.BAND_ORDER).fillna(0).astype(int)
    summary = {
        "total_games": int(n_games),
        "total_evaluated_moves": int(n_moves),
        "moves_per_band": {b: int(per_band_counts[b]) for b in cfg.BAND_ORDER},
        "date_range": {
            "start": str(games["utc_date"].min()),
            "end": str(games["utc_date"].max()),
        },
        "definitions": {
            "rating_bands": cfg.BAND_ORDER,
            "blunder_cp_loss": cfg.BLUNDER_CP_LOSS,
            "severe_cp_loss": cfg.SEVERE_CP_LOSS,
            "clock_share": "remaining seconds after the move / starting base seconds (TimeControl base)",
            "clock_group_le": cfg.CLOCK_LE_THRESHOLD,
            "clock_group_gt": cfg.CLOCK_GT_THRESHOLD,
            "phase_opening_max_move": cfg.PHASE_OPENING_MAX,
            "phase_middlegame_max_move": cfg.PHASE_MIDDLEGAME_MAX,
            "note": "Only evaluated moves by movers rated 800-1799 are counted toward any rate.",
        },
    }
    with open(cfg.SITE_DATA_DIR / "summary.json", "w") as f:
        json.dump(summary, f, indent=2)
    print("Wrote summary.json")

    # ---------------------------------------------------------- blunder_by_band.csv
    g = moves.groupby("mover_band", observed=True).agg(
        moves=("is_blunder", "size"), blunders=("is_blunder", "sum"), severe=("is_severe", "sum")
    ).reindex(cfg.BAND_ORDER)
    g["blunder_rate"] = (100 * g["blunders"] / g["moves"]).round(2)
    g["severe_rate"] = (100 * g["severe"] / g["moves"]).round(2)
    g.index.name = "band"
    g.reset_index().to_csv(cfg.SITE_DATA_DIR / "blunder_by_band.csv", index=False)
    print("Wrote blunder_by_band.csv")

    # ------------------------------------------------------- blunder_by_clock.csv
    g = moves.groupby(["mover_band", "clock_bin"], observed=True).agg(
        moves=("is_blunder", "size"), blunders=("is_blunder", "sum"), severe=("is_severe", "sum")
    ).reset_index()
    full_idx = pd.MultiIndex.from_product([cfg.BAND_ORDER, range(cfg.N_CLOCK_BINS)], names=["mover_band", "clock_bin"])
    g = g.set_index(["mover_band", "clock_bin"]).reindex(full_idx).fillna(0).reset_index()
    g["moves"] = g["moves"].astype(int)
    g["blunders"] = g["blunders"].astype(int)
    g["severe"] = g["severe"].astype(int)
    g["blunder_rate"] = np.where(g["moves"] > 0, (100 * g["blunders"] / g["moves"]).round(2), np.nan)
    g["severe_rate"] = np.where(g["moves"] > 0, (100 * g["severe"] / g["moves"]).round(2), np.nan)
    g["clock_bin_label"] = g["clock_bin"].apply(cfg.clock_bin_label)
    g = g.rename(columns={"mover_band": "band"})
    g[["band", "clock_bin", "clock_bin_label", "moves", "blunders", "blunder_rate", "severe", "severe_rate"]].to_csv(
        cfg.SITE_DATA_DIR / "blunder_by_clock.csv", index=False
    )
    print("Wrote blunder_by_clock.csv")

    # ----------------------------------------------------------- clock_groups.csv
    rows = []
    le_mask = moves["clock_share"] <= cfg.CLOCK_LE_THRESHOLD
    gt_mask = moves["clock_share"] > cfg.CLOCK_GT_THRESHOLD
    for band in cfg.BAND_ORDER:
        band_mask = moves["mover_band"] == band
        for group_name, mask in (("le10", le_mask), ("gt50", gt_mask)):
            sub = moves[band_mask & mask]
            n = len(sub)
            rate = round(100 * sub["is_blunder"].sum() / n, 2) if n else np.nan
            rows.append({"band": band, "group": group_name, "moves": n, "blunder_rate": rate})
    pd.DataFrame(rows).to_csv(cfg.SITE_DATA_DIR / "clock_groups.csv", index=False)
    print("Wrote clock_groups.csv")

    # ----------------------------------------------------------- first_severe.csv
    severe_moves = moves[moves["is_severe"]]
    first_severe = (
        severe_moves.groupby(["game_id", "side", "mover_band"], observed=True)["move_number"].min().reset_index()
    )
    first_severe["move_bin"] = first_severe["move_number"].apply(move_bin_label)

    fs_rows = []
    for band in cfg.BAND_ORDER:
        band_df = first_severe[first_severe["mover_band"] == band]
        total_n = len(band_df)
        median_move = float(band_df["move_number"].median()) if total_n else np.nan
        bins_present = sorted(band_df["move_bin"].unique(), key=move_bin_sort_key)
        for mbin in bins_present:
            bin_df = band_df[band_df["move_bin"] == mbin]
            # join clock_bin at the moment of that first severe error
            key = bin_df.merge(
                severe_moves, on=["game_id", "side", "mover_band", "move_number"], how="left"
            )
            clock_counts = key.groupby("clock_bin", observed=True).size()
            clock_counts = clock_counts.reindex(range(cfg.N_CLOCK_BINS)).fillna(0).astype(int)
            row = {
                "band": band,
                "move_bin": mbin,
                "games_share": round(len(bin_df) / total_n, 4) if total_n else 0,
                "games": len(bin_df),
                "band_median_move": median_move,
            }
            for cb in range(cfg.N_CLOCK_BINS):
                row[f"clk{cb}_count"] = int(clock_counts.loc[cb])
            fs_rows.append(row)
    fs_df = pd.DataFrame(fs_rows)
    fs_df["_sort"] = fs_df["move_bin"].apply(move_bin_sort_key)
    fs_df = fs_df.sort_values(["band", "_sort"]).drop(columns="_sort")
    fs_df.to_csv(cfg.SITE_DATA_DIR / "first_severe.csv", index=False)
    print("Wrote first_severe.csv")
    print("  band medians:", {b: first_severe[first_severe.mover_band == b]["move_number"].median() for b in cfg.BAND_ORDER})

    # ---------------------------------------------------------------- squares.csv
    valid_sq = moves.dropna(subset=["dest_square"])
    sq = valid_sq.groupby(["mover_band", "clock_bin", "phase", "dest_square"], observed=True).agg(
        moves=("is_capture", "size"), captures=("is_capture", "sum"), blunders=("is_blunder", "sum"), severe=("is_severe", "sum")
    ).reset_index()
    sq = sq.rename(columns={"mover_band": "band", "dest_square": "square"})
    sq.to_csv(cfg.SITE_DATA_DIR / "squares.csv", index=False)
    print(f"Wrote squares.csv ({len(sq)} rows)")

    # --------------------------------------------------------------- openings.csv
    # Openings are a pregame/joint choice, so banded by the GAME's own mean-elo
    # band (already provided on games.csv as `rating_band`), not by mover.
    total_games_all = len(games)
    opening_totals = games.groupby("opening", observed=True).size().rename("games_overall")
    valid_openings = opening_totals[opening_totals >= cfg.OPENING_MIN_GAMES].index
    op_games = games[games["opening"].isin(valid_openings)]
    rows = []
    for opening, grp in op_games.groupby("opening", observed=True):
        games_overall = len(grp)
        pop_share = games_overall / total_games_all
        eco = grp["eco"].mode().iat[0]
        for band, band_grp in grp.groupby("rating_band", observed=True):
            if len(band_grp) == 0:
                continue
            rows.append({
                "opening": opening,
                "eco": eco,
                "games_overall": games_overall,
                "popularity_share_overall": round(pop_share, 5),
                "band": band,
                "games_in_band": len(band_grp),
                "white_score_band": round(100 * band_grp["white_score"].mean(), 2),
            })
    pd.DataFrame(rows).to_csv(cfg.SITE_DATA_DIR / "openings.csv", index=False)
    print(f"Wrote openings.csv ({len(valid_openings)} openings >= {cfg.OPENING_MIN_GAMES} games)")

    # ----------------------------------------------------------- severity_mix.csv
    rows = []
    for band in cfg.BAND_ORDER:
        sub = moves[moves["mover_band"] == band]
        n = len(sub)
        cp = sub["cp_loss"]
        share_100_199 = ((cp >= 100) & (cp < 200)).sum() / n
        share_200_299 = ((cp >= 200) & (cp < 300)).sum() / n
        share_300_plus = (cp >= 300).sum() / n
        no_error = 1 - share_100_199 - share_200_299 - share_300_plus
        rows.append({
            "band": band, "moves": n,
            "share_100_199": round(share_100_199, 4),
            "share_200_299": round(share_200_299, 4),
            "share_300_plus": round(share_300_plus, 4),
            "share_no_error": round(no_error, 4),
        })
    pd.DataFrame(rows).to_csv(cfg.SITE_DATA_DIR / "severity_mix.csv", index=False)
    print("Wrote severity_mix.csv")

    sizes = {}
    for f in cfg.SITE_DATA_DIR.iterdir():
        sizes[f.name] = f.stat().st_size
    print("\nFile sizes (bytes):")
    for name, size in sorted(sizes.items()):
        flag = " <-- OVER 2MB" if size > 2_000_000 else ""
        print(f"  {name}: {size}{flag}")


if __name__ == "__main__":
    main()
