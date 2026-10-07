import { useCallback, useEffect, useState } from "react";
import {
  fetchGamesForMatch,
  type AdminGameBrief,
} from "@/lib/supabase/statistics";
import type { PublicationState } from "@/lib/supabase/teams";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";

const pubClass = (s: PublicationState) =>
  s === "published"
    ? "border-success/30 bg-success/10 text-success"
    : s === "unpublished"
      ? "border-warning/30 bg-warning/10 text-warning"
      : "border-border bg-muted/30 text-muted";

export function GameBrowser({
  matchId,
  selectedGame,
  onSelectGame,
}: {
  matchId: string;
  selectedGame: AdminGameBrief | null;
  onSelectGame: (g: AdminGameBrief) => void;
}) {
  const [games, setGames] = useState<AdminGameBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { games, error } = await fetchGamesForMatch(matchId);
    if (error) setError(error);
    setGames(games);
    setLoading(false);
  }, [matchId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading)
    return (
      <div className="flex items-center justify-center py-8 text-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading games…
      </div>
    );
  if (error)
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  if (games.length === 0)
    return (
      <Card className="border-border bg-card-grad card-edge">
        <CardContent className="py-8 text-center text-sm text-muted">
          This match has no games yet. Add games in Match Results first.
        </CardContent>
      </Card>
    );

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {games.map((g) => (
        <button
          key={g.id}
          type="button"
          onClick={() => onSelectGame(g)}
          className={`rounded-lg border bg-card-grad p-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded ${
            selectedGame?.id === g.id
              ? "border-primary/50 glow-cyan"
              : "border-border hover:border-primary/40"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-xs text-foreground">
              Game {g.game_number}
            </p>
            <span
              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase ${pubClass(g.publication_state)}`}
            >
              {g.publication_state}
            </span>
          </div>
          <p className="mt-2 text-sm font-semibold text-foreground">
            {g.blue_score ?? 0} – {g.orange_score ?? 0}
          </p>
          <p className="text-xs text-muted">
            {g.status.replace("_", " ")}
            {g.winner_season_team_id ? " · decided" : ""}
          </p>
        </button>
      ))}
    </div>
  );
}
