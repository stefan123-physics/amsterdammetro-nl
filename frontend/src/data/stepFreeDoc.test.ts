import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import accessibility from "./accessibility.json";

/**
 * docs/step-free-stations.md is the proof behind accessibility.json. Both are
 * edited by hand at every lift check; these tests catch the one forgotten.
 */
// Line endings normalised: a Windows checkout has CRLF.
const doc = readFileSync("../docs/step-free-stations.md", "utf8").replace(/\r\n/g, "\n");
const section = (title: string) => doc.split(`\n## ${title}\n`)[1].split("\n## ")[0];
const rows = (title: string) =>
  section(title)
    .split("\n")
    .filter((l) => l.startsWith("| "))
    .slice(1) // the header
    .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));

const stations = Object.entries(accessibility.stations).map(([name, e]) => ({
  name: name.replace(/^[^,]+, /, ""),
  stepFree: e.step_free === "yes",
  liftOut: "lift_out" in e && Boolean(e.lift_out),
  stops: [...e.gvb_stops].sort(),
}));

it("the table gives every station the state, lift fault and GVB pages the app uses", () => {
  const table = rows("Status per station").map(([name, status, why, page]) => ({
    name,
    stepFree: status.startsWith("✅"),
    liftOut: why.startsWith("lift out of service"),
    stops: [...page.matchAll(/\[(NL:[^\]]+)\]/g)].map((m) => m[1]).sort(),
  }));
  const byName = (a: { name: string }, b: { name: string }) => (a.name < b.name ? -1 : 1);
  expect(table.sort(byName)).toEqual(stations.sort(byName));
});

it("the summary counts and dates match the data", () => {
  const yes = stations.filter((s) => s.stepFree).length;
  expect(section("Status per station")).toContain(
    `lift check of **${accessibility.lift_check}**: ${yes} step-free, ${stations.length - yes} not.`,
  );
});

it("the newest check in the log is the one the app dates its lift faults by", () => {
  const dates = rows("Check log").filter(([, kind]) => /^(lift faults|full)/.test(kind)).map(([date]) => date);
  expect(dates[0]).toBe(accessibility.lift_check);
  expect(dates).toEqual([...dates].sort().reverse());
});
