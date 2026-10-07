/**
 * AnnouncementFormDialog — create/edit a season announcement.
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
  createAnnouncement,
  updateAnnouncement,
  type AnnouncementInput,
  type AnnouncementRow,
} from "@/lib/supabase/announcementMutations";

/**
 * The exact database values accepted by the season_announcements.category
 * check constraint. Friendly labels are shown while the exact db value is
 * submitted. Never submit unsupported values (announcement, news, etc.).
 */
const ANNOUNCEMENT_CATEGORIES = [
  { value: "general", label: "General" },
  { value: "important", label: "Important" },
  { value: "registration", label: "Registration" },
  { value: "roster", label: "Roster" },
  { value: "schedule", label: "Schedule" },
  { value: "transaction", label: "Transaction" },
  { value: "playoff", label: "Playoffs" },
  { value: "championship", label: "Championship" },
  { value: "maintenance", label: "Maintenance" },
] as const;

export function AnnouncementFormDialog({
  seasonId,
  existing,
  onClose,
  onSaved,
}: {
  seasonId: string;
  existing: AnnouncementRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [category, setCategory] = useState(existing?.category ?? "general");
  const [body, setBody] = useState(existing?.body ?? "");
  const [pinned, setPinned] = useState(existing?.pinned ?? false);
  const [pubState, setPubState] = useState<
    AnnouncementInput["publication_state"]
  >(existing?.publication_state ?? "draft");
  const [publishedAt, setPublishedAt] = useState(
    existing?.published_at ? existing.published_at.slice(0, 16) : "",
  );
  const [expiresAt, setExpiresAt] = useState(
    existing?.expires_at ? existing.expires_at.slice(0, 16) : "",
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
    const bodyTrim = body.trim();
    if (bodyTrim.length < 1 || bodyTrim.length > 5000) {
      setError("Body must be 1–5000 characters.");
      return;
    }
    // CTA label and URL must both be supplied or both null.
    const ctaL = ctaLabel.trim();
    const ctaU = ctaUrl.trim();
    if ((ctaL && !ctaU) || (!ctaL && ctaU)) {
      setError("CTA label and URL must both be supplied or both empty.");
      return;
    }
    // Expiration must be after the publish time when both are set.
    const publishedIso = publishedAt
      ? new Date(publishedAt).toISOString()
      : pubState === "published"
        ? new Date().toISOString()
        : null;
    const expiresIso = expiresAt ? new Date(expiresAt).toISOString() : null;
    if (publishedIso && expiresIso && expiresIso <= publishedIso) {
      setError("Expiration must be after the publish time.");
      return;
    }
    setSaving(true);
    setError(null);
    const input: AnnouncementInput = {
      season_id: seasonId,
      category: category || null,
      title: titleTrim,
      body: bodyTrim || null,
      pinned,
      publication_state: pubState,
      published_at: publishedIso,
      expires_at: expiresIso,
      cta_label: ctaL || null,
      cta_url: ctaU || null,
    };
    const { error } = existing
      ? await updateAnnouncement(existing.id, input)
      : await createAnnouncement(input);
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
          <DialogTitle>
            {existing ? "Edit Announcement" : "New Announcement"}
          </DialogTitle>
          <DialogDescription>
            Published announcements are visible on the public dashboard.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="mb-1 block text-xs">Title</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Announcement title"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ANNOUNCEMENT_CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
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
                  setPubState(v as AnnouncementInput["publication_state"])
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
            <Label className="mb-1 block text-xs">Body</Label>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              placeholder="Announcement body (plain text, line breaks preserved)"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">Publish At</Label>
              <Input
                type="datetime-local"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Expires At</Label>
              <Input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">CTA Label</Label>
              <Input
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Read more"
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
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={pinned}
              onChange={(e) => setPinned(e.target.checked)}
              className="h-4 w-4"
            />
            Pin to top of dashboard
          </label>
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
