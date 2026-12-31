import { afterEach, beforeEach, expect, it } from "vitest";
import { keepViewInBackground, loadView, type View } from "./mapView";
import { putBack } from "./tabMemory";
import { loadTrip, saveTrip } from "./travel/storage";

const ZUID: View = { longitude: 4.873, latitude: 52.339, zoom: 15.4, pitch: 58, bearing: 18 };
const TRIP = { from: "Amsterdam, Noord", to: "Amsterdam, Rokin", tab: "plannen" };
const NO_TRIP = { from: null, to: null, tab: null };
let stop = () => {};

const visibility = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
};
/** The browser itself was closed: sessionStorage is empty, history is not. */
const reopenAfterBrowserClosed = () => {
  sessionStorage.clear();
  putBack();
};

beforeEach(() => {
  window.history.replaceState({ travel: true }, "", "/");
  stop = keepViewInBackground(() => ZUID);
});
afterEach(() => {
  stop();
  Reflect.deleteProperty(document, "visibilityState");
  window.history.replaceState({}, "", "/");
});

it("brings back the trip and the place on the map after the browser was closed", () => {
  saveTrip(TRIP);
  visibility("hidden");
  reopenAfterBrowserClosed();
  expect(loadTrip()).toEqual(TRIP);
  expect(loadView()).toEqual(ZUID);
  expect(window.history.state).toEqual({ travel: true }); // the copy is gone, the rest stays
});

it("does so too when the page got a goodbye while in the background", () => {
  visibility("hidden");
  window.dispatchEvent(new Event("pagehide"));
  reopenAfterBrowserClosed();
  expect(loadView()).toEqual(ZUID);
});

it("plays the opening zoom after coming back and refreshing", () => {
  saveTrip(TRIP);
  visibility("hidden");
  visibility("visible");
  expect(window.history.state).toEqual({ travel: true });
  window.dispatchEvent(new Event("pagehide"));
  visibility("hidden");
  putBack();
  expect(loadView()).toBeNull();
  expect(loadTrip()).toEqual(TRIP);
});

it("does not overwrite a trip the tab still has", () => {
  saveTrip({ ...TRIP, to: "Amsterdam, Zuid" });
  visibility("hidden");
  saveTrip(TRIP);
  putBack();
  expect(loadTrip()).toEqual(TRIP);
});

it("starts empty when there is nothing to bring back, or something odd", () => {
  reopenAfterBrowserClosed();
  expect(loadTrip()).toEqual(NO_TRIP);
  window.history.replaceState({ metroKept: { "metro-live:trip": 5, "metro-live:map-view": "not json" } }, "");
  reopenAfterBrowserClosed();
  expect(loadTrip()).toEqual(NO_TRIP);
  expect(loadView()).toBeNull();
});
