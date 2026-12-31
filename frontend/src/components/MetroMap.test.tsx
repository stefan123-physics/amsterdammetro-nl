import { act, render, screen } from "@testing-library/react";
import { forwardRef, useEffect, useImperativeHandle } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAP_STYLES } from "../theme";
import type { AnimatedTrain } from "../types";
import { BUILDINGS_FALLBACK_MS, MetroMap } from "./MetroMap";
import { BUSINESS_LAYERS } from "../mapPois";

/**
 * The 3D buildings must come on every full-quality map. Since #187 they wait
 * for the map's first "idle", which a moving camera can put off forever;
 * these tests run MetroMap against a fake MapLibre map whose "idle" fires
 * only when a test says so. jsdom has no WebGL, so react-map-gl and deck.gl
 * are stand-ins and the WebGL check says yes.
 */

// MetroMap reads the screen's sharpness when it loads: a 1.5x laptop here.
vi.hoisted(() => void Object.defineProperty(window, "devicePixelRatio", { value: 1.5, configurable: true }));

type Listener = (...args: unknown[]) => void;

/** The MapLibre calls MetroMap makes, keeping the layers it adds. */
function fakeMap() {
  const layers = new Map<string, { layout?: { visibility?: string } }>();
  const listeners = new Map<string, Set<Listener>>();
  const container = document.createElement("div");
  const canvas = document.createElement("canvas");
  container.appendChild(canvas);
  // Draw order, bottom to top: a street-name label and Liberty's business
  // icons and road numbers (A10), visible, as the style ships them.
  const order = ["road_label", "highway_ref", ...BUSINESS_LAYERS];
  [...BUSINESS_LAYERS, "highway_ref", "road_label"].forEach((id) => layers.set(id, { layout: { visibility: "visible" } }));
  const map = {
    layers,
    order,
    on: (type: string, l: Listener) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(l),
    once(type: string, l: Listener) {
      const wrapped: Listener = (...a) => {
        map.off(type, wrapped);
        l(...a);
      };
      map.on(type, wrapped);
      // MetroMap removes a once-listener by the function it passed.
      (l as Listener & { wrapped?: Listener }).wrapped = wrapped;
    },
    off: (type: string, l: Listener) => {
      listeners.get(type)?.delete(l);
      const w = (l as Listener & { wrapped?: Listener }).wrapped;
      if (w) listeners.get(type)?.delete(w);
    },
    fire: (type: string) => [...(listeners.get(type) ?? [])].forEach((l) => l()),
    getLayer: (id: string) => layers.get(id),
    addLayer(layer: { id: string; layout?: { visibility?: string } }, beforeId?: string) {
      layers.set(layer.id, layer);
      const at = beforeId ? order.indexOf(beforeId) : -1;
      if (at < 0) order.push(layer.id);
      else order.splice(at, 0, layer.id);
    },
    setLayerZoomRange: () => {},
    setLayoutProperty: (id: string, key: string, value: string) => {
      const layer = layers.get(id);
      if (layer && key === "visibility") layer.layout = { ...layer.layout, visibility: value };
    },
    getStyle: () => ({
      sources: { openmaptiles: { type: "vector" } },
      layers: order.map((id) =>
        id === "road_label" || id === "highway_ref"
          ? { id, type: "symbol", "source-layer": "transportation_name", layout: { "text-field": id === "highway_ref" ? "{ref}" : "{name}" } }
          : { id, type: id.startsWith("poi_") ? "symbol" : "fill-extrusion" },
      ),
    }),
    setSky: () => {},
    jumpTo: () => {},
    flyTo: () => {},
    easeTo: () => {},
    getZoom: () => 12,
    getPitch: () => 58,
    getBearing: () => 18,
    getPixelRatio: () => 1,
    setPixelRatio: () => {},
    getContainer: () => container,
    getCanvas: () => canvas,
    project: () => ({ x: 0, y: 0 }),
  };
  return map;
}

let map: ReturnType<typeof fakeMap>;

vi.mock("../webgl", () => ({ getWebGLStatus: () => ({ ok: true }) }));
vi.mock("@deck.gl/mapbox", () => ({ MapboxOverlay: class { setProps() {} } }));
/** The deck.gl layers last drawn, to hover and click as deck.gl would. */
let drawn: { id: string; props: Record<string, any> }[] = [];
vi.mock("react-map-gl/maplibre", () => ({
  // Hands MetroMap the fake map, then reports it loaded, as react-map-gl does.
  Map: forwardRef(function FakeMap(props: { onLoad?: () => void; onClick?: () => void; pixelRatio?: number; children?: React.ReactNode }, ref) {
    useImperativeHandle(ref, () => ({ getMap: () => map }));
    // Once, as the real map does.
    // oxlint-disable-next-line react/exhaustive-deps
    useEffect(() => props.onLoad?.(), []);
    return <div data-testid="map" data-ratio={props.pixelRatio} onClick={props.onClick}>{props.children}</div>;
  }),
  useControl: () => ({ setProps: (p: { layers: typeof drawn }) => void (drawn = p.layers) }),
  NavigationControl: () => null,
}));

function renderMap(quality: "full" | "lite") {
  return render(
    <MetroMap
      lines={[]}
      stations={[]}
      trains={[]}
      shapes={{}}
      visibleLines={[]}
      theme="dark"
      styleUrl={MAP_STYLES.dark.styleUrl}
      backdropColor="#000"
      followedTrainId={null}
      onStationHover={() => {}}
      onTrainClick={() => {}}
      onStationClick={() => {}}
      onStopFollow={() => {}}
      // No animation clock: nothing here moves, and it would spin the fake timers.
      paused
      quality={quality}
    />,
  );
}

const buildings = () => map.layers.get("3d-buildings");

beforeEach(() => {
  vi.useFakeTimers();
  map = fakeMap();
});
afterEach(() => vi.useRealTimers());

describe("MetroMap 3D buildings", () => {
  it("come in full quality when the map never goes idle", () => {
    renderMap("full");
    expect(buildings()).toBeUndefined(); // first view first
    act(() => vi.advanceTimersByTime(BUILDINGS_FALLBACK_MS));
    expect(buildings()).toBeDefined();
    expect(buildings()!.layout?.visibility).toBe("visible");
  });

  it("come on the first idle, without waiting for the timeout", () => {
    renderMap("full");
    act(() => map.fire("idle"));
    expect(buildings()?.layout?.visibility).toBe("visible");
  });

  it("are added once, whichever comes first", () => {
    const addLayer = vi.spyOn(map, "addLayer");
    renderMap("full");
    act(() => map.fire("idle"));
    act(() => vi.advanceTimersByTime(BUILDINGS_FALLBACK_MS));
    expect(addLayer.mock.calls.filter(([l]) => l.id === "3d-buildings")).toHaveLength(1);
  });

  it("come back after a style switch", () => {
    renderMap("full");
    act(() => vi.advanceTimersByTime(BUILDINGS_FALLBACK_MS));
    map.layers.clear(); // a new style starts without our layers
    act(() => map.fire("style.load"));
    expect(buildings()?.layout?.visibility).toBe("visible");
  });

  it("are there but hidden in lite", () => {
    renderMap("lite");
    expect(buildings()?.layout?.visibility).toBe("none");
  });

  it("go under the labels, so street names stay in front", () => {
    renderMap("full");
    act(() => map.fire("idle"));
    expect(map.order.indexOf("3d-buildings")).toBeLessThan(map.order.indexOf("road_label"));
  });
});

describe("MetroMap business icons", () => {
  const visible = () => BUSINESS_LAYERS.filter((id) => map.layers.get(id)?.layout?.visibility !== "none");

  it.each(["full", "lite"] as const)("are hidden at once in %s", (quality) => {
    renderMap(quality);
    expect(visible()).toEqual([]);
  });

  it("stay hidden after a style switch", () => {
    renderMap("full");
    BUSINESS_LAYERS.forEach((id) => map.layers.set(id, { layout: { visibility: "visible" } })); // the new style's own
    act(() => map.fire("style.load"));
    expect(visible()).toEqual([]);
  });
});

describe("MetroMap road numbers", () => {
  const shown = (id: string) => map.layers.get(id)?.layout?.visibility !== "none";

  it.each(["full", "lite"] as const)("are hidden at once in %s, street names stay", (quality) => {
    renderMap(quality);
    expect(shown("highway_ref")).toBe(false);
    expect(shown("road_label")).toBe(true);
  });

  it("stay hidden after a style switch", () => {
    renderMap("full");
    map.layers.set("highway_ref", { layout: { visibility: "visible" } }); // the new style's own
    act(() => map.fire("style.load"));
    expect(shown("highway_ref")).toBe(false);
  });
});

describe("MetroMap sharpness", () => {
  const ui = (quality: "full" | "lite", auto: { lowRes?: boolean; watchFrames?: boolean } = {}) => (
    <MetroMap
      lines={[]} stations={[]} trains={[]} shapes={{}} visibleLines={[]} theme="dark"
      styleUrl={MAP_STYLES.dark.styleUrl} backdropColor="#000" followedTrainId={null}
      onStationHover={() => {}} onTrainClick={() => {}} onStationClick={() => {}} onStopFollow={() => {}}
      paused quality={quality} {...auto}
    />
  );
  const ratio = () => Number(screen.getByTestId("map").dataset.ratio);

  it("draws Light as sharp as Full when the visitor picked it", () => {
    render(ui("lite"));
    expect(ratio()).toBe(1.5);
  });

  it("drops to 1 when Auto finds the device slow, and is sharp again once the visitor picks", () => {
    const setPixelRatio = vi.spyOn(map, "setPixelRatio");
    const { rerender } = render(ui("full", { watchFrames: true }));
    expect(ratio()).toBe(1.5);
    rerender(ui("lite", { lowRes: true }));
    expect(ratio()).toBe(1);
    expect(setPixelRatio).toHaveBeenLastCalledWith(1);
    rerender(ui("lite"));
    expect(ratio()).toBe(1.5);
    expect(setPixelRatio).toHaveBeenLastCalledWith(1.5);
  });
});

describe("MetroMap camera beside the open menu", () => {
  const noord = { id: "n", name: "Amsterdam, Noord", latitude: 52.4, longitude: 4.93, lines: ["52"] };
  const flyToNoord = (leftInset: number) => {
    const ui = (focus: boolean) => (
      <MetroMap
        lines={[]} stations={[]} trains={[]} shapes={{}} visibleLines={[]} theme="dark"
        styleUrl={MAP_STYLES.dark.styleUrl} backdropColor="#000" followedTrainId={null}
        onStationHover={() => {}} onTrainClick={() => {}} onStationClick={() => {}} onStopFollow={() => {}}
        paused quality="lite" leftInset={leftInset} focusStation={focus ? { station: noord, nonce: 1 } : null}
      />
    );
    render(ui(false)).rerender(ui(true));
  };
  afterEach(() => vi.unstubAllGlobals());

  it("puts a picked station in the middle of what the menu leaves free", () => {
    const fly = vi.spyOn(map, "flyTo");
    flyToNoord(288);
    expect(fly).toHaveBeenLastCalledWith(expect.objectContaining({ center: [4.93, 52.4], offset: [144, 0] }));
  });

  it("goes there at once, still beside the menu, for visitors who want less motion", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener() {}, removeEventListener() {} }));
    const fly = vi.spyOn(map, "flyTo");
    const ease = vi.spyOn(map, "easeTo");
    flyToNoord(288);
    expect(fly).not.toHaveBeenCalled();
    expect(ease).toHaveBeenLastCalledWith(expect.objectContaining({ center: [4.93, 52.4], offset: [144, 0], duration: 0 }));
  });
});

describe("MetroMap followed train", () => {
  const train = (id: string, headsign: string): AnimatedTrain => ({
    id, line: "51", latitude: 52.39, longitude: 4.85, bearing: 0, distance_m: 0, speed_m_s: 0, shape_id: "s",
    headsign, delay_s: 0, status: "moving", prev_station: "Isolatorweg", next_station: "Station Sloterdijk",
    next_arrival_ts: undefined, prev_departure_ts: undefined, stops_remaining: 5, final_arrival_ts: undefined, realtime: true, fetchedAt: Date.now(),
  });
  const a = train("a", "Eindpunt A");
  const b = train("b", "Eindpunt B");
  const show = (followedTrainId: string | null, onStopFollow = vi.fn(), visibleLines = ["51"], paused = true, leftInset = 0) => {
    const ui = (id: string | null) => (
      <MetroMap
        lines={[]} stations={[]} trains={[a, b]} shapes={{}} visibleLines={visibleLines} theme="dark"
        styleUrl={MAP_STYLES.dark.styleUrl} backdropColor="#000" followedTrainId={id}
        onStationHover={() => {}} onTrainClick={() => {}} onStationClick={() => {}} onStopFollow={onStopFollow}
        paused={paused} quality="lite" leftInset={leftInset}
      />
    );
    const { rerender } = render(ui(followedTrainId));
    return { onStopFollow, follow: (id: string | null) => rerender(ui(id)) };
  };
  const hoverTrain = (t: AnimatedTrain) =>
    act(() => drawn.find((l) => l.id === "train-body")!.props.onHover({ object: { train: t }, x: 0, y: 0 }));

  it("without following, hovering a train shows its card, with no close button", () => {
    show(null);
    hoverTrain(b);
    expect(screen.getByRole("group")).toHaveTextContent("Eindpunt B");
    expect(screen.queryByRole("button", { name: "Stop met volgen (Esc)" })).toBeNull();
  });

  it("keeps the followed train's card and its close button while another train is hovered", () => {
    const { onStopFollow, follow } = show("a");
    hoverTrain(b);
    expect(screen.getByRole("group")).toHaveTextContent("Eindpunt A");
    screen.getByRole("button", { name: "Stop met volgen (Esc)" }).click();
    expect(onStopFollow).toHaveBeenCalledOnce();
    follow("b"); // clicking the other train switches
    expect(screen.getByRole("group")).toHaveTextContent("Eindpunt B");
  });

  it("the click that picks a train doesn't swallow the next click on empty map", () => {
    const onBackground = vi.fn();
    const ui = (handler?: () => void) => (
      <MetroMap
        lines={[]} stations={[]} trains={[a]} shapes={{}} visibleLines={["51"]} theme="dark"
        styleUrl={MAP_STYLES.dark.styleUrl} backdropColor="#000" followedTrainId={null}
        onStationHover={() => {}} onTrainClick={() => {}} onStationClick={() => {}} onStopFollow={() => {}}
        onMapBackgroundClick={handler} paused quality="lite"
      />
    );
    const { rerender } = render(ui());
    const clickMap = () => act(() => { screen.getByTestId("map").click(); vi.advanceTimersByTime(1); });
    // deck.gl reports the pick, MapLibre the same click; nothing is open yet.
    act(() => drawn.find((l) => l.id === "train-body")!.props.onClick({ object: { train: a } }));
    clickMap();
    rerender(ui(onBackground)); // the pick opened a card
    clickMap();
    expect(onBackground).toHaveBeenCalledOnce();
  });

  it("keeps the train in the middle of what the open menu leaves free", () => {
    const ease = vi.spyOn(map, "easeTo");
    show("a", vi.fn(), ["51"], false, 288);
    act(() => vi.advanceTimersByTime(800));
    expect(ease).toHaveBeenLastCalledWith(expect.objectContaining({ center: [a.longitude, a.latitude], offset: [144, 0] }));
  });

  it("lets a click on the compass finish while following, instead of cutting it off", () => {
    const compass = document.createElement("button");
    compass.className = "maplibregl-ctrl-compass";
    map.getContainer().appendChild(compass);
    const ease = vi.spyOn(map, "easeTo");
    show("a", vi.fn(), ["51"], false);
    act(() => vi.advanceTimersByTime(800));
    expect(ease.mock.lastCall).not.toHaveProperty("0.pitch");
    act(() => compass.click());
    ease.mockClear();
    act(() => vi.advanceTimersByTime(800));
    expect(ease).toHaveBeenLastCalledWith(expect.objectContaining({ center: [a.longitude, a.latitude], pitch: 0, bearing: 0 }));
  });

  it("stops following when the train's line is switched off", () => {
    const { onStopFollow } = show("a", vi.fn(), [], false);
    act(() => vi.advanceTimersByTime(800));
    expect(onStopFollow).toHaveBeenCalled();
  });
});
