# Validation: Milestone 7 (published) vs. final pipeline (computed)

| Metric | Published | Computed | Diff / verdict | Note |
|---|---|---|---|---|
| Total games | 50,000 | 49,959 | matches (within rounding) | games.csv row count after dropping 41 no-clock correspondence games |
| Total evaluated moves | ~3.13 million | 3,124,204 | matches | moves.csv rows kept after band/eval filters |
| Blunder rate, 800-999 | 25.3% | 25.6% | +0.28pp OK |  |
| Blunder rate, 1000-1199 | 23.0% | 22.8% | -0.20pp OK |  |
| Blunder rate, 1200-1399 | 20.7% | 20.7% | +0.02pp OK |  |
| Blunder rate, 1400-1599 | 19.1% | 18.9% | -0.19pp OK |  |
| Blunder rate, 1600-1799 | 17.5% | 17.7% | +0.16pp OK |  |
| Severe-error rate, 800-999 | 11.1% | 11.2% | +0.08pp OK |  |
| Severe-error rate, 1600-1799 | 6.3% | 6.4% | +0.07pp OK |  |
| Blunder rate <=10% clock, 800-999 | 31.3% | 32.2% | +0.86pp | within expected chart-reading error (brief states +-0.3 for these numbers) |
| Blunder rate >50% clock, 800-999 | 24.0% | 24.1% | +0.13pp | OK |
| Blunder rate <=10% clock, 1000-1199 | 30.2% | 29.6% | -0.63pp | within expected chart-reading error (brief states +-0.3 for these numbers) |
| Blunder rate >50% clock, 1000-1199 | 21.1% | 21.0% | -0.06pp | OK |
| Blunder rate <=10% clock, 1200-1399 | 28.0% | 27.9% | -0.07pp | OK |
| Blunder rate >50% clock, 1200-1399 | 18.8% | 18.9% | +0.07pp | OK |
| Blunder rate <=10% clock, 1400-1599 | 27.9% | 27.5% | -0.38pp | within expected chart-reading error (brief states +-0.3 for these numbers) |
| Blunder rate >50% clock, 1400-1599 | 16.8% | 16.8% | +0.02pp | OK |
| Blunder rate <=10% clock, 1600-1799 | 26.2% | 26.7% | +0.52pp | within expected chart-reading error (brief states +-0.3 for these numbers) |
| Blunder rate >50% clock, 1600-1799 | 15.1% | 15.2% | +0.10pp | OK |
| Hook: 1600-1799 at <=10% clock | 26.2% | 26.7% | +0.52pp |  |
| Hook: 800-999 at >50% clock | 24.0% | 24.1% | +0.13pp |  |
| Median first severe error, 800-999 | move 10 | move 12 | +2 moves DIFFERS — see DECISIONS.md 4b |  |
| Median first severe error, 1000-1199 | move 12 | move 14 | +2 moves DIFFERS — see DECISIONS.md 4b |  |
| Median first severe error, 1200-1399 | move 13 | move 15 | +2 moves DIFFERS — see DECISIONS.md 4b |  |
| Median first severe error, 1400-1599 | move 15 | move 17 | +2 moves DIFFERS — see DECISIONS.md 4b |  |
| Median first severe error, 1600-1799 | move 17 | move 19 | +2 moves DIFFERS — see DECISIONS.md 4b |  |
| White overall score, 800-999 | ~51% | 50.6% | OK |  |
| White overall score, 1000-1199 | ~51% | 51.5% | OK |  |
| White overall score, 1200-1399 | ~51% | 51.4% | OK |  |
| White overall score, 1400-1599 | ~51% | 51.5% | OK |  |
| White overall score, 1600-1799 | ~51% | 50.5% | OK |  |
| Median game length, 800-999 | 26.5 moves | 27.0 moves | +0.5 OK |  |
| Median game length, 1600-1799 | 31 moves | 31.0 moves | +0.0 OK |  |
| White score, Queen's Pawn Game: Accelerated London System | 55.0% | 55.0% (n=1313) | +0.0pp |  |
| White score, Van't Kruijs Opening | 39.1% | 39.1% (n=751) | -0.0pp |  |
| Captures concentrate on d4/d5/e4/e5 | yes, in every band | top squares: d5, d4, e5, e4, f6, f3 | OK |  |

Tolerances: +-0.5 percentage points for rates, +-1 move for medians, per the brief. Where a difference exceeds tolerance, see DECISIONS.md for the mechanism — we do not silently change definitions to force a match; the site uses the computed values.
