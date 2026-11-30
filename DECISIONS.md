# Analysis Decisions Log

This file records the project's main analytical and data-processing decisions so that the published results remain reproducible.

## 1. Column mapping (Step 1)

`games.csv` (50,000 rows, game-level) already had most game-level fields pre-built:

| Field needed | Column in `games.csv` |
|---|---|
| game id | `game_id` |
| White rating | `white_elo` |
| Black rating | `black_elo` |
| result | `result` (also `white_score` as 0/0.5/1) |
| opening name | `opening` |
| ECO | `eco` |
| time control / base seconds | `time_control` (format `base+increment`, already in seconds, e.g. `60+0`, `300+3`; `-` = no clock, correspondence) |
| termination | `termination` |

`moves.csv` (3,147,794 rows, move-level) already had:

| Field needed | Column in `moves.csv` |
|---|---|
| game id | `game_id` |
| ply | `ply` |
| full-move number | `move_number` (already `ceil(ply/2)`, verified) |
| mover color | `side` (`white`/`black`) — no need to derive from ply parity, it's given directly |
| move (SAN) | `san` (includes `!`/`?` annotation suffixes and check/mate symbols) |
| eval after the move | `eval_cp` (white's-perspective centipawns; null when engine didn't evaluate) |
| cp loss | `cp_loss` (already computed from consecutive evals, from the **mover's** perspective; verified by hand against `eval_cp` deltas) |
| clock remaining | `clock_s` (seconds remaining for the mover after the move) |

Also present but informational only: `wp_loss` (win-probability loss, not required by the spec, left unused), and a pre-built `rating_band` column on both files — **this `rating_band` is the game's mean-Elo band, not the mover's own band** (verified: in game `VOqCOniw`, white=1229/black=1043, every move row shows `1000-1199`, the mean-band, even on White's moves where White's own rating 1229 would be band `1200-1399`). The assignment requires banding by the **mover's own** rating, so we discard this column and recompute `mover_band` ourselves in `01_clean.py` by joining each move to `white_elo`/`black_elo` from `games.csv` via `side`.

## 2. Fields derived in `01_clean.py`

- **`mover_rating`, `mover_band`**: `white_elo`/`black_elo` selected by `side`, binned into the five 200-point bands. Rows where `mover_rating` falls outside 800–1799 are dropped (per spec).
- **`base_seconds`**: parsed from `time_control` as the integer before `+`. Games with `time_control == "-"` (41 correspondence games, no clock) are dropped — clock share is undefined for them and they are central to nearly every chart in this story (clock curve, brush, board link), so keeping them with a null clock share would silently corrupt every clock-based aggregate for a negligible 0.08% of games.
- **`clock_share`** = `clock_s / base_seconds`. Values above 1.0 (possible from increments banking time) are folded into the top clock bin for binned aggregates, per spec.
- **`is_capture`**: `"x" in san` (checked before stripping SAN annotation suffixes).
- **`dest_square`**: parsed directly from SAN with a regex, not a full python-chess replay. Standard SAN always ends with the destination square followed only by promotion (`=Q`), check (`+`), mate (`#`), or annotation (`!`, `?`) suffixes, so stripping those suffixes and reading the last two characters is equivalent to replaying the game and reading `move.to_square`, and is ~100x faster across 3.1M rows. Castling (`O-O`, `O-O-O`) is mapped to the king's landing square (g1/g8 or c1/c8) by side. This is logged here because the brief explicitly offers either method ("from the UCI characters 3–4, or by replaying SAN with python-chess per game") and we picked the regex path.
- **`is_blunder`** = `cp_loss >= 100`; **`is_severe`** = `cp_loss >= 300` (spec thresholds, exact).
- **`phase`**: opening = `move_number` 1–12, middlegame 13–35, endgame 36+ (spec, exact).
- Rows with null `cp_loss` (no engine evaluation) are dropped — "only evaluated moves count toward any rate" (spec).

## 3. Clock-bin / group definitions

Used exactly as specified: `clock_share <= 0.10` → "≤10% of clock"; `> 0.50` → ">50% of clock"; and 10 equal bins `[0,0.1) … [0.9,1.0]` for charts, top bin inclusive of folded >1.0 values.

## 4. Validation differences

See `pipeline/validation.md` for the full published-vs-computed table once `03_validate.py` runs. Any metric that differs by more than the brief's tolerance (0.5pp / 1 move) is explained there and in the process book's Milestone 8 section — the computed number is what ships in the site either way, per the brief's own instruction not to silently change definitions to force a match.

## 4b. First-severe-error median: a verified definitional mismatch

Using the spec's definition exactly as written in Section 2 ("in each game, the full-move number of the first severe error **by each player**... median per band", banded by the mover's own band) gives medians 12, 14, 15, 17, 19 for the five bands — every one of them 2 moves later than Milestone 7's published 10, 12, 13, 15, 17, a *constant* +2 offset, which is too clean to be noise.

We tested alternatives (game-level mean-elo band instead of mover band; `floor` vs `ceil` move indexing; strict `>` vs `>=` 300; raw ply counts) — none matched except one: taking, for each **game** (not each player-in-a-game), the move number of the first severe error by **either** player, then banding that by the game's mean-elo band. That reproduces 10, 12, 13, 15, 17 exactly. So Milestone 7's chart was almost certainly built per-game (whichever side blundered severely first), not per-player as Section 2's prose now states — the per-player phrasing looks like it was tightened for Prototype V1 without re-running the old chart.

Per the brief's own instruction ("do not silently change the definitions to match... use the computed values in the site... state the published value, the new value, and the most likely reason"), `first_severe.csv` and the site use the **per-player** definition as written in Section 2, and `pipeline/validation.md` / the process book report both numbers with this exact mechanism as the explanation.

