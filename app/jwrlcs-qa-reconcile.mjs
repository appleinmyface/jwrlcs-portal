// Reconciliation runner: reads the captured Season 8 snapshot, runs the real
// evaluators + selector, computes provenance/participant/eligibility counts,
// and writes a corrected report. QA-only.
import fs from "node:fs";
import {
  buildIndexes,
} from "../src/lib/supabase/publicSnapshotTypes.ts";
import { evaluateMvp } from "../src/lib/league/mvpEvaluation.ts";
import { evaluateOffensive } from "../src/lib/league/offensiveEvaluation.ts";
import { evaluateIronWall } from "../src/lib/league/ironWallEvaluation.ts";
import { evaluatePlaymaker } from "../src/lib/league/playmakerEvaluation.ts";
import { evaluateAllStar } from "../src/lib/league/allStarEvaluation.ts";
import { selectAllStarRecognition } from "../src/lib/league/allStarSelection.ts";
import { projectMvpExclusivityAwards } from "../src/lib/league/awardSelection.ts";
import { computeGroupOutlook } from "../src/lib/league/playoffOutlook.ts";
import { computeDemolitionBaseline } from "../src/lib/league/adjustedDemolitions.ts";
import { collectParticipation, collectTeamGameDenominators, resolveParticipationDenominator, assessAwardEligibility, STANDARD_AWARD_REQUIRED_METRICS, DEFAULT_MIN_GAMES, DEFAULT_MIN_TEAM_GAME_FRACTION } from "../src/lib/league/awardEligibility.ts";
import { isCompletedGame } from "../src/lib/league/publicStatsHelpers.ts";
import { isRegularSeasonMatch } from "../src/lib/league/awardRaceHelpers.ts";

const SNAP_PATH = "/tmp/jwrlcs-qa-snapshot.json";
const REPORT_PATH = "/tmp/jwrlcs-qa-report.json";

const raw = JSON.parse(fs.readFileSync(SNAP_PATH, "utf-8"));
const snap = raw;
const indexes = buildIndexes(snap);

// helpers
const playerById = new Map(snap.players.map((p) => [p.id, p]));
const stById = new Map(snap.seasonTeams.map((s) => [s.id, s]));
const teamById = new Map(snap.teams.map((t) => [t.id, t]));
function pname(pid) { return playerById.get(pid)?.display_name ?? pid.slice(0, 8); }
function tabbr(tid) {
  const st = stById.get(tid); if (!st) return "?";
  const t = teamById.get(st.team_id); return t ? t.abbreviation : "?";
}
function resolveTeam(pid) {
  const teams = new Set();
  for (const s of snap.stats) if (s.player_id === pid && s.season_team_id) teams.add(s.season_team_id);
  return teams.size === 1 ? [...teams][0] : null;
}

// standings
function buildStandings() {
  const teamsByGroup = {};
  for (const st of snap.seasonTeams) {
    const g = (st.group_code ?? "?").toUpperCase();
    (teamsByGroup[g] ??= []).push(st);
  }
  const out = { A: [], B: [] };
  for (const gc of ["A", "B"]) {
    const ids = new Set((teamsByGroup[gc] ?? []).map((s) => s.id));
    const rows = new Map();
    for (const id of ids) rows.set(id, { season_team_id: id, series_wins: 0, series_losses: 0, game_wins: 0, game_losses: 0, goals_for: 0, goals_against: 0 });
    for (const m of snap.matches) {
      if ((m.phase ?? "").toLowerCase() === "playoff") continue;
      if ((m.group_code ?? "").toUpperCase() !== gc) continue;
      if ((m.status ?? "").toLowerCase() !== "completed") continue;
      const h = m.home_season_team_id, a = m.away_season_team_id;
      if (!h || !a) continue;
      const hr = rows.get(h), ar = rows.get(a);
      if (!hr || !ar) continue;
      const hw = m.home_series_wins ?? 0, aw = m.away_series_wins ?? 0;
      if (hw > aw) { hr.series_wins++; ar.series_losses++; }
      if (aw > hw) { ar.series_wins++; hr.series_losses++; }
    }
    for (const g of snap.games) {
      const m = snap.matches.find((x) => x.id === g.match_id);
      if (!m) continue;
      if ((m.phase ?? "").toLowerCase() === "playoff") continue;
      if ((m.group_code ?? "").toUpperCase() !== gc) continue;
      if ((g.status ?? "").toLowerCase() !== "completed") continue;
      const b = g.blue_season_team_id, o = g.orange_season_team_id;
      const bs = g.blue_score ?? 0, os = g.orange_score ?? 0;
      const br = b && rows.get(b), orr = o && rows.get(o);
      if (br) { br.game_wins += bs > os ? 1 : 0; br.game_losses += os > bs ? 1 : 0; br.goals_for += bs; br.goals_against += os; }
      if (orr) { orr.game_wins += os > bs ? 1 : 0; orr.game_losses += bs > os ? 1 : 0; orr.goals_for += os; orr.goals_against += bs; }
    }
    for (const st of teamsByGroup[gc] ?? []) { const r = rows.get(st.id); if (r) out[gc].push({ ...r }); }
  }
  return out;
}

const standings = buildStandings();
const outlookA = computeGroupOutlook("A", standings.A, snap.matches, indexes);
const outlookB = computeGroupOutlook("B", standings.B, snap.matches, indexes);
const outlookByTeam = new Map();
for (const t of outlookA.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);
for (const t of outlookB.teams) outlookByTeam.set(t.seasonTeamId, t.outlook);

// provenance counts over applicable deduplicated observations
const eligibleGames = new Map();
for (const g of snap.games) {
  if (!isCompletedGame(g)) continue;
  const m = indexes.matchesById.get(g.match_id);
  if (!m || !isRegularSeasonMatch(m)) continue;
  if ((g.publication_state ?? "").toLowerCase() !== "published") continue;
  if ((m.publication_state ?? "").toLowerCase() !== "published") continue;
  eligibleGames.set(g.id, g);
}
const provCounts = {};
let verifiedObs = 0, verifiedDemos = 0, nonNullObs = 0, missingObs = 0;
for (const [, g] of eligibleGames) {
  const rows = indexes.statisticsByGameId.get(g.id) ?? [];
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.player_id)) continue;
    seen.add(r.player_id);
    const v = r.demolitions_inflicted;
    const src = r.demolitions_inflicted_source ?? null;
    const srcKey = src ?? "(null/undefined)";
    provCounts[srcKey] = (provCounts[srcKey] ?? 0) + 1;
    if (v != null) nonNullObs++;
    else missingObs++;
    const verified = (src === "parser_verified" || src === "manual" || src === "admin_corrected") && typeof v === "number" && Number.isInteger(v) && v >= 0;
    if (verified) { verifiedObs++; verifiedDemos += v; }
  }
}
const baseline = computeDemolitionBaseline(snap, indexes);

// participant counts
const participation = collectParticipation(snap, indexes);
const teamDenoms = collectTeamGameDenominators(snap, indexes);
let distinctParticipants = 0;
for (const [, p] of participation) if (p.gameCount > 0) distinctParticipants++;

// eligibility per award (standard)
const config = { minGames: DEFAULT_MIN_GAMES, scheduledSeries: 5, minTeamGameFraction: DEFAULT_MIN_TEAM_GAME_FRACTION };
function eligibilityBreakdown(category) {
  const req = STANDARD_AWARD_REQUIRED_METRICS[category];
  const states = { eligible: 0, notYetMet: 0, failed: 0, unavailable: 0 };
  for (const [pid, p] of participation) {
    const denom = resolveParticipationDenominator(p, teamDenoms, false);
    // metric availability unknown here; pass all-available placeholder to count participation-driven states
    const avail = { teamImpactShare: req.teamImpactShare ? null : 0, teamGoalShare: req.teamGoalShare ? null : 0, adjustedShootingAvailable: !req.adjustedShooting, demolitionBaselineAvailable: !req.demolitions || baseline.leagueDemosPerGame !== null, hasIndividualDemolitionSample: false };
    const e = assessAwardEligibility(pid, category, p, denom, req, avail, config, "provisional");
    states[e.state]++;
  }
  return states;
}

// run evaluators
const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
const off = evaluateOffensive(snap, indexes);
const iw = evaluateIronWall(snap, indexes);
const pm = evaluatePlaymaker(snap, indexes);
const asr = evaluateAllStar(snap, indexes);

// group by player for captain selection
const groupByPlayer = new Map();
for (const s of snap.stats) {
  if (!s.player_id || !s.season_team_id) continue;
  const st = stById.get(s.season_team_id); if (!st) continue;
  const g = (st.group_code ?? "").toUpperCase();
  if (g === "A" || g === "B") groupByPlayer.set(s.player_id, g);
}
const sel = selectAllStarRecognition(asr, groupByPlayer);

// real selector projection
const proj = projectMvpExclusivityAwards({
  mvpResult: mvp,
  offensiveResult: off,
  ironWallResult: iw,
  playmakerResult: pm,
  outlookByTeam,
  offensiveTeamIdResolver: resolveTeam,
  ironWallTeamIdResolver: resolveTeam,
  playmakerTeamIdResolver: resolveTeam,
});

function selDesc(s) {
  if (s.kind === "selected") return { kind: "selected", player: pname(s.playerId), playerId: s.playerId, score: s.score, rank: s.rank };
  if (s.kind === "tie") return { kind: "tie", tied: s.tiedPlayerIds.map(pname), score: s.score, reason: s.reason };
  return { kind: s.kind, reason: s.reason };
}

const report = {
  generatedAt: new Date().toISOString(),
  snapshotPath: SNAP_PATH,
  meta: JSON.parse(fs.readFileSync("/tmp/jwrlcs-qa-meta.json", "utf-8")),
  dataset: {
    matches: snap.matches.length,
    completedMatches: snap.matches.filter((m) => (m.status ?? "").toLowerCase() === "completed").length,
    regularMatches: snap.matches.filter((m) => (m.phase ?? "").toLowerCase() !== "playoff").length,
    regularCompleted: snap.matches.filter((m) => (m.phase ?? "").toLowerCase() !== "playoff" && (m.status ?? "").toLowerCase() === "completed").length,
    games: snap.games.length,
    eligibleGames: eligibleGames.size,
    stats: snap.stats.length,
    directoryPlayers: snap.players.length,
    distinctParticipants,
    seasonTeams: snap.seasonTeams.length,
  },
  demolitionProvenance: {
    countsBySource: provCounts,
    nonNullValues: nonNullObs,
    missingOrNullValues: missingObs,
    verifiedObservations: verifiedObs,
    verifiedDemolitionsTotal: verifiedDemos,
    acceptedSources: ["parser_verified", "manual", "admin_corrected"],
    leagueBaseline: { leagueDemos: baseline.leagueDemos, leagueGames: baseline.leagueGames, leagueDemosPerGame: baseline.leagueDemosPerGame },
  },
  eligibilityCounts: {
    mvp: eligibilityBreakdown("mvp"),
    offensiveEngine: eligibilityBreakdown("offensiveEngine"),
    ironWall: eligibilityBreakdown("ironWall"),
    playmaker: eligibilityBreakdown("playmaker"),
    allStar: eligibilityBreakdown("allStar"),
    secondMan: eligibilityBreakdown("secondMan"),
  },
  qualifiedCounts: {
    mvp: mvp.qualifiedCount,
    offensiveEngine: off.qualifiedCount,
    ironWall: iw.qualifiedCount,
    playmaker: pm.qualifiedCount,
    allStar: asr.qualifiedCount,
  },
  playoffOutlook: {
    A: standings.A.map((r) => ({ team: tabbr(r.season_team_id), outlook: outlookByTeam.get(r.season_team_id) })),
    B: standings.B.map((r) => ({ team: tabbr(r.season_team_id), outlook: outlookByTeam.get(r.season_team_id) })),
  },
  statisticalLeaders: {
    mvp: mvp.ranking.slice(0, 5).map((c) => ({ rank: c.rank, player: pname(c.playerId), team: tabbr(resolveTeam(c.playerId) ?? ""), score: c.mvpScore, playoff: c.winnerEligibility?.playoff?.status })),
    offensive: off.ranking.slice(0, 5).map((c) => ({ rank: c.rank, player: pname(c.playerId), team: tabbr(resolveTeam(c.playerId) ?? ""), score: c.offensiveScore })),
    ironWall: iw.ranking.slice(0, 5).map((c) => ({ rank: c.rank, player: pname(c.playerId), team: tabbr(resolveTeam(c.playerId) ?? ""), score: c.ironWallScore })),
    playmaker: pm.ranking.slice(0, 5).map((c) => ({ rank: c.rank, player: pname(c.playerId), team: tabbr(resolveTeam(c.playerId) ?? ""), score: c.playmakerScore })),
  },
  selectorProjections: {
    mvp: selDesc(proj.mvp),
    offensiveEngine: selDesc(proj.offensiveEngine),
    ironWall: selDesc(proj.ironWall),
    playmaker: selDesc(proj.playmaker),
    excludedMvpPlayerId: proj.excludedPlayerId,
    mvpUnresolved: proj.mvpUnresolved,
    limitations: proj.limitations,
  },
  allStar: {
    qualifiedCount: asr.qualifiedCount,
    firstTeam: sel.firstTeam.map((s) => ({ pos: s.selectionPosition, player: pname(s.playerId) })),
    secondTeam: sel.secondTeam.map((s) => ({ pos: s.selectionPosition, player: pname(s.playerId) })),
    additionalAllStars: sel.additionalAllStars.map((s) => ({ pos: s.selectionPosition, player: pname(s.playerId) })),
    captains: sel.captains,
    unfilled: sel.unfilledPositions,
  },
  mvpTop10Components: mvp.ranking.slice(0, 10).map((c) => ({
    rank: c.rank,
    player: pname(c.playerId),
    team: tabbr(resolveTeam(c.playerId) ?? ""),
    score: c.mvpScore,
    playoff: c.winnerEligibility?.playoff?.status,
    winnerEligible: c.winnerEligibility?.winnerEligible,
    components: c.metrics ? Object.fromEntries(Object.entries(c.metrics).map(([k, v]) => [k, v ? v.weightedContribution : null])) : {},
  })),
  secondMan: { status: "unavailable", reason: "no authoritative historical roster/MMR starter-ordering evidence in the published snapshot data model; cannot establish which starters are the two lower-MMR eligible starters" },
  substitute: { status: "unavailable", reason: "no historical substitute-role evidence (appearance-level role classification) in the published snapshot; zero supplied role records does not establish that zero substitutes participated" },
  limitations: [
    "Season 28/30 series complete; results provisional.",
    "Second Man and Substitute require historical roster/MMR and substitute-role evidence not present in the published snapshot data model.",
    "Demolition verification requires source in {parser_verified, manual, admin_corrected}; non-null value alone is insufficient.",
  ],
};

fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
console.log("Report written to " + REPORT_PATH);
console.log("\n=== PROVENANCE ===");
console.log(JSON.stringify(report.demolitionProvenance, null, 2));
console.log("\n=== ELIGIBILITY COUNTS ===");
console.log(JSON.stringify(report.eligibilityCounts, null, 2));
console.log("\n=== SELECTOR PROJECTIONS ===");
console.log(JSON.stringify(report.selectorProjections, null, 2));
console.log("\n=== STATISTICAL LEADERS ===");
console.log(JSON.stringify(report.statisticalLeaders, null, 2));
console.log("\n=== QUALIFIED COUNTS ===");
console.log(JSON.stringify(report.qualifiedCounts, null, 2));
console.log("\n=== DATASET ===");
console.log(JSON.stringify(report.dataset, null, 2));
