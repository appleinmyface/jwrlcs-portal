import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { AdditionalRanking } from "@/components/public/AdditionalAwardBoard";
import { AwardEvidenceForm } from "./AwardEvidenceForm";
import {
  additionalKeys,
  awardNames,
  isManualAward,
  additionalVersion,
  type AdditionalKey,
} from "@/lib/league/additionalAwards";
import { leaders } from "@/lib/league/additionalScoring";
import { teamNameForSeasonTeam } from "@/lib/league/matchAndDisplay";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useAdditionalAwards } from "@/lib/useAdditionalAwards";
import type {
  PublicSnapshot,
  SnapshotIndexes,
} from "@/lib/supabase/publicSnapshotTypes";

export function SeasonAwardEditor({
  snapshot,
  indexes,
  focusOnMount,
}: {
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
  focusOnMount: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnMount) heading.current?.focus();
  }, [focusOnMount]);
  const [award, setAward] = useState<AdditionalKey>("underdogTeam");
  const data = useAdditionalAwards(snapshot, indexes, true);
  const record = data.decisions.find((d) => d.award === award);
  return (
    <section
      className="surface-card space-y-4 p-5"
      aria-labelledby="admin-awards-heading"
    >
      <h2
        ref={heading}
        tabIndex={-1}
        id="admin-awards-heading"
        className="text-display text-lg font-bold"
      >
        Awards Management
      </h2>
      <label>
        Award{" "}
        <select
          value={award}
          onChange={(e) => setAward(e.target.value as AdditionalKey)}
        >
          {additionalKeys.map((k) => (
            <option value={k} key={k}>
              {awardNames[k]}
            </option>
          ))}
        </select>
      </label>
      {data.error ? (
        <p role="alert">{data.error}</p>
      ) : data.loading ? (
        <p>Loading decisions…</p>
      ) : (
        <DecisionForm
          key={snapshot.selectedSeasonId + "-" + award + "-" + (record?.revision ?? 0)}
          award={award}
          data={data}
          snapshot={snapshot}
          indexes={indexes}
        />
      )}
    </section>
  );
}
function DecisionForm({
  award,
  data,
  snapshot,
  indexes,
}: {
  award: AdditionalKey;
  data: ReturnType<typeof useAdditionalAwards>;
  snapshot: PublicSnapshot;
  indexes: SnapshotIndexes;
}) {
  const { report, decisions, refresh } = data;
  const record = decisions.find((r) => r.award === award);
  const legacyProjection = award === "mostImproved" && record?.snapshot.selection !== "manual";
  const [choice, setChoice] = useState(legacyProjection ? "" : record?.recipients[0] ?? ""),
    [explanation, setExplanation] = useState(legacyProjection ? "" : record?.explanation ?? "");
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const manual = isManualAward(award);
  const race = isManualAward(award) ? null : report.races[award];
  const eligible = report.standingsRows
    .filter((r) => {
      const fixtures = snapshot.matches.filter(
        (m) =>
          m.season_id === snapshot.selectedSeasonId &&
          m.phase === "group" &&
          m.publication_state === "published" &&
          ![
            "cancelled",
            "canceled",
            "invalidated",
            "void",
            "overturned",
          ].includes(m.status) &&
          [m.home_season_team_id, m.away_season_team_id].includes(
            r.season_team_id,
          ),
      );
      const expected =
        snapshot.seasonTeams.filter(
          (t) =>
            t.season_id === snapshot.selectedSeasonId &&
            t.group_code === r.group_code,
        ).length - 1;
      return (
        r.qualified_for_playoffs &&
        expected > 0 &&
        r.series_played >= expected &&
        fixtures.length > 0 &&
        fixtures.every((m) => m.status === "completed")
      );
    })
    .sort((a, b) =>
      teamNameForSeasonTeam(a.season_team_id, indexes).localeCompare(
        teamNameForSeasonTeam(b.season_team_id, indexes),
      ),
    );
  const ref = eligible.find((r) => r.season_team_id === choice);
  const improvedPlayer = report.improvedPlayers.find((p) => p.id === choice);
  const recipients = manual
    ? (award === "underdogTeam" ? ref : improvedPlayer)
      ? [choice]
      : []
    : race && !race.pending
      ? leaders(race.rows).map((c) => c.id)
      : [];
  const snapshotData = award === "mostImproved"
    ? { version: additionalVersion, selection: "manual" }
    : award === "underdogTeam"
    ? {
        version: additionalVersion,
        standing: ref,
        preseason:
          report.edition?.entries.find((e) => e.season_team_id === choice)
            ?.rank ?? null,
      }
    : {
        version: additionalVersion,
        ranking: race!.rows,
        playerNames: Object.fromEntries(
          race!.rows.map((r) => [
            r.id,
            indexes.playersById.get(r.id)?.display_name ?? r.id,
          ]),
        ),
        methodology: race!.methodology,
        missing: report.missing,
        evidence:
          award === "bestTeamCaptain"
            ? data.inputs?.leadership
            : award === "draftSteal"
              ? data.inputs?.ratings
              : undefined,
        preseasonEditionId:
          award === "bestTeamCaptain" ? report.edition?.id : undefined,
        draftMmrExclusiveLimit: award === "draftSteal" ? 1600 : undefined,
      };
  const reason = manual ? explanation.trim() : race!.methodology;
  const same =
    !!record &&
    reason === record.explanation &&
    JSON.stringify(recipients) === JSON.stringify(record.recipients);
  // Postgres jsonb reorders object keys. Canonicalize before comparing approved evidence.
  const canonical = (v: unknown): string =>
    JSON.stringify(v, (_, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(
            Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
          )
        : value,
    );
  const current =
    same && !legacyProjection && (manual || canonical(snapshotData) === canonical(record?.snapshot));
  const waitForMvp =
    (award === "clutchPlayer" || award === "draftSteal") && !report.mvpFinal;
  const awaitSeason = award === "mostImproved" && !report.final;
  const ready =
    !!reason &&
    recipients.length > 0 &&
    (manual || report.final || award === "finalsMvp");
  async function write(state: "draft" | "approved" | "published") {
    const db = getSupabaseClient();
    if (!db || busy || !ready || (state !== "draft" && awaitSeason)) return;
    setBusy(true);
    setMessage("");
    try {
      const values = {
        season_id: snapshot.selectedSeasonId,
        award,
        state,
        explanation: reason,
        recipients,
        snapshot: snapshotData,
      };
      const query = record
        ? db
            .from("season_award_decisions")
            .update(state === "draft" ? values : { state })
            .eq("season_id", snapshot.selectedSeasonId)
            .eq("award", award)
            .eq("revision", record.revision)
        : db.from("season_award_decisions").insert(values);
      const res = await query.select("revision").single();
      if (res.error) throw Error(res.error.message);
      await refresh();
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Unable to save. Refresh and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (record?.state === "published")
    return (
      <div>
        <strong>Published · {record.names.join(" / ")}</strong>
        <p>{record.explanation}</p>
      </div>
    );
  return (
    <div className="grid gap-4">
      <p className="text-sm text-primary">
        Status · {record?.state ?? "Pending Selection"}
      </p>
      {manual ? (
        <>
          <p>
            {award === "underdogTeam"
              ? "Consider preseason predictions, roster strength, final standings and wins against stronger opponents."
              : "Consider the player’s development across the season, including opponent strength, role changes and consistency."}
          </p>
          <label>
            {award === "underdogTeam" ? "Eligible team" : "Eligible player"}{" "}
            <select value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">{award === "underdogTeam" ? "Select team" : "Select player"}</option>
              {award === "underdogTeam"
                ? eligible.map((r) => (
                    <option key={r.season_team_id} value={r.season_team_id}>
                      {teamNameForSeasonTeam(r.season_team_id, indexes)}
                    </option>
                  ))
                : report.improvedPlayers.map((p) => (
                    <option key={p.id} value={p.id}>{p.display_name}</option>
                  ))}
            </select>
          </label>
          {award === "underdogTeam" && ref && (
            <p className="rounded bg-card-2 p-3">
              Group {ref.group_code} #{ref.group_rank} · Series{" "}
              {ref.series_wins}–{ref.series_losses} · Games {ref.game_wins}–
              {ref.game_losses} · Goal differential{" "}
              {ref.goal_differential > 0 ? "+" : ""}
              {ref.goal_differential} · Preseason rank{" "}
              {report.edition?.entries.find((e) => e.season_team_id === choice)
                ?.rank ?? "unavailable"}
            </p>
          )}
          {awaitSeason && <p>Approval opens when group play is complete.</p>}
          <label>
            Selection explanation
            <textarea
              className="block w-full"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <AdditionalRanking race={race!} indexes={indexes} />
          {(award === "bestTeamCaptain" || award === "draftSteal") && (
            <AwardEvidenceForm
              kind={award}
              race={race!}
              season={snapshot}
              refresh={refresh}
            />
          )}
        </>
      )}
      {waitForMvp && (
        <p>
          Final approval opens when the regular-season MVP has been finalized.
        </p>
      )}
      {award === "draftSteal" && (
        <details>
          <summary>Draft eligibility verification</summary>
          <p>
            {report.missingRatings
              .map((id) => indexes.playersById.get(id)?.display_name ?? id)
              .join(", ") || "All draft designations verified."}
          </p>

        </details>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || !ready || current}
          onClick={() => write("draft")}
        >
          Save draft
        </Button>
        <Button
          disabled={
            busy ||
            !ready ||
            awaitSeason ||
            waitForMvp ||
            !current ||
            record?.state !== "draft"
          }
          onClick={() => write("approved")}
        >
          Approve selection
        </Button>
        <Button
          disabled={
            busy ||
            !ready ||
            awaitSeason ||
            waitForMvp ||
            !current ||
            record?.state !== "approved"
          }
          onClick={() => write("published")}
        >
          Publish winner
        </Button>
      </div>
      <p role="status">{message}</p>
    </div>
  );
}
