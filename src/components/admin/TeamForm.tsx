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
import { Loader2, Users, X } from "lucide-react";
import {
  createTeam,
  updateTeam,
  validateTeamForm,
  slugify,
  type AdminTeam,
  type TeamFormValues,
  type PublicationState,
} from "@/lib/supabase/teams";

const EMPTY_FORM: TeamFormValues = {
  name: "",
  slug: "",
  abbreviation: "",
  logo_url: "",
  primary_color: "#365B9C",
  secondary_color: "#20E4EA",
  franchise_points: 0,
  is_active: true,
  publication_state: "draft",
};

export function TeamFormDialog({
  team,
  onClose,
  onSaved,
}: {
  team: AdminTeam | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState<TeamFormValues>(() =>
    team
      ? {
          name: team.name,
          slug: team.slug,
          abbreviation: team.abbreviation,
          logo_url: team.logo_url ?? "",
          primary_color: team.primary_color ?? "#365B9C",
          secondary_color: team.secondary_color ?? "#20E4EA",
          franchise_points: team.franchise_points ?? 0,
          is_active: team.is_active,
          publication_state: team.publication_state,
        }
      : EMPTY_FORM,
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof TeamFormValues>(k: K, v: TeamFormValues[K]) =>
    setValues((p) => ({ ...p, [k]: v }));

  const handleNameBlur = () => {
    if (!team && !values.slug) set("slug", slugify(values.name));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const v: TeamFormValues = {
      ...values,
      slug: values.slug || slugify(values.name),
    };
    const vErr = validateTeamForm(v);
    if (vErr) {
      setError(vErr);
      return;
    }
    setSubmitting(true);
    const res = team ? await updateTeam(team.id, v) : await createTeam(v);
    setSubmitting(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto border-border bg-card sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            {team ? "Edit Team" : "Create Team"}
          </DialogTitle>
          <DialogDescription>
            {team
              ? `Updating "${team.name}".`
              : "Add a new team to the database."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="team-name">Name</Label>
            <Input
              id="team-name"
              required
              maxLength={100}
              value={values.name}
              onChange={(e) => set("name", e.target.value)}
              onBlur={handleNameBlur}
              placeholder="Banana Mancakes"
              disabled={submitting}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="team-slug">Slug</Label>
              <Input
                id="team-slug"
                required
                value={values.slug}
                onChange={(e) => set("slug", slugify(e.target.value))}
                placeholder="banana-mancakes"
                disabled={submitting}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="team-abbrev">Abbreviation</Label>
              <Input
                id="team-abbrev"
                required
                maxLength={8}
                value={values.abbreviation}
                onChange={(e) =>
                  set("abbreviation", e.target.value.toUpperCase())
                }
                placeholder="BMC"
                disabled={submitting}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="team-logo">Logo URL</Label>
            <Input
              id="team-logo"
              type="url"
              value={values.logo_url}
              onChange={(e) => set("logo_url", e.target.value)}
              placeholder="https://…"
              disabled={submitting}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="team-primary">Primary Color</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="team-primary"
                  value={values.primary_color}
                  onChange={(e) => set("primary_color", e.target.value)}
                  placeholder="#1E90FF"
                  disabled={submitting}
                  className="flex-1"
                />
                <input
                  type="color"
                  value={values.primary_color}
                  onChange={(e) => set("primary_color", e.target.value)}
                  aria-label="Primary color picker"
                  className="h-9 w-10 shrink-0 cursor-pointer rounded border border-border bg-card-2"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="team-secondary">Secondary Color</Label>
              <div className="flex items-center gap-2">
                <Input
                  id="team-secondary"
                  value={values.secondary_color}
                  onChange={(e) => set("secondary_color", e.target.value)}
                  placeholder="#20E4EA"
                  disabled={submitting}
                  className="flex-1"
                />
                <input
                  type="color"
                  value={values.secondary_color}
                  onChange={(e) => set("secondary_color", e.target.value)}
                  aria-label="Secondary color picker"
                  className="h-9 w-10 shrink-0 cursor-pointer rounded border border-border bg-card-2"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="team-fp">Franchise Points</Label>
            <Input
              id="team-fp"
              type="number"
              min={0}
              value={values.franchise_points}
              onChange={(e) => set("franchise_points", Number(e.target.value))}
              disabled={submitting}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="team-pub">Publication State</Label>
              <Select
                value={values.publication_state}
                onValueChange={(v) =>
                  set("publication_state", v as PublicationState)
                }
              >
                <SelectTrigger id="team-pub" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                  <SelectItem value="unpublished">Unpublished</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="team-active">Active</Label>
              <Select
                value={values.is_active ? "true" : "false"}
                onValueChange={(v) => set("is_active", v === "true")}
              >
                <SelectTrigger id="team-active" disabled={submitting}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Active</SelectItem>
                  <SelectItem value="false">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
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
                <>{team ? "Save changes" : "Create team"}</>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
