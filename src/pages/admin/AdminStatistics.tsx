import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/admin/AdminLayout";
import {
  fetchSeasonsForSchedule,
  fetchStatMatches,
  type AdminSeason,
  type StatMatchBrief,
  type AdminGameBrief,
} from "@/lib/supabase/statistics";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, BarChart3 } from "lucide-react";
import { GameBrowser } from "@/components/admin/GameBrowser";
import { GameStatsDialog } from "@/components/admin/GameStatsDialog";

export default function AdminStatistics() {
  const [seasons, setSeasons] = useState<AdminSeason[]>([]);
  const [seasonId, setSeasonId] = useState("");
  const [matches, setMatches] = useState<StatMatchBrief[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [selectedGame, setSelectedGame] = useState<AdminGameBrief | null>(null);

  useEffect(() => {
    (async () => {
      const { seasons, error } = await fetchSeasonsForSchedule();
      if (error) setError(error);
      setSeasons(seasons);
      if (seasons.length > 0) {
        const s8 = seasons.find((s) => s.season_number === 8) ?? seasons[0];
        setSeasonId(s8.id);
      }
    })();
  }, []);

  const refresh = useCallback(async () => {
    if (!seasonId) return;
    setLoading(true);
    setError(null);
    const { matches, error } = await fetchStatMatches(seasonId);
    if (error) setError(error);
    setMatches(matches);
    setLoading(false);
  }, [seasonId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AdminLayout title="Game Statistics">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-display text-2xl font-bold text-foreground">
              Game Statistics
            </h2>
            <p className="text-sm text-muted">
              Enter per-player statistics for individual games. The displayed
              game score is authoritative — player goals are not used to
              calculate the winner.
            </p>
          </div>
          {seasons.length > 0 && (
            <Select value={seasonId} onValueChange={setSeasonId}>
              <SelectTrigger
                className="w-full sm:w-56"
                aria-label="Select season"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {seasons.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading matches…
          </div>
        ) : matches.length === 0 ? (
          <Card className="border-border bg-card-grad card-edge">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <BarChart3
                className="mb-2 h-8 w-8 text-muted"
                aria-hidden="true"
              />
              <p className="text-sm text-muted">
                No matches with games found. Enter match results first to create
                games, then add player statistics here.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="stat-match">Select Match</Label>
              <Select
                value={selectedMatchId}
                onValueChange={(v) => {
                  setSelectedMatchId(v);
                  setSelectedGame(null);
                }}
              >
                <SelectTrigger id="stat-match" className="w-full sm:w-80">
                  <SelectValue placeholder="Select a match…" />
                </SelectTrigger>
                <SelectContent>
                  {matches.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.match_code} ({m.phase.replace("_", " ")})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedMatchId && (
              <GameBrowser
                matchId={selectedMatchId}
                selectedGame={selectedGame}
                onSelectGame={setSelectedGame}
              />
            )}
          </div>
        )}
      </div>

      {selectedGame && selectedMatchId && (
        <GameStatsDialog
          key={selectedGame.id}
          game={selectedGame}
          onClose={() => setSelectedGame(null)}
        />
      )}
    </AdminLayout>
  );
}
