import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { linesAt } from "./network";

/** The notices set by hand (docs/service-notices.md). The backend's tests
 *  check their form; the stations are known here. */
const { notices } = JSON.parse(readFileSync("../backend/app/notices.json", "utf8")) as {
  notices: { id: string; lines: string[]; stations: string[] }[];
};

it("hand-set notices name real stations, on the lines they are about", () => {
  // A misspelt station makes the notice miss that station's card, silently.
  const wrong = notices.flatMap((n) =>
    n.stations.filter((s) => !linesAt(s).some((l) => n.lines.includes(l))).map((s) => `${n.id}: ${s}`),
  );
  expect(wrong).toEqual([]);
});
