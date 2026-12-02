import { expect, it } from "vitest";
import {
  readPublishedHonors,
  type PublishedHonors,
} from "@/lib/league/publishedHonors";
const p = { id: "player", name: "Player at finalization" };
const record: PublishedHonors = {
  format: "jwrlcs-final-honors-v1",
  seasonId: "s8",
  version: "rules",
  approvedAt: "2026-12-01T05:00:00Z",
  reviewSha256: "b".repeat(64),
  awards: [{ name: "MVP", recipients: [p] }],
  allStars: [{ ...p, position: 1 }],
  captains: [{ group: "A", player: p }],
};
it("uses an approved, unambiguous season record without a scorer or live player lookup", () => {
  expect(readPublishedHonors("s8", [record])).toEqual(record);
  expect(readPublishedHonors("s7", [record])).toBeNull();
  expect(readPublishedHonors("s8", [record, record])).toBeNull();
});
it("does not turn a review export, duplicate All-Star or nonselected captain into official honors", () => {
  expect(
    readPublishedHonors("s8", [
      { ...record, format: "jwrlcs-awards-review-v1" },
    ]),
  ).toBeNull();
  expect(
    readPublishedHonors("s8", [
      { ...record, allStars: [...record.allStars, { ...p, position: 2 }] },
    ]),
  ).toBeNull();
  expect(
    readPublishedHonors("s8", [
      { ...record, captains: [{ group: "A", player: { ...p, id: "other" } }] },
    ]),
  ).toBeNull();
});
