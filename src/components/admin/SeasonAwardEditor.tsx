import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { manualHonors, regularAwardsFinal } from "@/lib/league/seasonHonors";
import { teamNameForSeasonTeam } from "@/lib/league/matchAndDisplay";
import { getSupabaseClient } from "@/lib/supabase/client";
import type { PublicSnapshot, SnapshotIndexes } from "@/lib/supabase/publicSnapshotTypes";
import type { ResolvedBracket } from "@/lib/supabase/playoffTypes";

export function SeasonAwardEditor({ snapshot, indexes, bracket, refresh, focusOnMount }: {
  focusOnMount: boolean;
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  bracket: ResolvedBracket | null;
  refresh: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (focusOnMount) heading.current?.focus(); }, [focusOnMount]);
  const season = snapshot.seasons.find((s) => s.id === snapshot.selectedSeasonId)!;
  const [award, setAward] = useState(manualHonors[0].id as string);
  const [choice, setChoice] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const winner = season.award_winners?.[award] ?? "";
  const value = choice ?? winner;
  const finals = award === "finalsMvp";
  const waiting = finals && !bracket?.championSeasonTeamId;
  const finalSelection = finals || regularAwardsFinal(snapshot);
  const locked = !!winner && finalSelection;
  const finalTeams = new Set([bracket?.grandFinal.gf1.match?.home_season_team_id, bracket?.grandFinal.gf1.match?.away_season_team_id]);
  const memberships = snapshot.memberships.filter((m) => m.season_id === season.id &&
    (!finals || finalTeams.has(m.season_team_id)) && (award !== "bestTeamCaptain" || m.is_captain));
  const eligible = new Set(memberships.map((m) => m.player_id));
  const finalIds = new Set([bracket?.grandFinal.gf1.match?.id, bracket?.grandFinal.gf2.match?.id]);
  if (award !== "bestTeamCaptain") {
    const games = new Set(snapshot.games.filter((g) => !finals || finalIds.has(g.match_id)).map((g) => g.id));
    for (const stat of snapshot.stats) if (games.has(stat.game_id)) eligible.add(stat.player_id);
  }
  const options = (award === "underdogTeam"
    ? snapshot.seasonTeams.filter((t) => t.season_id === season.id).map((t) => ({ id: t.id, label: teamNameForSeasonTeam(t.id, indexes) }))
    : snapshot.players.filter((p) => eligible.has(p.id) || p.id === winner).map((p) => ({ id: p.id, label: p.display_name }))
  ).sort((a, b) => a.label.localeCompare(b.label));

  async function save() {
    if (saving || waiting || locked || value === winner || (value && !options.some((o) => o.id === value))) return;
    setSaving(true);
    setMessage("");
    try {
      const db = getSupabaseClient();
      if (!db) throw Error("Database unavailable.");
      const current = await db.from("seasons").select("rules,updated_at").eq("id", season.id).single();
      if (current.error) throw Error(current.error.message);
      const rules = current.data.rules ?? {};
      const winners = { ...rules.award_winners };
      if ((winners[award] ?? "") !== winner) throw Error("Another admin changed this award. Review the updated selection.");
      if (value) winners[award] = value;
      else delete winners[award];
      const result = await db.from("seasons").update({ rules: { ...rules, award_winners: winners } })
        .eq("id", season.id).eq("updated_at", current.data.updated_at).select("id").maybeSingle();
      if (result.error) throw Error(result.error.message);
      if (!result.data) throw Error("Season changed. Review the updated selection.");
      setMessage("Selection saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save selection.");
    } finally {
      await refresh();
      setChoice(null);
      setSaving(false);
    }
  }

  return <section aria-labelledby="admin-awards-heading" className="surface-card space-y-3 p-5">
    <h2 ref={heading} tabIndex={-1} id="admin-awards-heading" className="text-display text-lg font-bold">Additional Season Awards</h2>
    <p className="text-sm text-muted">Regular-season selections become final after group play. Finals MVP opens when the championship is decided.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Award
        <select className="rounded border border-border bg-card-2 p-2" value={award} disabled={saving} onChange={(e) => { setAward(e.target.value); setChoice(null); setMessage(""); }}>
          {manualHonors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Recipient
        <select className="rounded border border-border bg-card-2 p-2" value={value} disabled={saving || waiting || locked} onChange={(e) => setChoice(e.target.value)}>
          <option value="">{waiting ? "Pending championship result" : "Unselected"}</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <Button onClick={save} disabled={saving || waiting || locked || value === winner}>{locked ? "Final" : saving ? "Saving…" : finalSelection && !waiting ? "Save final winner" : "Save selection"}</Button>
    </div>
    <p role="status" className="text-sm">{message}</p>
  </section>;
}
