import { describe, expect, it } from "vitest";
import raw from "./first-last.json";
import { TIMETABLE, firstLastAt, firstLastPerLine, kindOfDay } from "./firstLast";
import { STATION_NAMES, directionsFrom } from "./network";

// Within the timetable whatever the day the tests run.
const NOW = Date.parse(`${TIMETABLE.made}T12:00:00Z`);

describe("first and last metro", () => {
  it("knows every direction of every station, and no other", () => {
    for (const name of STATION_NAMES) {
      const expected = directionsFrom(name).map((d) => `${d.line} ${d.terminus}`);
      expect(firstLastAt(name, NOW).map((r) => `${r.line} ${r.to}`), name).toEqual(expected);
      expect(raw.stations[name as keyof typeof raw.stations], name).toHaveLength(expected.length);
    }
  });

  it("starts in the morning and ends around midnight, every kind of day", () => {
    for (const name of STATION_NAMES) {
      for (const r of firstLastAt(name, NOW)) {
        for (const [first, last] of [r.weekday, r.saturday, r.sunday]) {
          expect(first, `${name} ${r.line}`).toMatch(/^[5-8]:\d\d$/);
          expect(last, `${name} ${r.line}`).toMatch(/^(2[23]|[01]):\d\d$/);
        }
      }
    }
  });

  it("knows the kind of a service day, wherever the visitor is", () => {
    expect(["20270101", "20270102", "20270103", "20270104"].map(kindOfDay)).toEqual(["weekday", "saturday", "sunday", "weekday"]);
  });

  it("gives each line both ways, from its termini", () => {
    const rows = firstLastPerLine(NOW);
    expect(rows).toHaveLength(10);
    for (const r of rows) expect(r.from).not.toBe(r.to);
  });

  it("shows times up to the timetable's last day, and none after it", () => {
    const last = `${TIMETABLE.validUntil}T12:00:00Z`;
    expect(firstLastAt("Amsterdam, Rokin", Date.parse(last))).toHaveLength(2);
    expect(firstLastAt("Amsterdam, Rokin", Date.parse(last) + 86_400_000)).toEqual([]);
    expect(firstLastPerLine(Date.parse(last) + 86_400_000)).toEqual([]);
  });
});
