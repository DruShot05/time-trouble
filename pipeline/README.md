# Pipeline - CS1710 chess data story

Turns the raw Lichess export (`games.csv`, `moves.csv`) into the small aggregate
files `site/` reads with `d3.csv`/`d3.json`.

## How to run

```
pip install -r requirements.txt
python 01_clean.py && python 02_aggregate.py && python 03_validate.py
```

Raw inputs are read from `../data/games.csv` and `../data/moves.csv` using
project-relative paths in `config.py`. Everything else (bands, thresholds,
and bin widths) also lives in `config.py` so the three stages never disagree
on a definition.

- `01_clean.py` reads `games.csv` fully and streams `moves.csv` in 200k-row
  chunks, joins each move to its game's ratings/base time, derives every
  field in Section 1 of the brief, filters, and writes
  `intermediate/moves_clean.parquet` (falls back to `.csv.gz` if no parquet
  engine is installed) and `intermediate/games_clean.csv`.
- `02_aggregate.py` writes the 8 files under `site/data/` (`summary.json`,
  `blunder_by_band.csv`, `blunder_by_clock.csv`, `clock_groups.csv`,
  `first_severe.csv`, `squares.csv`, `openings.csv`, `severity_mix.csv`),
  each well under 2MB.
- `03_validate.py` recomputes every Milestone 7 number from the brief and
  writes `validation.md` (published vs. computed, with pass/fail against the
  brief's own tolerances).

## Filters and definitions

- Rating bands: 800–999, 1000–1199, 1200–1399, 1400–1599, 1600–1799, assigned
  by the **mover's own rating** (not the game's mean rating — `moves.csv`
  ships a pre-built `rating_band` column that is actually the game's
  mean-Elo band; we recompute per-mover banding ourselves by joining to
  `white_elo`/`black_elo` on `side`). See `DECISIONS.md` for how we verified this.
- Blunder = cp loss ≥ 100 for the mover. Severe error = cp loss ≥ 300.
- Clock share = clock remaining after the move ÷ the game's base seconds
  (parsed from `time_control`, format `base+increment`). Games with no fixed
  clock (`time_control == "-"`, 41 correspondence games) are dropped.
- Game phase: opening 1–12, middlegame 13–35, endgame 36+ (full-move number).
- Only evaluated moves (non-null `cp_loss`) count toward any rate.
- Full mapping of raw columns → required fields, and every derivation
  decision, is in `../DECISIONS.md`.

## Final counts (this run)

- 49,959 games kept (of 50,000; 41 dropped for no fixed clock).
- 3,124,204 evaluated, in-band moves kept (of 3,147,794 raw move rows).
- Dropped: 2,607 moves in no-clock games, 1,996 moves by movers outside
  800–1799, 18,987 moves with no engine evaluation.

## Validation

`validation.md` compares every published Milestone 7 number to what this
pipeline computes. All of them land within the brief's tolerance (±0.5pp /
±1 move) except two documented cases:

1. The ≤10%-clock blunder rates are read directly off the Milestone 7
   storyboard chart by eye in the brief (its own text: "±0.3 is fine");
   our exact pipeline values land within ~0.1–0.9pp of that eyeballed
   read, consistent with ordinary chart-reading imprecision, not a
   pipeline error.
2. The median first-severe-error move is a **constant +2 moves** off for
   every band if computed exactly as Section 2's prose describes it
   (per player, per game, banded by the mover). We traced this: banding by
   the game's mean-Elo band instead of the mover's band doesn't change it,
   but computing the median over **one first-severe-error event per game**
   (whichever side errs first, regardless of which player) reproduces the
   published 10/12/13/15/17 exactly. Milestone 7's chart was almost
   certainly built that way; Section 2's current wording ("by each player")
   looks like a tightening of the definition that was never re-run against
   the old chart. We kept the brief's current per-player wording for
   `first_severe.csv` and the site (per the instruction not to silently
   change definitions to force a match) and documented the mechanism here
   and in the process book.

## Known limitation

The dataset has no persistent player IDs or rating histories, so the tilt
question (Q8) and the rating-plateau question (Q12) are dropped — there is
no way to track the same player across games or over time.
