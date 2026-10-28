/**
 * MatchupStorylines — up to three compact factual observations with a leading
 * label, using actual team names (never Home/Away). Includes sample/coverage
 * qualifications where relevant. No tactical claims, momentum, or causal
 * conclusions.
 */
import type { MatchupNote } from "@/lib/league/matchPredictor";

export function MatchupStorylines({ notes }: { notes: MatchupNote[] }) {
  return (
    <section className="rounded-xl border border-border bg-card-grad card-edge p-4">
      <h3 className="mb-3 text-section-title text-foreground">
        Matchup Storylines
      </h3>
      <ul className="space-y-2.5">
        {notes.map((n, i) => (
          <li key={i} className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
            <span className="shrink-0 text-xs font-bold uppercase tracking-wide text-primary">
              {n.lead}
            </span>
            <span className="text-sm text-secondary">{n.text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-muted">
        Factual observations from published season statistics. Not tactical
        conclusions about positioning, possession, or rotations.
      </p>
    </section>
  );
}
