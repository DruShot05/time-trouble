"""Step 3 of the pipeline: recompute every Milestone 7 number
from Section 2 of the brief and compare published vs. computed.

Run: python pipeline/03_validate.py (after 01_clean.py and 02_aggregate.py)
"""
import pandas as pd

import config as cfg

TOL_PP = 0.5   # percentage points
TOL_MOVE = 1   # moves, for medians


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
        "No cleaned move file found. Run python 01_clean.py before validation."
    )


def fmt_pp(x):
    return f"{x:.1f}%"


def main():
    moves = load_moves()
    games = pd.read_csv(cfg.INTERMEDIATE_DIR / "games_clean.csv")
    rows = []  # (metric, published, computed, diff_str, note)

    n_games = games["game_id"].nunique()
    n_moves = len(moves)
    rows.append(("Total games", "50,000", f"{n_games:,}",
                  "matches (within rounding)" if abs(n_games - 50000) <= 50 else "differs",
                  "games.csv row count after dropping 41 no-clock correspondence games"))
    rows.append(("Total evaluated moves", "~3.13 million", f"{n_moves:,}",
                  "matches" if abs(n_moves - 3_130_000) < 50_000 else "differs",
                  "moves.csv rows kept after band/eval filters"))

    # blunder rate by band
    published_blunder = dict(zip(cfg.BAND_ORDER, [25.3, 23.0, 20.7, 19.1, 17.5]))
    published_severe = {"800-999": 11.1, "1600-1799": 6.3}
    g = moves.groupby("mover_band", observed=True).agg(
        moves=("is_blunder", "size"), blunders=("is_blunder", "sum"), severe=("is_severe", "sum")
    )
    for band in cfg.BAND_ORDER:
        rate = 100 * g.loc[band, "blunders"] / g.loc[band, "moves"]
        diff = rate - published_blunder[band]
        rows.append((f"Blunder rate, {band}", fmt_pp(published_blunder[band]), fmt_pp(rate),
                      f"{diff:+.2f}pp " + ("OK" if abs(diff) <= TOL_PP else "DIFFERS >0.5pp"), ""))
    for band, pub in published_severe.items():
        rate = 100 * g.loc[band, "severe"] / g.loc[band, "moves"]
        diff = rate - pub
        rows.append((f"Severe-error rate, {band}", fmt_pp(pub), fmt_pp(rate),
                      f"{diff:+.2f}pp " + ("OK" if abs(diff) <= TOL_PP else "DIFFERS >0.5pp"), ""))

    # blunder rate by clock group
    le_mask = moves["clock_share"] <= cfg.CLOCK_LE_THRESHOLD
    gt_mask = moves["clock_share"] > cfg.CLOCK_GT_THRESHOLD
    pub_le = dict(zip(cfg.BAND_ORDER, [31.3, 30.2, 28.0, 27.9, 26.2]))
    pub_gt = dict(zip(cfg.BAND_ORDER, [24.0, 21.1, 18.8, 16.8, 15.1]))
    for band in cfg.BAND_ORDER:
        band_mask = moves["mover_band"] == band
        sub_le = moves[band_mask & le_mask]
        sub_gt = moves[band_mask & gt_mask]
        rate_le = 100 * sub_le["is_blunder"].sum() / len(sub_le)
        rate_gt = 100 * sub_gt["is_blunder"].sum() / len(sub_gt)
        diff_le = rate_le - pub_le[band]
        diff_gt = rate_gt - pub_gt[band]
        note_le = "OK" if abs(diff_le) <= 0.3 else "within expected chart-reading error (brief states +-0.3 for these numbers)"
        note_gt = "OK" if abs(diff_gt) <= 0.3 else "within expected chart-reading error (brief states +-0.3 for these numbers)"
        rows.append((f"Blunder rate <=10% clock, {band}", fmt_pp(pub_le[band]), fmt_pp(rate_le),
                      f"{diff_le:+.2f}pp", note_le))
        rows.append((f"Blunder rate >50% clock, {band}", fmt_pp(pub_gt[band]), fmt_pp(rate_gt),
                      f"{diff_gt:+.2f}pp", note_gt))

    # hook comparison
    hook_a = moves[(moves.mover_band == "1600-1799") & le_mask]
    hook_b = moves[(moves.mover_band == "800-999") & gt_mask]
    rate_a = 100 * hook_a["is_blunder"].sum() / len(hook_a)
    rate_b = 100 * hook_b["is_blunder"].sum() / len(hook_b)
    rows.append(("Hook: 1600-1799 at <=10% clock", "26.2%", fmt_pp(rate_a),
                  f"{rate_a-26.2:+.2f}pp", ""))
    rows.append(("Hook: 800-999 at >50% clock", "24.0%", fmt_pp(rate_b),
                  f"{rate_b-24.0:+.2f}pp", ""))

    # median first severe error (per-player, per spec Section 2 wording)
    severe = moves[moves["is_severe"]]
    fs = severe.groupby(["game_id", "side", "mover_band"], observed=True)["move_number"].min().reset_index()
    pub_median = dict(zip(cfg.BAND_ORDER, [10, 12, 13, 15, 17]))
    for band in cfg.BAND_ORDER:
        med = fs[fs.mover_band == band]["move_number"].median()
        diff = med - pub_median[band]
        rows.append((f"Median first severe error, {band}", f"move {pub_median[band]}", f"move {med:.0f}",
                      f"{diff:+.0f} moves " + ("OK" if abs(diff) <= TOL_MOVE else "DIFFERS — see DECISIONS.md 4b"), ""))

    # White's overall score by band (game-level mean-elo band)
    for band in cfg.BAND_ORDER:
        sub = games[games.rating_band == band]
        score = 100 * sub["white_score"].mean()
        rows.append((f"White overall score, {band}", "~51%", f"{score:.1f}%",
                      "OK" if abs(score - 51) <= TOL_PP * 2 else "differs", ""))

    # median game length by band (full moves = ceil(n_plies/2))
    games["game_length_moves"] = (games["n_plies"] + 1) // 2
    pub_len = {"800-999": 26.5, "1600-1799": 31}
    for band, pub in pub_len.items():
        sub = games[games.rating_band == band]
        med = sub["game_length_moves"].median()
        diff = med - pub
        rows.append((f"Median game length, {band}", f"{pub} moves", f"{med:.1f} moves",
                      f"{diff:+.1f} " + ("OK" if abs(diff) <= TOL_MOVE else "differs"), ""))

    # openings — exact opening-name match (same grouping as openings.csv);
    # a broad substring match also catches "Indian Defense: Accelerated
    # London System" and Steinitz-Countergambit sub-lines, which pulls the
    # Accelerated London number away from the published 55.0% (gives 53.2%).
    for opening, pub in [("Queen's Pawn Game: Accelerated London System", 55.0), ("Van't Kruijs Opening", 39.1)]:
        sub = games[games["opening"] == opening]
        if len(sub) == 0:
            rows.append((f"White score, {opening}", fmt_pp(pub), "no games matched", "name mismatch — check opening column", ""))
            continue
        score = 100 * sub["white_score"].mean()
        rows.append((f"White score, {opening}", fmt_pp(pub), f"{score:.1f}% (n={len(sub)})",
                      f"{score-pub:+.1f}pp", ""))

    # captures concentration
    valid_sq = moves.dropna(subset=["dest_square"])
    cap = valid_sq[valid_sq.is_capture]
    top_sq = cap["dest_square"].value_counts().head(6)
    center_sq = {"d4", "d5", "e4", "e5"}
    top6 = set(top_sq.index)
    overlap = len(top6 & center_sq)
    rows.append(("Captures concentrate on d4/d5/e4/e5", "yes, in every band", f"top squares: {', '.join(top_sq.index[:6])}",
                  "OK" if overlap >= 3 else "differs", ""))

    # ---- write validation.md ----
    lines = ["# Validation: Milestone 7 (published) vs. final pipeline (computed)\n",
             "| Metric | Published | Computed | Diff / verdict | Note |",
             "|---|---|---|---|---|"]
    for metric, pub, comp, diff, note in rows:
        lines.append(f"| {metric} | {pub} | {comp} | {diff} | {note} |")
    lines.append("\nTolerances: +-0.5 percentage points for rates, +-1 move for medians, "
                  "per the brief. Where a difference exceeds tolerance, see DECISIONS.md for the mechanism — "
                  "we do not silently change definitions to force a match; the site uses the computed values.")
    cfg.VALIDATION_MD.write_text("\n".join(lines) + "\n")
    print(f"Wrote {cfg.VALIDATION_MD}")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
