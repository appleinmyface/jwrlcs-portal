/**
 * AdminReplayImport — full-page replay-import workspace.
 *
 * Accepts an optional ?matchId= query parameter. When no match is supplied,
 * shows a searchable scheduled-match selector. Loads matches and players from
 * Supabase only. Lets an administrator select .replay files, hash them
 * client-side, send them to the configured parser service, and review the
 * normalized response with team/player mapping and editable statistics.
 *
 * After review, the administrator confirms and this page makes exactly ONE
 * atomic Supabase rpc() call to import_replay_series using the existing
 * authenticated browser client (the administrator's Bearer session is sent
 * automatically). No service-role key, no second Supabase client, no direct
 * table inserts. On success, admin data is refreshed and the success panel is
 * shown. On error the reviewed data is preserved.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import AdminLayout from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  fetchReplayMatches,
  fetchMatchTeamOptions,
  fetchReplayPlayers,
  fetchReplayAccountHints,
  type ReplayMatchOption,
  type AdminPlayer,
} from "@/lib/supabase/replay";
import type { SeasonTeamOption } from "@/lib/supabase/schedule";
import type { ReplayAccountHint } from "@/lib/supabase/replay";
import { isReplayParserConfigured } from "@/lib/replay/config";
import { parseSeries } from "@/lib/replay/client";
import { type ReplayFileEntry } from "@/lib/replay/validation";
import {
  warningMessage,
  type ParseSeriesResponse,
  type SeriesWarningItem,
} from "@/lib/replay/types";
import { ReplayMatchSelector } from "@/components/admin/replay/ReplayMatchSelector";
import { ReplayUploadSection } from "@/components/admin/replay/ReplayUploadSection";
import {
  ReplayReview,
  type ReplayReviewProps,
} from "@/components/admin/replay/ReplayReview";
import {
  buildGameStates,
  computeSeriesScore,
  countOverrides,
  type GameReviewState,
} from "@/components/admin/replay/reviewHelpers";
import { computeImportReadiness } from "@/components/admin/replay/replayImportReadiness";
import {
  buildReplayImportPayload,
  type ReplayImportResultData,
} from "@/lib/supabase/replayImport";
import { mergeOrderedGames } from "@/lib/replay/mixedSeriesPayload";
import {
  freezeSubmission,
  submitWithRetry,
  type FrozenSubmission,
} from "@/lib/replay/atomicSave";
import { ReplayImportConfirmDialog } from "@/components/admin/replay/ReplayImportConfirmDialog";
import { ReplayImportResultPanel } from "@/components/admin/replay/ReplayImportResult";
import {
  buildInitialSeries,
  insertManualGame,
  computeMixedSeriesScore,
  type SeriesGame,
  type ManualGameEntry,
} from "@/lib/replay/mixedSeries";
import type { PlayerDemoOverrides } from "@/lib/replay/demoOverrides";
import {
  fetchEligiblePlayersForTeams,
  type EligiblePlayer,
} from "@/lib/supabase/statistics";
import { ScoreboardCsvModal } from "@/components/admin/replay/ScoreboardCsvModal";

type Phase = "select" | "upload" | "parsing" | "review" | "imported";

export default function AdminReplayImport() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const matchIdParam = params.get("matchId") ?? "";
  const csvParam = params.get("csv") ?? "";

  const [matches, setMatches] = useState<ReplayMatchOption[]>([]);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [loadingMatches, setLoadingMatches] = useState(true);

  const [selectedMatchId, setSelectedMatchId] = useState(matchIdParam);
  const [teamOptions, setTeamOptions] = useState<SeasonTeamOption[]>([]);
  const [players, setPlayers] = useState<AdminPlayer[]>([]);
  const [accounts, setAccounts] = useState<ReplayAccountHint[]>([]);
  const [contextError, setContextError] = useState<string | null>(null);

  const [phase, setPhase] = useState<Phase>(matchIdParam ? "upload" : "select");
  const [files, setFiles] = useState<ReplayFileEntry[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [response, setResponse] = useState<ParseSeriesResponse | null>(null);
  const [gameStates, setGameStates] = useState<Record<number, GameReviewState>>(
    {},
  );
  const [seriesWarnings, setSeriesWarnings] = useState<SeriesWarningItem[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // Mixed-series state: the ordered list of replay + manual games with stable
  // local ids. Built from the parsed replay games on parse; manual games are
  // inserted/removed/reordered through ReplayGameStatistics. Replay games keep
  // their parser game_number internally; the display number is derived from the
  // ordered position only when the payload is built.
  const [series, setSeries] = useState<SeriesGame[] | null>(null);
  // Per-game demolition overrides keyed by parser game_number then replay_name.
  // Consumed by the import builder (serializeDemoOverrides); for an overridden
  // field the ordinary effective demo field is omitted.
  const [demoOverrides, setDemoOverrides] = useState<
    Record<number, Record<string, PlayerDemoOverrides>>
  >({});
  // Eligible roster players for the two match teams (for manual-game entry).
  const [eligiblePlayers, setEligiblePlayers] = useState<EligiblePlayer[]>([]);
  const [csvModalOpen, setCsvModalOpen] = useState<boolean>(
    () => csvParam === "open",
  );

  const handleImportCsvGames = useCallback(
    (newGames: Omit<ManualGameEntry, "stableId">[]) => {
      setSeries((prevSeries) => {
        let currentSeries = prevSeries ? [...prevSeries] : [];
        for (const g of newGames) {
          const res = insertManualGame(currentSeries, g, currentSeries.length);
          currentSeries = res.series;
        }
        return currentSeries;
      });
      setResponse((prevResp) => {
        if (prevResp) return prevResp;
        return {
          contract_version: "0.3.0",
          review_status: "review",
          game_count: newGames.length,
          provisional_color_score: null,
          series_warnings: [],
          required_review: true,
          games: [],
        };
      });
      setPhase("review");
    },
    [],
  );

  // Import state — owned here, passed to both the final-review button and the
  // sticky-summary button so they perform the same single action.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] =
    useState<ReplayImportResultData | null>(null);
  const frozenRef = useRef<FrozenSubmission | null>(null);

  // Load all matches for the selector.
  useEffect(() => {
    let active = true;
    (async () => {
      const { matches, error } = await fetchReplayMatches();
      if (!active) return;
      if (error) setMatchError(error);
      setMatches(matches);
      setLoadingMatches(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load players + account hints once for the review screen.
  useEffect(() => {
    let active = true;
    (async () => {
      const [p, a] = await Promise.all([
        fetchReplayPlayers(),
        fetchReplayAccountHints(),
      ]);
      if (!active) return;
      if (p.error) setContextError(p.error);
      if (a.error && !contextError) setContextError(a.error);
      setPlayers(p.players);
      setAccounts(a.accounts);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) ?? null,
    [matches, selectedMatchId],
  );

  const loadTeamOptions = useCallback(async (match: ReplayMatchOption) => {
    const { options, error } = await fetchMatchTeamOptions(match);
    if (error) setContextError(error);
    setTeamOptions(options);
    // Load eligible roster players for the two match teams so the manual-game
    // form can offer active roster members. Independent of the replay parse.
    const teamIds = [match.home_season_team_id, match.away_season_team_id]
      .filter(Boolean)
      .filter((id): id is string => typeof id === "string");
    if (teamIds.length > 0) {
      const { players } = await fetchEligiblePlayersForTeams(teamIds);
      setEligiblePlayers(players);
    } else {
      setEligiblePlayers([]);
    }
  }, []);

  useEffect(() => {
    if (selectedMatch) loadTeamOptions(selectedMatch);
  }, [selectedMatch, loadTeamOptions]);

  const home = useMemo(
    () =>
      selectedMatch
        ? teamOptions.find((o) => o.id === selectedMatch.home_season_team_id)
        : undefined,
    [selectedMatch, teamOptions],
  );
  const away = useMemo(
    () =>
      selectedMatch
        ? teamOptions.find((o) => o.id === selectedMatch.away_season_team_id)
        : undefined,
    [selectedMatch, teamOptions],
  );

  const chooseMatch = (m: ReplayMatchOption) => {
    setSelectedMatchId(m.id);
    const next = new URLSearchParams(params);
    next.set("matchId", m.id);
    setParams(next, { replace: true });
    setPhase("upload");
    setFiles([]);
    setResponse(null);
    setParseError(null);
    setGameStates({});
    setSeriesWarnings([]);
    setSeries(null);
    setDemoOverrides({});
    setImportResult(null);
    setImportError(null);
    setCsvModalOpen(false);
  };

  // Consume a ?csv=open deep-link once the modal has opened, so a refresh or
  // back-navigation does not reopen it. The modal itself remains controllable
  // via the Import Scoreboard CSV action.
  useEffect(() => {
    if (!csvParam || csvParam !== "open") return;
    const next = new URLSearchParams(params);
    next.delete("csv");
    setParams(next, { replace: true });
  }, [csvParam, params, setParams]);

  const onHashResolved = useCallback((id: string, hash: string) => {
    setFiles((prev) => {
      const existing = prev.find(
        (e) => e.hash === hash && e.id !== id && e.status === "ready",
      );
      return prev.map((e) => {
        if (e.id !== id) return e;
        if (existing) {
          return {
            ...e,
            hash,
            status: "duplicate" as const,
            error: "Duplicate of another selected file.",
          };
        }
        return { ...e, hash, status: "ready" as const, error: null };
      });
    });
  }, []);

  const readyFiles = useMemo(
    () => files.filter((f) => f.status === "ready"),
    [files],
  );

  const canParse =
    isReplayParserConfigured &&
    !!selectedMatch &&
    readyFiles.length > 0 &&
    readyFiles.length <= (selectedMatch?.best_of ?? 0) &&
    phase !== "parsing";

  const handleParse = async () => {
    if (!selectedMatch || readyFiles.length === 0) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("parsing");
    setParseError(null);
    setResponse(null);
    setImportResult(null);
    setImportError(null);
    const { data, error } = await parseSeries({
      matchId: selectedMatch.id,
      files: readyFiles.map((f) => f.file),
      signal: controller.signal,
    });
    if (error) {
      setParseError(error.message);
      setPhase("upload");
      return;
    }
    if (data) {
      setResponse(data);
      setSeriesWarnings(
        data.series_warnings.map((w) => ({
          message: warningMessage(w),
          acknowledged: false,
        })),
      );
      setGameStates(buildGameStates(data.games));
      // Build the initial ordered series from the parsed replay games. Manual
      // games are inserted later through ReplayGameStatistics. Replay games
      // get stable ids derived from their parser game_number.
      setSeries(buildInitialSeries(data.games));
      setDemoOverrides({});
      setPhase("review");
    }
  };

  const resetToUpload = () => {
    abortRef.current?.abort();
    setResponse(null);
    setParseError(null);
    setGameStates({});
    setSeriesWarnings([]);
    setSeries(null);
    setDemoOverrides({});
    setImportResult(null);
    setImportError(null);
    setPhase("upload");
  };

  const onGameChange = (gameNumber: number, next: GameReviewState) =>
    setGameStates((prev) => ({ ...prev, [gameNumber]: next }));

  const onSeriesWarningAck = (index: number, ack: boolean) =>
    setSeriesWarnings((prev) =>
      prev.map((w, i) => (i === index ? { ...w, acknowledged: ack } : w)),
    );

  // Eligible roster player ids for the two match teams — used by the
  // manual-game validators (historical eligibility incl. substitutes).
  const eligiblePlayerIds = useMemo(
    () => new Set(eligiblePlayers.map((p) => p.player_id)),
    [eligiblePlayers],
  );

  const importReadiness = useMemo(
    () =>
      computeImportReadiness({
        response,
        selectedMatch,
        gameStates,
        seriesWarnings,
        isImporting,
        phase,
        series: series ?? undefined,
        eligiblePlayerIds,
        homeSeasonTeamId: home?.id ?? null,
        awaySeasonTeamId: away?.id ?? null,
      }),
    [
      response,
      selectedMatch,
      gameStates,
      seriesWarnings,
      isImporting,
      phase,
      series,
      eligiblePlayerIds,
      home,
      away,
    ],
  );

  // Series score over the AUTHORITATIVE ordered mixed series (replay + manual).
  // A CSV-only series has zero replay games, so the parser-response score is
  // always 0–0; the mixed-series helper attributes each game's win to home/away
  // by its mapped/entered season_team_id (replay uses the reviewed mapping,
  // manual uses its entered blue/orange teams). For the CSV's entered scores,
  // this yields NBD Esports 2–4 Eternity.
  const seriesScore = useMemo(() => {
    if (series && series.length > 0) {
      return computeMixedSeriesScore(
        series,
        gameStates,
        home?.id ?? null,
        away?.id ?? null,
      );
    }
    if (!response) return { home: 0, away: 0 };
    return computeSeriesScore(
      response.games,
      gameStates,
      home?.id ?? null,
      away?.id ?? null,
    );
  }, [series, response, gameStates, home, away]);

  const overridesCount = useMemo(
    () => (response ? countOverrides(response.games, gameStates) : 0),
    [response, gameStates],
  );

  const matchName = useMemo(() => {
    if (!selectedMatch) return "";
    return `${selectedMatch.home_team_name ?? "Home"} vs ${selectedMatch.away_team_name ?? "Away"}`;
  }, [selectedMatch]);

  // Single atomic import handler. Prevents double submission while running.
  // Does not clear the review before success. On error, preserves the review.
  // The complete request body AND its request_id (UUID) are frozen before
  // sending; after a timeout the IDENTICAL request is retried with the same
  // UUID. A deliberate input change rebuilds a fresh submission (new UUID).
  const runImport = useCallback(async () => {
    if (!response || !selectedMatch || isImporting) return;
    setIsImporting(true);
    setImportError(null);
    let payload;
    try {
      payload = await buildReplayImportPayload({
        matchId: selectedMatch.id,
        response,
        gameStates,
        files,
        seriesWarnings,
        contractVersion: response.contract_version,
        demoOverrides:
          demoOverrides && Object.keys(demoOverrides).length > 0
            ? demoOverrides
            : undefined,
        series: series ?? undefined,
      });
    } catch (err) {
      setIsImporting(false);
      setImportError(
        err instanceof Error
          ? err.message
          : "The import payload could not be built.",
      );
      setConfirmOpen(false);
      return;
    }
    // The deployed contract requires games array position + 1 === game_number.
    // buildReplayImportPayload renumbers replay games and serializes manual
    // games each with their final display number, but historically appended
    // all manual games at the end. Re-merge here into ONE array sorted by
    // game_number so the body order matches the reviewed order exactly
    // (replay and manual games interleaved). This is a pure, non-mutating
    // reorder of the already-built payload.games; raw evidence, hashes,
    // mappings, exclusions, and edits are preserved verbatim. Manual games
    // omit the replay-only keys, so the merged array is typed as unknown[].
    const replayGames = payload.games.filter(
      (g): g is (typeof payload.games)[number] =>
        "parser_result" in (g as Record<string, unknown>),
    );
    const manualGames = payload.games.filter(
      (g) => !("parser_result" in (g as Record<string, unknown>)),
    ) as Array<{ game_number: number }>;
    if (manualGames.length > 0) {
      payload = {
        ...payload,
        games: mergeOrderedGames(
          replayGames as Array<{ game_number: number }>,
          manualGames,
        ) as typeof payload.games,
      };
    }
    // Freeze the complete body + a fresh request_id before sending. The frozen
    // submission is retained so retries reuse the identical UUID/body; a
    // deliberate change rebuilds from scratch (new UUID) on the next attempt.
    const frozen = freezeSubmission(payload);
    frozenRef.current = frozen;
    const { data, error } = await submitWithRetry(frozen);
    setIsImporting(false);
    if (error) {
      setImportError(error);
      setConfirmOpen(false);
      return;
    }
    if (data) {
      setImportResult(data);
      setConfirmOpen(false);
      setPhase("imported");
      frozenRef.current = null;
      // Refresh match, schedule, results, statistics, standings, dashboard.
      queryClient.invalidateQueries();
    }
  }, [
    response,
    selectedMatch,
    isImporting,
    gameStates,
    files,
    seriesWarnings,
    demoOverrides,
    series,
    queryClient,
  ]);

  const openConfirm = () => {
    if (!importReadiness.canImport) return;
    setImportError(null);
    setConfirmOpen(true);
  };

  const reviewProps: ReplayReviewProps | null =
    response && selectedMatch
      ? {
          response,
          home,
          away,
          homeName: home?.team.name ?? selectedMatch.home_team_name ?? "Home",
          awayName: away?.team.name ?? selectedMatch.away_team_name ?? "Away",
          bestOf: selectedMatch.best_of,
          matchCode: selectedMatch.match_code,
          fileCount: files.length,
          players,
          accounts,
          gameStates,
          onGameChange,
          seriesWarnings,
          onSeriesWarningAck,
          onReset: resetToUpload,
          parsing: phase === "parsing",
          onImport: openConfirm,
          importing: isImporting,
          canImport: importReadiness.canImport,
          importError,
          series: series ?? undefined,
          onSeriesChange: setSeries,
          demoOverrides:
            demoOverrides && Object.keys(demoOverrides).length > 0
              ? demoOverrides
              : undefined,
          onDemoOverridesChange: setDemoOverrides,
          teamOptions,
          eligiblePlayers,
          defaultBlueId: home?.id,
          defaultOrangeId: away?.id,
          onOpenCsvModal: () => setCsvModalOpen(true),
        }
      : null;

  return (
    <AdminLayout title="Replay Import">
      <div className="space-y-6">
        <div>
          <h2 className="text-display text-2xl font-bold text-foreground">
            Replay Import
          </h2>
          <p className="text-sm text-muted">
            Upload Rocket League replays, review the parsed series, map players,
            and import the reviewed games and statistics.
          </p>
        </div>

        {params.get("from") === "playoffs" && selectedMatch && (
          <Link className="inline-flex text-sm font-semibold text-primary underline" to={`/admin/playoffs?season=${encodeURIComponent(selectedMatch.season_id)}`}>Back to playoff management</Link>
        )}

        {matchError && (
          <Alert variant="destructive">
            <AlertDescription>{matchError}</AlertDescription>
          </Alert>
        )}
        {contextError && (
          <Alert variant="destructive">
            <AlertDescription>{contextError}</AlertDescription>
          </Alert>
        )}

        {phase === "imported" && importResult && selectedMatch && (
          <ReplayImportResultPanel
            result={importResult}
            matchName={matchName}
            onBackToResults={() => navigate("/admin/results")}
            onBackToSchedule={() => navigate("/admin/schedule")}
          />
        )}

        {(phase === "select" || !selectedMatch) && (
          <ReplayMatchSelector
            matches={matches}
            loading={loadingMatches}
            onChoose={chooseMatch}
          />
        )}

        {selectedMatch && phase !== "select" && phase !== "imported" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card-2 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  {selectedMatch.home_team_name ?? "—"} vs{" "}
                  {selectedMatch.away_team_name ?? "—"}
                </p>
                <p className="text-xs text-muted">
                  {selectedMatch.match_code} · Best-of-{selectedMatch.best_of} ·{" "}
                  {selectedMatch.status}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPhase("select")}
                className="touch-target"
              >
                Change match
              </Button>
            </div>

            {phase !== "review" && (
              <ReplayUploadSection
                files={files}
                setFiles={setFiles}
                onHashResolved={onHashResolved}
                bestOf={selectedMatch.best_of}
                parsing={phase === "parsing"}
                parseError={parseError}
                canParse={canParse}
                onParse={handleParse}
                onOpenCsvModal={() => setCsvModalOpen(true)}
              />
            )}

            {phase === "review" && reviewProps && (
              <ReplayReview {...reviewProps} />
            )}
          </section>
        )}
      </div>

      {selectedMatch && (
        <ReplayImportConfirmDialog
          open={confirmOpen}
          matchName={matchName}
          matchCode={selectedMatch.match_code}
          bestOf={selectedMatch.best_of}
          seriesScore={seriesScore}
          gamesCount={series?.length ?? response?.games.length ?? 0}
          playerStatRows={(series?.length ?? response?.games.length ?? 0) * 6}
          overridesCount={overridesCount}
          publicationState={selectedMatch.publication_state}
          importing={isImporting}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={runImport}
        />
      )}

      {selectedMatch && (
        <ScoreboardCsvModal
          open={csvModalOpen}
          onOpenChange={setCsvModalOpen}
          teamOptions={teamOptions}
          eligiblePlayers={eligiblePlayers}
          bestOf={selectedMatch.best_of}
          onImportGames={handleImportCsvGames}
        />
      )}
    </AdminLayout>
  );
}
