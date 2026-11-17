/**
 * Week 2 cumulative-scope verification for the Stats rating leaderboards.
 *
 * Companion to statsPageRatingLeaderboards.test.tsx — isolates the Week 2
 * selection through the MOUNTED Stats page. With LATE playing 2 week-1 games
 * and 8 week-2 games, a Week 2 selection must:
 *  - rate LATE on ten CUMULATIVE appearances (2 + 8), not eight week-only ones;
 *  - match the All Weeks rating results (only weeks 1–2 exist in the fixture);
 *  - keep ordinary Week 2 statistics week-isolated (LATE shows 8 games).
 *
 * Qualification is verified against the FULL rated population (not the
 * displayed top five), and a rendered rating value is cross-checked against the
 * shared engine's cumulative calculation to prove the real page receives the
 * correct results.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  buildIndexes,
  type PublicSnapshot,
  type SnapshotIndexes,
  type PubMatch,
  type PubGame,
  type PubStat,
  type PubPlayer,
  type PubTeam,
  type PubSeasonTeam,
  type PubMembership,
} from "@/lib/supabase/publicSnapshotTypes";
import { buildPlayerRatingLeaderboards } from "@/lib/league/ratingLeaderboards";
import { computeAllPlayerRatings } from "@/lib/league/playerRating";
import { scopeSnapshotThroughWeek } from "@/lib/league/weekScope";
import { computePlayerLeaderboard } from "@/lib/league/matchAndDisplay";

/* ── test-local Select adapter (native <select>, preserves contracts) ───── */
type SelectProps = {
  value?: string;
  onValueChange?: (v: string) => void;
  disabled?: boolean;
  children?: React.ReactNode;
};
type SelectItemProps = { value: string; children?: React.ReactNode };

function collectText(node: React.ReactNode): string {
  if (node == null) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join("");
  if (typeof node === "object" && node) {
    const el = node as { props?: { children?: React.ReactNode } | null };
    if (el.props?.children) return collectText(el.props.children);
  }
  return "";
}
function collectSelectMeta(node: React.ReactNode): {
  ariaLabel?: string;
  options: { value: string; label: string }[];
} {
  let ariaLabel: string | undefined;
  const options: { value: string; label: string }[] = [];
  const walk = (n: React.ReactNode) => {
    if (n == null) return;
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (typeof n !== "object") return;
    const el = n as {
      type?: unknown;
      props?: {
        value?: string;
        "aria-label"?: string;
        children?: React.ReactNode;
      } | null;
    };
    if (el.type === SelectTrigger && el.props?.["aria-label"]) {
      ariaLabel = el.props["aria-label"];
    }
    if (el.type === SelectItem && el.props?.value != null) {
      options.push({
        value: el.props.value,
        label: collectText(el.props.children),
      });
    }
    if (el.props?.children) walk(el.props.children);
  };
  walk(node);
  return { ariaLabel, options };
}
function Select({ value, onValueChange, disabled, children }: SelectProps) {
  const { ariaLabel, options } = collectSelectMeta(children);
  return (
    <select
      aria-label={ariaLabel}
      role="combobox"
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onValueChange?.(e.target.value)}
      data-testid="native-select"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
function SelectTrigger({
  "aria-label": _a,
  className: _c,
  children: _ch,
}: {
  className?: string;
  "aria-label"?: string;
  children?: React.ReactNode;
}) {
  return null;
}
function SelectValue({ placeholder: _p }: { placeholder?: string }) {
  return null;
}
function SelectContent({ children: _c }: { children?: React.ReactNode }) {
  return null;
}
function SelectItem({ value: _v, children: _c }: SelectItemProps) {
  return null;
}

vi.mock("@/components/ui/select", () => ({
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup: () => null,
  SelectLabel: () => null,
  SelectSeparator: () => null,
  SelectScrollUpButton: () => null,
  SelectScrollDownButton: () => null,
}));

/* ── fixture builders (mirror statsPageRatingLeaderboards.test.tsx) ─────── */
function mkPlayer(id: string): PubPlayer {
  return {
    id,
    display_name: id,
    slug: id.toLowerCase(),
    discord_username: null,
    official_jwrl_rating: 1500,
    country_code: null,
  };
}
function mkTeam(id: string): PubTeam {
  return {
    id,
    name: id,
    slug: id.toLowerCase(),
    abbreviation: id.slice(0, 3),
    logo_url: null,
    primary_color: "#365B9C",
    secondary_color: null,
  };
}
function mkSeasonTeam(teamId: string): PubSeasonTeam {
  return {
    id: `st-${teamId}`,
    season_id: "s1",
    team_id: teamId,
    group_code: "A",
    group_seed: 1,
    playoff_seed: null,
  };
}
function mkMatch(id: string, round: number, phase = "regular"): PubMatch {
  return {
    id,
    season_id: "s1",
    match_code: id,
    phase,
    group_code: "A",
    round_number: round,
    round_name: null,
    bracket_side: null,
    bracket_position: null,
    home_season_team_id: "st-A",
    away_season_team_id: "st-B",
    home_source_match_id: null,
    away_source_match_id: null,
    home_source_outcome: null,
    away_source_outcome: null,
    is_bracket_reset: false,
    best_of: 5,
    scheduled_at: null,
    status: "completed",
    home_series_wins: null,
    away_series_wins: null,
    winner_season_team_id: "st-A",
    completed_at: null,
    publication_state: "published",
    notes: null,
  };
}
function mkGame(
  id: string,
  matchId: string,
  blueSt: string,
  orangeSt: string,
  bs: number,
  os: number,
): PubGame {
  return {
    id,
    match_id: matchId,
    game_number: Number(id.replace(/\D/g, "")) || 1,
    blue_season_team_id: blueSt,
    orange_season_team_id: orangeSt,
    blue_score: bs,
    orange_score: os,
    winner_season_team_id: bs > os ? blueSt : orangeSt,
    status: "completed",
    played_at: "2026-01-01",
    duration_seconds: 300,
    overtime_seconds: null,
    publication_state: "published",
    result_source: "manual",
  };
}
function mkStat(
  gameId: string,
  playerId: string,
  teamSt: string,
  goals: number,
  assists: number,
  saves: number,
  shots: number,
  score = 200,
): PubStat {
  return {
    id: `${gameId}-${playerId}`,
    game_id: gameId,
    player_id: playerId,
    season_team_id: teamSt,
    score,
    goals,
    assists,
    saves,
    shots,
    is_mvp: goals > 0,
  };
}
function mkMembership(playerId: string, st: string): PubMembership {
  return {
    id: `mem-${playerId}-${st}`,
    season_id: "s1",
    season_team_id: st,
    player_id: playerId,
    membership_role: "starter",
    membership_status: "active",
    is_captain: false,
    joined_at: "2026-01-01",
    ended_at: null,
  };
}

/**
 * Same two-week fixture as the main test: Week 1 full round-robin (each P1 has
 * 10 games / 5 series), LATE plays 2 week-1 games (developing under Week 1),
 * then 8 week-2 games (2 + 8 = 10 cumulative → rated under Week 2 / All Weeks).
 */
function buildWeekSnapshot(): PublicSnapshot {
  const teams = Array.from({ length: 6 }, (_, i) => `T${i + 1}`);
  const players: string[] = [];
  const members: PubMembership[] = [];
  for (const t of teams) {
    for (let p = 0; p < 3; p++) {
      const pid = `${t}P${p + 1}`;
      players.push(pid);
      members.push(mkMembership(pid, `st-${t}`));
    }
  }
  players.push("LATE");
  members.push(mkMembership("LATE", "st-T1"));

  const matches: PubMatch[] = [];
  const games: PubGame[] = [];
  const stats: PubStat[] = [];
  let gi = 1;

  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const blue = teams[i];
      const orange = teams[j];
      const mid = `m1-${i}-${j}`;
      matches.push(mkMatch(mid, 1));
      for (let g = 0; g < 2; g++) {
        const gid = `g1${gi++}`;
        games.push(mkGame(gid, mid, `st-${blue}`, `st-${orange}`, 3, 2));
        stats.push(mkStat(gid, `${blue}P1`, `st-${blue}`, 3, 1, 1, 8));
        stats.push(mkStat(gid, `${blue}P2`, `st-${blue}`, 0, 1, 4, 2));
        stats.push(mkStat(gid, `${blue}P3`, `st-${blue}`, 0, 1, 4, 2));
        stats.push(mkStat(gid, `${orange}P1`, `st-${orange}`, 2, 1, 1, 8));
        stats.push(mkStat(gid, `${orange}P2`, `st-${orange}`, 0, 1, 4, 2));
        stats.push(mkStat(gid, `${orange}P3`, `st-${orange}`, 0, 1, 4, 2));
      }
    }
  }

  for (let m = 0; m < 2; m++) {
    const mid = `m1late-${m}`;
    matches.push(mkMatch(mid, 1));
    const gid = `g1late${gi++}`;
    games.push(mkGame(gid, mid, "st-T1", "st-T2", 2, 1));
    stats.push(mkStat(gid, "LATE", "st-T1", 1, 1, 1, 8));
    stats.push(mkStat(gid, "T1P2", "st-T1", 1, 1, 4, 2));
    stats.push(mkStat(gid, "T1P3", "st-T1", 0, 1, 4, 2));
    stats.push(mkStat(gid, "T2P1", "st-T2", 1, 1, 1, 8));
    stats.push(mkStat(gid, "T2P2", "st-T2", 0, 1, 4, 2));
    stats.push(mkStat(gid, "T2P3", "st-T2", 0, 1, 4, 2));
  }

  for (let m = 0; m < 2; m++) {
    const mid = `m2late-${m}`;
    matches.push(mkMatch(mid, 2));
    for (let g = 0; g < 4; g++) {
      const gid = `g2late${gi++}`;
      games.push(mkGame(gid, mid, "st-T1", "st-T2", 2, 1));
      stats.push(mkStat(gid, "LATE", "st-T1", 1, 1, 1, 8));
      stats.push(mkStat(gid, "T1P2", "st-T1", 1, 1, 4, 2));
      stats.push(mkStat(gid, "T1P3", "st-T1", 0, 1, 4, 2));
      stats.push(mkStat(gid, "T2P1", "st-T2", 1, 1, 1, 8));
      stats.push(mkStat(gid, "T2P2", "st-T2", 0, 1, 4, 2));
      stats.push(mkStat(gid, "T2P3", "st-T2", 0, 1, 4, 2));
    }
  }

  return {
    seasons: [
      { id: "s1", name: "Season 8", season_number: 8, status: "active" },
    ],
    selectedSeasonId: "s1",
    teams: teams.map(mkTeam),
    seasonTeams: teams.map(mkSeasonTeam),
    players: players.map(mkPlayer),
    accounts: [],
    memberships: members,
    matches,
    games,
    stats,
    transactions: [],
  };
}

/** Week-ISOLATED scope (ordinary statistics use this). */
function scopeIsolated(snap: PublicSnapshot, week: number): PublicSnapshot {
  const wmi = new Set(
    snap.matches
      .filter((m) => (m.phase ?? "").toLowerCase() !== "playoff")
      .filter((m) => m.round_number === week)
      .map((m) => m.id),
  );
  const wg = snap.games.filter((g) => wmi.has(g.match_id));
  const wgi = new Set(wg.map((g) => g.id));
  return {
    ...snap,
    matches: snap.matches.filter((m) => wmi.has(m.id)),
    games: wg,
    stats: snap.stats.filter((s) => wgi.has(s.game_id)),
  };
}

function ratedOffensiveIds(
  snap: PublicSnapshot,
  idx: SnapshotIndexes,
): Set<string> {
  const all = computeAllPlayerRatings(snap, idx);
  const out = new Set<string>();
  for (const [pid, results] of all) {
    const r = results.find((x) => x.category === "offensive");
    if (r && r.status === "rated") out.add(pid);
  }
  return out;
}

/* ── mocks ─────────────────────────────────────────────────────────────── */
let currentSnapshot: PublicSnapshot | null = null;

vi.mock("@/lib/usePublicSnapshot", () => ({
  usePublicSnapshot: () => {
    const snapshot = currentSnapshot;
    const indexes = snapshot ? buildIndexes(snapshot) : null;
    return {
      snapshot,
      indexes,
      seasons: snapshot?.seasons ?? [],
      selectedSeasonId: snapshot?.selectedSeasonId ?? null,
      isLoading: false,
      isError: false,
      error: null,
      usingCsv: false,
      invalidate: () => {},
    };
  },
  usePublishedSeasons: () => ({
    data: { seasons: currentSnapshot?.seasons ?? [] },
    isLoading: false,
    isError: false,
  }),
  PUBLIC_SNAPSHOT_KEY: "jwrlcs-public-snapshot",
}));
vi.mock("@/lib/supabase/auth", () => ({
  useAuth: () => ({ status: "anonymous" }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));
vi.mock("@/lib/SeasonContext", () => ({
  SeasonProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useSelectedSeason: () => ({
    selectedSeasonId: null,
    setSelectedSeasonId: () => {},
  }),
}));
vi.mock("@/components/ProjectCrossingGuard", () => ({ default: () => null }));
vi.mock("@/components/MobileNavigation", () => ({ default: () => null }));

import Stats from "@/pages/Stats";

function renderStats() {
  return render(
    <MemoryRouter>
      <Stats />
    </MemoryRouter>,
  );
}

function ratingsContainer(): HTMLElement {
  const heading =
    screen.queryByRole("heading", { name: "Ratings" }) ??
    screen.queryByRole("heading", { name: /^Ratings through Week/ });
  if (!heading) throw new Error("Ratings heading not found");
  return heading.parentElement!.parentElement!;
}

function ratingCard(title: string): HTMLElement {
  const el = screen.queryByRole("heading", { name: title, level: 4 });
  if (!el) throw new Error(`Rating card "${title}" not found`);
  return el.closest("section")!;
}

function selectWeek(label: string) {
  const weekSelect = screen.getByRole("combobox", {
    name: "Filter by competition week",
  });
  fireEvent.change(weekSelect, {
    target: { value: label === "all" ? "all" : label },
  });
}

describe("Stats page — Week 2 cumulative rating scope (mounted Stats.tsx)", () => {
  beforeEach(() => {
    currentSnapshot = null;
  });

  it("Week 2 rates LATE on ten cumulative appearances and matches All Weeks", () => {
    currentSnapshot = buildWeekSnapshot();
    const indexes = buildIndexes(currentSnapshot);

    // All Weeks: LATE has 10 season-total games → rated by the shared engine.
    const allRated = ratedOffensiveIds(currentSnapshot, indexes);
    expect(allRated.has("LATE")).toBe(true);

    // Week 2 CUMULATIVE scope: 2 week-1 + 8 week-2 = 10 games → LATE qualifies.
    const w2 = scopeSnapshotThroughWeek(currentSnapshot, indexes, "2");
    const w2Rated = ratedOffensiveIds(w2.snapshot, w2.indexes);
    expect(w2Rated.has("LATE")).toBe(true);

    // With only weeks 1–2 in the fixture, the Week 2 cumulative rated
    // population equals the All Weeks rated population (no later weeks exist
    // to add or remove qualifiers).
    expect(w2Rated.size).toBe(allRated.size);
    for (const id of w2Rated) expect(allRated.has(id)).toBe(true);

    // The displayed top-five offensive boards are identical (same games,
    // ratings, and order) under Week 2 cumulative and All Weeks.
    const allBoards = buildPlayerRatingLeaderboards(currentSnapshot, indexes);
    const w2Boards = buildPlayerRatingLeaderboards(w2.snapshot, w2.indexes);
    expect(
      w2Boards.offensive.entries.map((e) => ({
        p: e.playerId,
        r: e.rating,
        g: e.games,
      })),
    ).toEqual(
      allBoards.offensive.entries.map((e) => ({
        p: e.playerId,
        r: e.rating,
        g: e.games,
      })),
    );
  });

  it("Week 2 ordinary statistics stay week-isolated (LATE shows 8 games)", () => {
    currentSnapshot = buildWeekSnapshot();
    const indexes = buildIndexes(currentSnapshot);
    // Ordinary statistics use the week-ISOLATED scope, so Week 2 counts only
    // LATE's 8 week-2 games (not the 10 cumulative the ratings use).
    const w2iso = scopeIsolated(currentSnapshot, 2);
    const leaders = computePlayerLeaderboard(w2iso, buildIndexes(w2iso));
    const late = leaders.find((l) => l.playerId === "LATE")!;
    expect(late.gamesPlayed).toBe(8);
    // All Weeks ordinary stats see all 10.
    const allLeaders = computePlayerLeaderboard(currentSnapshot, indexes);
    const lateAll = allLeaders.find((l) => l.playerId === "LATE")!;
    expect(lateAll.gamesPlayed).toBe(10);
  });

  it("the mounted page renders the Week 2 cumulative rating for a displayed player", () => {
    currentSnapshot = buildWeekSnapshot();
    const indexes = buildIndexes(currentSnapshot);
    renderStats();
    selectWeek("2");

    // The section is labeled for the cumulative Week 2 scope.
    expect(
      screen.getByRole("heading", { name: /^Ratings through Week 2/ }),
    ).toBeInTheDocument();

    // Cross-check a rendered rating value against the shared engine's
    // cumulative Week 2 calculation. T1P1 is the top offensive entry; its
    // rendered rating must equal the engine's full-precision value (rounded to
    // one decimal) — proving the real page receives the cumulative results.
    const w2 = scopeSnapshotThroughWeek(currentSnapshot, indexes, "2");
    const w2Boards = buildPlayerRatingLeaderboards(w2.snapshot, w2.indexes);
    const top = w2Boards.offensive.entries[0];
    expect(top).toBeTruthy();
    const offCard = ratingCard("Offensive Rating");
    const rendered = within(offCard).getByText(
      new RegExp(`^${top!.rating!.toFixed(1)}$`),
    );
    expect(rendered).toBeInTheDocument();
    // The displayed player's name links to its profile.
    expect(
      within(offCard).getByRole("link", { name: top!.playerId }),
    ).toHaveAttribute("href", `/players/${top!.playerId.toLowerCase()}`);
  });

  it("qualification is verified against the full rated population, not the top five", () => {
    currentSnapshot = buildWeekSnapshot();
    const indexes = buildIndexes(currentSnapshot);
    const w2 = scopeSnapshotThroughWeek(currentSnapshot, indexes, "2");
    const w2Boards = buildPlayerRatingLeaderboards(w2.snapshot, w2.indexes);
    const w2Rated = ratedOffensiveIds(w2.snapshot, w2.indexes);
    // The displayed top five is a strict subset of the full rated population;
    // qualifying does not guarantee a top-five position (LATE qualifies but is
    // not in the top five).
    for (const e of w2Boards.offensive.entries) {
      expect(w2Rated.has(e.playerId)).toBe(true);
    }
    expect(w2Boards.offensive.entries.length).toBeLessThanOrEqual(5);
    expect(w2Rated.size).toBeGreaterThan(w2Boards.offensive.entries.length);
    expect(w2Rated.has("LATE")).toBe(true);
    expect(w2Boards.offensive.entries.some((e) => e.playerId === "LATE")).toBe(
      false,
    );
  });
});
