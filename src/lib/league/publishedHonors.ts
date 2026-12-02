/** Only staff-reviewed final records checked into this directory are public.
 * The read-only season:check export is a different format and cannot finalize a season. */
export type HonorIdentity = { id: string; name: string };
export type PublishedHonors = {
  format: "jwrlcs-final-honors-v1";
  seasonId: string;
  version: string;
  approvedAt: string;
  reviewSha256: string;
  awards: { name: string; recipients: HonorIdentity[] }[];
  allStars: (HonorIdentity & { position: number })[];
  captains: { group: "A" | "B"; player: HonorIdentity }[];
};
const records = import.meta.glob<unknown>(
  "../../data/awards/finalized/*.json",
  { eager: true, import: "default" },
);
export function readPublishedHonors(
  seasonId: string,
  entries: unknown[] = Object.values(records),
): PublishedHonors | null {
  const identity = (r: HonorIdentity) =>
    r &&
    typeof r.id === "string" &&
    !!r.id &&
    typeof r.name === "string" &&
    !!r.name;
  const matches = entries.filter((v): v is PublishedHonors => {
    const h = v as PublishedHonors;
    if (
      !h ||
      h.seasonId !== seasonId ||
      h.format !== "jwrlcs-final-honors-v1" ||
      !h.version ||
      !Number.isFinite(Date.parse(h.approvedAt)) ||
      !/^[a-f0-9]{64}$/.test(h.reviewSha256) ||
      !Array.isArray(h.awards) ||
      !h.awards.length ||
      !h.awards.every(
        (a) =>
          a &&
          a.name &&
          Array.isArray(a.recipients) &&
          a.recipients.every(identity),
      ) ||
      !Array.isArray(h.allStars) ||
      h.allStars.length > 20 ||
      !Array.isArray(h.captains)
    )
      return false;
    const ids = new Set(h.allStars.map((r) => r?.id));
    return (
      ids.size === h.allStars.length &&
      h.allStars.every((r, i) => identity(r) && r.position === i + 1) &&
      new Set(h.captains.map((c) => c?.group)).size === h.captains.length &&
      h.captains.every(
        (c) =>
          c &&
          ["A", "B"].includes(c.group) &&
          identity(c.player) &&
          ids.has(c.player.id),
      )
    );
  });
  return matches.length === 1 ? matches[0] : null;
}
