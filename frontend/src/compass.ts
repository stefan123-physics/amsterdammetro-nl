import type { Map as MapLibreMap } from "maplibre-gl";

export interface Tilt {
  pitch: number;
  bearing: number;
}

export interface Compass {
  /** Where a click on the compass is still taking the map. Any other camera
   *  move that starts meanwhile (following a train) must carry it along, or
   *  it cuts the turn off halfway. */
  heading: () => Tilt | null;
  /** The next click tilts the map rather than flattening it. */
  willTilt: () => boolean;
  /** Another flight takes the camera over: drop the turn. */
  release: () => void;
  remove: () => void;
}

/** How long after a press was handled its second click may still come. */
const ECHO_MS = 700;

const FLAT: Tilt = { pitch: 0, bearing: 0 };
const near = (a: Tilt, b: Tilt) => Math.abs(a.pitch - b.pitch) < 1 && Math.abs(a.bearing - b.bearing) < 1;

/**
 * Makes MapLibre's compass button go both ways. Its own click only flattens
 * the map (from above, north up); once flat it did nothing, and on a phone
 * tilting back takes a two-finger drag few people know. The next click now
 * returns to the tilt and rotation from before, or to `usual` if the map has
 * been flat all along. Dragging the button to rotate still works.
 *
 * On a touchscreen one tap arrives as two clicks: MapLibre calls
 * `button.click()` when the finger lifts, and the browser then sends its own.
 * Flattening twice was harmless; going there and back is not, so one press
 * counts once. And a fingertip always slides a little, which MapLibre
 * takes as turning the map: what a tap means is settled when it lands.
 */
export function twoWayCompass(map: MapLibreMap, usual: Tilt, onChange: () => void): Compass {
  let before = usual;
  let heading: Tilt | null = null;
  const now = (): Tilt => ({ pitch: map.getPitch(), bearing: map.getBearing() });
  const willTilt = () => near(heading ?? now(), FLAT);

  const onCompass = (e: Event) => Boolean((e.target as Element).closest?.(".maplibregl-ctrl-compass"));
  let pressed: { tilt: boolean; from: Tilt; turning: boolean } | null = null;
  /** When the last press was acted on; a new press clears it. */
  let handledAt = -Infinity;
  const press = (e: Event) => {
    pressed = onCompass(e) ? { tilt: willTilt(), from: now(), turning: heading !== null } : null;
    handledAt = -Infinity;
  };

  const click = (e: Event) => {
    if (!onCompass(e)) return;
    e.stopPropagation(); // before MapLibre's own handler, which only flattens
    if (e.timeStamp - handledAt < ECHO_MS) return;
    if (pressed) handledAt = e.timeStamp;
    // No press before it: the keyboard, or a screen reader.
    const { tilt, from, turning } = pressed ?? { tilt: willTilt(), from: now(), turning: heading !== null };
    pressed = null;
    // Halfway back to the tilted view, `before` is still the one to keep.
    if (!tilt && !turning) before = from;
    const to = tilt ? before : FLAT;
    // Not `essential`: MapLibre then jumps for visitors who want less motion.
    // Set after: starting a move first ends the one before it (moveend).
    map.easeTo({ ...to, duration: 1000 });
    heading = near(now(), to) ? null : to;
    onChange();
  };
  const settle = () => {
    if (heading && near(now(), heading)) heading = null;
    onChange();
  };
  // The visitor's own hand on the map ends the turn where it is.
  const taken = (e: { originalEvent?: unknown }) => {
    if (e.originalEvent) heading = null;
  };

  const container = map.getContainer();
  container.addEventListener("pointerdown", press, true);
  container.addEventListener("click", click, true);
  map.on("moveend", settle);
  map.on("dragstart", taken);
  map.on("rotatestart", taken);
  map.on("pitchstart", taken);
  return {
    heading: () => heading,
    willTilt,
    release: () => {
      heading = null;
    },
    remove: () => {
      container.removeEventListener("pointerdown", press, true);
      container.removeEventListener("click", click, true);
      map.off("moveend", settle);
      map.off("dragstart", taken);
      map.off("rotatestart", taken);
      map.off("pitchstart", taken);
    },
  };
}
