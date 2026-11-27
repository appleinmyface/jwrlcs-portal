/**
 * QA Season 8 evaluation runner — opt-in, skipped by default.
 *
 * Reads the captured real Season 8 snapshot from /tmp/jwrlcs-qa-snapshot.json,
 * builds snapshot indexes, runs all seven QA award evaluators and selectors
 * through their real production calculations, and writes a complete evaluation
 * report to /tmp/jwrlcs-qa-report.json.
 *
 * Skipped by default so ordinary test runs never depend on production
 * connectivity or the captured dataset. Enable with:
 *   VITE_RUN_QA_SEASON8=1 bunx vitest run src/test/qaSeason8Evaluation.test.tsx
 *
 * QA-only: not connected to any live page, scorer, or finalization path.
 */

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import {
  buildIndexes,
  type PublicSnapshot,
  type SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import { evaluateMvp } from "@/lib/league/mvpEvaluation";
import { evaluateOffensive } from "@/lib/league/offensiveEvaluation";
import { evaluateIronWall } from "@/lib/league/ironWallEvaluation";
import { evaluatePlaymaker } from "@/lib/league/playmakerEvaluation";
import { evaluateSubstitute } from "@/lib/league/substituteEvaluation";
import { evaluateAllStar } from "@/lib/league/allStarEvaluation";
import { selectAllStarRecognition } from "@/lib/league/allStarSelection";
import { selectSecondMan } from "@/lib/league/secondManSelection";
import { projectMvpExclusivityAwards } from "@/lib/league/awardSelection";
import { computeGroupOutlook } from "@/lib/league/playoffOutlook";
import type { PlayoffOutlook } from "@/lib/league/playoffOutlook";
import {
  buildSecondManRosters,
  buildSubstituteRoleEvidence,
} from "@/lib/league/qaEvidenceAdapters";
import { computeDemolitionBaseline } from "@/lib/league/adjustedDemolitions";
import { collectParticipation } from "@/lib/league/awardEligibility";
import {
  analyzeDemolitionProvenance,
  buildQaSeason8Report,
} from "./qaSeason8Report";

const SNAP_PATH = "/tmp/jwrlcs-qa-snapshot.json";
const REPORT_PATH = "/tmp/jwrlcs-qa-report.json";

const RUN =
  (process.env.VITE_RUN_QA_SEASON8 ?? "").toLowerCase() === "1" ||
  process.env.RUN_QA_SEASON8 === "1";

const describeOrSkip = RUN ? describe : describe.skip;

interface RawSnap {
  seasons: any[];
  selectedSeasonId: string;
  teams: any[];
  seasonTeams: any[];
  players: any[];
  accounts?: any[];
  memberships: any[];
  matches: any[];
  games: any[];
  stats: any[];
  transactions: any[];
}

function loadSnapshot(): { snap: PublicSnapshot; indexes: SnapshotIndexes } {
  if (!fs.existsSync(SNAP_PATH)) {
    throw new Error(
      `Captured snapshot not found at ${SNAP_PATH}. Run app/jwrlcs-qa-fetch.mjs first.`,
    );
  }
  const raw: RawSnap = JSON.parse(fs.readFileSync(SNAP_PATH, "utf-8"));
  const snap = raw as unknown as PublicSnapshot;
  const indexes = buildIndexes(snap);
  return { snap, indexes };
}

/** Build group standings from completed regular-season matches/games. */
function buildStandings(snap: PublicSnapshot): Record<string, any[]> {
  const teamsByGroup: Record<string, any[]> = {};
  for (const st of (snap as any).seasonTeams) {
    const g = (st.group_code ?? "?").toUpperCase();
    (teamsByGroup[g] ??= []).push(st);
  }
  const out: Record<string, any[]> = { A: [], B: [] };
  for (const groupCode of ["A", "B"]) {
    const teamIds = (teamsByGroup[groupCode] ?? []).map((st: any) => st.id);
    const rows = new Map<string, any>();
    for (const tid of teamIds) {
      rows.set(tid, {
        season_team_id: tid,
        series_wins: 0,
        series_losses: 0,
        game_wins: 0,
        game_losses: 0,
        goals_for: 0,
        goals_against: 0,
      });
    }
    for (const match of (snap as any).matches) {
      if ((match.phase ?? "").toLowerCase() === "playoff") continue;
      if ((match.group_code ?? "").toUpperCase() !== groupCode) continue;
      if ((match.status ?? "").toLowerCase() !== "completed") continue;
      const home = match.home_season_team_id;
      const away = match.away_season_team_id;
      if (!home || !away) continue;
      const hr = rows.get(home);
      const ar = rows.get(away);
      if (!hr || !ar) continue;
      const hw = match.home_series_wins ?? 0;
      const aw = match.away_series_wins ?? 0;
      if (hw > aw) {
        hr.series_wins += 1;
        ar.series_losses += 1;
      }
      if (aw > hw) {
        ar.series_wins += 1;
        hr.series_losses += 1;
      }
    }
    for (const game of (snap as any).games) {
      const match = (snap as any).matches.find(
        (m: any) => m.id === game.match_id,
      );
      if (!match) continue;
      if ((match.phase ?? "").toLowerCase() === "playoff") continue;
      if ((match.group_code ?? "").toUpperCase() !== groupCode) continue;
      if ((game.status ?? "").toLowerCase() !== "completed") continue;
      const blue = game.blue_season_team_id;
      const orange = game.orange_season_team_id;
      const bs = game.blue_score ?? 0;
      const os = game.orange_score ?? 0;
      const br = blue && rows.get(blue);
      const orr = orange && rows.get(orange);
      if (br) {
        br.game_wins += bs > os ? 1 : 0;
        br.game_losses += os > bs ? 1 : 0;
        br.goals_for += bs;
        br.goals_against += os;
      }
      if (orr) {
        orr.game_wins += os > bs ? 1 : 0;
        orr.game_losses += bs > os ? 1 : 0;
        orr.goals_for += os;
        orr.goals_against += bs;
      }
    }
    for (const st of teamsByGroup[groupCode] ?? []) {
      const r = rows.get(st.id);
      if (r) out[groupCode].push({ ...r });
    }
  }
  return out;
}

function playerName(snap: PublicSnapshot, pid: string): string {
  const p = (snap as any).players.find((x: any) => x.id === pid);
  return p ? p.display_name : pid.slice(0, 8);
}

function teamAbbr(snap: PublicSnapshot, tid: string): string {
  const st = (snap as any).seasonTeams.find((x: any) => x.id === tid);
  if (!st) return "?";
  const t = (snap as any).teams.find((x: any) => x.id === st.team_id);
  return t ? t.abbreviation : "?";
}

function resolveTeam(snap: PublicSnapshot, pid: string): string | null {
  const teams = new Set<string>();
  for (const s of (snap as any).stats) {
    if (s.player_id === pid && s.season_team_id) teams.add(s.season_team_id);
  }
  return teams.size === 1 ? [...teams][0] : null;
}

/** Build a map from player ID to group code ("A" or "B") for captain selection. */
function buildGroupByPlayer(snap: PublicSnapshot): Map<string, "A" | "B"> {
  const out = new Map<string, "A" | "B">();
  for (const s of (snap as any).stats) {
    if (!s.player_id || !s.season_team_id) continue;
    const st = (snap as any).seasonTeams.find(
      (x: any) => x.id === s.season_team_id,
    );
    if (!st) continue;
    const g = (st.group_code ?? "").toUpperCase();
    if (g === "A" || g === "B") out.set(s.player_id, g as "A" | "B");
  }
  return out;
}

describeOrSkip("QA Season 8 — full evaluation against real snapshot", () => {
  let snap: PublicSnapshot;
  let indexes: SnapshotIndexes;
  let standings: Record<string, any[]>;
  let outlookByTeam: Map<string, PlayoffOutlook>;

  it("loads the captured snapshot and builds standings", () => {
    const loaded = loadSnapshot();
    snap = loaded.snap;
    indexes = loaded.indexes;
    standings = buildStandings(snap);

    const outlookA = computeGroupOutlook(
      "A",
      standings.A,
      (snap as any).matches,
      indexes,
    );
    const outlookB = computeGroupOutlook(
      "B",
      standings.B,
      (snap as any).matches,
      indexes,
    );
    outlookByTeam = new Map();
    for (const t of outlookA.teams)
      outlookByTeam.set(t.seasonTeamId, t.outlook);
    for (const t of outlookB.teams)
      outlookByTeam.set(t.seasonTeamId, t.outlook);

    expect(snap).toBeTruthy();
    expect(indexes).toBeTruthy();
  });

  it("runs MVP evaluation", () => {
    const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
    const top5 = mvp.ranking.slice(0, 5).map((c) => ({
      rank: c.rank,
      player: playerName(snap, c.playerId),
      team: teamAbbr(snap, resolveTeam(snap, c.playerId) ?? ""),
      score: c.mvpScore,
      games: c.eligibility?.gameCount,
    }));
    const winnerEligible = (mvp.winnerEligibleRanking ?? [])
      .slice(0, 5)
      .map((c) => ({
        player: playerName(snap, c.playerId),
        score: c.mvpScore,
        playoff: c.winnerEligibility?.playoff?.status,
      }));
    console.log("\n=== MVP ===");
    console.log(
      "Qualified:",
      mvp.qualifiedCount,
      "raceSufficient:",
      mvp.raceSufficient,
    );
    console.log("Top 5:", JSON.stringify(top5, null, 2));
    console.log(
      "Winner-eligible top 5:",
      JSON.stringify(winnerEligible, null, 2),
    );
    if (mvp.ranking[0]?.metrics) {
      console.log("Top candidate metric breakdown:");
      for (const [k, v] of Object.entries(mvp.ranking[0].metrics)) {
        if (v)
          console.log(
            `  ${k}: hybrid=${(v as any).hybridScore?.toFixed(3)} weight=${(v as any).weight} contrib=${(v as any).weightedContribution?.toFixed(6)}`,
          );
      }
    }
    expect(mvp.inputValid).toBe(true);
  });

  it("runs Offensive Engine evaluation", () => {
    const off = evaluateOffensive(snap, indexes);
    const top5 = off.ranking.slice(0, 5).map((c: any) => ({
      rank: c.sharedRank ?? c.rank,
      player: playerName(snap, c.playerId),
      team: teamAbbr(snap, resolveTeam(snap, c.playerId) ?? ""),
      score: c.offensiveScore ?? c.score,
    }));
    console.log("\n=== OFFENSIVE ENGINE ===");
    console.log(
      "Qualified:",
      off.qualifiedCount,
      "raceSufficient:",
      off.raceSufficient,
    );
    console.log("Top 5:", JSON.stringify(top5, null, 2));
    expect(off.inputValid).toBe(true);
  });

  it("runs Iron Wall evaluation", () => {
    const iw = evaluateIronWall(snap, indexes);
    const top5 = iw.ranking.slice(0, 5).map((c: any) => ({
      rank: c.sharedRank ?? c.rank,
      player: playerName(snap, c.playerId),
      team: teamAbbr(snap, resolveTeam(snap, c.playerId) ?? ""),
      score: c.ironWallScore ?? c.score,
    }));
    console.log("\n=== IRON WALL ===");
    console.log(
      "Qualified:",
      iw.qualifiedCount,
      "raceSufficient:",
      iw.raceSufficient,
    );
    console.log("Top 5:", JSON.stringify(top5, null, 2));
    expect(iw.inputValid).toBe(true);
  });

  it("runs Playmaker evaluation", () => {
    const pm = evaluatePlaymaker(snap, indexes);
    const top5 = pm.ranking.slice(0, 5).map((c: any) => ({
      rank: c.sharedRank ?? c.rank,
      player: playerName(snap, c.playerId),
      team: teamAbbr(snap, resolveTeam(snap, c.playerId) ?? ""),
      score: c.playmakerScore ?? c.score,
    }));
    console.log("\n=== PLAYMAKER ===");
    console.log(
      "Qualified:",
      pm.qualifiedCount,
      "raceSufficient:",
      pm.raceSufficient,
    );
    console.log("Top 5:", JSON.stringify(top5, null, 2));
    expect(pm.inputValid).toBe(true);
  });

  it("runs Substitute evaluation", () => {
    const roleEvidence = buildSubstituteRoleEvidence(snap, indexes);
    console.log(
      "Substitute role evidence: players with verified sub games =",
      roleEvidence.byPlayer.size,
    );
    const sub = evaluateSubstitute({
      snap,
      indexes,
      roleEvidence,
      outlookByTeam,
      teamIdResolver: (pid: string) => resolveTeam(snap, pid),
    });
    console.log("\n=== SUBSTITUTE ===");
    console.log("kind:", sub.kind);
    if (sub.kind === "unavailable") {
      console.log("reason:", sub.reason);
    } else {
      console.log(
        "populationSize:",
        (sub as any).populationSize,
        "raceSufficient:",
        (sub as any).raceSufficient,
      );
      console.log(
        "limitations:",
        JSON.stringify((sub as any).limitations, null, 2),
      );
      const top5 = ((sub as any).ranking ?? []).slice(0, 5).map((c: any) => ({
        player: playerName(snap, c.playerId),
        score: c.score,
      }));
      if (top5.length) console.log("Top 5:", JSON.stringify(top5, null, 2));
    }
  });

  it("runs All-Star evaluation and selection", () => {
    const asr = evaluateAllStar(snap, indexes);
    console.log("\n=== ALL-STAR ===");
    console.log(
      "Qualified:",
      asr.qualifiedCount,
      "raceSufficient:",
      asr.raceSufficient,
    );
    const top20 = asr.ranking.slice(0, 20).map((c: any) => ({
      pos: c.selectionPosition ?? c.sharedRank ?? c.rank,
      player: playerName(snap, c.playerId),
      team: teamAbbr(snap, resolveTeam(snap, c.playerId) ?? ""),
      score: c.allStarScore ?? c.score,
    }));
    console.log("Top 20:", JSON.stringify(top20, null, 2));
    const sel = selectAllStarRecognition(asr, buildGroupByPlayer(snap));
    console.log("Selection available:", sel.available);
    if (sel.firstTeam.length > 0) {
      console.log(
        "First Team:",
        sel.firstTeam
          .map((s) => `${s.selectionPosition}. ${playerName(snap, s.playerId)}`)
          .join(", "),
      );
      console.log(
        "Second Team:",
        sel.secondTeam
          .map((s) => `${s.selectionPosition}. ${playerName(snap, s.playerId)}`)
          .join(", "),
      );
      console.log(
        "Additional All-Stars:",
        sel.additionalAllStars
          .map((s) => `${s.selectionPosition}. ${playerName(snap, s.playerId)}`)
          .join(", "),
      );
      console.log("Captains:", JSON.stringify(sel.captains, null, 2));
    }
    if (sel.unfilledPositions > 0) {
      console.log("Unfilled positions:", sel.unfilledPositions);
    }
    expect(asr.inputValid).toBe(true);
  });

  it("runs Second Man selection with historical roster evidence", () => {
    const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
    const rosters = buildSecondManRosters(snap, indexes);
    console.log("Second Man rosters:", rosters.length, "teams with 3 starters");
    const result = selectSecondMan({
      mvpResult: mvp,
      rosters,
      outlookByTeam,
      teamIdResolver: (pid: string) => resolveTeam(snap, pid),
    });
    console.log("\n=== SECOND MAN ===");
    console.log(
      "nomineeCount:",
      result.nomineeCount,
      "raceSufficient:",
      result.raceSufficient,
    );
    console.log("selection.kind:", result.selection.kind);
    console.log("nominations:", result.nominations.length);
    for (const n of result.nominations) {
      const name = playerName(snap, "playerId" in n ? n.playerId : "");
      if (n.kind === "nominated") {
        console.log(
          `  Team ${n.seasonTeamId.slice(0, 8)}: ${name} (score=${n.mvpScore}, rank=${n.mvpRank}, playoff=${n.playoff.status})`,
        );
      } else if (n.kind === "unresolved") {
        console.log(
          `  Team ${n.seasonTeamId.slice(0, 8)}: UNRESOLVED — ${n.reason}`,
        );
      } else {
        console.log(
          `  Team ${n.seasonTeamId.slice(0, 8)}: NO NOMINEE — ${n.reason}`,
        );
      }
    }
    if (result.selection.kind === "selected") {
      console.log(
        "Second Man winner:",
        playerName(snap, result.selection.playerId),
        `(score=${result.selection.mvpScore})`,
      );
    }
    expect(rosters.length).toBeGreaterThan(0);
  });

  it("writes the complete evaluation report", () => {
    const mvp = evaluateMvp(snap, indexes, undefined, undefined, outlookByTeam);
    const off = evaluateOffensive(snap, indexes);
    const iw = evaluateIronWall(snap, indexes);
    const pm = evaluatePlaymaker(snap, indexes);
    const asr = evaluateAllStar(snap, indexes);
    const sel = selectAllStarRecognition(asr, buildGroupByPlayer(snap));

    const projection = projectMvpExclusivityAwards({
      mvpResult: mvp,
      offensiveResult: off,
      ironWallResult: iw,
      playmakerResult: pm,
      outlookByTeam,
      offensiveTeamIdResolver: (pid: string) => resolveTeam(snap, pid),
      ironWallTeamIdResolver: (pid: string) => resolveTeam(snap, pid),
      playmakerTeamIdResolver: (pid: string) => resolveTeam(snap, pid),
    });

    const rosters = buildSecondManRosters(snap, indexes);
    const roleEvidence = buildSubstituteRoleEvidence(snap, indexes);

    const secondMan = selectSecondMan({
      mvpResult: mvp,
      rosters,
      outlookByTeam,
      teamIdResolver: (pid: string) => resolveTeam(snap, pid),
    });

    const substitute = evaluateSubstitute({
      snap,
      indexes,
      roleEvidence,
      outlookByTeam,
      teamIdResolver: (pid: string) => resolveTeam(snap, pid),
    });

    const demolitionProvenance = analyzeDemolitionProvenance(snap, indexes);
    const demolitionBaseline = computeDemolitionBaseline(snap, indexes);

    const part = collectParticipation(snap, indexes);
    const distinctParticipants = part.size;

    const report = buildQaSeason8Report(
      {
        snap,
        indexes,
        mvp,
        offensive: off,
        ironWall: iw,
        playmaker: pm,
        allStar: asr,
        allStarSelection: sel,
        projection,
        secondMan,
        substitute,
        demolitionBaseline,
        demolitionProvenance,
        participationSize: distinctParticipants,
        distinctParticipants,
      },
      SNAP_PATH,
    );

    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
    console.log(`\nReport written to ${REPORT_PATH}`);
    console.log("MVP qualified:", mvp.qualifiedCount);
    console.log("Offensive qualified:", off.qualifiedCount);
    console.log("Iron Wall qualified:", iw.qualifiedCount);
    console.log("Playmaker qualified:", pm.qualifiedCount);
    console.log("All-Star qualified:", asr.qualifiedCount);
    console.log("Distinct participants:", distinctParticipants);
    console.log(
      "Demolition provenance:",
      JSON.stringify(demolitionProvenance, null, 2),
    );
    console.log(
      "Demolition baseline:",
      demolitionBaseline?.leagueDemosPerGame ?? null,
    );
    console.log("Projections:", JSON.stringify(report.projections, null, 2));
    console.log(
      "MVP eligibility counts:",
      JSON.stringify(report.awards.mvp.eligibilityCounts),
    );
    console.log(
      "Offensive eligibility counts:",
      JSON.stringify(report.awards.offensive.eligibilityCounts),
    );
    console.log(
      "Iron Wall eligibility counts:",
      JSON.stringify(report.awards.ironWall.eligibilityCounts),
    );
    console.log(
      "Playmaker eligibility counts:",
      JSON.stringify(report.awards.playmaker.eligibilityCounts),
    );
    console.log(
      "All-Star eligibility counts:",
      JSON.stringify(report.awards.allStar.eligibilityCounts),
    );

    // ── Captain identity/group consistency ──────────────────────────────
    // Verify each captain belongs to the stated group and is that group's
    // highest-selected eligible player. Resolve names/teams/groups through
    // stable player IDs, not array index.
    const groupByPlayer = buildGroupByPlayer(snap);
    console.log("\n=== CAPTAIN VERIFICATION ===");
    for (const cap of sel.captains) {
      if (cap.playerId == null) {
        console.log(`Group ${cap.group}: unfilled — ${cap.reason}`);
        continue;
      }
      const name = playerName(snap, cap.playerId);
      const teamId = resolveTeam(snap, cap.playerId);
      const team = teamId ? teamAbbr(snap, teamId) : "?";
      const group = groupByPlayer.get(cap.playerId) ?? "?";
      console.log(
        `Group ${cap.group}: ${name} (id=${cap.playerId}, team=${team}, group=${group}, pos=${cap.selectionPosition})`,
      );
    }

    // Each captain's group (from snapshot) must match the captain's stated
    // group, and the captain must be the highest-selected player in that
    // group.
    for (const cap of sel.captains) {
      if (cap.playerId == null) continue;
      const actualGroup = groupByPlayer.get(cap.playerId);
      expect(actualGroup).toBe(cap.group);
      // Highest-selected player in this group = smallest selection position
      // among selected players in that group.
      const groupSelections = sel.selections.filter(
        (s) => groupByPlayer.get(s.playerId) === cap.group,
      );
      const minPos = Math.min(
        ...groupSelections.map((s) => s.selectionPosition),
      );
      expect(cap.selectionPosition).toBe(minPos);
    }

    // ── Demolition row-count reconciliation ─────────────────────────────
    // Captured rows = applicable unique observations + rows excluded from
    // applicability (non-published, non-completed, playoff, no team) +
    // exact duplicates removed. Applicable unique observations must further
    // partition into verified + administrator_entered + non-null-missing-source
    // + null-value.
    const totalStats = (snap as any).stats?.length ?? 0;
    const applicable = demolitionProvenance.applicableObservations;
    const verified = demolitionProvenance.verifiedObservations;
    const adminEntered = demolitionProvenance.excludedAdministratorEntered;
    const nonNullMissing = demolitionProvenance.nonNullMissingSource;
    const nullVal = demolitionProvenance.nullValueCount;
    console.log("\n=== DEMOLITION ROW RECONCILIATION ===");
    console.log(`Captured stats rows: ${totalStats}`);
    console.log(`Applicable unique observations: ${applicable}`);
    console.log(
      `  verified (player-game obs): ${verified} (distinct games: ${demolitionProvenance.distinctVerifiedGames})`,
    );
    console.log(`  administrator_entered: ${adminEntered}`);
    console.log(`  non-null missing source: ${nonNullMissing}`);
    console.log(`  null value: ${nullVal}`);
    console.log(
      `  sum of applicable partitions: ${verified + adminEntered + nonNullMissing + nullVal}`,
    );
    console.log(
      `Excluded from applicability (non-published/incomplete/playoff/no-team/duplicates): ${totalStats - applicable}`,
    );

    // Applicable partitions must sum to applicable observations.
    expect(verified + adminEntered + nonNullMissing + nullVal).toBe(applicable);
    // Verified demolition total and player-game observation denominator.
    expect(demolitionProvenance.verifiedDemolitions).toBeGreaterThan(0);
    expect(demolitionProvenance.verifiedPlayerGameObservations).toBeGreaterThan(
      0,
    );
    // Baseline denominator is verified player-game observations, not unique
    // games. DemolitionBaseline.leagueGames is the verified player-game count.
    if (demolitionBaseline?.leagueDemosPerGame != null) {
      expect(demolitionProvenance.verifiedPlayerGameObservations).toBe(
        demolitionBaseline.leagueGames,
      );
    }

    expect(fs.existsSync(REPORT_PATH)).toBe(true);
  });
});
