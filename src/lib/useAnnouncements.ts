/**
 * useAnnouncements — optional React Query loader for published announcements
 * and season events. Fails open: any error returns empty lists so the
 * dashboard never breaks. The query is keyed by season id.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { loadAnnouncementsAndEvents } from "@/lib/supabase/announcements";

export const ANNOUNCEMENTS_KEY = "jwrlcs-announcements";

export function useAnnouncements(seasonId: string | null) {
  return useQuery({
    queryKey: [ANNOUNCEMENTS_KEY, seasonId ?? "none"],
    queryFn: () => loadAnnouncementsAndEvents(seasonId),
    staleTime: 60 * 1000,
    enabled: !!seasonId,
  });
}

/**
 * Invalidate all announcement/event queries so admin mutations refresh the
 * public dashboard. Intended for use inside React components (uses the shared
 * QueryClient from context).
 */
export function useInvalidateAnnouncements() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [ANNOUNCEMENTS_KEY] });
}
