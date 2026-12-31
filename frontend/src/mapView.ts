import { VIEW_KEY } from "./tabMemory";

/** Where the map was, for a tab the browser cleared from memory in the
 *  background and loads again on return: that one opens in the same place.
 *  Every other load, a refresh included, plays the opening zoom.
 *
 *  Only Chrome says that it cleared a tab, so it is told from the goodbye: a
 *  page the visitor refreshes or leaves gets a "pagehide", a page cleared in
 *  the background gets nothing. The view is kept while the page is in the
 *  background and dropped at a pagehide or on return, so a view still there
 *  at a load means the tab was cleared. */
export type View = { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number };

const KEY = VIEW_KEY;

const LIMITS: Record<keyof View, [number, number]> = {
  longitude: [-180, 180],
  latitude: [-85, 85],
  zoom: [0, 24],
  pitch: [0, 85],
  bearing: [-360, 360],
};

function drop() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: nothing was kept */
  }
}

/** The kept view, once: a refresh after this plays the zoom again. */
export function loadView(): View | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    drop();
    const v = JSON.parse(raw ?? "null") as Partial<View> | null;
    if (!v) return null;
    const keys = Object.keys(LIMITS) as (keyof View)[];
    // Anything odd counts as nothing kept: MapLibre throws on a bad position.
    const ok = keys.every((k) => {
      const n = v[k];
      return typeof n === "number" && n >= LIMITS[k][0] && n <= LIMITS[k][1];
    });
    if (!ok) return null;
    const { longitude, latitude, zoom, pitch, bearing } = v as View;
    return { longitude, latitude, zoom, pitch, bearing };
  } catch {
    return null;
  }
}

/** Keep the view while the page is in the background; see above. `get`
 *  returns null while there is nothing worth keeping. Returns the stop. */
export function keepViewInBackground(get: () => View | null): () => void {
  // Leaving also hides the page, after its pagehide: that is no background.
  let leaving = false;
  const onVisibility = () => {
    if (document.visibilityState !== "hidden") return drop();
    const view = leaving ? null : get();
    if (!view) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(view));
    } catch {
      /* storage unavailable: the map opens with the zoom */
    }
  };
  const onLeave = () => {
    leaving = true;
    drop();
  };
  // Back with the browser's back button: the same page, still loaded.
  const onShow = () => {
    leaving = false;
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onLeave);
  window.addEventListener("pageshow", onShow);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onLeave);
    window.removeEventListener("pageshow", onShow);
  };
}
