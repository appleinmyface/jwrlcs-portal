# Season 8 additional awards review

Most Improved Player is now selected manually. Its former score and rankings below are historical. Draft Steal now excludes Season 8 captains and requires preseason MMR below 1600. See the [revised Season 8 report](season-8-team-ratings.md).

Read-only calculation from the published JWRLCS season on December 3, 2026. All 30 regular-season series have official results. The following are projections or items for review. Publication is a separate administrator action.

| Award | Statistically qualified | Eligible after restrictions | Current result |
|---|---:|---:|---|
| Most Improved Player | Manual selection | Players on qualifying teams | Pending Selection |
| Clutch Player | 33 | 23 | zaK |
| Best Team Captain | 11 | 8 | Objective scores out of 75. Leadership evaluations pending. |
| Draft Steal | 0 | 0 | Draft evidence or Season 8 model validation pending. |
| Finals MVP | 0 | 0 | Pending championship result |
| Underdog Team | Manual selection | 8 playoff teams | Pending Selection |

## Administrator decisions

**Underdog Team.** The Season 8 migration nominates Catalyst as an editable draft. Catalyst was expected to miss playoffs and finished first in Group A at 4–1 in series, 19–9 in games, with 80 goals for and 63 against (+17). Any eligible team can be chosen. The public sees Pending Selection until staff publish the recipient and explanation. There is no Underdog score, ranking or recommendation.

**Best Team Captain.** The objective component uses the September 15 published preseason Power Rankings. Eight eligible captains need independent, documented leadership reviews. Each completed rubric contributes up to 25 points, averaged across evaluators. Objective totals below are out of 75.

**Draft Steal.** No candidates can be scored using verified draft status and sourced preseason MMR in this review. Missing draft evidence for the qualified population is listed below. The historical rating and drafted-starter designation need separate verification from current ratings and subsequent roster transactions. Leave-one-out median-slope predictions must beat a median-only baseline in mean absolute error. Actual Season 8 prediction error remains unavailable.

**Finals MVP.** Wait for an official champion. The Season 8 rule requires at least half the combined Grand Finals games, including a bracket reset, and one verified pressure appearance. Both finalists supply the comparison population. Only a player on the champion can win.

## Changes from the reference calculation

The eligible Most Improved and Clutch leaders match the supplied reference. Most Improved recalculates ABC123EBR to 77.60 (reference 77.67) and ent3grity to 71.08 (71.01). Heynamesjr leads statistically but missed playoffs. The Clutch top five match the reference to two decimals. Monk remains in the comparison population and is excluded from winning Clutch under the current MVP projection. Final approval uses the archived MVP recipient.

Ent3grity leads the objective captain calculation at 53.60/75 (reference 53.68). No captain has a final score here. The former statistical Underdog projection has been removed. Fortitude has been retired from the current lineup and historical recipients remain available.

## Data coverage and validation

Official results for S8-B-R5-M3, S8-A-R4-M2 contribute to team standings. Missing individual records cannot contribute appearances, pressure samples, or player statistics. Rankings below use the verified sample.

**Draft evidence awaiting verification** — monk, Albert, Rich, zaK, Program, Gamerbye, Wolf, gigan__, Sean -_-, nbdxjxyden, irat3, ent3grity, Mistere3085, ABC123EBR, Seth, ThiccDayd, Heynamesjr, K. O., zev, tristanreynolds, apple, schmeat, Caleb_J., Under o_0, DCXD, yaboiiderp., NBDxGrxnding, Alec, astralvibes, ForrestisTrees, J a c o b ., thehonoredknight, Jojobinks200.

Both migrations were installed on JWRLCS QA Staging. Its database has no Season 8 row. A disposable PostgreSQL fixture verified eligibility, private drafts, explicit approval, reopening drafts, published visibility, and immutable history. The calculations below were independently run against public Season 8 data.

The frontend suite, Season 8 read-only integration checks, TypeScript and the production build were exercised. Focused tests cover identical and signed values, pressure at different pre-game scores, excluded players remaining in the population, exact ties, outlier sensitivity, missing Finals data and a two-series bracket reset.

The optional `scheduled_series` setting in `additional_awards` configures the 80% series baseline. Most Improved Player no longer uses a comparison period.

## Rankings and points

Statistical ranks use unrounded totals. Ties for the recipient compare contributions from the first two metrics listed, then games and distinct series played. A remaining tie goes to staff for co-winner approval. Direct components have no second normalization. The display below rounds to two decimals. A full-precision export can be reproduced with `npx vite-node --config vitest.config.ts scripts/additional-awards-review.ts review.json`.

### Most Improved Player (retired calculation)

Rounds 1–2 versus 4–5. Five games in each period. Signed improvement plus late performance against the combined period baseline.

**Top five before restrictions** — Heynamesjr, ABC123EBR, nbdxjxyden, ent3grity, monk.

**Top five after restrictions** — ABC123EBR, ent3grity, monk, schmeat, zaK.

| Rank | Player | Score | Games | Series | Winner eligibility |
|---:|---|---:|---:|---:|---|
| 1 | Heynamesjr | 84.46 | 25 | 4 | Team eliminated from playoffs |
| 2 | ABC123EBR | 77.60 | 21 | 4 | Eligible |
| 3 | nbdxjxyden | 72.75 | 22 | 4 | Team eliminated from playoffs |
| 4 | ent3grity | 71.08 | 28 | 5 | Eligible |
| 5 | monk | 63.73 | 29 | 5 | Eligible |
| 6 | schmeat | 61.95 | 28 | 5 | Eligible |
| 7 | NBDxGrxnding | 61.21 | 22 | 4 | Team eliminated from playoffs |
| 8 | zaK | 61.04 | 30 | 5 | Eligible |
| 9 | yaboiiderp. | 60.91 | 32 | 5 | Eligible |
| 10 | Gamerbye | 60.41 | 31 | 5 | Eligible |
| 11 | Program | 58.03 | 28 | 5 | Eligible |
| 12 | Alec | 56.26 | 22 | 4 | Eligible |
| 13 | tristanreynolds | 52.06 | 31 | 5 | Eligible |
| 14 | Rich | 51.78 | 29 | 5 | Eligible |
| 15 | apple | 51.62 | 25 | 4 | Team eliminated from playoffs |
| 16 | DCXD | 50.58 | 30 | 5 | Eligible |
| 17 | Wolf | 49.64 | 30 | 5 | Eligible |
| 18 | zev | 48.26 | 25 | 4 | Team eliminated from playoffs |
| 19 | ThiccDayd | 46.73 | 29 | 5 | Eligible |
| 20 | Sean -_- | 44.55 | 22 | 4 | Team eliminated from playoffs |
| 21 | Under o_0 | 41.23 | 32 | 5 | Eligible |
| 22 | astralvibes | 40.85 | 24 | 4 | Eligible |
| 23 | irat3 | 39.84 | 28 | 5 | Eligible |
| 24 | Jojobinks200 | 39.65 | 29 | 5 | Eligible |
| 25 | Seth | 39.62 | 30 | 5 | Eligible |
| 26 | gigan__ | 32.14 | 30 | 5 | Eligible |
| 27 | Albert | 28.04 | 24 | 4 | Team eliminated from playoffs |
| 28 | Caleb_J. | 24.89 | 23 | 4 | Eligible |
| 29 | ForrestisTrees | 24.88 | 31 | 5 | Eligible |
| 30 | J a c o b . | 24.88 | 30 | 5 | Eligible |

<details>
<summary>All individual scoring breakdowns</summary>

| Player | Metric | Raw | Population mean | Percentile | Magnitude | Weight % | Points |
|---|---|---:|---:|---:|---:|---:|---:|
| Heynamesjr | goals | 0.53 | 0.01 | 89.66 | 79.58 | 15.00 | 12.31 |
| Heynamesjr | assists | 1.36 | 0.07 | 100.00 | 90.43 | 15.00 | 13.92 |
| Heynamesjr | saves | 1.06 | 0.06 | 96.55 | 83.30 | 15.00 | 12.99 |
| Heynamesjr | score | 225.58 | 2.23 | 100.00 | 89.46 | 15.00 | 13.81 |
| Heynamesjr | impact | 0.13 | -0.00 | 100.00 | 87.48 | 20.00 | 18.12 |
| Heynamesjr | late performance | 66.45 | — | — | — | 20.00 | 13.29 |
| ABC123EBR | goals | 0.78 | 0.01 | 96.55 | 84.09 | 15.00 | 13.08 |
| ABC123EBR | assists | 0.16 | 0.07 | 51.72 | 66.52 | 15.00 | 9.42 |
| ABC123EBR | saves | 1.02 | 0.06 | 89.66 | 82.78 | 15.00 | 12.68 |
| ABC123EBR | score | 178.27 | 2.23 | 96.55 | 87.37 | 15.00 | 13.45 |
| ABC123EBR | impact | 0.10 | -0.00 | 96.55 | 85.39 | 20.00 | 17.64 |
| ABC123EBR | late performance | 56.70 | — | — | — | 20.00 | 11.34 |
| nbdxjxyden | goals | 0.18 | 0.01 | 65.52 | 66.69 | 15.00 | 9.96 |
| nbdxjxyden | assists | 0.04 | 0.07 | 37.93 | 55.08 | 15.00 | 7.62 |
| nbdxjxyden | saves | 1.75 | 0.06 | 100.00 | 88.30 | 15.00 | 13.68 |
| nbdxjxyden | score | 144.85 | 2.23 | 93.10 | 85.31 | 15.00 | 13.09 |
| nbdxjxyden | impact | 0.05 | -0.00 | 93.10 | 78.18 | 20.00 | 16.38 |
| nbdxjxyden | late performance | 60.09 | — | — | — | 20.00 | 12.02 |
| ent3grity | goals | -0.07 | 0.01 | 41.38 | 41.78 | 15.00 | 6.25 |
| ent3grity | assists | 0.68 | 0.07 | 96.55 | 83.98 | 15.00 | 13.07 |
| ent3grity | saves | 1.02 | 0.06 | 93.10 | 82.78 | 15.00 | 12.80 |
| ent3grity | score | 75.40 | 2.23 | 86.21 | 77.79 | 15.00 | 11.98 |
| ent3grity | impact | 0.03 | -0.00 | 75.86 | 70.56 | 20.00 | 14.38 |
| ent3grity | late performance | 62.96 | — | — | — | 20.00 | 12.59 |
| monk | goals | 0.69 | 0.01 | 93.10 | 82.70 | 15.00 | 12.79 |
| monk | assists | 0.06 | 0.07 | 44.83 | 57.54 | 15.00 | 8.15 |
| monk | saves | -0.13 | 0.06 | 41.38 | 40.29 | 15.00 | 6.08 |
| monk | score | 82.83 | 2.23 | 89.66 | 78.94 | 15.00 | 12.24 |
| monk | impact | 0.01 | -0.00 | 51.72 | 56.52 | 20.00 | 11.06 |
| monk | late performance | 66.97 | — | — | — | 20.00 | 13.39 |
| schmeat | goals | 0.35 | 0.01 | 75.86 | 74.55 | 15.00 | 11.23 |
| schmeat | assists | 0.17 | 0.07 | 55.17 | 67.06 | 15.00 | 9.61 |
| schmeat | saves | 0.25 | 0.06 | 70.69 | 65.95 | 15.00 | 10.07 |
| schmeat | score | 19.30 | 2.23 | 65.52 | 62.13 | 15.00 | 9.45 |
| schmeat | impact | 0.01 | -0.00 | 58.62 | 61.26 | 20.00 | 12.12 |
| schmeat | late performance | 47.33 | — | — | — | 20.00 | 9.47 |
| NBDxGrxnding | goals | 0.36 | 0.01 | 79.31 | 75.02 | 15.00 | 11.41 |
| NBDxGrxnding | assists | -0.05 | 0.07 | 31.03 | 42.75 | 15.00 | 5.97 |
| NBDxGrxnding | saves | 0.15 | 0.06 | 58.62 | 60.71 | 15.00 | 9.03 |
| NBDxGrxnding | score | 46.71 | 2.23 | 82.76 | 71.83 | 15.00 | 11.18 |
| NBDxGrxnding | impact | 0.02 | -0.00 | 68.97 | 66.77 | 20.00 | 13.46 |
| NBDxGrxnding | late performance | 50.72 | — | — | — | 20.00 | 10.14 |
| zaK | goals | -0.55 | 0.01 | 10.34 | 19.98 | 15.00 | 2.64 |
| zaK | assists | 0.29 | 0.07 | 72.41 | 73.61 | 15.00 | 11.00 |
| zaK | saves | 0.80 | 0.06 | 86.21 | 79.93 | 15.00 | 12.22 |
| zaK | score | -9.47 | 2.23 | 41.38 | 43.21 | 15.00 | 6.41 |
| zaK | impact | 0.05 | -0.00 | 89.66 | 77.08 | 20.00 | 16.04 |
| zaK | late performance | 63.63 | — | — | — | 20.00 | 12.73 |
| yaboiiderp. | goals | 0.14 | 0.01 | 58.62 | 64.12 | 15.00 | 9.41 |
| yaboiiderp. | assists | -0.25 | 0.07 | 17.24 | 28.14 | 15.00 | 3.81 |
| yaboiiderp. | saves | 0.77 | 0.06 | 79.31 | 79.60 | 15.00 | 11.93 |
| yaboiiderp. | score | 45.45 | 2.23 | 79.31 | 71.50 | 15.00 | 11.02 |
| yaboiiderp. | impact | 0.04 | -0.00 | 82.76 | 74.97 | 20.00 | 15.38 |
| yaboiiderp. | late performance | 46.76 | — | — | — | 20.00 | 9.35 |
| Gamerbye | goals | 0.24 | 0.01 | 68.97 | 70.05 | 15.00 | 10.47 |
| Gamerbye | assists | 0.09 | 0.07 | 48.28 | 60.52 | 15.00 | 8.62 |
| Gamerbye | saves | -0.26 | 0.06 | 27.59 | 33.74 | 15.00 | 4.83 |
| Gamerbye | score | 21.50 | 2.23 | 68.97 | 63.15 | 15.00 | 9.69 |
| Gamerbye | impact | 0.04 | -0.00 | 79.31 | 74.75 | 20.00 | 15.18 |
| Gamerbye | late performance | 58.12 | — | — | — | 20.00 | 11.62 |
| Program | goals | 0.83 | 0.01 | 100.00 | 84.83 | 15.00 | 13.29 |
| Program | assists | 0.33 | 0.07 | 86.21 | 75.44 | 15.00 | 11.72 |
| Program | saves | -1.13 | 0.06 | 3.45 | 16.00 | 15.00 | 1.93 |
| Program | score | -2.67 | 2.23 | 44.83 | 47.88 | 15.00 | 7.07 |
| Program | impact | 0.01 | -0.00 | 55.17 | 60.60 | 20.00 | 11.85 |
| Program | late performance | 60.87 | — | — | — | 20.00 | 12.17 |
| Alec | goals | 0.06 | 0.01 | 48.28 | 56.80 | 15.00 | 8.20 |
| Alec | assists | 0.37 | 0.07 | 89.66 | 76.79 | 15.00 | 12.00 |
| Alec | saves | -0.24 | 0.06 | 34.48 | 34.36 | 15.00 | 5.16 |
| Alec | score | 7.96 | 2.23 | 55.17 | 55.83 | 15.00 | 8.35 |
| Alec | impact | 0.03 | -0.00 | 72.41 | 69.63 | 20.00 | 14.06 |
| Alec | late performance | 42.40 | — | — | — | 20.00 | 8.48 |
| tristanreynolds | goals | 0.16 | 0.01 | 62.07 | 65.11 | 15.00 | 9.65 |
| tristanreynolds | assists | 0.27 | 0.07 | 65.52 | 72.88 | 15.00 | 10.66 |
| tristanreynolds | saves | -1.03 | 0.06 | 10.34 | 17.08 | 15.00 | 2.31 |
| tristanreynolds | score | 2.31 | 2.23 | 51.72 | 51.85 | 15.00 | 7.77 |
| tristanreynolds | impact | 0.02 | -0.00 | 62.07 | 63.41 | 20.00 | 12.61 |
| tristanreynolds | late performance | 45.28 | — | — | — | 20.00 | 9.06 |
| Rich | goals | 0.42 | 0.01 | 86.21 | 76.72 | 15.00 | 11.86 |
| Rich | assists | -0.25 | 0.07 | 20.69 | 28.14 | 15.00 | 3.94 |
| Rich | saves | -0.25 | 0.06 | 31.03 | 34.05 | 15.00 | 4.99 |
| Rich | score | 28.00 | 2.23 | 72.41 | 65.86 | 15.00 | 10.12 |
| Rich | impact | -0.01 | -0.00 | 41.38 | 41.52 | 20.00 | 8.30 |
| Rich | late performance | 62.80 | — | — | — | 20.00 | 12.56 |
| apple | goals | 0.31 | 0.01 | 72.41 | 72.94 | 15.00 | 10.92 |
| apple | assists | 0.05 | 0.07 | 41.38 | 56.87 | 15.00 | 7.95 |
| apple | saves | 0.42 | 0.06 | 75.86 | 72.11 | 15.00 | 10.96 |
| apple | score | 8.27 | 2.23 | 58.62 | 56.03 | 15.00 | 8.50 |
| apple | impact | -0.07 | -0.00 | 10.34 | 19.32 | 20.00 | 3.42 |
| apple | late performance | 49.35 | — | — | — | 20.00 | 9.87 |
| DCXD | goals | -0.17 | 0.01 | 34.48 | 34.26 | 15.00 | 5.15 |
| DCXD | assists | 0.32 | 0.07 | 75.86 | 74.99 | 15.00 | 11.28 |
| DCXD | saves | 0.11 | 0.06 | 55.17 | 58.36 | 15.00 | 8.63 |
| DCXD | score | 13.39 | 2.23 | 62.07 | 59.09 | 15.00 | 8.98 |
| DCXD | impact | -0.01 | -0.00 | 34.48 | 38.78 | 20.00 | 7.54 |
| DCXD | late performance | 45.00 | — | — | — | 20.00 | 9.00 |
| Wolf | goals | -0.78 | 0.01 | 3.45 | 15.81 | 15.00 | 1.91 |
| Wolf | assists | -0.14 | 0.07 | 27.59 | 34.96 | 15.00 | 4.97 |
| Wolf | saves | 0.78 | 0.06 | 82.76 | 79.64 | 15.00 | 12.06 |
| Wolf | score | -36.58 | 2.23 | 24.14 | 31.12 | 15.00 | 4.41 |
| Wolf | impact | 0.05 | -0.00 | 86.21 | 76.23 | 20.00 | 15.74 |
| Wolf | late performance | 52.74 | — | — | — | 20.00 | 10.55 |
| zev | goals | 0.40 | 0.01 | 82.76 | 76.13 | 15.00 | 11.67 |
| zev | assists | -0.04 | 0.07 | 34.48 | 44.66 | 15.00 | 6.32 |
| zev | saves | -0.14 | 0.06 | 37.93 | 39.55 | 15.00 | 5.87 |
| zev | score | 36.67 | 2.23 | 75.86 | 68.91 | 15.00 | 10.60 |
| zev | impact | -0.06 | -0.00 | 13.79 | 20.78 | 20.00 | 3.81 |
| zev | late performance | 49.99 | — | — | — | 20.00 | 10.00 |
| ThiccDayd | goals | -0.33 | 0.01 | 24.14 | 26.06 | 15.00 | 3.84 |
| ThiccDayd | assists | 0.42 | 0.07 | 93.10 | 78.21 | 15.00 | 12.29 |
| ThiccDayd | saves | 0.25 | 0.06 | 70.69 | 65.95 | 15.00 | 10.07 |
| ThiccDayd | score | -17.42 | 2.23 | 34.48 | 38.79 | 15.00 | 5.66 |
| ThiccDayd | impact | -0.05 | -0.00 | 24.14 | 23.40 | 20.00 | 4.72 |
| ThiccDayd | late performance | 50.80 | — | — | — | 20.00 | 10.16 |
| Sean -_- | goals | -0.10 | 0.01 | 37.93 | 39.20 | 15.00 | 5.83 |
| Sean -_- | assists | -0.40 | 0.07 | 6.90 | 22.29 | 15.00 | 2.77 |
| Sean -_- | saves | 0.20 | 0.06 | 65.52 | 63.63 | 15.00 | 9.62 |
| Sean -_- | score | -78.10 | 2.23 | 13.79 | 21.78 | 15.00 | 2.97 |
| Sean -_- | impact | 0.02 | -0.00 | 65.52 | 64.75 | 20.00 | 12.99 |
| Sean -_- | late performance | 51.92 | — | — | — | 20.00 | 10.38 |
| Under o_0 | goals | -0.20 | 0.01 | 31.03 | 32.10 | 15.00 | 4.78 |
| Under o_0 | assists | 0.19 | 0.07 | 58.62 | 68.59 | 15.00 | 9.92 |
| Under o_0 | saves | -0.08 | 0.06 | 44.83 | 43.24 | 15.00 | 6.55 |
| Under o_0 | score | -10.73 | 2.23 | 37.93 | 42.45 | 15.00 | 6.20 |
| Under o_0 | impact | -0.03 | -0.00 | 27.59 | 29.26 | 20.00 | 5.77 |
| Under o_0 | late performance | 40.13 | — | — | — | 20.00 | 8.03 |
| astralvibes | goals | 0.08 | 0.01 | 51.72 | 59.34 | 15.00 | 8.62 |
| astralvibes | assists | 0.33 | 0.07 | 82.76 | 75.44 | 15.00 | 11.59 |
| astralvibes | saves | -0.58 | 0.06 | 13.79 | 23.88 | 15.00 | 3.20 |
| astralvibes | score | -32.75 | 2.23 | 31.03 | 32.40 | 15.00 | 4.81 |
| astralvibes | impact | -0.03 | -0.00 | 31.03 | 30.35 | 20.00 | 6.10 |
| astralvibes | late performance | 32.63 | — | — | — | 20.00 | 6.53 |
| irat3 | goals | -0.05 | 0.01 | 44.83 | 44.20 | 15.00 | 6.65 |
| irat3 | assists | 0.33 | 0.07 | 79.31 | 75.14 | 15.00 | 11.43 |
| irat3 | saves | -0.33 | 0.06 | 20.69 | 30.77 | 15.00 | 4.24 |
| irat3 | score | -40.50 | 2.23 | 20.69 | 29.91 | 15.00 | 4.14 |
| irat3 | impact | -0.07 | -0.00 | 6.90 | 18.34 | 20.00 | 3.10 |
| irat3 | late performance | 51.44 | — | — | — | 20.00 | 10.29 |
| Jojobinks200 | goals | 0.10 | 0.01 | 55.17 | 60.80 | 15.00 | 8.91 |
| Jojobinks200 | assists | -0.19 | 0.07 | 24.14 | 31.70 | 15.00 | 4.47 |
| Jojobinks200 | saves | 0.07 | 0.06 | 48.28 | 55.90 | 15.00 | 8.10 |
| Jojobinks200 | score | 0.97 | 2.23 | 48.28 | 50.79 | 15.00 | 7.52 |
| Jojobinks200 | impact | -0.01 | -0.00 | 37.93 | 40.75 | 20.00 | 8.01 |
| Jojobinks200 | late performance | 13.19 | — | — | — | 20.00 | 2.64 |
| Seth | goals | -0.34 | 0.01 | 20.69 | 25.78 | 15.00 | 3.68 |
| Seth | assists | -0.33 | 0.07 | 13.79 | 24.84 | 15.00 | 3.31 |
| Seth | saves | 0.18 | 0.06 | 62.07 | 62.71 | 15.00 | 9.38 |
| Seth | score | -34.41 | 2.23 | 27.59 | 31.83 | 15.00 | 4.62 |
| Seth | impact | 0.00 | -0.00 | 44.83 | 51.33 | 20.00 | 9.94 |
| Seth | late performance | 43.45 | — | — | — | 20.00 | 8.69 |
| gigan__ | goals | -0.48 | 0.01 | 17.24 | 21.41 | 15.00 | 3.06 |
| gigan__ | assists | -0.44 | 0.07 | 3.45 | 21.16 | 15.00 | 2.51 |
| gigan__ | saves | -0.27 | 0.06 | 24.14 | 33.23 | 15.00 | 4.64 |
| gigan__ | score | -92.23 | 2.23 | 10.34 | 19.76 | 15.00 | 2.61 |
| gigan__ | impact | 0.00 | -0.00 | 48.28 | 53.69 | 20.00 | 10.47 |
| gigan__ | late performance | 44.29 | — | — | — | 20.00 | 8.86 |
| Albert | goals | -0.82 | 0.01 | 0.00 | 15.38 | 15.00 | 1.73 |
| Albert | assists | 0.22 | 0.07 | 62.07 | 70.12 | 15.00 | 10.22 |
| Albert | saves | -1.15 | 0.06 | 0.00 | 15.84 | 15.00 | 1.78 |
| Albert | score | -176.13 | 2.23 | 0.00 | 12.75 | 15.00 | 1.43 |
| Albert | impact | -0.09 | -0.00 | 3.45 | 15.52 | 20.00 | 2.50 |
| Albert | late performance | 51.88 | — | — | — | 20.00 | 10.38 |
| Caleb_J. | goals | -0.62 | 0.01 | 6.90 | 18.50 | 15.00 | 2.34 |
| Caleb_J. | assists | 0.27 | 0.07 | 68.97 | 72.94 | 15.00 | 10.79 |
| Caleb_J. | saves | -1.07 | 0.06 | 6.90 | 16.61 | 15.00 | 2.13 |
| Caleb_J. | score | -135.78 | 2.23 | 3.45 | 15.37 | 15.00 | 1.86 |
| Caleb_J. | impact | -0.12 | -0.00 | 0.00 | 12.85 | 20.00 | 1.93 |
| Caleb_J. | late performance | 29.24 | — | — | — | 20.00 | 5.85 |
| ForrestisTrees | goals | -0.21 | 0.01 | 27.59 | 31.44 | 15.00 | 4.57 |
| ForrestisTrees | assists | -0.39 | 0.07 | 10.34 | 22.74 | 15.00 | 2.95 |
| ForrestisTrees | saves | -0.41 | 0.06 | 17.24 | 28.14 | 15.00 | 3.81 |
| ForrestisTrees | score | -75.13 | 2.23 | 17.24 | 22.26 | 15.00 | 3.15 |
| ForrestisTrees | impact | -0.06 | -0.00 | 17.24 | 21.30 | 20.00 | 4.06 |
| ForrestisTrees | late performance | 31.72 | — | — | — | 20.00 | 6.34 |
| J a c o b . | goals | -0.54 | 0.01 | 13.79 | 20.13 | 15.00 | 2.78 |
| J a c o b . | assists | -1.25 | 0.07 | 0.00 | 10.26 | 15.00 | 1.15 |
| J a c o b . | saves | 0.10 | 0.06 | 51.72 | 57.89 | 15.00 | 8.45 |
| J a c o b . | score | -128.80 | 2.23 | 6.90 | 15.94 | 15.00 | 2.05 |
| J a c o b . | impact | -0.05 | -0.00 | 20.69 | 22.90 | 20.00 | 4.47 |
| J a c o b . | late performance | 29.85 | — | — | — | 20.00 | 5.97 |

</details>

### Clutch Player

Four pressure games across three series. Match-point games count 1×, 2× or 3× according to the score before kickoff.

**Top five before restrictions** — zaK, Mistere3085, Program, monk, Seth.

**Top five after restrictions** — zaK, Program, Seth, schmeat, tristanreynolds.

| Rank | Player | Score | Games | Series | Winner eligibility |
|---:|---|---:|---:|---:|---|
| 1 | zaK | 67.16 | 30 | 5 | Eligible |
| 2 | Mistere3085 | 62.35 | 20 | 4 | Team eliminated from playoffs |
| 3 | Program | 59.67 | 28 | 5 | Eligible |
| 4 | monk | 59.37 | 29 | 5 | MVP exclusivity |
| 5 | Seth | 57.45 | 30 | 5 | Eligible |
| 6 | Albert | 56.38 | 24 | 4 | Team eliminated from playoffs |
| 7 | schmeat | 54.32 | 28 | 5 | Eligible |
| 8 | tristanreynolds | 54.28 | 31 | 5 | Eligible |
| 9 | yaboiiderp. | 53.64 | 32 | 5 | Eligible |
| 10 | DCXD | 53.18 | 30 | 5 | Eligible |
| 11 | zev | 52.97 | 25 | 4 | Team eliminated from playoffs |
| 12 | Sean -_- | 51.28 | 22 | 4 | Team eliminated from playoffs |
| 13 | ABC123EBR | 50.87 | 21 | 4 | Eligible |
| 14 | ForrestisTrees | 50.54 | 31 | 5 | Eligible |
| 15 | irat3 | 50.39 | 28 | 5 | Eligible |
| 16 | apple | 49.81 | 25 | 4 | Team eliminated from playoffs |
| 17 | nbdxjxyden | 49.36 | 22 | 4 | Team eliminated from playoffs |
| 18 | Gamerbye | 48.92 | 31 | 5 | Eligible |
| 19 | astralvibes | 48.16 | 24 | 4 | Eligible |
| 20 | Under o_0 | 48.13 | 32 | 5 | Eligible |
| 21 | ThiccDayd | 47.75 | 29 | 5 | Eligible |
| 22 | Wolf | 47.41 | 30 | 5 | Eligible |
| 23 | Caleb_J. | 45.07 | 23 | 4 | Eligible |
| 24 | Heynamesjr | 44.90 | 25 | 4 | Team eliminated from playoffs |
| 25 | Alec | 44.02 | 22 | 4 | Eligible |
| 26 | NBDxGrxnding | 43.87 | 22 | 4 | Team eliminated from playoffs |
| 27 | gigan__ | 42.40 | 30 | 5 | Eligible |
| 28 | ent3grity | 42.30 | 28 | 5 | Eligible |
| 29 | thehonoredknight | 41.32 | 20 | 4 | Team eliminated from playoffs |
| 30 | Rich | 38.63 | 29 | 5 | Eligible |
| 31 | J a c o b . | 31.81 | 30 | 5 | Eligible |
| 32 | K. O. | 29.67 | 21 | 4 | Eligible |
| 33 | Jojobinks200 | 16.61 | 29 | 5 | Eligible |

<details>
<summary>All individual scoring breakdowns</summary>

| Player | Metric | Raw | Population mean | Percentile | Magnitude | Weight % | Points |
|---|---|---:|---:|---:|---:|---:|---:|
| zaK | goals | 1.50 | 0.82 | 93.75 | 64.52 | 25.00 | 17.96 |
| zaK | saves | 2.28 | 1.52 | 90.62 | 60.00 | 20.00 | 13.53 |
| zaK | impact | 0.45 | 0.33 | 96.88 | 57.81 | 20.00 | 13.51 |
| zaK | win | 0.67 | 0.51 | 82.81 | 56.52 | 20.00 | 12.62 |
| zaK | assists | 0.89 | 0.61 | 76.56 | 59.30 | 15.00 | 9.54 |
| Mistere3085 | goals | 0.89 | 0.82 | 65.62 | 51.86 | 25.00 | 13.83 |
| Mistere3085 | saves | 1.89 | 1.52 | 75.00 | 55.44 | 20.00 | 12.07 |
| Mistere3085 | impact | 0.39 | 0.33 | 84.38 | 54.32 | 20.00 | 12.37 |
| Mistere3085 | win | 0.67 | 0.51 | 82.81 | 56.52 | 20.00 | 12.62 |
| Mistere3085 | assists | 1.33 | 0.61 | 100.00 | 68.60 | 15.00 | 11.47 |
| Program | goals | 0.75 | 0.82 | 50.00 | 47.62 | 25.00 | 12.05 |
| Program | saves | 2.00 | 1.52 | 82.81 | 56.85 | 20.00 | 12.67 |
| Program | impact | 0.43 | 0.33 | 93.75 | 56.33 | 20.00 | 13.14 |
| Program | win | 0.67 | 0.51 | 82.81 | 56.52 | 20.00 | 12.62 |
| Program | assists | 0.83 | 0.61 | 71.88 | 57.73 | 15.00 | 9.19 |
| monk | goals | 2.44 | 0.82 | 100.00 | 74.71 | 25.00 | 20.26 |
| monk | saves | 4.00 | 1.52 | 100.00 | 72.49 | 20.00 | 15.87 |
| monk | impact | 0.67 | 0.33 | 100.00 | 66.96 | 20.00 | 15.04 |
| monk | win | 0.31 | 0.51 | 10.94 | 37.86 | 20.00 | 6.23 |
| monk | assists | 0.12 | 0.61 | 1.56 | 17.00 | 15.00 | 1.97 |
| Seth | goals | 1.11 | 0.82 | 87.50 | 57.39 | 25.00 | 16.23 |
| Seth | saves | 1.50 | 1.52 | 62.50 | 49.70 | 20.00 | 10.58 |
| Seth | impact | 0.32 | 0.33 | 43.75 | 49.28 | 20.00 | 9.58 |
| Seth | win | 0.67 | 0.51 | 82.81 | 56.52 | 20.00 | 12.62 |
| Seth | assists | 0.72 | 0.61 | 62.50 | 54.20 | 15.00 | 8.44 |
| Albert | goals | 0.62 | 0.82 | 26.56 | 42.72 | 25.00 | 9.67 |
| Albert | saves | 3.38 | 1.52 | 96.88 | 69.03 | 20.00 | 15.20 |
| Albert | impact | 0.42 | 0.33 | 90.62 | 56.08 | 20.00 | 12.94 |
| Albert | win | 0.38 | 0.51 | 32.81 | 42.85 | 20.00 | 8.07 |
| Albert | assists | 1.00 | 0.61 | 93.75 | 62.10 | 15.00 | 10.50 |
| schmeat | goals | 0.92 | 0.82 | 71.88 | 52.63 | 25.00 | 14.36 |
| schmeat | saves | 1.50 | 1.52 | 62.50 | 49.70 | 20.00 | 10.58 |
| schmeat | impact | 0.32 | 0.33 | 40.62 | 49.05 | 20.00 | 9.39 |
| schmeat | win | 0.67 | 0.51 | 82.81 | 56.52 | 20.00 | 12.62 |
| schmeat | assists | 0.58 | 0.61 | 50.00 | 48.88 | 15.00 | 7.37 |
| tristanreynolds | goals | 0.89 | 0.82 | 68.75 | 52.03 | 25.00 | 14.05 |
| tristanreynolds | saves | 1.89 | 1.52 | 78.12 | 55.51 | 20.00 | 12.23 |
| tristanreynolds | impact | 0.34 | 0.33 | 62.50 | 50.98 | 20.00 | 10.77 |
| tristanreynolds | win | 0.53 | 0.51 | 53.12 | 50.64 | 20.00 | 10.25 |
| tristanreynolds | assists | 0.53 | 0.61 | 46.88 | 46.31 | 15.00 | 6.97 |
| yaboiiderp. | goals | 1.05 | 0.82 | 84.38 | 56.00 | 25.00 | 15.77 |
| yaboiiderp. | saves | 1.00 | 1.52 | 20.31 | 39.71 | 20.00 | 6.97 |
| yaboiiderp. | impact | 0.35 | 0.33 | 65.62 | 51.38 | 20.00 | 10.99 |
| yaboiiderp. | win | 0.65 | 0.51 | 70.31 | 55.89 | 20.00 | 11.90 |
| yaboiiderp. | assists | 0.70 | 0.61 | 53.12 | 53.43 | 15.00 | 8.00 |
| DCXD | goals | 0.53 | 0.82 | 15.62 | 39.09 | 25.00 | 8.31 |
| DCXD | saves | 1.59 | 1.52 | 68.75 | 51.13 | 20.00 | 11.11 |
| DCXD | impact | 0.37 | 0.33 | 75.00 | 52.47 | 20.00 | 11.62 |
| DCXD | win | 0.65 | 0.51 | 65.62 | 55.78 | 20.00 | 11.65 |
| DCXD | assists | 1.00 | 0.61 | 93.75 | 62.10 | 15.00 | 10.50 |
| zev | goals | 0.77 | 0.82 | 56.25 | 48.25 | 25.00 | 12.56 |
| zev | saves | 1.31 | 1.52 | 39.06 | 46.27 | 20.00 | 8.89 |
| zev | impact | 0.38 | 0.33 | 78.12 | 53.09 | 20.00 | 11.87 |
| zev | win | 0.46 | 0.51 | 40.62 | 47.36 | 20.00 | 9.14 |
| zev | assists | 1.00 | 0.61 | 93.75 | 62.10 | 15.00 | 10.50 |
| Sean -_- | goals | 1.54 | 0.82 | 96.88 | 65.09 | 25.00 | 18.26 |
| Sean -_- | saves | 1.38 | 1.52 | 46.88 | 47.70 | 20.00 | 9.50 |
| Sean -_- | impact | 0.33 | 0.33 | 53.12 | 50.04 | 20.00 | 10.16 |
| Sean -_- | win | 0.38 | 0.51 | 32.81 | 42.85 | 20.00 | 8.07 |
| Sean -_- | assists | 0.38 | 0.61 | 25.00 | 38.66 | 15.00 | 5.29 |
| ABC123EBR | goals | 1.00 | 0.82 | 78.12 | 54.80 | 25.00 | 15.16 |
| ABC123EBR | saves | 0.44 | 1.52 | 3.12 | 22.64 | 20.00 | 3.55 |
| ABC123EBR | impact | 0.27 | 0.33 | 18.75 | 45.13 | 20.00 | 7.71 |
| ABC123EBR | win | 1.00 | 0.51 | 100.00 | 66.10 | 20.00 | 14.91 |
| ABC123EBR | assists | 0.89 | 0.61 | 76.56 | 59.30 | 15.00 | 9.54 |
| ForrestisTrees | goals | 1.00 | 0.82 | 78.12 | 54.80 | 25.00 | 15.16 |
| ForrestisTrees | saves | 0.89 | 1.52 | 15.62 | 37.08 | 20.00 | 6.34 |
| ForrestisTrees | impact | 0.30 | 0.33 | 31.25 | 47.31 | 20.00 | 8.66 |
| ForrestisTrees | win | 0.53 | 0.51 | 53.12 | 50.64 | 20.00 | 10.25 |
| ForrestisTrees | assists | 0.95 | 0.61 | 87.50 | 60.82 | 15.00 | 10.12 |
| irat3 | goals | 0.64 | 0.82 | 31.25 | 43.80 | 25.00 | 10.16 |
| irat3 | saves | 1.64 | 1.52 | 71.88 | 51.97 | 20.00 | 11.39 |
| irat3 | impact | 0.32 | 0.33 | 37.50 | 48.93 | 20.00 | 9.21 |
| irat3 | win | 0.64 | 0.51 | 60.94 | 55.62 | 20.00 | 11.39 |
| irat3 | assists | 0.71 | 0.61 | 57.81 | 53.93 | 15.00 | 8.24 |
| apple | goals | 1.15 | 0.82 | 90.62 | 58.31 | 25.00 | 16.60 |
| apple | saves | 1.46 | 1.52 | 56.25 | 49.05 | 20.00 | 10.17 |
| apple | impact | 0.33 | 0.33 | 56.25 | 50.23 | 20.00 | 10.35 |
| apple | win | 0.46 | 0.51 | 40.62 | 47.36 | 20.00 | 9.14 |
| apple | assists | 0.23 | 0.61 | 12.50 | 27.44 | 15.00 | 3.56 |
| nbdxjxyden | goals | 0.75 | 0.82 | 50.00 | 47.62 | 25.00 | 12.05 |
| nbdxjxyden | saves | 2.25 | 1.52 | 87.50 | 59.71 | 20.00 | 13.33 |
| nbdxjxyden | impact | 0.39 | 0.33 | 81.25 | 54.09 | 20.00 | 12.18 |
| nbdxjxyden | win | 0.25 | 0.51 | 4.69 | 32.77 | 20.00 | 5.15 |
| nbdxjxyden | assists | 0.50 | 0.61 | 42.19 | 45.04 | 15.00 | 6.65 |
| Gamerbye | goals | 0.74 | 0.82 | 43.75 | 47.18 | 25.00 | 11.58 |
| Gamerbye | saves | 0.84 | 1.52 | 12.50 | 35.68 | 20.00 | 5.98 |
| Gamerbye | impact | 0.36 | 0.33 | 71.88 | 51.87 | 20.00 | 11.37 |
| Gamerbye | win | 0.53 | 0.51 | 53.12 | 50.64 | 20.00 | 10.25 |
| Gamerbye | assists | 0.89 | 0.61 | 81.25 | 59.45 | 15.00 | 9.74 |
| astralvibes | goals | 0.73 | 0.82 | 40.62 | 46.85 | 25.00 | 11.32 |
| astralvibes | saves | 1.45 | 1.52 | 53.12 | 48.93 | 20.00 | 10.00 |
| astralvibes | impact | 0.26 | 0.33 | 12.50 | 43.48 | 20.00 | 7.15 |
| astralvibes | win | 0.73 | 0.51 | 93.75 | 58.64 | 20.00 | 13.48 |
| astralvibes | assists | 0.45 | 0.61 | 37.50 | 42.69 | 15.00 | 6.21 |
| Under o_0 | goals | 0.75 | 0.82 | 50.00 | 47.62 | 25.00 | 12.05 |
| Under o_0 | saves | 1.35 | 1.52 | 43.75 | 47.07 | 20.00 | 9.25 |
| Under o_0 | impact | 0.30 | 0.33 | 34.38 | 47.65 | 20.00 | 8.87 |
| Under o_0 | win | 0.65 | 0.51 | 70.31 | 55.89 | 20.00 | 11.90 |
| Under o_0 | assists | 0.45 | 0.61 | 34.38 | 42.45 | 15.00 | 6.06 |
| ThiccDayd | goals | 0.71 | 0.82 | 37.50 | 46.40 | 25.00 | 11.04 |
| ThiccDayd | saves | 1.43 | 1.52 | 50.00 | 48.48 | 20.00 | 9.77 |
| ThiccDayd | impact | 0.36 | 0.33 | 68.75 | 51.81 | 20.00 | 11.21 |
| ThiccDayd | win | 0.36 | 0.51 | 26.56 | 41.05 | 20.00 | 7.49 |
| ThiccDayd | assists | 0.71 | 0.61 | 57.81 | 53.93 | 15.00 | 8.24 |
| Wolf | goals | 0.67 | 0.82 | 34.38 | 44.69 | 25.00 | 10.53 |
| Wolf | saves | 2.44 | 1.52 | 93.75 | 61.69 | 20.00 | 13.94 |
| Wolf | impact | 0.42 | 0.33 | 87.50 | 55.78 | 20.00 | 12.74 |
| Wolf | win | 0.33 | 0.51 | 18.75 | 39.39 | 20.00 | 6.85 |
| Wolf | assists | 0.22 | 0.61 | 9.38 | 26.70 | 15.00 | 3.35 |
| Caleb_J. | goals | 0.85 | 0.82 | 62.50 | 50.63 | 25.00 | 13.40 |
| Caleb_J. | saves | 0.38 | 1.52 | 0.00 | 20.21 | 20.00 | 3.03 |
| Caleb_J. | impact | 0.21 | 0.33 | 3.12 | 38.94 | 20.00 | 6.00 |
| Caleb_J. | win | 0.77 | 0.51 | 96.88 | 60.00 | 20.00 | 13.84 |
| Caleb_J. | assists | 0.77 | 0.61 | 67.19 | 55.77 | 15.00 | 8.79 |
| Heynamesjr | goals | 0.62 | 0.82 | 26.56 | 42.72 | 25.00 | 9.67 |
| Heynamesjr | saves | 1.31 | 1.52 | 39.06 | 46.27 | 20.00 | 8.89 |
| Heynamesjr | impact | 0.29 | 0.33 | 28.12 | 46.65 | 20.00 | 8.40 |
| Heynamesjr | win | 0.46 | 0.51 | 40.62 | 47.36 | 20.00 | 9.14 |
| Heynamesjr | assists | 0.77 | 0.61 | 67.19 | 55.77 | 15.00 | 8.79 |
| Alec | goals | 0.20 | 0.82 | 3.12 | 19.51 | 25.00 | 3.85 |
| Alec | saves | 2.00 | 1.52 | 82.81 | 56.85 | 20.00 | 12.67 |
| Alec | impact | 0.27 | 0.33 | 21.88 | 45.27 | 20.00 | 7.88 |
| Alec | win | 0.50 | 0.51 | 46.88 | 49.36 | 20.00 | 9.75 |
| Alec | assists | 0.90 | 0.61 | 84.38 | 59.60 | 15.00 | 9.87 |
| NBDxGrxnding | goals | 1.00 | 0.82 | 78.12 | 54.80 | 25.00 | 15.16 |
| NBDxGrxnding | saves | 1.25 | 1.52 | 34.38 | 45.15 | 20.00 | 8.49 |
| NBDxGrxnding | impact | 0.33 | 0.33 | 50.00 | 49.82 | 20.00 | 9.97 |
| NBDxGrxnding | win | 0.25 | 0.51 | 4.69 | 32.77 | 20.00 | 5.15 |
| NBDxGrxnding | assists | 0.38 | 0.61 | 21.88 | 38.06 | 15.00 | 5.10 |
| gigan__ | goals | 0.50 | 0.82 | 10.94 | 37.74 | 25.00 | 7.76 |
| gigan__ | saves | 1.50 | 1.52 | 62.50 | 49.70 | 20.00 | 10.58 |
| gigan__ | impact | 0.34 | 0.33 | 59.38 | 50.62 | 20.00 | 10.56 |
| gigan__ | win | 0.33 | 0.51 | 18.75 | 39.39 | 20.00 | 6.85 |
| gigan__ | assists | 0.50 | 0.61 | 42.19 | 45.04 | 15.00 | 6.65 |
| ent3grity | goals | 0.79 | 0.82 | 59.38 | 48.78 | 25.00 | 12.86 |
| ent3grity | saves | 1.07 | 1.52 | 25.00 | 41.37 | 20.00 | 7.46 |
| ent3grity | impact | 0.26 | 0.33 | 15.62 | 44.38 | 20.00 | 7.44 |
| ent3grity | win | 0.64 | 0.51 | 60.94 | 55.62 | 20.00 | 11.39 |
| ent3grity | assists | 0.21 | 0.61 | 6.25 | 25.99 | 15.00 | 3.16 |
| thehonoredknight | goals | 0.56 | 0.82 | 18.75 | 40.24 | 25.00 | 8.72 |
| thehonoredknight | saves | 1.11 | 1.52 | 28.12 | 42.26 | 20.00 | 7.74 |
| thehonoredknight | impact | 0.22 | 0.33 | 6.25 | 40.10 | 20.00 | 6.33 |
| thehonoredknight | win | 0.67 | 0.51 | 82.81 | 56.52 | 20.00 | 12.62 |
| thehonoredknight | assists | 0.44 | 0.61 | 31.25 | 42.14 | 15.00 | 5.91 |
| Rich | goals | 0.57 | 0.82 | 21.88 | 40.92 | 25.00 | 9.04 |
| Rich | saves | 1.14 | 1.52 | 31.25 | 42.95 | 20.00 | 8.00 |
| Rich | impact | 0.33 | 0.33 | 46.88 | 49.79 | 20.00 | 9.81 |
| Rich | win | 0.36 | 0.51 | 26.56 | 41.05 | 20.00 | 7.49 |
| Rich | assists | 0.29 | 0.61 | 18.75 | 31.89 | 15.00 | 4.29 |
| J a c o b . | goals | 0.44 | 0.82 | 6.25 | 35.01 | 25.00 | 6.96 |
| J a c o b . | saves | 0.83 | 1.52 | 9.38 | 35.44 | 20.00 | 5.78 |
| J a c o b . | impact | 0.24 | 0.33 | 9.38 | 42.17 | 20.00 | 6.79 |
| J a c o b . | win | 0.33 | 0.51 | 18.75 | 39.39 | 20.00 | 6.85 |
| J a c o b . | assists | 0.39 | 0.61 | 28.12 | 38.93 | 15.00 | 5.43 |
| K. O. | goals | 0.50 | 0.82 | 10.94 | 37.74 | 25.00 | 7.76 |
| K. O. | saves | 1.00 | 1.52 | 20.31 | 39.71 | 20.00 | 6.97 |
| K. O. | impact | 0.28 | 0.33 | 25.00 | 45.97 | 20.00 | 8.15 |
| K. O. | win | 0.12 | 0.51 | 0.00 | 19.59 | 20.00 | 2.94 |
| K. O. | assists | 0.25 | 0.61 | 15.62 | 29.06 | 15.00 | 3.86 |
| Jojobinks200 | goals | 0.06 | 0.82 | 0.00 | 7.04 | 25.00 | 1.32 |
| Jojobinks200 | saves | 0.56 | 1.52 | 6.25 | 27.03 | 20.00 | 4.37 |
| Jojobinks200 | impact | 0.07 | 0.33 | 0.00 | 18.17 | 20.00 | 2.73 |
| Jojobinks200 | win | 0.31 | 0.51 | 10.94 | 37.86 | 20.00 | 6.23 |
| Jojobinks200 | assists | 0.12 | 0.61 | 1.56 | 17.00 | 15.00 | 1.97 |

</details>

### Best Team Captain

Preseason finish and team results plus MVP performance. Five documented leadership ratings contribute up to 25 points.

**Top five before restrictions** — ent3grity, Program, K. O., ForrestisTrees, zaK.

**Top five after restrictions** — ent3grity, Program, K. O., ForrestisTrees, zaK.

| Rank | Player | Score | Games | Series | Winner eligibility |
|---:|---|---:|---:|---:|---|
| 1 | ent3grity | 53.60 | 28 | 5 | Eligible |
| 2 | Program | 52.61 | 28 | 5 | Eligible |
| 3 | K. O. | 49.02 | 21 | 4 | Eligible |
| 4 | ForrestisTrees | 46.71 | 31 | 5 | Eligible |
| 5 | zaK | 41.65 | 30 | 5 | Eligible |
| 6 | Under o_0 | 40.36 | 32 | 5 | Eligible |
| 7 | Alec | 36.80 | 22 | 4 | Eligible |
| 8 | Wolf | 31.93 | 30 | 5 | Eligible |
| 9 | zev | 27.10 | 25 | 4 | Team eliminated from playoffs |
| 10 | Albert | 23.61 | 24 | 4 | Team eliminated from playoffs |
| 11 | nbdxjxyden | 16.74 | 22 | 4 | Team eliminated from playoffs |

<details>
<summary>All individual scoring breakdowns</summary>

| Player | Metric | Raw | Population mean | Percentile | Magnitude | Weight % | Points |
|---|---|---:|---:|---:|---:|---:|---:|
| ent3grity | above preseason finish | 3.00 | 0.36 | 80.00 | 77.97 | 20.00 | 15.69 |
| ent3grity | series wins | 0.80 | 0.53 | 90.00 | 60.27 | 20.00 | 13.54 |
| ent3grity | game wins | 0.68 | 0.51 | 100.00 | 57.20 | 15.00 | 10.19 |
| ent3grity | goal differential/game | 0.61 | 0.05 | 100.00 | 81.92 | 10.00 | 8.64 |
| ent3grity | individual performance | 55.37 | — | — | — | 10.00 | 5.54 |
| Program | above preseason finish | 5.00 | 0.36 | 100.00 | 83.95 | 20.00 | 17.59 |
| Program | series wins | 0.80 | 0.53 | 90.00 | 60.27 | 20.00 | 13.54 |
| Program | game wins | 0.57 | 0.51 | 90.00 | 52.95 | 15.00 | 9.33 |
| Program | goal differential/game | 0.18 | 0.05 | 40.00 | 67.09 | 10.00 | 6.03 |
| Program | individual performance | 61.12 | — | — | — | 10.00 | 6.11 |
| K. O. | above preseason finish | 4.00 | 0.36 | 90.00 | 81.43 | 20.00 | 16.71 |
| K. O. | series wins | 0.60 | 0.53 | 60.00 | 53.23 | 20.00 | 10.98 |
| K. O. | game wins | 0.55 | 0.51 | 70.00 | 52.08 | 15.00 | 8.48 |
| K. O. | goal differential/game | 0.34 | 0.05 | 90.00 | 75.03 | 10.00 | 7.88 |
| K. O. | individual performance | 49.65 | — | — | — | 10.00 | 4.97 |
| ForrestisTrees | above preseason finish | 2.00 | 0.36 | 70.00 | 72.92 | 20.00 | 14.44 |
| ForrestisTrees | series wins | 0.80 | 0.53 | 90.00 | 60.27 | 20.00 | 13.54 |
| ForrestisTrees | game wins | 0.55 | 0.51 | 60.00 | 51.93 | 15.00 | 8.09 |
| ForrestisTrees | goal differential/game | 0.19 | 0.05 | 60.00 | 68.00 | 10.00 | 6.60 |
| ForrestisTrees | individual performance | 40.37 | — | — | — | 10.00 | 4.04 |
| zaK | above preseason finish | 0.00 | 0.36 | 45.00 | 50.00 | 20.00 | 9.75 |
| zaK | series wins | 0.60 | 0.53 | 60.00 | 53.23 | 20.00 | 10.98 |
| zaK | game wins | 0.53 | 0.51 | 45.00 | 51.23 | 15.00 | 7.45 |
| zaK | goal differential/game | 0.27 | 0.05 | 80.00 | 71.83 | 10.00 | 7.39 |
| zaK | individual performance | 60.79 | — | — | — | 10.00 | 6.08 |
| Under o_0 | above preseason finish | 0.00 | 0.36 | 45.00 | 50.00 | 20.00 | 9.75 |
| Under o_0 | series wins | 0.60 | 0.53 | 60.00 | 53.23 | 20.00 | 10.98 |
| Under o_0 | game wins | 0.56 | 0.51 | 80.00 | 52.56 | 15.00 | 8.91 |
| Under o_0 | goal differential/game | 0.19 | 0.05 | 50.00 | 67.64 | 10.00 | 6.32 |
| Under o_0 | individual performance | 43.91 | — | — | — | 10.00 | 4.39 |
| Alec | above preseason finish | 1.00 | 0.36 | 60.00 | 64.86 | 20.00 | 12.73 |
| Alec | series wins | 0.40 | 0.53 | 25.00 | 43.14 | 20.00 | 7.72 |
| Alec | game wins | 0.52 | 0.51 | 30.00 | 50.47 | 15.00 | 6.80 |
| Alec | goal differential/game | 0.14 | 0.05 | 30.00 | 64.31 | 10.00 | 5.57 |
| Alec | individual performance | 39.69 | — | — | — | 10.00 | 3.97 |
| Wolf | above preseason finish | -3.00 | 0.36 | 15.00 | 22.03 | 20.00 | 4.06 |
| Wolf | series wins | 0.40 | 0.53 | 25.00 | 43.14 | 20.00 | 7.72 |
| Wolf | game wins | 0.53 | 0.51 | 45.00 | 51.23 | 15.00 | 7.45 |
| Wolf | goal differential/game | 0.23 | 0.05 | 70.00 | 70.21 | 10.00 | 7.02 |
| Wolf | individual performance | 56.90 | — | — | — | 10.00 | 5.69 |
| zev | above preseason finish | -3.00 | 0.36 | 15.00 | 22.03 | 20.00 | 4.06 |
| zev | series wins | 0.40 | 0.53 | 25.00 | 43.14 | 20.00 | 7.72 |
| zev | game wins | 0.44 | 0.51 | 20.00 | 46.43 | 15.00 | 5.97 |
| zev | goal differential/game | 0.04 | 0.05 | 20.00 | 55.21 | 10.00 | 4.64 |
| zev | individual performance | 47.06 | — | — | — | 10.00 | 4.71 |
| Albert | above preseason finish | -4.00 | 0.36 | 0.00 | 18.57 | 20.00 | 2.79 |
| Albert | series wins | 0.40 | 0.53 | 25.00 | 43.14 | 20.00 | 7.72 |
| Albert | game wins | 0.38 | 0.51 | 10.00 | 42.49 | 15.00 | 5.15 |
| Albert | goal differential/game | -0.46 | 0.05 | 10.00 | 21.44 | 10.00 | 1.86 |
| Albert | individual performance | 60.96 | — | — | — | 10.00 | 6.10 |
| nbdxjxyden | above preseason finish | -1.00 | 0.36 | 30.00 | 35.14 | 20.00 | 6.77 |
| nbdxjxyden | series wins | 0.00 | 0.53 | 0.00 | 0.00 | 20.00 | 0.00 |
| nbdxjxyden | game wins | 0.27 | 0.51 | 0.00 | 34.95 | 15.00 | 3.93 |
| nbdxjxyden | goal differential/game | -1.14 | 0.05 | 0.00 | 11.62 | 10.00 | 0.87 |
| nbdxjxyden | individual performance | 51.64 | — | — | — | 10.00 | 5.16 |

</details>

### Draft Steal

Leave-one-out median-slope regression predicts performance from verified preseason MMR. The draft model must improve on a median-only baseline.

Draft evidence or Season 8 model validation pending.

### Finals MVP

Both Grand Finals series count. At least half of Finals games and one pressure appearance. The champion supplies the recipient.

Pending championship result
