import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepViewOnLeave, loadView, type View } from "./mapView";

const KEY = "metro-live:map-view";
const ZUID: View = { longitude: 4.873, latitude: 52.339, zoom: 15.4, pitch: 58, bearing: 18 };
let stop = () => {};

const visibility = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
};

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  stop();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "visibilityState");
});

it("comes back to the view the page was left on", () => {
  let view = { ...ZUID, zoom: 12 };
  stop = keepViewOnLeave(() => view);
  view = ZUID;
  visibility("hidden");
  expect(loadView()).toEqual(ZUID);
});

it("keeps it on the way out of the page too, and not when coming back", () => {
  stop = keepViewOnLeave(() => ZUID);
  visibility("visible");
  expect(loadView()).toBeNull();
  window.dispatchEvent(new Event("pagehide"));
  expect(loadView()).toEqual(ZUID);
});

it("keeps nothing while there is no view yet", () => {
  stop = keepViewOnLeave(() => null);
  visibility("hidden");
  expect(sessionStorage.getItem(KEY)).toBeNull();
});

it.each([
  "not json",
  "null",
  "{}",
  JSON.stringify({ ...ZUID, latitude: "52" }),
  JSON.stringify({ ...ZUID, latitude: 152 }),
  JSON.stringify({ ...ZUID, zoom: null }),
])("ignores a damaged view: %s", (raw) => {
  sessionStorage.setItem(KEY, raw);
  expect(loadView()).toBeNull();
});

it("works without storage", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  stop = keepViewOnLeave(() => ZUID);
  expect(() => visibility("hidden")).not.toThrow();
  expect(loadView()).toBeNull();
});
