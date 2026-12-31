type Entry = { step_free: string; lift_out?: boolean };

/** GVB's pages called these "niet rolstoelvriendelijk" until December 2026. */
const NOT_STEP_FREE = [
  "Amsterdam, Europaplein",
  "Amsterdam, Gaasperplas",
  "Amsterdam, Gein",
  "Amsterdam, Isolatorweg",
  "Amsterdam, Reigersbos",
  "Amsterdam, Spaklerweg",
  "Amsterdam, Station Bijlmer ArenA",
  "Amsterdam, Strandvliet",
];
const LIFT_OUT = "Amsterdam, Overamstel";

/**
 * accessibility.json with fixed states: the stations above not step-free,
 * Overamstel's lift out, every other one step-free. The real states change
 * with the weekly and monthly checks, and one day no station may be "no".
 */
export function pinnedAccess<T extends { stations: object }>(real: T): T {
  const stations = Object.fromEntries(
    Object.entries(real.stations as Record<string, Entry>).map(([name, entry]) => {
      if (name === LIFT_OUT) return [name, { ...entry, step_free: "no", lift_out: true }];
      return [name, { ...entry, lift_out: false, step_free: NOT_STEP_FREE.includes(name) ? "no" : "yes" }];
    }),
  );
  return { ...real, stations };
}
