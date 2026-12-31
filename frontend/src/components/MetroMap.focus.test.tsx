import { act, render } from "@testing-library/react";
import { forwardRef, useEffect, useImperativeHandle } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STATIONS } from "../test/fixtures";
import { MAP_STYLES } from "../theme";
import type { Station } from "../types";
import { MetroMap } from "./MetroMap";

/** Where the map flies when a station is picked: against the opening flight,
 *  and against a map rebuilt after a phone dropped it. */
const calls = vi.hoisted(() => ({ flyTo: vi.fn() }));

vi.mock("../webgl", () => ({ getWebGLStatus: () => ({ ok: true }) }));
vi.mock("@deck.gl/mapbox", () => ({ MapboxOverlay: class { setProps() {} } }));
vi.mock("react-map-gl/maplibre", () => {
  const container = document.createElement("div");
  const canvas = document.createElement("canvas");
  const map = {
    on: () => {}, once: () => {}, off: () => {},
    getLayer: () => undefined, addLayer: () => {}, setLayerZoomRange: () => {}, setLayoutProperty: () => {},
    getStyle: () => ({ sources: {}, layers: [] }), setSky: () => {},
    flyTo: calls.flyTo, jumpTo: () => {}, easeTo: () => {},
    getZoom: () => 12, getPitch: () => 58, getBearing: () => 18,
    getPixelRatio: () => 1, setPixelRatio: () => {},
    getContainer: () => container, getCanvas: () => canvas, project: () => ({ x: 0, y: 0 }),
  };
  return {
    Map: forwardRef(function FakeMap(props: { onLoad?: () => void; children?: React.ReactNode }, ref) {
      useImperativeHandle(ref, () => ({ getMap: () => map }));
      // oxlint-disable-next-line react/exhaustive-deps
      useEffect(() => props.onLoad?.(), []);
      return <div>{props.children}</div>;
    }),
    useControl: () => ({ setProps: () => {} }),
    NavigationControl: () => null,
  };
});

const noord = STATIONS.find((s) => s.name === "Amsterdam, Noord")!;
const NOORD = [noord.longitude, noord.latitude];
const mapWith = (focusStation: { station: Station; nonce: number } | null, key = 0) => (
  <MetroMap
    key={key} lines={[]} stations={[]} trains={[]} shapes={{}} visibleLines={[]}
    theme="light" styleUrl={MAP_STYLES.liberty.styleUrl} backdropColor="#fff"
    followedTrainId={null} onStationHover={() => {}} onTrainClick={() => {}} onStationClick={() => {}}
    onStopFollow={() => {}} paused quality="full" focusStation={focusStation}
  />
);
const flights = () => calls.flyTo.mock.calls.map(([to]) => to.center);

beforeEach(() => {
  vi.useFakeTimers();
  calls.flyTo.mockClear();
});
afterEach(() => vi.useRealTimers());

it("the opening flight does not pull the map away from a station picked before it", () => {
  const { rerender } = render(mapWith(null));
  rerender(mapWith({ station: noord, nonce: 1 }));
  act(() => vi.advanceTimersByTime(10_000));
  expect(flights()).toEqual([NOORD]);
});

it("a rebuilt map stays where it was left, and does not fly to the last pick again", () => {
  const pick = { station: noord, nonce: 2 };
  const { rerender } = render(mapWith(pick, 1));
  act(() => vi.advanceTimersByTime(10_000));
  calls.flyTo.mockClear();
  rerender(mapWith(pick, 2));
  act(() => vi.advanceTimersByTime(1_000));
  expect(flights()).not.toContainEqual(NOORD);
  // A new pick still counts, also of the same station.
  rerender(mapWith({ station: noord, nonce: 3 }, 2));
  expect(flights()).toContainEqual(NOORD);
});
