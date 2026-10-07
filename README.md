# JWRLCS Data Management Guide

The JWRL Championship Series (JWRLCS) website is fully data-driven. All league
information lives in CSV files under `/public/data/`. Updating the site for a new
week or season only requires replacing those files and republishing — no code
changes needed.

---

## 1. CSV File Reference

All files are UTF-8 encoded, comma-separated, with a header row. Empty fields are
allowed and handled gracefully. One malformed row will not break the website.

### `players.csv`
Public player directory. Only the columns below are read — any extra columns
(such as private signup fields) are silently ignored.

| Column | Required | Notes |
|---|---|---|
| `first_name` | Yes | Player's first name |
| `discord_tag` | Yes | Discord display tag |
| `gamer_tag` | Yes | Rocket League in-game name |
| `platform` | No | Steam, Epic Games, Xbox, Play Station |
| `mmr` | No | Integer; blank shows as "—" |
| `availability` | No | Free-text availability; blank = "Availability not provided." |
| `tracker_url` | No | Full URL to RL Tracker profile page |

### `teams.csv`
| Column | Required | Notes |
|---|---|---|
| `season` | No | Defaults to current season |
| `team_id` | Yes | Unique identifier |
| `team_name` | Yes | Exact team name with original capitalization |
| `abbreviation` | No | Defaults to first 3 letters |
| `logo_url` | No | URL or path; blank = initials badge |
| `primary_color` | No | Hex color, e.g. `#365B9C` |
| `captain_tag` | No | Discord tag of the team captain (must match a player's `discord_tag`) |
| `is_open_slot` | No | `true` for unfilled team slots; `false` for confirmed teams |

### `schedule.csv`
| Column | Required | Notes |
|---|---|---|
| `season` | No | |
| `week` | Yes | Integer week number |
| `match_id` | Yes | Unique |
| `team1_id` | No | Blank = TBD |
| `team2_id` | No | Blank = TBD |
| `date` | No | `YYYY-MM-DD` |
| `time` | No | `HH:MM` 24h |
| `status` | No | Scheduled, Completed, Postponed, TBD |
| `team1_score` | No | Integer; blank until completed |
| `team2_score` | No | Integer |
| `stream_url` | No | Full URL |

### `standings.csv`
| Column | Required | Notes |
|---|---|---|
| `season` | No | |
| `rank` | Yes | Integer; used as supplied |
| `team_id` | Yes | |
| `series_wins` | No | Integer |
| `series_losses` | No | Integer |
| `games_won` | No | Integer |
| `games_lost` | No | Integer |
| `game_differential` | No | Integer |
| `goals_for` | No | Integer |
| `goals_against` | No | Integer |
| `goal_differential` | No | Integer |
| `last_three` | No | Comma-separated, e.g. `W,W,L` |
| `playoff_status` | No | `bye`, `playoff`, or `none` |
| `group` | No | `A` or `B` for group assignment |

### `playoffs.csv`
| Column | Required | Notes |
|---|---|---|
| `season` | No | |
| `round` | Yes | Quarterfinals, Semifinals, Finals, Champion |
| `match_id` | Yes | Unique |
| `seed1` | No | Integer |
| `team1_id` | No | Blank = TBD |
| `score1` | No | Integer |
| `seed2` | No | Integer |
| `team2_id` | No | Blank = TBD |
| `score2` | No | Integer |
| `winner_id` | No | Team ID or `TBD` |
| `status` | No | Scheduled, Completed, TBD |
| `date` | No | `YYYY-MM-DD` or `TBD` |

### `announcements.csv`
Lightweight league announcements displayed on the homepage "League Updates" section.

| Column | Required | Notes |
|---|---|---|
| `title` | Yes | Announcement headline |
| `body` | Yes | Announcement body text |
| `status` | No | Label badge, e.g. "Preseason Update" |
| `date` | No | Optional date string; only rendered if present |
| `link` | No | Optional URL; only rendered if present |
| `pinned` | No | `true` to pin to the top of the list |

Only fields containing real values are rendered. Leave `date` or `link` blank to omit them.

### `transactions.csv`
Official roster moves, signings, trades and captain changes. Displayed on the Transactions page from newest to oldest.

| Column | Required | Notes |
|---|---|---|
| `transaction_id` | Yes | Unique identifier |
| `season` | No | Defaults to current season |
| `date` | No | Transaction date (`YYYY-MM-DD`) |
| `type` | Yes | Signing, Release, Trade, Roster move, Captain change |
| `player` | No | Discord tag of the primary player |
| `secondary_player` | No | Discord tag of a secondary player (for trades) |
| `previous_team_id` | No | Team ID the player is leaving |
| `new_team_id` | No | Team ID the player is joining |
| `status` | No | Completed, Pending, Reversed |
| `description` | No | Public description of the transaction |

Reversed transactions remain in the history with a visible "Reversed" status.

### `power_rankings.csv`
Editorial commissioner power rankings. Multiple editions are supported — each row represents one ranked team within an edition. All rows sharing the same `edition_id` form one edition.

| Column | Required | Notes |
|---|---|---|
| `edition_id` | Yes | Unique identifier for the edition |
| `season` | No | Defaults to current season |
| `title` | Yes | Edition title, e.g. "Power Rankings — Week 1" |
| `round_label` | No | Round or stage label |
| `publication_date` | No | `YYYY-MM-DD` |
| `published` | No | `true` to show on the public site |
| `team_id` | Yes | Must match a confirmed (non-open-slot) team |
| `current_rank` | Yes | Integer 1–10 |
| `previous_rank` | No | Integer from the previous edition; blank = "New" |
| `record` | No | Record at publication, e.g. "3-1" |
| `commentary` | No | Optional commissioner commentary |

Power rankings are editorial and never affect official standings, records, schedules, playoff seeds, or rosters.

---

## 2. Exporting a Google Sheet as CSV

1. Open the Google Sheet containing league data.
2. Ensure row 1 contains the exact column headers from the schema above.
3. Go to **File → Download → Comma Separated Values (.csv)**.
4. Save the file with the matching name (e.g. `standings.csv`).
5. Repeat for each sheet/tab.

---

## 3. Replacing a CSV File

1. Copy your exported CSV into `/public/data/`, overwriting the existing file of
   the same name.
2. Verify the header row matches the schema exactly (spelling and order).
3. Save the file. No other files need to change.

---

## 4. Republishing After an Update

1. Commit the updated CSV files.
2. Rebuild and deploy the site (e.g. `npm run build` then deploy the `dist/`
   output, or trigger your hosting platform's deploy).
3. The site fetches the CSV files at runtime, so the new data appears immediately
   after deploy. No code or component changes are required.

---

## 5. Private Fields That Must Be Removed

The `players.csv` file may originate from a Google Form signup export. Before
publishing, **delete these columns** from the export — they are private and must
never appear on the public website:

- Email address
- Phone number
- Legal / full real name (only first name is public)
- Discord user ID / numeric Discord ID
- Home address / location
- Date of birth / age
- Timestamps (form submission time)
- Private staff notes or internal comments
- Signup comments or personal statements
- Captain-interest survey answers
- Any payment or transaction information
- Any Yes/No survey responses not part of the approved schema
- Any numeric ratings not part of the approved schema

The website only reads the approved columns listed in the `players.csv` schema
above and ignores everything else, but you should still remove private columns
from the source file before publishing to protect player privacy.

**Only these public fields are displayed on the website:**
First name, Discord tag, gamer tag, platform, MMR, availability, and tracker URL.

---

## League Configuration

Centralized settings (league name, abbreviation, current season, current week,
season start date, phase, team/player counts, logo path, playoff and bye counts)
live in `src/lib/leagueConfig.ts`. Update that single file when a new season
begins or settings change.

---

## Season 8 Notes

- **Phase:** Preseason
- **Draft day:** October 12, 2026
- **Season start:** October 18, 2026
- **Teams:** 12 total (11 confirmed, 1 open slot)
- **Groups:** 2 groups of 6 (assignments TBD)
- **Players:** 7 captains signed up
- **Schedule:** Not yet created — each round has a two-week completion window
- **Standings:** Will appear after the first completed round
- **Playoffs:** Bracket determined after the group stage

Open team slots use `is_open_slot=true` in `teams.csv` and display as "Team TBD"
with "Captain TBD" and "Roster TBD."
