import { describe, expect, it } from "vitest";
import { currentDistance, glideFrom } from "./animate";
import type { AnimatedTrain } from "./types";

const T0 = 1_800_000_000_000;

function train(distance_m: number, over: Partial<AnimatedTrain> = {}): AnimatedTrain {
  return {
    id: "a", line: "50", latitude: 0, longitude: 0, bearing: 0, distance_m, speed_m_s: 15,
    shape_id: "s", delay_s: 0, status: "moving", realtime: true, fetchedAt: T0,
    next_arrival_ts: T0 / 1000 + 600, ...over,
  };
}

/** Distances drawn every 100 ms from `from` seconds after T0. */
function drawn(t: AnimatedTrain, from: number, seconds: number): number[] {
  return Array.from({ length: seconds * 10 + 1 }, (_, i) => currentDistance(t, T0 + from * 1000 + i * 100));
}

describe("glideFrom", () => {
  // Five seconds on, the old position has the train at 1075.
  const NOW = T0 + 5000;
  const fresh = (d: number, over: Partial<AnimatedTrain> = {}) => train(d, { fetchedAt: NOW, ...over });
  const next = (d: number, over: Partial<AnimatedTrain> = {}) => glideFrom([train(1000)], [fresh(d, over)], NOW)[0];

  it("starts exactly where the train was drawn, and ends where the data has it", () => {
    for (const d of [775, 1000, 1200, 1900]) {
      const t = next(d);
      expect(currentDistance(t, NOW), `${d}`).toBeCloseTo(1075, 6);
      expect(currentDistance(t, NOW + 25_000), `${d}`).toBeCloseTo(d + 25 * 15, 6);
    }
  });

  it("never moves in jumps, neither ahead nor back", () => {
    for (const d of [600, 1000, 1200, 2500]) {
      const at = drawn(next(d), 5, 25);
      const steps = at.slice(1).map((x, i) => Math.abs(x - at[i]));
      // 100 ms at its own 15 m/s and at most 70 m/s of catching up.
      expect(Math.max(...steps), `${d}`).toBeLessThanOrEqual(8.5 + 1e-6);
    }
  });

  it("slows a train that was drawn too far ahead, instead of reversing it", () => {
    const at = drawn(next(900), 5, 20);
    expect(at.every((x, i) => i === 0 || x >= at[i - 1])).toBe(true);
    // Even while new data keeps coming every five seconds.
    const again = glideFrom([next(900)], [train(975, { fetchedAt: T0 + 10_000 })], T0 + 10_000)[0];
    const later = drawn(again, 10, 10);
    expect(later[0]).toBeCloseTo(currentDistance(next(900), T0 + 10_000), 6);
    expect(later.every((x, i) => i === 0 || x >= later[i - 1])).toBe(true);
  });

  it("brings a train standing at a platform back within 20 seconds", () => {
    const t = next(1000, { status: "dwelling", speed_m_s: 0 });
    expect(currentDistance(t, NOW + 20_000)).toBe(1000);
  });

  it("does not glide where there is nothing to glide from", () => {
    const f = fresh(1200);
    expect(glideFrom([], [f], NOW)[0].glide).toBeUndefined(); // new on the map
    expect(next(1200, { shape_id: "other" }).glide).toBeUndefined(); // another route
    expect(next(5000).glide).toBeUndefined(); // a different place altogether
    expect(next(1076).glide).toBeUndefined(); // too small to see
    expect(glideFrom([train(1000)], [train(1300, { fetchedAt: T0 + 60_000 })], T0 + 60_000)[0].glide).toBeUndefined(); // tab was away
  });
});
