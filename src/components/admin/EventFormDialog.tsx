/**
 * EventFormDialog — create/edit a season event.
 *
 * Extracted from AdminAnnouncements to keep each module focused. Uses the
 * authenticated Supabase client and existing admin RLS. No service-role key.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import {
  createEvent,
  updateEvent,
  type EventInput,
  type EventRow,
} from "@/lib/supabase/announcementMutations";

/**
 * The exact database values accepted by the season_events.event_type check
 * constraint. Friendly labels are shown while the exact db value is submitted.
 */
const EVENT_TYPES = [
  { value: "registration_open", label: "Registration Open" },
  { value: "registration_close", label: "Registration Close" },
  { value: "draft", label: "Draft" },
  { value: "season_start", label: "Season Start" },
  { value: "roster_lock", label: "Roster Lock" },
  { value: "trade_deadline", label: "Trade Deadline" },
  { value: "regular_season_end", label: "Regular Season End" },
  { value: "playoff_start", label: "Playoff Start" },
  { value: "playoff_round", label: "Playoff Round" },
  { value: "championship", label: "Championship" },
  { value: "awards", label: "Awards" },
  { value: "custom", label: "Custom" },
] as const;

export function EventFormDialog({
  seasonId,
  existing,
  onClose,
  onSaved,
}: {
  seasonId: string;
  existing: EventRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [eventType, setEventType] = useState(existing?.event_type ?? "custom");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [scheduledAt, setScheduledAt] = useState(
    existing?.scheduled_at ? existing.scheduled_at.slice(0, 16) : "",
  );
  const [endAt, setEndAt] = useState(
    existing?.end_at ? existing.end_at.slice(0, 16) : "",
  );
  const [pubState, setPubState] = useState<EventInput["publication_state"]>(
    existing?.publication_state ?? "draft",
  );
  const [ctaLabel, setCtaLabel] = useState(existing?.cta_label ?? "");
  const [ctaUrl, setCtaUrl] = useState(existing?.cta_url ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const titleTrim = title.trim();
    if (titleTrim.length < 1 || titleTrim.length > 160) {
      setError("Title must be 1–160 characters.");
      return;
    }
    const descTrim = description.trim();
    if (descTrim && (descTrim.length < 1 || descTrim.length > 5000)) {
      setError("Description must be 1–5000 characters when provided.");
      return;
    }
    const ctaL = ctaLabel.trim();
    const ctaU = ctaUrl.trim();
    if ((ctaL && !ctaU) || (!ctaL && ctaU)) {
      setError("CTA label and URL must both be supplied or both empty.");
      return;
    }
    const startsIso = scheduledAt ? new Date(scheduledAt).toISOString() : null;
    const endsIso = endAt ? new Date(endAt).toISOString() : null;
    // ends_at must be null or >= starts_at.
    if (startsIso && endsIso && endsIso < startsIso) {
      setError("End date must be after or equal to the start date.");
      return;
    }
    setSaving(true);
    setError(null);
    const input: EventInput = {
      season_id: seasonId,
      event_type: eventType || null,
      title: titleTrim,
      description: descTrim || null,
      scheduled_at: startsIso,
      end_at: endsIso,
      publication_state: pubState,
      cta_label: ctaL || null,
      cta_url: ctaU || null,
    };
    const { error } = existing
      ? await updateEvent(existing.id, input)
      : await createEvent(input);
    setSaving(false);
    if (error) {
      setError(error);
      return;
    }
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[min(560px,96vw)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit Event" : "New Event"}</DialogTitle>
          <DialogDescription>
            Published events appear on the dashboard timeline.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="mb-1 block text-xs">Title</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Event title"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">Event Type</Label>
              <Select value={eventType} onValueChange={setEventType}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EVENT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">Publication State</Label>
              <Select
                value={pubState}
                onValueChange={(v) =>
                  setPubState(v as EventInput["publication_state"])
                }
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="mb-1 block text-xs">Description</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Event description"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">Scheduled At</Label>
              <Input
                type="datetime-local"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">End At</Label>
              <Input
                type="datetime-local"
                value={endAt}
                onChange={(e) => setEndAt(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">CTA Label</Label>
              <Input
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Register"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">CTA URL</Label>
              <Input
                value={ctaUrl}
                onChange={(e) => setCtaUrl(e.target.value)}
                placeholder="https://…"
              />
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {existing ? "Save Changes" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
