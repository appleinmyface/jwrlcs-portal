/**
 * usePreseasonRankings — admin workflow for generating, reviewing, and
 * publishing preseason power-ranking drafts using the deployed QA contract.
 *
 * State machine:
 *   idle → generating → generated (draft saved) → publishing → published
 *
 * Deployed contract:
 *   - generate_preseason_power_rankings({ payload: { season_id, request_id, ranking_date? } })
 *   - get_preseason_power_ranking_draft({ payload: { season_id | edition_id } })
 *   - publish_preseason_power_rankings({ payload: { edition_id, input_fingerprint, confirmation, request_id } })
 *
 * Safety:
 *   - Generate and Publish are separate actions.
 *   - A generation request_id is created once per intentional generation and
 *     preserved on retry. Intentional regeneration gets a new request_id.
 *   - A publication request_id is distinct from the generation request_id and
 *     preserved on retry.
 *   - Repeat submission is disabled while a request is pending.
 *   - A timeout/uncertain outcome is reconciled by re-reading the saved draft
 *     (and, for publish, the published-edition reader) before retrying the
 *     identical idempotent request. Success is never inferred solely because
 *     the draft disappeared.
 *   - Changing season or project clears all pending actions, draft state, and
 *     the confirmation input.
 *   - Drafts are only loaded via the authenticated draft RPC (RLS-gated);
 *     unpublished drafts never reach the public page.
 *   - Stale-draft error 40001 requires regeneration.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  generatePreseasonDraft,
  getPreseasonDraft,
  publishPreseasonEdition,
  translatePreseasonError,
  type PreseasonDraftEdition,
  type PreseasonBlocker,
  type PreseasonRpcError,
} from "@/lib/supabase/preseasonRankings";
import {
  preseasonBackendAvailable,
  _resetPreseasonSupportCache,
} from "@/lib/supabase/powerRankings";
import { POWER_RANKINGS_KEY } from "@/lib/usePowerRankings";
import { PUBLIC_SNAPSHOT_KEY } from "@/lib/usePublicSnapshot";
import { activeProjectRef } from "@/lib/supabase/config";

export type PreseasonPhase =
  "idle" | "generating" | "generated" | "publishing" | "published";

export interface PreseasonDraftState {
  phase: PreseasonPhase;
  /** The saved draft edition (loaded from the DB via the draft RPC). */
  draft: PreseasonDraftEdition | null;
  /** Server-returned validation blockers (structured objects). */
  blockers: PreseasonBlocker[];
  /** The exact confirmation text the server requires (never reconstructed). */
  requiredConfirmation: string | null;
  /** The admin-entered confirmation text (kept for the review dialog flow). */
  enteredConfirmation: string;
  error: string | null;
  /** True when a network request is in flight (disables repeat submit). */
  pending: boolean;
  /** True when the active project supports the preseason backend contract. */
  backendAvailable: boolean | null;
  /** The result message from the last successful operation. */
  resultMessage: string | null;
  /** True when the last publish attempt was uncertain (timeout/network). */
  publishUncertain: boolean;
}

function newRequestId(): string {
  // Stable UUID v4 via crypto when available; deterministic fallback for tests.
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * A readable label for a saved draft edition. Prefers the ranking date +
 * "Preseason" label; falls back to a short edition id prefix (never the raw
 * full UUID in a success notice).
 */
function editionLabel(draft: PreseasonDraftEdition | null): string {
  if (!draft) return "draft";
  const date = draft.ranking_date;
  if (date) return `Preseason edition (${date})`;
  const id = draft.edition_id;
  if (id) return `Preseason edition (${id.slice(0, 8)})`;
  return "Preseason edition";
}

export function usePreseasonRankings(seasonId: string | null | undefined) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<PreseasonDraftState>({
    phase: "idle",
    draft: null,
    blockers: [],
    requiredConfirmation: null,
    enteredConfirmation: "",
    error: null,
    pending: false,
    backendAvailable: null,
    resultMessage: null,
    publishUncertain: false,
  });

  // Track the season/project this state belongs to so changing either clears it.
  const boundKey = useRef<string>("");
  const inFlight = useRef(false);
  // The generation request_id for the current intentional generation.
  const generationRequestId = useRef<string>("");
  // The publication request_id for the current intentional publication.
  const publicationRequestId = useRef<string>("");
  // The exact publication payload retained for retry on uncertainty.
  const retainedPublishPayload = useRef<{
    editionId: string;
    inputFingerprint: string;
    confirmation: string;
  } | null>(null);

  // Probe backend support once.
  useEffect(() => {
    let active = true;
    preseasonBackendAvailable().then((available) => {
      if (active) setState((s) => ({ ...s, backendAvailable: available }));
    });
    return () => {
      active = false;
    };
  }, []);

  const invalidateAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: [POWER_RANKINGS_KEY] });
    queryClient.invalidateQueries({ queryKey: [PUBLIC_SNAPSHOT_KEY] });
  }, [queryClient]);

  /** Re-read the saved draft for a season via the deployed draft RPC. */
  const reloadDraft = useCallback(
    async (sid: string): Promise<PreseasonDraftEdition | null> => {
      const { data, error } = await getPreseasonDraft({ seasonId: sid });
      if (error || !data) return null;
      return data.draft;
    },
    [],
  );

  /**
   * Reconcile an uncertain publication. The draft reader excludes published
   * editions, so a disappeared draft does NOT prove success. We reconcile via
   * the existing authorized published-edition reader (POWER_RANKINGS_KEY query)
   * by invalidating and checking for the edition id among published editions.
   * Returns true only if the edition is confirmed published.
   */
  const reconcilePublished = useCallback(
    async (editionId: string): Promise<boolean> => {
      await queryClient.invalidateQueries({
        queryKey: [POWER_RANKINGS_KEY],
      });
      const cached = queryClient.getQueryData<{
        editions?: { id: string; status?: string }[];
      }>([POWER_RANKINGS_KEY, activeProjectRef, seasonId ?? "all"]);
      const editions = cached?.editions ?? [];
      return editions.some(
        (e) =>
          e.id === editionId && (e.status ?? "").toLowerCase() === "published",
      );
    },
    [queryClient, seasonId],
  );

  // Load the saved draft when the season changes (and backend is available).
  useEffect(() => {
    const key = `${activeProjectRef}:${seasonId ?? ""}`;
    const changed = boundKey.current !== key;
    boundKey.current = key;
    if (changed) {
      // Clear ALL state (pending actions, draft, confirmation) on season/project change.
      inFlight.current = false;
      generationRequestId.current = "";
      publicationRequestId.current = "";
      retainedPublishPayload.current = null;
      setState((s) => ({
        ...s,
        phase: "idle",
        draft: null,
        blockers: [],
        requiredConfirmation: null,
        enteredConfirmation: "",
        error: null,
        pending: false,
        resultMessage: null,
        publishUncertain: false,
      }));
    }
    if (!seasonId) return;
    let active = true;
    (async () => {
      const available = await preseasonBackendAvailable();
      if (!active || !available) return;
      const draft = await reloadDraft(seasonId);
      if (!active) return;
      if (draft) {
        setState((s) => ({
          ...s,
          phase:
            (draft.publication_state ?? "").toLowerCase() === "published"
              ? "published"
              : "generated",
          draft,
          blockers: draft.blockers,
          requiredConfirmation: draft.required_confirmation,
          error: null,
          pending: false,
        }));
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonId]);

  const generate = useCallback(async () => {
    if (!seasonId || inFlight.current) return;
    // Create the generation request_id once per intentional generation.
    if (!generationRequestId.current) {
      generationRequestId.current = newRequestId();
    }
    const requestId = generationRequestId.current;
    inFlight.current = true;
    setState((s) => ({
      ...s,
      phase: "generating",
      pending: true,
      error: null,
      resultMessage: null,
      blockers: [],
      publishUncertain: false,
    }));
    const { data, error } = await generatePreseasonDraft({
      seasonId,
      requestId,
    });
    // Re-read the saved draft to reconcile (handles timeouts/uncertainty).
    const reloaded = await reloadDraft(seasonId);
    inFlight.current = false;
    if (error) {
      const rpcErr = error as PreseasonRpcError;
      // On a stale/uncertain outcome, a saved draft may still exist — show it.
      setState((s) => ({
        ...s,
        phase: reloaded ? "generated" : "idle",
        pending: false,
        error: translatePreseasonError(rpcErr),
        draft: reloaded,
        blockers: reloaded?.blockers ?? data?.draft?.blockers ?? [],
        requiredConfirmation:
          reloaded?.required_confirmation ??
          data?.draft?.required_confirmation ??
          null,
        enteredConfirmation: "",
        publishUncertain: rpcErr.uncertain,
      }));
      return;
    }
    const draft = data?.draft ?? reloaded;
    generationRequestId.current = ""; // generation complete; next intentional regen gets a new id
    setState((s) => ({
      ...s,
      phase: "generated",
      pending: false,
      draft,
      blockers: draft?.blockers ?? [],
      requiredConfirmation: draft?.required_confirmation ?? null,
      enteredConfirmation: "",
      resultMessage: draft
        ? `${editionLabel(draft)} saved. Review and publish when ready.`
        : "Draft saved. Review and publish when ready.",
      publishUncertain: false,
    }));
  }, [seasonId, reloadDraft]);

  const setConfirmation = useCallback((value: string) => {
    setState((s) => ({ ...s, enteredConfirmation: value }));
  }, []);

  const publish = useCallback(async () => {
    const draft = state.draft;
    const editionId = draft?.edition_id;
    const inputFingerprint = draft?.input_fingerprint;
    // The confirmation sent to the RPC is the server-returned
    // required_confirmation — the admin confirms via the review dialog, not by
    // typing the text. Missing required_confirmation prevents submission.
    const confirmation = draft?.required_confirmation ?? null;
    if (!editionId || !inputFingerprint || !confirmation || inFlight.current)
      return;
    // Create the publication request_id once per intentional publication.
    if (!publicationRequestId.current) {
      publicationRequestId.current = newRequestId();
    }
    const requestId = publicationRequestId.current;
    retainedPublishPayload.current = {
      editionId,
      inputFingerprint,
      confirmation,
    };
    inFlight.current = true;
    setState((s) => ({
      ...s,
      phase: "publishing",
      pending: true,
      error: null,
      resultMessage: null,
      publishUncertain: false,
    }));
    const { data, error } = await publishPreseasonEdition({
      editionId,
      inputFingerprint,
      confirmation,
      requestId,
    });
    if (error) {
      const rpcErr = error as PreseasonRpcError;
      // Uncertain outcome: reconcile via the published-edition reader before
      // declaring failure. Never infer success solely from a disappeared draft.
      if (rpcErr.uncertain) {
        const confirmed = await reconcilePublished(editionId);
        if (confirmed) {
          inFlight.current = false;
          publicationRequestId.current = "";
          retainedPublishPayload.current = null;
          setState((s) => ({
            ...s,
            phase: "published",
            pending: false,
            error: null,
            publishUncertain: false,
            resultMessage: "Published successfully.",
          }));
          invalidateAll();
          return;
        }
        // Still uncertain — retain the payload for an identical retry.
        inFlight.current = false;
        setState((s) => ({
          ...s,
          phase: "generated",
          pending: false,
          error: translatePreseasonError(rpcErr),
          publishUncertain: true,
        }));
        return;
      }
      // Stale draft (40001) requires regeneration.
      inFlight.current = false;
      publicationRequestId.current = "";
      retainedPublishPayload.current = null;
      setState((s) => ({
        ...s,
        phase: "generated",
        pending: false,
        error: translatePreseasonError(rpcErr),
        publishUncertain: false,
      }));
      return;
    }
    // Success: publication_state === "published" && can_publish === false.
    inFlight.current = false;
    publicationRequestId.current = "";
    retainedPublishPayload.current = null;
    setState((s) => ({
      ...s,
      phase: "published",
      pending: false,
      draft: data?.draft ?? s.draft,
      error: null,
      publishUncertain: false,
      resultMessage: "Published successfully.",
    }));
    invalidateAll();
  }, [state.draft, reconcilePublished, invalidateAll]);

  /** Retry the identical publication payload after an uncertain outcome. */
  const retryPublish = useCallback(async () => {
    const payload = retainedPublishPayload.current;
    if (!payload || inFlight.current) return;
    // Preserve the same publication request_id and payload.
    const requestId = publicationRequestId.current || newRequestId();
    publicationRequestId.current = requestId;
    inFlight.current = true;
    setState((s) => ({
      ...s,
      phase: "publishing",
      pending: true,
      error: null,
      publishUncertain: false,
    }));
    const { data, error } = await publishPreseasonEdition({
      editionId: payload.editionId,
      inputFingerprint: payload.inputFingerprint,
      confirmation: payload.confirmation,
      requestId,
    });
    if (error) {
      const rpcErr = error as PreseasonRpcError;
      if (rpcErr.uncertain) {
        const confirmed = await reconcilePublished(payload.editionId);
        if (confirmed) {
          inFlight.current = false;
          publicationRequestId.current = "";
          retainedPublishPayload.current = null;
          setState((s) => ({
            ...s,
            phase: "published",
            pending: false,
            error: null,
            publishUncertain: false,
            resultMessage: "Published successfully.",
          }));
          invalidateAll();
          return;
        }
        inFlight.current = false;
        setState((s) => ({
          ...s,
          phase: "generated",
          pending: false,
          error: translatePreseasonError(rpcErr),
          publishUncertain: true,
        }));
        return;
      }
      inFlight.current = false;
      publicationRequestId.current = "";
      retainedPublishPayload.current = null;
      setState((s) => ({
        ...s,
        phase: "generated",
        pending: false,
        error: translatePreseasonError(rpcErr),
        publishUncertain: false,
      }));
      return;
    }
    inFlight.current = false;
    publicationRequestId.current = "";
    retainedPublishPayload.current = null;
    setState((s) => ({
      ...s,
      phase: "published",
      pending: false,
      draft: data?.draft ?? s.draft,
      error: null,
      publishUncertain: false,
      resultMessage: "Published successfully.",
    }));
    invalidateAll();
  }, [reconcilePublished, invalidateAll]);

  /** Discard the current draft state (does not delete the saved draft). */
  const reset = useCallback(() => {
    if (inFlight.current) return;
    generationRequestId.current = "";
    publicationRequestId.current = "";
    retainedPublishPayload.current = null;
    setState((s) => ({
      ...s,
      phase: "idle",
      draft: null,
      blockers: [],
      requiredConfirmation: null,
      enteredConfirmation: "",
      error: null,
      resultMessage: null,
      publishUncertain: false,
    }));
  }, []);

  return {
    ...state,
    generate,
    publish,
    retryPublish,
    setConfirmation,
    reset,
    invalidateAll,
  };
}

/** Re-export for test reset. */
export { _resetPreseasonSupportCache };
