import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NETWORK, STATIONS } from "./test/fixtures";
import { PAGE_TEST_TIMEOUT } from "./test/timeouts";

/**
 * The map, the station card and the train being followed must tell one story:
 * the visitor's latest choice. These walk the ways people go back and forth
 * between the map and the travel page, with the real menu, card and travel
 * page; only the drawing of the map is a stand-in.
 */
let map: Record<string, any> = {};
vi.mock("./components/MetroMap", () => ({
  MetroMap: (props: Record<string, any>) => {
    map = props;
    return <div data-testid="map" />;
  },
}));
vi.mock("./stream", () => ({ streamWhileVisible: () => () => {} }));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  fetchLines: vi.fn(async () => NETWORK.map((l) => ({ id: l.id, name: l.name, color: l.color, shape: [] }))),
  fetchStations: vi.fn(async () => STATIONS),
  fetchShapes: vi.fn(async () => ({})),
  fetchNetwork: vi.fn(async () => NETWORK),
  fetchAlerts: vi.fn(async () => []),
  fetchDepartures: vi.fn(async () => []),
  fetchBoard: vi.fn(async () => []),
  fetchJourneys: vi.fn(async () => []),
  fetchStationInfo: vi.fn(async () => ({ station: "", lines: [], service_day: "", directions: [] })),
}));

import App from "./App";

const user = userEvent.setup();
const station = (name: string) => STATIONS.find((s) => s.name.endsWith(name))!;
/** The station on the open card, or null without one. */
const card = () => document.querySelector("#departure-board h2")?.textContent ?? null;
/** Where the map was last sent. */
const sentTo = () => map.focusStation?.station.name ?? null;

async function openMap(url = "/") {
  window.history.replaceState({}, "", url);
  render(<App />);
  await waitFor(() => expect(map.stations?.length).toBeGreaterThan(0));
}
const tapStation = (name: string) => act(() => map.onStationClick(station(name)));
const tapTrain = () => act(() => map.onTrainClick({ id: "a-train" }));
const boardIs = (name: string) =>
  waitFor(() => expect(within(document.getElementById("vertrekstaat")!).getByRole("heading", { level: 3 })).toHaveTextContent(name));
async function openTravel() {
  // The same link as the menu's and the card's: "text version" is always there.
  act(() => (document.querySelector('nav a[href="/reisinfo"]') as HTMLElement).click());
  await screen.findByRole("combobox", { name: "Van station" });
}
async function plan(which: "Van" | "Naar", name: string) {
  const box = screen.getByRole("combobox", { name: `${which} station` });
  await user.clear(box);
  await user.type(box, name);
  await user.keyboard("{Enter}");
}
const toMap = () => user.click(screen.getByRole("button", { name: "Kaart" }));
const browserBack = () =>
  act(async () => {
    const gone = new Promise((r) => window.addEventListener("popstate", r, { once: true }));
    window.history.back();
    await gone;
  });

beforeEach(() => {
  map = {};
  Element.prototype.scrollIntoView = () => {}; // not in jsdom
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe("back from the travel page", { timeout: PAGE_TEST_TIMEOUT }, () => {
  it("a planned trip takes the open card along to its start", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await plan("Van", "noord");
    await plan("Naar", "gein");
    await toMap();
    expect(sentTo()).toBe("Amsterdam, Noord");
    expect(card()).toBe("Noord");
  });

  it("so does Escape instead of the button", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await plan("Van", "noord");
    (document.activeElement as HTMLElement).blur();
    await user.keyboard("{Escape}");
    expect(sentTo()).toBe("Amsterdam, Noord");
    expect(card()).toBe("Noord");
  });

  it("and a trip turned around", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await plan("Van", "noord");
    await plan("Naar", "gein");
    await user.click(screen.getByRole("button", { name: "Van en naar omwisselen" }));
    await toMap();
    expect(sentTo()).toBe("Amsterdam, Gein");
    expect(card()).toBe("Gein");
  });

  it("and another station picked from the list", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await user.click(within(await screen.findByRole("list", { name: "Alle stations" })).getByRole("link", { name: /Rokin/ }));
    await toMap();
    expect(sentTo()).toBe("Amsterdam, Rokin");
    expect(card()).toBe("Rokin");
  });

  it("without a card open, the map goes there and opens none", async () => {
    await openMap();
    await openTravel();
    await plan("Van", "noord");
    await toMap();
    expect(sentTo()).toBe("Amsterdam, Noord");
    expect(card()).toBeNull();
  });

  it("'Op kaart' opens that station's card, whatever was open", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await plan("Van", "noord");
    await user.click(screen.getByRole("button", { name: "Op kaart" }));
    expect(sentTo()).toBe("Amsterdam, Noord");
    expect(card()).toBe("Noord");
  });

  it("after only looking around, the card and the map are as they were left", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await boardIs("Zuid");
    await toMap();
    expect(card()).toBe("Station Zuid");
    expect(sentTo()).toBeNull();
  });

  it("the same with only a destination filled in", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await plan("Naar", "gein");
    await toMap();
    expect(card()).toBe("Station Zuid");
    expect(sentTo()).toBeNull();
  });

  it("the browser's back button changes nothing on the map", async () => {
    await openMap();
    tapStation("Station Zuid");
    await openTravel();
    await plan("Van", "noord");
    await browserBack();
    expect(card()).toBe("Station Zuid");
    expect(sentTo()).toBeNull();
  });

  it("an older trip in the planner does not beat the station opened since", async () => {
    await openMap();
    await openTravel();
    await plan("Van", "noord");
    await plan("Naar", "gein");
    await toMap();
    tapStation("Station Zuid");
    await openTravel();
    await boardIs("Zuid");
    await toMap();
    expect(card()).toBe("Station Zuid");
  });

  it("'Plan from here' on the station filled in by the page counts as a choice", async () => {
    await openMap();
    await openTravel();
    await boardIs("Centraal Station");
    await user.click(screen.getByRole("button", { name: "Plan vanaf hier" }));
    await toMap();
    expect(sentTo()).toBe("Amsterdam, Centraal Station");
  });

  it("a planned trip ends following a train", async () => {
    await openMap();
    tapTrain();
    await openTravel();
    await plan("Van", "noord");
    await toMap();
    expect(map.followedTrainId).toBeNull();
    expect(sentTo()).toBe("Amsterdam, Noord");
  });

  it("a shared station link leads to that station on the map", async () => {
    await openMap("/reisinfo/rokin/");
    await boardIs("Rokin");
    await toMap();
    expect(sentTo()).toBe("Amsterdam, Rokin");
    expect(card()).toBeNull();
  });
});

describe("on the map", { timeout: PAGE_TEST_TIMEOUT }, () => {
  it("another station replaces the card, and the same one closes it", async () => {
    await openMap();
    tapStation("Station Zuid");
    tapStation("Amsterdam, Noord");
    expect(card()).toBe("Noord");
    tapStation("Amsterdam, Noord");
    expect(card()).toBeNull();
  });

  it("a station picked in the menu replaces the card", async () => {
    await openMap();
    tapStation("Station Zuid");
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Kies een station…" }));
    await user.click(screen.getByRole("button", { name: /^Noord .*52$/ }));
    expect(card()).toBe("Noord");
    expect(sentTo()).toBe("Amsterdam, Noord");
  });

  it("a train followed beside an open card is still followed after only looking around", async () => {
    await openMap();
    tapStation("Station Zuid");
    tapTrain();
    await openTravel();
    await boardIs("Zuid");
    await toMap();
    expect(map.followedTrainId).toBe("a-train");
    expect(card()).toBe("Station Zuid");
  });

  it("a station ends following a train", async () => {
    await openMap();
    tapTrain();
    tapStation("Station Zuid");
    expect(map.followedTrainId).toBeNull();
    expect(card()).toBe("Station Zuid");
  });
});
