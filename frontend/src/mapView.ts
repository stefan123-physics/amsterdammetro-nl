/** Where the visitor left the map, kept for this tab. A phone clears a page
 *  it put in the background from memory and loads it again on return: the map
 *  then opens in the same place instead of playing the opening zoom. */
export type View = { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number };

const KEY = "metro-live:map-view";

const LIMITS: Record<keyof View, [number, number]> = {
  longitude: [-180, 180],
  latitude: [-85, 85],
  zoom: [0, 24],
  pitch: [0, 85],
  bearing: [-360, 360],
};

export function loadView(): View | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<View> | null;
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

/** Keep the view whenever the page goes to the background or away. That is
 *  the last moment a phone promises: a page it clears later gets no warning.
 *  `get` returns null while there is nothing worth keeping. Returns the stop. */
export function keepViewOnLeave(get: () => View | null): () => void {
  const save = () => {
    const view = get();
    if (!view) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(view));
    } catch {
      /* storage unavailable: the map opens with the zoom, as before */
    }
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") save();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", save);
  return () => {
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", save);
  };
}
