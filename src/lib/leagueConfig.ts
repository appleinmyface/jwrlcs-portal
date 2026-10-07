/**
 * Centralized JWRLCS league configuration.
 * Update these values when a new season begins or settings change.
 * Do NOT scatter league settings across page components.
 */
export const LEAGUE_CONFIG = {
  leagueName: "JWRL Championship Series",
  abbreviation: "JWRLCS",
  currentSeason: "Season 8",
  currentWeek: 0,
  seasonStartDate: "October 18, 2026",
  draftDate: "October 12, 2026",
  phase: "Preseason" as "Preseason" | "Regular Season" | "Playoffs",
  totalTeams: 12,
  confirmedTeams: 11,
  openSlots: 1,
  groupCount: 2,
  totalPlayers: 38,
  logoPath:
    "https://vibe.filesafe.space/1788380604078337165/attachments/da8bf4e4-808f-4468-8026-fa512a441dc4.png",
  playoffQualificationCount: 8,
  byeQualificationCount: 2,
} as const;

export type LeagueConfig = typeof LEAGUE_CONFIG;
