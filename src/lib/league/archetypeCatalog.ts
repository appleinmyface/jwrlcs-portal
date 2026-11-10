/**
 * Player Archetype & Team Play Style — catalog definitions.
 *
 * Each entry is a statistically distinguishable combination of weighted
 * tendencies (not overall skill). Names describe statistical tendencies only
 * — never verified positioning, rotations, passes, possession, or
 * demo-created goals. Consolidated to avoid duplicate formulas with different
 * names.
 *
 * Catalog order is the tie-priority order used by the engine when two
 * archetypes score equally (see archetypeEngine.ts).
 */
import type { ArchetypeDef } from "./archetypes";

/* ── player archetype catalog ──────────────────────────────────────────── */

export const PLAYER_ARCHETYPES: ArchetypeDef[] = [
  /* ── SCORING ── */
  {
    name: "Clinical Finisher",
    description: "Combines frequent scoring with efficient finishing.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "E", weight: 40, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Volume Striker",
    description: "Produces goals through a high volume of shots.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "H", weight: 40, direction: "high" },
      { metric: "E", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Opportunist",
    description: "Converts chances efficiently without heavy shot volume.",
    weights: [
      { metric: "E", weight: 45, direction: "high" },
      { metric: "G", weight: 35, direction: "high" },
      { metric: "H", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Offensive Engine",
    description: "Contributes across scoring, setup, and shot production.",
    weights: [
      { metric: "G", weight: 35, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "H", weight: 30, direction: "high" },
    ],
  },
  {
    name: "Scoring Playmaker",
    description: "Pairs frequent goals with strong assist production.",
    weights: [
      { metric: "G", weight: 45, direction: "high" },
      { metric: "A", weight: 40, direction: "high" },
      { metric: "S", weight: 15, direction: "low" },
    ],
  },
  {
    name: "Spearhead",
    description:
      "Leads the team's shot and goal production with less playmaking.",
    weights: [
      { metric: "H", weight: 45, direction: "high" },
      { metric: "G", weight: 40, direction: "high" },
      { metric: "A", weight: 15, direction: "low" },
    ],
  },
  /* ── PLAYMAKING / SUPPORT ── */
  {
    name: "Architect",
    description:
      "Exceptional assist production with meaningful defensive support.",
    weights: [
      { metric: "A", weight: 50, direction: "high" },
      { metric: "G", weight: 25, direction: "low" },
      { metric: "S", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Field General",
    description:
      "Combines assist production with saves and a supporting scoring profile.",
    weights: [
      { metric: "A", weight: 45, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Connector",
    description:
      "Links assists, scoring involvement, and supporting shot output.",
    weights: [
      { metric: "A", weight: 40, direction: "high" },
      { metric: "G", weight: 30, direction: "high" },
      { metric: "H", weight: 30, direction: "high" },
    ],
  },
  {
    name: "Supporting Scorer",
    description:
      "Provides meaningful scoring and assists with less shot volume.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "H", weight: 25, direction: "low" },
    ],
  },
  {
    name: "Enabler",
    description:
      "Strong assist production while teammates account for most goals.",
    weights: [
      { metric: "A", weight: 50, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
      { metric: "H", weight: 30, direction: "high" },
    ],
  },
  {
    name: "Utility Player",
    description:
      "Useful contributions across scoring, playmaking, and defense.",
    weights: [
      { metric: "G", weight: 30, direction: "high" },
      { metric: "A", weight: 30, direction: "high" },
      { metric: "S", weight: 30, direction: "high" },
      { metric: "H", weight: 10, direction: "low" },
    ],
  },
  /* ── DEFENSIVE ── */
  {
    name: "Warden",
    description: "Outstanding save production with minimal offensive output.",
    weights: [
      { metric: "S", weight: 55, direction: "high" },
      { metric: "G", weight: 25, direction: "low" },
      { metric: "A", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Defensive Playmaker",
    description: "Combines a high save rate with strong assist production.",
    weights: [
      { metric: "S", weight: 45, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Counterpuncher",
    description: "Combines a high save rate with efficient scoring.",
    weights: [
      { metric: "S", weight: 40, direction: "high" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Two-Way Anchor",
    description:
      "Sustained save production with consistent offensive contribution.",
    weights: [
      { metric: "S", weight: 40, direction: "high" },
      { metric: "G", weight: 35, direction: "high" },
      { metric: "A", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Last Line",
    description: "Save-heavy statistical profile with lower offensive volume.",
    weights: [
      { metric: "S", weight: 50, direction: "high" },
      { metric: "G", weight: 30, direction: "low" },
      { metric: "H", weight: 20, direction: "low" },
    ],
  },
  /* ── PHYSICAL ── */
  {
    name: "Executioner",
    description:
      "Exceptional demolition production with limited offensive output.",
    weights: [
      { metric: "D", weight: 55, direction: "high" },
      { metric: "G", weight: 25, direction: "low" },
      { metric: "A", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Disruptor",
    description: "Pairs physical disruption with strong assist production.",
    weights: [
      { metric: "D", weight: 45, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Bruising Striker",
    description: "Combines demolitions with frequent goals and shot volume.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "G", weight: 40, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Enforcer",
    description: "Pairs a high demolition rate with save production.",
    weights: [
      { metric: "D", weight: 45, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Physical Playmaker",
    description:
      "Physical production backed by strong playmaking and shot output.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "A", weight: 40, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Two-Way Disruptor",
    description: "Physical production supported by offense and defense.",
    weights: [
      { metric: "D", weight: 35, direction: "high" },
      { metric: "G", weight: 30, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
    ],
  },
  /* ── HYBRID ── */
  {
    name: "Two-Way Threat",
    description: "Produces goals and saves at strong rates.",
    weights: [
      { metric: "G", weight: 45, direction: "high" },
      { metric: "S", weight: 40, direction: "high" },
      { metric: "A", weight: 15, direction: "high" },
    ],
  },
  {
    name: "Swiss Army Knife",
    description:
      "Broad contributions across scoring, playmaking, defense, and physical play.",
    weights: [
      { metric: "G", weight: 30, direction: "high" },
      { metric: "A", weight: 25, direction: "high" },
      { metric: "S", weight: 25, direction: "high" },
      { metric: "D", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Complete Player",
    description:
      "Contributes strongly across scoring, assists, saves, and demolitions.",
    weights: [
      { metric: "G", weight: 25, direction: "high" },
      { metric: "A", weight: 25, direction: "high" },
      { metric: "S", weight: 25, direction: "high" },
      { metric: "D", weight: 25, direction: "high" },
    ],
    requiresAll: true,
  },
  {
    name: "Offensive Specialist",
    description:
      "Strongly offense-weighted contribution with limited defensive output.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "H", weight: 40, direction: "high" },
      { metric: "A", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Support Specialist",
    description:
      "Strongly assists and saves-weighted contribution with limited scoring.",
    weights: [
      { metric: "A", weight: 50, direction: "high" },
      { metric: "S", weight: 30, direction: "high" },
      { metric: "G", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Pressure Valve",
    description: "Combines save production with frequent shots and assists.",
    weights: [
      { metric: "S", weight: 40, direction: "high" },
      { metric: "H", weight: 35, direction: "high" },
      { metric: "A", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Precision Partner",
    description: "Combines efficient finishing with strong assist production.",
    weights: [
      { metric: "A", weight: 40, direction: "high" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Battle-Hardened Scorer",
    description:
      "Maintains scoring production while being demolished relatively often.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "T", weight: 35, direction: "high" },
      { metric: "E", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Low-Contact Finisher",
    description:
      "Combines scoring efficiency with a low recorded demolition-taken rate.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "T", weight: 25, direction: "low" },
    ],
  },
];

/* ── team play-style catalog ───────────────────────────────────────────── */

export const TEAM_PLAY_STYLES: ArchetypeDef[] = [
  {
    name: "Offensive Juggernaut",
    description: "Scores frequently while generating sustained shot volume.",
    weights: [
      { metric: "G", weight: 55, direction: "high" },
      { metric: "H", weight: 45, direction: "high" },
    ],
  },
  {
    name: "Clinical Finishers",
    description:
      "Converts chances efficiently with a high aggregate shooting percentage and strong goal output.",
    weights: [
      { metric: "E", weight: 45, direction: "high" },
      { metric: "G", weight: 35, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Playmaking Unit",
    description:
      "Generates offensive output through a high percentage of assisted team goals.",
    weights: [
      { metric: "A", weight: 60, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
      { metric: "H", weight: 15, direction: "high" },
    ],
  },
  {
    name: "Lockdown",
    description: "Consistently limits opposition goals conceded per game.",
    weights: [
      { metric: "C", weight: 65, direction: "low" },
      { metric: "S", weight: 35, direction: "high" },
    ],
  },
  {
    name: "Shootout Squad",
    description:
      "Scores frequently while also conceding at a high rate, producing high combined goals per game.",
    weights: [
      { metric: "G", weight: 50, direction: "high" },
      { metric: "C", weight: 50, direction: "high" },
    ],
  },
  {
    name: "Demolition Crew",
    description:
      "Consistently inflicts heavy physical disruptions per game with verified demolition coverage.",
    weights: [
      { metric: "D", weight: 60, direction: "high" },
      { metric: "H", weight: 25, direction: "high" },
      { metric: "G", weight: 15, direction: "high" },
    ],
  },
  {
    name: "Three-Headed Attack",
    description:
      "Offensive production distributed evenly across three participating starters.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "H", weight: 25, direction: "high" },
    ],
  },
  {
    name: "One Man Army",
    description:
      "Repeated concentration of team production in one established starter with a substantial contribution gap to teammates.",
    weights: [
      { metric: "G", weight: 50, direction: "high" },
      { metric: "A", weight: 30, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Fortress",
    description:
      "Combines low concession rates with substantial save production.",
    weights: [
      { metric: "C", weight: 55, direction: "low" },
      { metric: "S", weight: 30, direction: "high" },
      { metric: "G", weight: 15, direction: "low" },
    ],
  },
  {
    name: "Counterstrike",
    description: "Combines limited concessions with efficient scoring.",
    weights: [
      { metric: "C", weight: 40, direction: "low" },
      { metric: "E", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Juggernaut",
    description: "Scores frequently while limiting opposition goals.",
    weights: [
      { metric: "G", weight: 45, direction: "high" },
      { metric: "C", weight: 40, direction: "low" },
      { metric: "H", weight: 15, direction: "high" },
    ],
  },
  {
    name: "Clinical Attack",
    description: "Combines frequent goals with efficient finishing.",
    weights: [
      { metric: "G", weight: 40, direction: "high" },
      { metric: "E", weight: 40, direction: "high" },
      { metric: "A", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Shot Storm",
    description: "Generates heavy shot volume with less efficient conversion.",
    weights: [
      { metric: "H", weight: 50, direction: "high" },
      { metric: "G", weight: 30, direction: "high" },
      { metric: "E", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Connected Offense",
    description:
      "Combines strong assist totals with scoring and shot production.",
    weights: [
      { metric: "A", weight: 45, direction: "high" },
      { metric: "G", weight: 35, direction: "high" },
      { metric: "H", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Precision Collective",
    description:
      "Combines assists and efficient finishing without heavy shot volume.",
    weights: [
      { metric: "A", weight: 40, direction: "high" },
      { metric: "E", weight: 40, direction: "high" },
      { metric: "H", weight: 20, direction: "low" },
    ],
  },
  {
    name: "Siege Crew",
    description: "Combines physical disruption with sustained shot production.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "H", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Wrecking Crew",
    description: "Pairs a high demolition rate with assists and goals.",
    weights: [
      { metric: "D", weight: 45, direction: "high" },
      { metric: "A", weight: 35, direction: "high" },
      { metric: "G", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Iron Wall",
    description: "Combines low concessions, demolitions, and saves.",
    weights: [
      { metric: "C", weight: 45, direction: "low" },
      { metric: "D", weight: 35, direction: "high" },
      { metric: "S", weight: 20, direction: "high" },
    ],
  },
  {
    name: "Scrappy Contender",
    description: "Produces demolitions and saves in a lower-scoring profile.",
    weights: [
      { metric: "D", weight: 40, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
      { metric: "G", weight: 25, direction: "low" },
    ],
  },
  {
    name: "End-to-End",
    description: "Combines high shot and save rates with frequent concessions.",
    weights: [
      { metric: "H", weight: 35, direction: "high" },
      { metric: "S", weight: 35, direction: "high" },
      { metric: "C", weight: 30, direction: "high" },
    ],
  },
  {
    name: "Under Siege",
    description:
      "Records many saves and concessions while producing fewer shots.",
    weights: [
      { metric: "S", weight: 40, direction: "high" },
      { metric: "C", weight: 35, direction: "high" },
      { metric: "H", weight: 25, direction: "low" },
    ],
  },
  {
    name: "Searching for the Finish",
    description: "Generates shots but converts them into relatively few goals.",
    weights: [
      { metric: "E", weight: 45, direction: "low" },
      { metric: "G", weight: 30, direction: "low" },
      { metric: "H", weight: 25, direction: "high" },
    ],
  },
  {
    name: "Low-Volume",
    description:
      "Produces relatively few shots and goals per game without strong defensive evidence.",
    weights: [
        { metric: "H", weight: 35, direction: "low" },
        { metric: "G", weight: 30, direction: "low" },
        { metric: "C", weight: 35, direction: "low" },
    ],
  },
  {
    name: "Complete Unit",
    description:
      "Combines scoring, assists, low concessions, and physical production.",
    weights: [
      { metric: "G", weight: 25, direction: "high" },
      { metric: "A", weight: 25, direction: "high" },
      { metric: "C", weight: 25, direction: "low" },
      { metric: "D", weight: 25, direction: "high" },
    ],
    requiresAll: true,
  },
];
