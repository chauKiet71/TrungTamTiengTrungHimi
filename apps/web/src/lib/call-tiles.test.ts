/**
 * [VI] Test chọn ô video. / [EN] Video tile picker tests.
 * @req 10
 */
import { describe, expect, it } from "vitest";
import { orderTiles, videoIdentities, type TileCandidate } from "./call-tiles";

const person = (identity: string, extra: Partial<TileCandidate> = {}): TileCandidate => ({
  identity,
  isLocal: false,
  isHost: false,
  sharingScreen: false,
  lastSpokeAt: 0,
  joinOrder: Number(identity.replace(/\D/g, "")) || 0,
  ...extra,
});

describe("Chọn ô video / Video tiles", () => {
  it("caps video at 9 tiles out of a 30-student class", () => {
    const people = Array.from({ length: 31 }, (_, i) => person(`p${String(i)}`));
    const picked = videoIdentities(people);
    expect(picked.size).toBe(9);
    expect(picked.has("p0")).toBe(true);
    expect(picked.has("p9")).toBe(false);
  });

  it("puts screen sharers, yourself, the teacher and speakers first", () => {
    const ordered = orderTiles([
      person("p1"),
      person("p2", { lastSpokeAt: 100 }),
      person("p3", { isHost: true }),
      person("p4", { isLocal: true }),
      person("p5", { sharingScreen: true }),
      person("p6", { lastSpokeAt: 200 }),
    ]).map((c) => c.identity);
    expect(ordered).toEqual(["p5", "p4", "p3", "p6", "p2", "p1"]);
  });

  it("brings a late speaker into view", () => {
    const people = Array.from({ length: 12 }, (_, i) => person(`p${String(i)}`));
    people[11] = person("p11", { lastSpokeAt: 5 });
    expect(videoIdentities(people).has("p11")).toBe(true);
  });
});
