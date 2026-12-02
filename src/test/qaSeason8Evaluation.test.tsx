/** Opt-in public-data integration check. Uses the exact season orchestration
 * mounted at /awards. No snapshot fixtures, standing reconstruction or writes. */
import { beforeAll, describe, expect, it } from "vitest";
import {
  loadPublicSnapshot,
  loadPublicSnapshotForSeasons,
} from "@/lib/supabase/publicSnapshot";
import {
  buildIndexes,
  type PublicSnapshot,
  type SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";
import {
  loadGroupStandings,
  loadPlayoffMatches,
} from "@/lib/supabase/playoffs";
import {
  evaluateSeasonAwards,
  type SeasonAwards,
} from "@/lib/league/seasonAwards";
import { presentAwardRaces } from "@/lib/league/awardRacePresentation";
import { computeDemolitionBaseline } from "@/lib/league/adjustedDemolitions";
import { analyzeDemolitionProvenance } from "./qaSeason8Report";
import { resolveBracket } from "@/lib/league/playoffSelectors";
const run =
  process.env.VITE_RUN_QA_SEASON8 === "1" || process.env.RUN_QA_SEASON8 === "1";
describe.skipIf(!run)("Season 8 · published playoff and award evidence", () => {
  let snap: PublicSnapshot,
    ix: SnapshotIndexes,
    a: SeasonAwards,
    views: ReturnType<typeof presentAwardRaces>,
    bracket: ReturnType<typeof resolveBracket>;
  beforeAll(async () => {
    const l = await loadPublicSnapshotForSeasons();
    expect(l.error).toBeNull();
    const id = l.seasons.find((s) => s.season_number === 8)?.id;
    expect(id).toBeTruthy();
    const [data, s, p] = await Promise.all([
      loadPublicSnapshot(id),
      loadGroupStandings(id!),
      loadPlayoffMatches(id!),
    ]);
    expect(data.snapshot).not.toBeNull();
    expect(s.error).toBeNull();
    expect(p.error).toBeNull();
    snap = data.snapshot!;
    ix = buildIndexes(snap);
    a = evaluateSeasonAwards(snap, ix, s.standings);
    views = presentAwardRaces(a);
    bracket = resolveBracket(p.matches, a.readiness.lockedStandings);
  }, 60000);
  it("reconciles the published schedule and the bracket source", () => {
    expect(a.readiness.completed.length + a.readiness.remaining.length).toBe(
      a.readiness.matches.length,
    );
    expect(a.readiness.matches.length).toBeGreaterThan(0);
    if (!bracket.isOfficial) expect(bracket.upper.qf1.match).toBeNull();
  });
  it("checks statistical populations before winner restrictions", () => {
    for (const r of [a.mvp, a.offensive, a.iron, a.playmaker, a.allStar]) {
      expect(r.inputValid).toBe(true);
      expect(r.raceSufficient).toBe(true);
      expect(r.qualifiedCount).toBe(r.ranking.length);
      expect(new Set(r.ranking.map((p) => p.playerId)).size).toBe(
        r.qualifiedCount,
      );
    }
  });
  it("reconciles every displayed component at full precision", () => {
    for (const v of [views.mvp, views.allStar, ...views.specialists])
      for (const p of v.rows)
        expect(
          p.metrics.reduce((sum, c) => sum + c.weightedContribution, 0),
        ).toBeCloseTo(p.score, 9);
  });
  it("never projects an eliminated player or awards an exclusive specialist title to the MVP", () => {
    for (const v of [views.mvp, ...views.specialists])
      if (v.selection?.kind === "selected") {
        const id = v.selection.playerId;
        const team = a.evidence.teamIds.get(id)!;
        expect(["clinched", "contention"]).toContain(
          a.readiness.outlook.get(team),
        );
        if (["offensiveEngine", "ironWall", "playmaker"].includes(v.key))
          expect(id).not.toBe(a.projection.excludedPlayerId);
      }
  });
  it("checks the league-wide 5/5/10 cut and captain identities against the published teams", () => {
    const h = a.honors;
    expect(h.available).toBe(true);
    expect(h.selections.length).toBe(Math.min(20, a.allStar.qualifiedCount));
    expect(h.firstTeam.length).toBeLessThanOrEqual(5);
    expect(h.secondTeam.length).toBeLessThanOrEqual(5);
    for (const c of h.captains) {
      const first = h.selections.find(
        (r) =>
          ix.seasonTeamsById.get(a.evidence.teamIds.get(r.playerId)!)
            ?.group_code === c.group,
      );
      expect(c.playerId).toBe(first?.playerId ?? null);
    }
  });
  it("counts distinct team representatives before applying their playoff status", () => {
    const n = a.second.nominations.filter((n) => n.kind === "nominated");
    expect(new Set(n.map((r) => r.seasonTeamId)).size).toBe(n.length);
    expect(a.second.nomineeCount).toBe(n.length);
    for (const r of n)
      expect(a.evidence.teamIds.get(r.playerId)).toBe(r.seasonTeamId);
  });
  it("counts verified substitute appearances only", () => {
    if (a.sub.kind !== "ok") {
      expect(a.subProjection.kind).toBe("unavailable");
      return;
    }
    for (const r of a.sub.ranking) {
      expect(r.raw.subGames).toBeGreaterThanOrEqual(2);
      expect(r.raw.subGames).toBe(
        a.evidence.roleEvidence.byPlayer.get(r.playerId)?.size,
      );
    }
  });
  it("reconciles verified demolition observations with the league prior", () => {
    const p = analyzeDemolitionProvenance(snap, ix),
      baseline = computeDemolitionBaseline(snap, ix);
    expect(Object.values(p.provenanceCounts).reduce((s, n) => s + n, 0)).toBe(
      p.applicableObservations,
    );
    expect(p.verifiedPlayerGameObservations).toBe(baseline.leagueGames);
    expect(p.verifiedDemolitions).toBe(baseline.leagueDemos);
  });
  it("includes both groups and reports only incomplete scoreboard coverage", () => {
    expect(a.readiness.outlook.size).toBe(snap.seasonTeams.length);
    for (const c of a.readiness.coverage)
      expect(
        c.recorded === 0 || c.expected !== c.recorded || c.incomplete > 0,
      ).toBe(true);
  });
});
