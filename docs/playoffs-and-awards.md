# Playoff and award operations

Use **Standings → Playoff Scenarios** for paths to each finish, **Playoffs** for verified quarterfinal seeds and published matches, and **Awards** for the current statistical races. A mathematical clinch is a berth; a locked group position determines the actual seed. An official bracket exists only when its matches are published.

## Before starting playoffs

1. In Schedule, confirm all group results, including matches with no scheduled start time. Complete and publish the official result and completion timestamp. Never enter a result solely to unlock a bracket.
2. Review both groups and the projected pairs. The backend pairs A1–B4, B2–A3, B1–A4 and A2–B3. Check the selected season, group assignments, original seeds, and that every team has a played series.
3. A league administrator changes the season status to **Playoffs**. Open **Admin → Playoffs**. A failed, incomplete or stale read, any unfinished group match, unknown seed, or existing active playoff bracket (including drafts) blocks generation. Confirm only after the displayed quarterfinals match the reviewed standings. The authenticated backend checks again under a lock. Never insert matches manually to work around the checks.
4. Publish match schedules and enter official results in the normal match workflow. The backend advances winners and losers; no reseeding. The lower-bracket finalist must win twice against the undefeated finalist. On a network interruption, refresh and check for an existing bracket before retrying.

## Before awarding honors

- All seven revised Season 8 races use the same published season snapshot. A statistical ranking is distinct from a projected recipient. The MVP cannot also win Offensive Engine, Iron Wall or Playmaker; All-Star recognition has no playoff restriction. Only one of a team's two lower-MMR starters may represent it in Second Man.
- Resolve the coverage notices separately from bracket readiness. A certified series score can establish a team's wins and number of games without telling us who played those games. Import and publish the actual scoreboards or document the league's treatment of irrecoverable data before approving honors. Do not insert zeroes for missing players, goals or demolitions.
- Historical roster/MMR and appearances use the effective record for the relevant date. Multi-team attribution without an approved transfer policy stays unresolved. Missing role history can withhold the Substitute projection. If a published membership was entered retroactively, staff can run the read-only `scripts/sql/verify-membership-roles.sql` for that season and review its output. Store only the public membership ID, role, season and exact revision in `src/data/awards/verified-membership-versions.json`. A changed record automatically invalidates the certificate. Never publish raw audit logs or infer a role from participation.
- From a clean checkout run `npm run season:check -- 8` or `npm run season:check -- 8 --out /path/to/new-review.json`. The latter creates a new local file containing the source fingerprint, scoring configuration, qualified populations, full-precision breakdowns, exclusions, selections and captains. It refuses to overwrite existing files. It cannot change a season, generate a bracket, publish a winner, or write to Supabase.
- After regular-season results and data issues are settled, rerun the export. Review ties and eligibility, retain the complete approved export, and publish official honors only through a separate approval. See `src/data/awards/finalized/README.md`. Changed algorithms must never replace historical results.

## Starter/substitute swaps

A roster change must have a prospective effective time. Do not edit a current membership role to reinterpret prior appearances or change the lineup at the awards roster lock. The requested one-action starter/sub swap is separate from bracket generation and is not a prerequisite for starting playoffs. A future admin transaction must apply both role changes atomically, preserve both prior intervals, recheck the starter MMR cap and captain rules, and respect roster locks. A one-game substitute appearance is not a permanent promotion.
