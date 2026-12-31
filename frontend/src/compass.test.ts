import { beforeEach, describe, expect, it, vi } from "vitest";
import { twoWayCompass } from "./compass";

/** A map whose camera arrives only when a test says so. */
function fakeMap(pitch: number, bearing: number) {
  const container = document.createElement("div");
  container.innerHTML = `<button class="maplibregl-ctrl-compass"><span></span></button><button class="other"></button>`;
  const on: Record<string, ((e: object) => void)[]> = {};
  let to = { pitch, bearing };
  const map = {
    pitch, bearing, container,
    getPitch: () => map.pitch,
    getBearing: () => map.bearing,
    getContainer: () => container,
    on: (t: string, f: (e: object) => void) => void (on[t] ??= []).push(f),
    off: (t: string, f: (e: object) => void) => void (on[t] = (on[t] ?? []).filter((x) => x !== f)),
    fire: (t: string, e: object = {}) => (on[t] ?? []).forEach((f) => f(e)),
    easeTo: vi.fn((o: { pitch: number; bearing: number }) => {
      map.fire("moveend"); // MapLibre ends the running move first
      to = { pitch: o.pitch, bearing: o.bearing };
    }),
    arrive: () => {
      Object.assign(map, to);
      map.fire("moveend");
    },
    click: () => container.querySelector<HTMLElement>(".maplibregl-ctrl-compass span")!.click(),
  };
  return map;
}

const USUAL = { pitch: 58, bearing: 18 };
let native = vi.fn<(e: Event) => void>();
const setup = (pitch: number, bearing: number) => {
  const map = fakeMap(pitch, bearing);
  native = vi.fn<(e: Event) => void>();
  map.container.querySelector(".maplibregl-ctrl-compass")!.addEventListener("click", native);
  return { map, compass: twoWayCompass(map as never, USUAL, () => {}) };
};
const went = (map: ReturnType<typeof fakeMap>) => {
  const { pitch, bearing } = map.easeTo.mock.lastCall![0];
  return { pitch, bearing };
};

describe("two-way compass", () => {
  beforeEach(() => vi.clearAllMocks());

  it("looks straight down, then goes back to the visitor's own tilt", () => {
    const { map, compass } = setup(40, -30);
    expect(compass.willTilt()).toBe(false);
    map.click();
    expect(went(map)).toEqual({ pitch: 0, bearing: 0 });
    map.arrive();
    expect(compass.willTilt()).toBe(true);
    map.click();
    expect(went(map)).toEqual({ pitch: 40, bearing: -30 });
    expect(native).not.toHaveBeenCalled();
  });

  it("tilts to the usual view when the map was flat all along", () => {
    const { map } = setup(0, 0);
    map.click();
    expect(went(map)).toEqual(USUAL);
  });

  it("turns round when clicked again halfway, without losing the tilt", () => {
    const { map } = setup(58, 18);
    map.click();
    map.pitch = 30; // still on its way down
    map.click();
    expect(went(map)).toEqual({ pitch: 58, bearing: 18 });
    map.pitch = 20;
    map.click();
    expect(went(map)).toEqual({ pitch: 0, bearing: 0 });
    map.arrive();
    map.click();
    expect(went(map)).toEqual({ pitch: 58, bearing: 18 });
  });

  it("tells a following camera where it is going until it is there", () => {
    const { map, compass } = setup(58, 18);
    map.click();
    map.fire("moveend"); // cut off by the follow glide
    expect(compass.heading()).toEqual({ pitch: 0, bearing: 0 });
    map.arrive();
    expect(compass.heading()).toBeNull();
  });

  it("counts a tap on a touchscreen once, though it arrives as two clicks", () => {
    const { map } = setup(58, 18);
    const button = map.container.querySelector<HTMLElement>(".maplibregl-ctrl-compass")!;
    const tap = () => {
      button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      button.click(); // MapLibre's, on touchend
      button.click(); // the browser's own
    };
    tap();
    expect(map.easeTo).toHaveBeenCalledTimes(1);
    expect(went(map)).toEqual({ pitch: 0, bearing: 0 });
    map.arrive();
    tap();
    expect(map.easeTo).toHaveBeenCalledTimes(2);
    expect(went(map)).toEqual({ pitch: 58, bearing: 18 });
    map.arrive();
    // Tapping again at once counts: it is a new press.
    tap();
    tap();
    expect(map.easeTo).toHaveBeenCalledTimes(4);
  });

  it("doesn't take a sliding fingertip for a turned map", () => {
    const { map } = setup(58, 18);
    const button = map.container.querySelector<HTMLElement>(".maplibregl-ctrl-compass")!;
    const wobblyTap = () => {
      button.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      map.pitch += 4;
      map.bearing -= 20;
      button.click();
    };
    wobblyTap();
    expect(went(map)).toEqual({ pitch: 0, bearing: 0 });
    map.arrive();
    wobblyTap();
    expect(went(map)).toEqual({ pitch: 58, bearing: 18 });
  });

  it("lets go when the visitor drags the map, and leaves other buttons alone", () => {
    const { map, compass } = setup(58, 18);
    map.container.querySelector<HTMLElement>(".other")!.click();
    expect(map.easeTo).not.toHaveBeenCalled();
    map.click();
    map.fire("rotatestart"); // the turn's own event
    expect(compass.heading()).not.toBeNull();
    map.fire("dragstart", { originalEvent: {} });
    expect(compass.heading()).toBeNull();
  });
});
