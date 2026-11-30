# Data Dictionary

This document describes the raw source files, derived analytical fields, and aggregate files loaded by the public website.

## Raw file: `data/games.csv`

One row represents one rated Lichess game.

| Field | Description |
|---|---|
| `game_id` | Unique game identifier used to join game and move records. |
| `utc_date` | UTC calendar date of the game. |
| `utc_time` | UTC starting time of the game. |
| `white_elo` | White player's rating. |
| `black_elo` | Black player's rating. |
| `mean_elo` | Mean of the two player ratings. |
| `rating_band` | Game-mean band supplied in the source data; not used for move-level banding. |
| `elo_diff` | Difference between the players' ratings. |
| `time_control` | Starting base seconds and increment in `base+increment` format; `-` means no fixed clock. |
| `speed` | Lichess speed category. |
| `result` | Result such as `1-0`, `0-1`, or `1/2-1/2`. |
| `white_score` | Numeric White score: 1, 0.5, or 0. |
| `termination` | Recorded reason the game ended. |
| `eco` | Encyclopaedia of Chess Openings code. |
| `opening` | Opening name. |
| `n_plies` | Number of half-moves in the game. |

## Raw file: `data/moves.csv`

One row represents one move.

| Field | Description |
|---|---|
| `game_id` | Game identifier joining the move to `games.csv`. |
| `ply` | Half-move index. |
| `move_number` | Full-move number. |
| `side` | Moving side: `white` or `black`. |
| `san` | Move in Standard Algebraic Notation. |
| `eval_cp` | Engine evaluation after the move in centipawns from White's perspective. |
| `clock_s` | Mover's remaining clock time after the move, in seconds. |
| `cp_loss` | Centipawn loss from the mover's perspective. |
| `wp_loss` | Estimated win-probability loss; not used by this project. |
| `rating_band` | Source game-mean band; the pipeline recomputes the mover's band. |

## Derived move-level fields

| Field | Description |
|---|---|
| `mover_rating` | White or Black rating selected according to `side`. |
| `mover_band` | Mover's rating grouped into five 200-point bands from 800-1799. |
| `base_seconds` | Starting clock seconds parsed from `time_control`. |
| `clock_share` | `clock_s / base_seconds`. |
| `clock_bin` | One of ten bins covering 0-10% through 90-100%; values above 100% enter the highest bin. |
| `is_capture` | Whether the SAN move contains `x`. |
| `dest_square` | Destination square parsed from SAN; castling maps to the king's destination. |
| `is_blunder` | Whether `cp_loss >= 100`. |
| `is_severe` | Whether `cp_loss >= 300`. |
| `phase` | Opening (1-12), middlegame (13-35), or endgame (36+). |

## Website aggregates

| File | Unit and fields |
|---|---|
| `summary.json` | Final counts, moves per band, date range, definitions, and thresholds. |
| `blunder_by_band.csv` | One row per band: moves, blunders, severe errors, and both rates. |
| `blunder_by_clock.csv` | One row per band and clock bin: counts and blunder/severe-error rates. |
| `clock_groups.csv` | One row per band and comparison group (`<=10%` or `>50%`): moves and blunder rate. |
| `first_severe.csv` | One row per band and move bin: game share/count, median, and counts by clock bin. |
| `squares.csv` | One row per band, clock bin, phase, and destination square: moves, captures, blunders, and severe errors. |
| `openings.csv` | One row per qualifying opening and band: ECO, game counts, popularity, and White score. |
| `severity_mix.csv` | One row per band: move total and shares for no error, 100-199, 200-299, and 300+ centipawn loss. |

## Exclusions

- Games without a fixed clock are excluded because clock share is undefined.
- Moves by players outside ratings 800-1799 are excluded.
- Moves without an engine evaluation are excluded from all rates.

The final analytical sample contains 49,959 games and 3,124,204 evaluated moves.
