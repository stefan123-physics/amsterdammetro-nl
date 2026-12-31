import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { keepViewInBackground, loadView, type View } from "./mapView";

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

it("comes back to the view when the browser cleared the page in the background", () => {
  let view = { ...ZUID, zoom: 12 };
  stop = keepViewInBackground(() => view);
  view = ZUID;
  visibility("hidden"); // and no goodbye after it
  expect(loadView()).toEqual(ZUID);
});

it("plays the opening zoom after a refresh", () => {
  stop = keepViewInBackground(() => ZUID);
  // What a browser sends when the visitor refreshes or leaves, in this order.
  window.dispatchEvent(new Event("pagehide"));
  visibility("hidden");
  expect(loadView()).toBeNull();
});

it("does so too when the page was in the background before", () => {
  stop = keepViewInBackground(() => ZUID);
  visibility("hidden");
  visibility("visible");
  expect(sessionStorage.getItem(KEY)).toBeNull();
});

it("does so too for a tab closed or refreshed while in the background", () => {
  stop = keepViewInBackground(() => ZUID);
  visibility("hidden");
  window.dispatchEvent(new Event("pagehide"));
  expect(loadView()).toBeNull();
});

it("gives the view back only once: a refresh after it plays the zoom", () => {
  stop = keepViewInBackground(() => ZUID);
  visibility("hidden");
  expect(loadView()).toEqual(ZUID);
  expect(loadView()).toBeNull();
});

it("keeps the view again after the back button", () => {
  stop = keepViewInBackground(() => ZUID);
  window.dispatchEvent(new Event("pagehide"));
  visibility("hidden");
  window.dispatchEvent(new Event("pageshow"));
  visibility("visible");
  visibility("hidden");
  expect(loadView()).toEqual(ZUID);
});

it("keeps nothing while there is no view yet", () => {
  stop = keepViewInBackground(() => null);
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
  stop = keepViewInBackground(() => ZUID);
  expect(() => visibility("hidden")).not.toThrow();
  expect(loadView()).toBeNull();
});
