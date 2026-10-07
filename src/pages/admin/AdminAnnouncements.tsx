/**
 * AdminAnnouncements — manage season announcements + events.
 *
 * Create, edit, delete, publish/unpublish, pin/unpin announcements and
 * events. Uses the authenticated Supabase client and existing admin RLS.
 * No service-role key. Confirmation dialogs for deletion. Public users
 * cannot access this route (ProtectedAdminRoute).
 */
import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Pin, Trash2, Pencil, Loader2, Megaphone } from "lucide-react";
import { fetchSeasons } from "@/lib/supabase/rosters";
import type { AdminSeason } from "@/lib/supabase/rosters";
import {
  fetchAdminAnnouncements,
  fetchAdminEvents,
  deleteAnnouncement,
  deleteEvent,
  type AnnouncementRow,
  type EventRow,
} from "@/lib/supabase/announcementMutations";
import { useInvalidateAnnouncements } from "@/lib/useAnnouncements";
import { AnnouncementFormDialog } from "@/components/admin/AnnouncementFormDialog";
import { EventFormDialog } from "@/components/admin/EventFormDialog";

export default function AdminAnnouncements() {
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"announcements" | "events">("announcements");

  const [editingAnn, setEditingAnn] = useState<AnnouncementRow | null>(null);
  const [editingEvent, setEditingEvent] = useState<EventRow | null>(null);
  const [showAnnForm, setShowAnnForm] = useState(false);
  const invalidateAnnouncements = useInvalidateAnnouncements();
  const [showEventForm, setShowEventForm] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "announcement" | "event";
    id: string;
    title: string;
  } | null>(null);

  useEffect(() => {
    fetchSeasons().then(({ seasons, error }) => {
      if (error) {
        setError(error);
        setLoading(false);
        return;
      }
      setSeasons(seasons);
      const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
      if (s8) setSeasonId(s8.id);
      else setLoading(false);
    });
  }, []);

  const reload = useCallback(async () => {
    if (!seasonId) return;
    setLoading(true);
    setError(null);
    const [a, e] = await Promise.all([
      fetchAdminAnnouncements(seasonId),
      fetchAdminEvents(seasonId),
    ]);
    if (a.error || e.error) setError(a.error ?? e.error);
    setAnnouncements(a.rows);
    setEvents(e.rows);
    setLoading(false);
  }, [seasonId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <AdminLayout title="Announcements & Events">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Select value={seasonId} onValueChange={setSeasonId}>
            <SelectTrigger className="h-9 w-48">
              <SelectValue placeholder="Select season" />
            </SelectTrigger>
            <SelectContent>
              {seasons.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Button
              variant={tab === "announcements" ? "default" : "outline"}
              size="sm"
              onClick={() => setTab("announcements")}
            >
              <Megaphone className="h-3.5 w-3.5" /> Announcements
            </Button>
            <Button
              variant={tab === "events" ? "default" : "outline"}
              size="sm"
              onClick={() => setTab("events")}
            >
              <Plus className="h-3.5 w-3.5" /> Events
            </Button>
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
          </div>
        ) : tab === "announcements" ? (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button
                size="sm"
                onClick={() => {
                  setEditingAnn(null);
                  setShowAnnForm(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> New Announcement
              </Button>
            </div>
            {announcements.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">
                No announcements yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {announcements.map((a) => (
                  <li
                    key={a.id}
                    className="rounded-lg border border-border bg-card-2 p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {a.pinned && (
                            <Pin className="h-3.5 w-3.5 text-primary" />
                          )}
                          <span className="font-semibold text-foreground">
                            {a.title}
                          </span>
                          <Badge variant="outline" className="capitalize">
                            {a.publication_state}
                          </Badge>
                          {a.category && (
                            <Badge variant="secondary">{a.category}</Badge>
                          )}
                        </div>
                        {a.body && (
                          <p className="mt-1 line-clamp-2 text-xs text-muted">
                            {a.body}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingAnn(a);
                            setShowAnnForm(true);
                          }}
                          aria-label={`Edit ${a.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setDeleteTarget({
                              type: "announcement",
                              id: a.id,
                              title: a.title,
                            })
                          }
                          aria-label={`Delete ${a.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex justify-end">
              <Button
                size="sm"
                onClick={() => {
                  setEditingEvent(null);
                  setShowEventForm(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" /> New Event
              </Button>
            </div>
            {events.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">
                No events yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {events.map((e) => (
                  <li
                    key={e.id}
                    className="rounded-lg border border-border bg-card-2 p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-foreground">
                            {e.title}
                          </span>
                          <Badge variant="outline" className="capitalize">
                            {e.publication_state}
                          </Badge>
                          {e.event_type && (
                            <Badge variant="secondary">{e.event_type}</Badge>
                          )}
                        </div>
                        {e.scheduled_at && (
                          <p className="mt-1 text-xs text-muted">
                            {new Date(e.scheduled_at).toLocaleString()}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingEvent(e);
                            setShowEventForm(true);
                          }}
                          aria-label={`Edit ${e.title}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setDeleteTarget({
                              type: "event",
                              id: e.id,
                              title: e.title,
                            })
                          }
                          aria-label={`Delete ${e.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {showAnnForm && seasonId && (
        <AnnouncementFormDialog
          seasonId={seasonId}
          existing={editingAnn}
          onClose={() => setShowAnnForm(false)}
          onSaved={() => {
            setShowAnnForm(false);
            reload();
            invalidateAnnouncements();
          }}
        />
      )}

      {showEventForm && seasonId && (
        <EventFormDialog
          seasonId={seasonId}
          existing={editingEvent}
          onClose={() => setShowEventForm(false)}
          onSaved={() => {
            setShowEventForm(false);
            reload();
            invalidateAnnouncements();
          }}
        />
      )}

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{deleteTarget?.title}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The record will be permanently
              removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleteTarget) return;
                const fn =
                  deleteTarget.type === "announcement"
                    ? deleteAnnouncement
                    : deleteEvent;
                const { error } = await fn(deleteTarget.id);
                if (error) setError(error);
                setDeleteTarget(null);
                reload();
                invalidateAnnouncements();
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
