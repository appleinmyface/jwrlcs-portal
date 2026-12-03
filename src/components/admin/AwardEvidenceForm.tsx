import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAuth } from "@/lib/supabase/auth";
import type { PublicSnapshot } from "@/lib/supabase/publicSnapshotTypes";
import { seasonCaptainIds, type Race } from "@/lib/league/additionalAwards";
const categories = [
  "Scheduling and organization",
  "Communication",
  "Roster management",
  "Sportsmanship",
  "Leadership and accountability",
];
export function AwardEvidenceForm({
  season,
  race,
  kind,
  refresh,
}: {
  season: PublicSnapshot;
  race: Race;
  kind: "bestTeamCaptain" | "draftSteal";
  refresh: () => Promise<void>;
}) {
  const { user, isOwner } = useAuth();
  const [player, setPlayer] = useState(""),
    [notes, setNotes] = useState(""),
    [mmr, setMmr] = useState(""),
    [drafted, setDrafted] = useState(true);
  const [scores, setScores] = useState<string[]>(categories.map(() => ""));
  const [reviewer, setReviewer] = useState(""),
    [actor, setActor] = useState(""),
    [source, setSource] = useState("");
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const captain = kind === "bestTeamCaptain";
  const members = new Set(
    season.memberships
      .filter((m) => m.season_id === season.selectedSeasonId)
      .map((m) => m.player_id),
  );
  const excluded = seasonCaptainIds(season);
  const players = season.players.filter((p) => members.has(p.id) && (captain || !excluded.has(p.id)));
  async function save(identity = false) {
    const db = getSupabaseClient();
    if (!db || busy) return;
    setBusy(true);
    setStatus("");
    try {
      let result;
      if (identity)
        result = await db
          .from("award_evaluator_identities")
          .upsert({
            user_id: actor.trim(),
            player_id: reviewer || null,
            source: source.trim(),
          });
      else if (captain)
        result = await db
          .from("award_leadership_reviews")
          .upsert({
            season_id: season.selectedSeasonId,
            player_id: player,
            evaluator: user?.id,
            rubric: scores.map(Number),
            notes: notes.trim(),
          });
      else
        result = await db
          .from("award_draft_evidence")
          .upsert({
            season_id: season.selectedSeasonId,
            player_id: player,
            drafted,
            mmr: drafted ? Number(mmr) : null,
            source: notes.trim(),
          });
      if (result.error) throw Error(result.error.message);
      await refresh();
      setStatus("Evidence saved.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="rounded border border-border p-3">
      <summary className="cursor-pointer font-semibold">
        {captain
          ? "Leadership evaluations"
          : "Verified preseason draft records"}
      </summary>
      <div className="mt-3 grid gap-3">
        <label>
          Player{" "}
          <select
            value={player}
            onChange={(e) => {
              setPlayer(e.target.value);
              setScores(categories.map(() => ""));
              setMmr("");
              setNotes("");
            }}
          >
            <option value="">Select player</option>
            {players
              .filter((p) => !captain || race.rows.some((c) => c.id === p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name}
                </option>
              ))}
          </select>
        </label>
        {captain ? (
          <>
            <p className="text-sm text-muted">
              An owner must verify your player identity or independent staff
              status first. Each evaluator submits one rubric per captain.
            </p>
            {categories.map((c, i) => (
              <label key={c}>
                {c}{" "}
                <select
                  value={scores[i]}
                  onChange={(e) =>
                    setScores(
                      scores.map((v, j) => (j === i ? e.target.value : v)),
                    )
                  }
                >
                  <option value="">Select points</option>
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
            ))}
          </>
        ) : (
          <>
            <label>
              <input
                type="checkbox"
                checked={drafted}
                onChange={(e) => setDrafted(e.target.checked)}
              />{" "}
              Officially drafted starter
            </label>
            {drafted && (
              <label>
                Verified preseason MMR{" "}
                <input
                  type="number"
                  min="1"
                  value={mmr}
                  onChange={(e) => setMmr(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        <label>
          {captain ? "Leadership evidence" : "Draft record source"}
          <textarea
            className="block w-full"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <Button
          disabled={
            busy ||
            !player ||
            !notes.trim() ||
            (captain
              ? scores.includes("")
              : drafted && !(Number.isInteger(+mmr) && +mmr > 0))
          }
          onClick={() => save()}
        >
          Save evidence
        </Button>
        {captain && isOwner && (
          <details>
            <summary>Verify evaluator identity</summary>
            <div className="grid gap-2 py-2">
              <label>
                Administrator account ID{" "}
                <input
                  value={actor}
                  onChange={(e) => setActor(e.target.value)}
                  placeholder={user?.id}
                />
              </label>
              <label>
                League player{" "}
                <select
                  value={reviewer}
                  onChange={(e) => setReviewer(e.target.value)}
                >
                  <option value="">Independent staff · no player</option>
                  {season.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Verification source{" "}
                <input
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                />
              </label>
              <Button
                disabled={busy || !actor.trim() || !source.trim()}
                onClick={() => save(true)}
              >
                Verify identity
              </Button>
            </div>
          </details>
        )}
        <p role="status">{status}</p>
      </div>
    </details>
  );
}
