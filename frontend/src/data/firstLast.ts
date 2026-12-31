import data from "./first-last.json" with { type: "json" };
import { METRO_LINES, directionsFrom } from "./network.ts";

/** First and last scheduled departure, as clock times ("6:04", "0:42"). A
 *  last metro after midnight belongs to the evening before. */
export type FirstLast = readonly [first: string, last: string];

export interface FirstLastRow {
  line: string;
  /** The terminus, by its GTFS name. */
  to: string;
  weekday: FirstLast;
  saturday: FirstLast;
  sunday: FirstLast;
}

/** When backend/make_first_last.py read the timetable, and its last day. */
export const TIMETABLE = { made: data.made, validUntil: data.valid_until } as const;

const STATIONS = data.stations as unknown as Record<string, FirstLastRow[] | undefined>;

const DAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit" });

/** YYYY-MM-DD in Amsterdam, put together from its parts: how a browser
 *  orders a date for a language has changed between versions. */
function dayOf(ms: number): string {
  const parts = DAY.formatToParts(ms);
  return ["year", "month", "day"].map((type) => parts.find((p) => p.type === type)!.value).join("-");
}

/** The kind of day of a service day as the API gives it ("20270102"). */
export function kindOfDay(yyyymmdd: string): "weekday" | "saturday" | "sunday" {
  const [y, m, d] = [yyyymmdd.slice(0, 4), yyyymmdd.slice(4, 6), yyyymmdd.slice(6)].map(Number);
  const n = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return n === 0 ? "sunday" : n === 6 ? "saturday" : "weekday";
}

/**
 * The first and last metro from a station, per direction, in the same order
 * as directionsFrom(). Empty once the timetable has run out: no times are
 * better than old ones.
 */
export function firstLastAt(station: string, nowMs = Date.now()): FirstLastRow[] {
  if (dayOf(nowMs) > TIMETABLE.validUntil) return [];
  const rows = STATIONS[station] ?? [];
  return directionsFrom(station).flatMap(({ line, terminus }) => rows.find((r) => r.line === line && r.to === terminus) ?? []);
}

/** Each line both ways, from the terminus it starts at. */
export function firstLastPerLine(nowMs = Date.now()): (FirstLastRow & { from: string })[] {
  return METRO_LINES.flatMap(({ line, stations }) =>
    [stations[0], stations[stations.length - 1]].flatMap((from) =>
      firstLastAt(from, nowMs).filter((r) => r.line === line).map((r) => ({ ...r, from })),
    ),
  );
}
