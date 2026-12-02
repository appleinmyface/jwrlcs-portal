import type { PublishedHonors as Record } from "@/lib/league/publishedHonors";
export function PublishedHonors({ honors: h }: { honors: Record }) {
  return (
    <section
      aria-label="Official season honors"
      className="space-y-4 rounded-lg border border-border bg-card-grad p-5"
    >
      <h2 className="text-display text-xl font-bold">Official season honors</h2>
      <p className="text-sm text-secondary">
        Approved {new Date(h.approvedAt).toISOString().slice(0, 10)} · Scoring
        version {h.version}
      </p>
      <dl className="grid gap-3 sm:grid-cols-2">
        {h.awards.map((a) => (
          <div key={a.name}>
            <dt className="font-semibold">{a.name}</dt>
            <dd>
              {a.recipients.map((p) => p.name).join(", ") || "Not awarded"}
            </dd>
          </div>
        ))}
      </dl>
      {[
        ["First Team All-JWRLCS", 0, 5],
        ["Second Team All-JWRLCS", 5, 10],
        ["Additional All-Stars", 10, 20],
      ].map(([title, start, end]) => (
        <div key={title}>
          <h3 className="font-semibold">{title}</h3>
          <p>
            {h.allStars
              .slice(Number(start), Number(end))
              .map((p) => p.name)
              .join(", ") || "Unfilled"}
          </p>
        </div>
      ))}
      <p>
        Exhibition captains:{" "}
        {h.captains
          .map((c) => "Group " + c.group + " — " + c.player.name)
          .join(" · ") || "Unfilled"}
      </p>
    </section>
  );
}
