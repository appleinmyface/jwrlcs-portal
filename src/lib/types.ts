import type { LeagueConfig } from "./leagueConfig";

/** A publicly approved player row. Private columns are never parsed. */
export interface Player {
  first_name: string;
  discord_tag: string;
  gamer_tag: string;
  platform: string;
  mmr: number | null;
  availability: string;
  tracker_url: string;
}

export interface Team {
  season: string;
  team_id: string;
  team_name: string;
  abbreviation: string;
  logo_url: string;
  primary_color: string;
  captain_tag: string; // discord_tag of the captain
  is_open_slot: boolean;
}

export interface Match {
  season: string;
  week: number;
  match_id: string;
  team1_id: string;
  team2_id: string;
  date: string;
  time: string;
  status: string; // Scheduled | Completed | Postponed | TBD
  team1_score: number | null;
  team2_score: number | null;
  stream_url: string;
}

export interface Standing {
  season: string;
  rank: number;
  team_id: string;
  series_wins: number;
  series_losses: number;
  games_won: number;
  games_lost: number;
  game_differential: number;
  goals_for: number;
  goals_against: number;
  goal_differential: number;
  last_three: string[]; // e.g. ["W","W","L"]
  playoff_status: string; // bye | playoff | none
  group: string; // "A" | "B" | ""
}

export interface PlayoffMatch {
  season: string;
  round: string; // Quarterfinals | Semifinals | Finals | Champion
  match_id: string;
  seed1: number | null;
  team1_id: string;
  score1: number | null;
  seed2: number | null;
  team2_id: string;
  score2: number | null;
  winner_id: string;
  status: string; // Scheduled | Completed | TBD
  date: string;
}

export interface Announcement {
  title: string;
  body: string;
  status: string;
  date: string;
  link: string;
  pinned: boolean;
}

export interface PlayerWithCaptain extends Player {
  isCaptain: boolean;
  captainTeamName?: string;
  captainTeamId?: string;
}

export interface TeamWithMeta extends Team {
  roster: Player[];
  captain?: Player;
  totalMMR: number;
  averageMMR: number;
  rosterCount: number;
  standing?: Standing;
  seriesRecord: string;
}

export interface Transaction {
  transaction_id: string;
  season: string;
  date: string;
  type: string; // Signing | Release | Trade | Roster move | Captain change
  player: string; // discord_tag of primary player
  secondary_player: string; // discord_tag of secondary player (trades)
  previous_team_id: string;
  new_team_id: string;
  status: string; // Completed | Pending | Reversed
  description: string;
}

export interface PowerRankingEntry {
  team_id: string;
  current_rank: number;
  previous_rank: number | null;
  record: string;
  commentary: string;
}

export interface PowerRankingEdition {
  edition_id: string;
  season: string;
  title: string;
  round_label: string;
  publication_date: string;
  published: boolean;
  entries: PowerRankingEntry[];
}

export interface LeagueData {
  players: Player[];
  teams: Team[];
  schedule: Match[];
  standings: Standing[];
  playoffs: PlayoffMatch[];
  announcements: Announcement[];
  transactions: Transaction[];
  powerRankings: PowerRankingEdition[];
  config: LeagueConfig;
}
