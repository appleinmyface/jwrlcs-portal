import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Trophy, X } from "lucide-react";
import {
  createSeason,
  updateSeason,
  validateSeasonForm,
  slugify,
  SEASON_STATUSES,
  SEASON_PUBLICATION_STATES,
  SEASON_8_DEFAULTS,
  type AdminSeason,
  type SeasonFormValues,
  type SeasonStatus,
  type PublicationState,
} from "@/lib/supabase/seasons";

const EMPTY_FORM: SeasonFormValues = {
  season_number: 1,
  name: "",
  slug: "",
  status: "draft",
  publication_state: "draft",
  starts_at: "",
  ends_at: "",
  offseason_starts_at: "",
  offseason_ends_at: "",
  roster_lock_at: "",
  max_teams: 12,
  group_count: 2,
  regular_season_best_of: 7,
  max_starters: 3,
  max_substitutes: 2,
  max_coaches: 1,
  starter_mmr_cap: null,
  rules: "{}",
};

function toFormValues(s: AdminSeason): SeasonFormValues {
  const toDateInput = (v: string | null) =>
    v ? new Date(v).toISOString().slice(0, 10) : "";
  return {
    season_number: s.season_number ?? 1,
    name: s.name,
    slug: s.slug ?? "",
    status: (s.status ?? "draft") as SeasonStatus,
    publication_state: s.publication_state,
    starts_at: toDateInput(s.starts_at),
    ends_at: toDateInput(s.ends_at),
    offseason_starts_at: toDateInput(s.offseason_starts_at),
    offseason_ends_at: toDateInput(s.offseason_ends_at),
    roster_lock_at: toDateInput(s.roster_lock_at),
    max_teams: s.max_teams ?? 12,
    group_count: s.group_count ?? 2,
    regular_season_best_of: s.regular_season_best_of ?? 7,
    max_starters: s.max_starters ?? 3,
    max_substitutes: s.max_substitutes ?? 2,
    max_coaches: s.max_coaches ?? 1,
    starter_mmr_cap: s.starter_mmr_cap ?? null,
    rules: s.rules ? JSON.stringify(s.rules) : "{}",
  };
}

export function SeasonFormDialog({
  season,
  /** When true, opens prefilled with the Season 8 confirmed defaults. */
  prefillSeason8,
  onClose,
  onSaved,
}: {
  season: AdminSeason | null;
  prefillSeason8?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<SeasonFormValues>(() => {
    if (season) return toFormValues(season);
    if (prefillSeason8) return { ...SEASON_8_DEFAULTS };
    return EMPTY_FORM;
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof SeasonFormValues>(
    k: K,
    v: SeasonFormValues[K],
  ) => setValues((p) => ({ ...p, [k]: v }));

  const handleNameBlur = () => {
    if (!season && !values.slug) set("slug", slugify(values.name));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const v: SeasonFormValues = {
      ...values,
      slug: values.slug || slugify(values.name),
    };
    const vErr = validateSeasonForm(v);
    if (vErr) {
      setError(vErr);
      return;
    }
    setSubmitting(true);
    const res = season
      ? await updateSeason(season.id, v, season.updated_at)
      : await createSeason(v);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-primary" />
            {season ? "Edit Season" : "Create Season"}
          </DialogTitle>
          <DialogDescription>
            {season
              ? `Updating "${season.name}".`
              : prefillSeason8
                ? "Season 8 defaults are prefilled. Review and confirm before saving."
                : "Add a new season to the database."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="season-number">Season Number</Label>
              <Input
                id="season-number"
                type="number"
                min={1}
                required
                value={values.season_number}
                onChange={(e) => set("season_number", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-slug">Slug</Label>
              <Input
                id="season-slug"
                required
                value={values.slug}
                onChange={(e) => set("slug", slugify(e.target.value))}
                placeholder="season-8"
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="season-name">Name</Label>
            <Input
              id="season-name"
              required
              maxLength={120}
              value={values.name}
              onChange={(e) => set("name", e.target.value)}
              onBlur={handleNameBlur}
              placeholder="JWRLCS Season 8"
              disabled={submitting}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="season-status">Status</Label>
              <Select
                value={values.status}
                onValueChange={(v) => set("status", v as SeasonStatus)}
              >
                <SelectTrigger id="season-status" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEASON_STATUSES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-pub">Publication State</Label>
              <Select
                value={values.publication_state}
                onValueChange={(v) =>
                  set("publication_state", v as PublicationState)
                }
              >
                <SelectTrigger id="season-pub" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEASON_PUBLICATION_STATES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="season-starts">Starts At</Label>
              <Input
                id="season-starts"
                type="date"
                value={values.starts_at}
                onChange={(e) => set("starts_at", e.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-ends">Ends At</Label>
              <Input
                id="season-ends"
                type="date"
                value={values.ends_at}
                onChange={(e) => set("ends_at", e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="season-off-start">Offseason Starts At</Label>
              <Input
                id="season-off-start"
                type="date"
                value={values.offseason_starts_at}
                onChange={(e) => set("offseason_starts_at", e.target.value)}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-off-end">Offseason Ends At</Label>
              <Input
                id="season-off-end"
                type="date"
                value={values.offseason_ends_at}
                onChange={(e) => set("offseason_ends_at", e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="season-roster-lock">Roster Lock At</Label>
            <Input
              id="season-roster-lock"
              type="date"
              value={values.roster_lock_at}
              onChange={(e) => set("roster_lock_at", e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="season-max-teams">Max Teams</Label>
              <Input
                id="season-max-teams"
                type="number"
                min={2}
                max={64}
                value={values.max_teams}
                onChange={(e) => set("max_teams", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-groups">Group Count</Label>
              <Input
                id="season-groups"
                type="number"
                min={1}
                max={16}
                value={values.group_count}
                onChange={(e) => set("group_count", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-bestof">Best Of</Label>
              <Input
                id="season-bestof"
                type="number"
                min={1}
                max={15}
                value={values.regular_season_best_of}
                onChange={(e) =>
                  set("regular_season_best_of", Number(e.target.value))
                }
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-starters">Max Starters</Label>
              <Input
                id="season-starters"
                type="number"
                min={1}
                value={values.max_starters}
                onChange={(e) => set("max_starters", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="season-subs">Max Substitutes</Label>
              <Input
                id="season-subs"
                type="number"
                min={0}
                value={values.max_substitutes}
                onChange={(e) => set("max_substitutes", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="season-coaches">Max Coaches</Label>
              <Input
                id="season-coaches"
                type="number"
                min={0}
                value={values.max_coaches}
                onChange={(e) => set("max_coaches", Number(e.target.value))}
                disabled={submitting}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="season-mmr-cap">Starter MMR Cap</Label>
              <Input
                id="season-mmr-cap"
                type="number"
                min={0}
                step={1}
                value={values.starter_mmr_cap ?? ""}
                onChange={(e) => {
                  const raw = e.target.value;
                  set("starter_mmr_cap", raw === "" ? null : Number(raw));
                }}
                placeholder="Leave blank for no cap"
                disabled={submitting}
              />
              <p className="text-xs text-muted">
                Maximum combined MMR allowed for a team's active starters.
                Substitutes and coaches do not count.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="season-rules">Rules (JSON)</Label>
            <Input
              id="season-rules"
              value={values.rules}
              onChange={(e) => set("rules", e.target.value)}
              placeholder="{}"
              disabled={submitting}
            />
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              <X className="h-4 w-4" /> Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                </>
              ) : (
                <>{season ? "Save changes" : "Create season"}</>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
