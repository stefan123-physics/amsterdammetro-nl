/** The planned trip and the place on the map live in sessionStorage. An iPhone
 *  short of memory can close the whole browser, and then opens the tab again
 *  with an empty sessionStorage. What a browser does bring back with a tab is
 *  its history, so while the page is in the background a copy waits there.
 *  Back in view the copy goes: a refresh, a new tab and a duplicated tab all
 *  start as usual.
 *
 *  Import this before reading either key: a copy left by a closed browser is
 *  put back when this module loads. */
export const TRIP_KEY = "metro-live:trip";
export const VIEW_KEY = "metro-live:map-view";
const KEYS = [TRIP_KEY, VIEW_KEY];
const STATE = "metroKept";

type Copy = Record<string, string>;

function setCopy(copy: Copy | null) {
  const { [STATE]: old, ...rest } = (window.history.state ?? {}) as Record<string, unknown>;
  if (!copy && old === undefined) return;
  window.history.replaceState(copy ? { ...rest, [STATE]: copy } : rest, "");
}

export function putBack(): void {
  try {
    const copy = (window.history.state as Record<string, unknown> | null)?.[STATE] as Copy | undefined;
    if (!copy) return;
    setCopy(null);
    for (const key of KEYS) {
      if (typeof copy[key] === "string" && sessionStorage.getItem(key) === null) sessionStorage.setItem(key, copy[key]);
    }
  } catch {
    /* storage or history unavailable: the page starts as usual */
  }
}

function onVisibility() {
  try {
    if (document.visibilityState !== "hidden") return setCopy(null);
    const copy: Copy = {};
    for (const key of KEYS) {
      const value = sessionStorage.getItem(key);
      if (value !== null) copy[key] = value;
    }
    setCopy(Object.keys(copy).length ? copy : null);
  } catch {
    /* as above */
  }
}

putBack();
// On the window: after the map's own listener on the document, which first
// puts its view in sessionStorage.
window.addEventListener("visibilitychange", onVisibility);
