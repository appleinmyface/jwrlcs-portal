import { isRosterSwap } from "../src/lib/league/rosterSwapHistory";
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { MVP_WEIGHTS } from "../src/lib/league/mvpEvaluation";
import { OFFENSIVE_WEIGHTS } from "../src/lib/league/offensiveScoringCore";
import { IRON_WALL_WEIGHTS } from "../src/lib/league/ironWallScoringCore";
import { PLAYMAKER_WEIGHTS } from "../src/lib/league/playmakerScoringCore";
import { ALL_STAR_WEIGHTS } from "../src/lib/league/allStarScoringCore";
import {
  SUBSTITUTE_OUTER_WEIGHTS,
  SUBSTITUTE_PERFORMANCE_WEIGHTS,
  SUBSTITUTE_PRODUCTION_WEIGHTS,
} from "../src/lib/league/substituteScoringCore";
/** Read-only. Uses the same published snapshot, standings RPC and selectors as the website. */
import {
  loadPublicSnapshot,
  loadPublicSnapshotForSeasons,
} from "../src/lib/supabase/publicSnapshot";
import { buildIndexes } from "../src/lib/supabase/publicSnapshotTypes";
import {
  loadGroupStandings,
  loadPlayoffMatches,
} from "../src/lib/supabase/playoffs";
import {
  evaluateSeasonAwards,
  SEASON_8_AWARD_RULES,
} from "../src/lib/league/seasonAwards";
import { presentAwardRaces } from "../src/lib/league/awardRacePresentation";
import { teamNameForSeasonTeam } from "../src/lib/league/matchAndDisplay";
import { resolveBracket } from "../src/lib/league/playoffSelectors";

async function main() {
  const [number, flag, file, ...extra] = process.argv.slice(2);
  if (extra.length || (flag && (flag !== "--out" || !file)))
    throw Error("Usage: season:check -- <season> [--out new-review.json]");
  const num = Number(number);
  if (!Number.isInteger(num) || num < 1)
    throw Error("Specify a season number, e.g. npm run season:check -- 8");
  const list = await loadPublicSnapshotForSeasons();
  if (list.error) throw Error(list.error);
  const season = list.seasons.find((s) => s.season_number === num);
  if (!season) throw Error("Season is not published.");
  const [data, standings, playoffs] = await Promise.all([
    loadPublicSnapshot(season.id),
    loadGroupStandings(season.id),
    loadPlayoffMatches(season.id),
  ]);
  if (
    !data.snapshot ||
    !standings.standings ||
    standings.error ||
    playoffs.error
  )
    throw Error(
      [data.error, standings.error, playoffs.error]
        .filter(Boolean)
        .join("; ") || "Incomplete snapshot.",
    );
  if (season.season_number !== 8)
    throw Error("No revised award configuration for this season.");
  const snap = data.snapshot,
    ix = buildIndexes(snap);
  const a = evaluateSeasonAwards(snap, ix, standings.standings);
  const views = presentAwardRaces(a);
  const name = (id: string | null) =>
    id ? (ix.playersById.get(id)?.display_name ?? id) : null;
  const bracket = resolveBracket(playoffs.matches, a.readiness.lockedStandings);
  const participant = (p: typeof bracket.upper.qf1.home) =>
    p.kind === "team" ? teamNameForSeasonTeam(p.seasonTeamId, ix) : p.label;
  const summary = {
    asOf: new Date().toISOString(),
    season: season.name,
    status: season.status,
    provisional: true,
    rules: SEASON_8_AWARD_RULES.version,
    completed: a.readiness.completed.length,
    remaining: a.readiness.remaining.map((m) => ({
      code: m.match_code,
      home: teamNameForSeasonTeam(m.home_season_team_id, ix),
      away: teamNameForSeasonTeam(m.away_season_team_id, ix),
      scheduledAt: m.scheduled_at,
    })),
    coverage: a.readiness.coverage.map((c) => ({
      code: c.match.match_code,
      expected: c.expected,
      recorded: c.recorded,
      incomplete: c.incomplete,
    })),
    coinFlips: a.readiness.coinFlips.map((m) => ({
      matchId: m.id,
      code: m.match_code,
      home: teamNameForSeasonTeam(m.home_season_team_id, ix),
      away: teamNameForSeasonTeam(m.away_season_team_id, ix),
      homeSeriesWins: m.home_series_wins,
      awaySeriesWins: m.away_series_wins,
    })),
    playerRows: snap.stats.length,
    officialBracket: bracket.isOfficial,
    quarterfinals: [
      bracket.upper.qf1,
      bracket.upper.qf2,
      bracket.upper.qf3,
      bracket.upper.qf4,
    ].map((b) => [participant(b.home), participant(b.away)]),
    awards: [views.mvp, ...views.specialists].map((v) => ({
      award: v.title,
      population: v.population,
      status: v.notice ?? v.selection?.kind,
      projected:
        !v.notice && v.selection?.kind === "selected"
          ? name(v.selection.playerId)
          : null,
      detail:
        v.notice ??
        (v.selection?.kind === "unavailable" ? v.selection.reason : undefined),
    })),
    allStars: a.honors.selections.map((s) => ({
      player: name(s.playerId),
      tier: s.tier,
      position: s.selectionPosition,
    })),
    captains: a.honors.captains.map((c) => ({
      group: c.group,
      player: name(c.playerId),
    })),
    unresolvedRosterTeams: a.evidence.rosterGaps.map((t) =>
      teamNameForSeasonTeam(t, ix),
    ),
    unknownRoleAppearances: a.unknownSubGames,
    supplementalNotice: data.error,
  };
  if (file) {
    const review = {
      format: "jwrlcs-awards-review-v1",
      official: false,
      seasonId: season.id,
      summary,
      sourceSha256: createHash("sha256")
        .update(
          JSON.stringify({
            season,
            standings: standings.standings,
            playoffs: playoffs.matches,
            matches: snap.matches,
            games: snap.games,
            stats: snap.stats,
            rosters: snap.memberships.map((r) => [
              r.id,
              r.updated_at,
              r.membership_role,
            ]),
            swaps: snap.transactions.filter(isRosterSwap),
            coinFlipMatchIds: a.readiness.coinFlips.map((m) => m.id),
            ratings: snap.players.map((p) => [
              p.id,
              p.updated_at,
              p.official_jwrl_rating,
            ]),
          }),
        )
        .digest("hex"),
      config: {
        ...SEASON_8_AWARD_RULES,
        hybrid: { percentile: 0.25, magnitude: 0.75 },
        minRace: 3,
        subGames: 2,
        subRace: 2,
        mvp: MVP_WEIGHTS,
        offensive: OFFENSIVE_WEIGHTS,
        ironWall: IRON_WALL_WEIGHTS,
        playmaker: PLAYMAKER_WEIGHTS,
        allStar: ALL_STAR_WEIGHTS,
        substitute: {
          outer: SUBSTITUTE_OUTER_WEIGHTS,
          performance: SUBSTITUTE_PERFORMANCE_WEIGHTS,
          production: SUBSTITUTE_PRODUCTION_WEIGHTS,
        },
      },
      races: [views.mvp, views.allStar, ...views.specialists].map((v) => ({
        ...v,
        rows: v.rows.map((r) => ({
          ...r,
          player: name(r.id),
          teamId: a.evidence.teamIds.get(r.id) ?? null,
        })),
      })),
      allStarRecognition: a.honors,
      selection: a.projection,
      secondMan: a.second,
      substitute: a.sub,
      rosters: a.evidence.rosters,
      roleEvidence: [...a.evidence.roleEvidence.byPlayer].map(([id, set]) => [
        id,
        [...set],
      ]),
      unresolvedRoles: [...a.evidence.unknownRoles].map(([id, set]) => [
        id,
        [...set],
      ]),
      playoffQualification: [...a.readiness.outlook],
    };
    await writeFile(
      file,
      JSON.stringify(
        review,
        (_key, v) =>
          v instanceof Map ? [...v] : v instanceof Set ? [...v] : v,
        2,
      ) + "\n",
      { flag: "wx", mode: 0o600 },
    );
  }
  console.log(JSON.stringify(summary, null, 2));
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
