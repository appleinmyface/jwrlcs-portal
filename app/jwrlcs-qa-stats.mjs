import fs from "node:fs/promises";
const snap = JSON.parse(await fs.readFile("/tmp/jwrlcs-qa-snapshot.json", "utf-8"));
const m = snap.matches;
const completed = m.filter(x => x.status?.toLowerCase() === "completed");
const regular = m.filter(x => x.phase?.toLowerCase() !== "playoff");
const regularCompleted = regular.filter(x => x.status?.toLowerCase() === "completed");
const regularPublished = regular.filter(x => (x.publication_state ?? "").toLowerCase() === "published");
const groups = {};
for (const st of snap.seasonTeams) {
  const g = st.group_code ?? "?";
  groups[g] = groups[g] ?? [];
  groups[g].push(st);
}
const distinctSeries = new Set(m.map(x => x.match_code)).size;
console.log(JSON.stringify({
  totalMatches: m.length,
  completed: completed.length,
  regular: regular.length,
  regularCompleted: regularCompleted.length,
  regularPublished: regularPublished.length,
  distinctSeries,
  groups: Object.fromEntries(Object.entries(groups).map(([k,v]) => [k, v.length])),
  games: snap.games.length,
  publishedGames: snap.games.filter(g => (g.publication_state ?? "").toLowerCase() === "published").length,
  statsWithDemos: snap.stats.filter(s => s.demolitions_inflicted != null).length,
  statsTotal: snap.stats.length,
  players: snap.players.length,
  seasonTeams: snap.seasonTeams.length,
}, null, 2));