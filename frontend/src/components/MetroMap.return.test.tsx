import { act, render } from "@testing-library/react";
import { forwardRef, useEffect, useImperativeHandle } from "react";
import { expect, it, vi } from "vitest";
import { MAP_STYLES } from "../theme";
import { MetroMap } from "./MetroMap";

/**
 * The browser cleared the page in the background and loads it again. MetroMap
 * reads the kept view once, when its module loads, so it is put in the tab's
 * storage before that; hence a file of its own.
 */
const LEFT_AT = vi.hoisted(() => {
  const view = { longitude: 4.873, latitude: 52.339, zoom: 15.4, pitch: 58, bearing: 18 };
  sessionStorage.setItem("metro-live:map-view", JSON.stringify(view));
  return view;
});

const calls = vi.hoisted(() => ({ flyTo: vi.fn(), jumpTo: vi.fn(), opened: [] as unknown[], layers: [] as { id: string }[] }));

vi.mock("../webgl", () => ({ getWebGLStatus: () => ({ ok: true }) }));
vi.mock("@deck.gl/mapbox", () => ({ MapboxOverlay: class { setProps() {} } }));
vi.mock("react-map-gl/maplibre", () => {
  const container = document.createElement("div");
  const canvas = document.createElement("canvas");
  const map = {
    on: () => {}, once: () => {}, off: () => {},
    getLayer: () => undefined, addLayer: () => {}, setLayerZoomRange: () => {}, setLayoutProperty: () => {},
    getStyle: () => ({ sources: {}, layers: [] }), setSky: () => {},
    flyTo: calls.flyTo, jumpTo: calls.jumpTo, easeTo: () => {},
    getZoom: () => LEFT_AT.zoom, getPitch: () => 58, getBearing: () => 18,
    getPixelRatio: () => 1, setPixelRatio: () => {},
    getContainer: () => container, getCanvas: () => canvas, project: () => ({ x: 0, y: 0 }),
  };
  return {
    Map: forwardRef(function FakeMap(props: { initialViewState: unknown; onLoad?: () => void; children?: React.ReactNode }, ref) {
      calls.opened.push(props.initialViewState);
      useImperativeHandle(ref, () => ({ getMap: () => map }));
      // oxlint-disable-next-line react/exhaustive-deps
      useEffect(() => props.onLoad?.(), []);
      return <div>{props.children}</div>;
    }),
    useControl: () => ({ setProps: (p: { layers: { id: string }[] }) => void (calls.layers = p.layers) }),
    NavigationControl: () => null,
  };
});

it("opens where the visitor left it, without the opening zoom and with station names", () => {
  vi.useFakeTimers();
  render(
    <MetroMap
      lines={[]} stations={[]} trains={[]} shapes={{}} visibleLines={[]}
      theme="light" styleUrl={MAP_STYLES.liberty.styleUrl} backdropColor="#fff"
      followedTrainId={null} onStationHover={() => {}} onTrainClick={() => {}} onStationClick={() => {}}
      onStopFollow={() => {}} paused quality="full"
    />,
  );
  act(() => vi.advanceTimersByTime(10_000));
  expect(calls.opened[0]).toEqual(LEFT_AT);
  expect(calls.flyTo).not.toHaveBeenCalled();
  expect(calls.jumpTo).not.toHaveBeenCalled();
  expect(calls.layers.flat().filter(Boolean).map((l) => l.id)).toContain("station-labels");
  vi.useRealTimers();
});
