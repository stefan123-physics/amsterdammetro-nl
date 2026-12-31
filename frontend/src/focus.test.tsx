import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { STATIONS } from "./test/fixtures";

// Focus must never fall to the top of the page when a button, card or menu
// that had it goes away. The map is a stand-in with its canvas and card.
let mapProps: Record<string, any> = {};
vi.mock("./components/MetroMap", () => ({
  MetroMap: (props: Record<string, any>) => {
    mapProps = props;
    return (
      <div>
        <canvas className="maplibregl-canvas" tabIndex={0} data-testid="canvas" />
        {props.followedTrainId && <div data-train-card=""><button type="button">Kaart sluiten</button></div>}
      </div>
    );
  },
}));
vi.mock("./stream", () => ({ streamWhileVisible: () => () => {} }));
vi.mock("./api", () => ({
  SlowDown: class extends Error {},
  fetchLines: vi.fn().mockResolvedValue([{ id: "52", name: "Noord - Zuid", color: "#4363D8" }]),
  fetchStations: vi.fn(async () => STATIONS),
  fetchShapes: vi.fn().mockResolvedValue({}),
  fetchDepartures: vi.fn().mockResolvedValue([]),
  fetchAlerts: vi.fn().mockResolvedValue([]),
}));

import App from "./App";

let phone = false;
beforeEach(() => {
  phone = false;
  mapProps = {};
  window.history.replaceState({}, "", "/");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: phone && q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {} }));
});

async function show() {
  render(<App />);
  await waitFor(() => expect(mapProps.stations?.length).toBeGreaterThan(0));
}
const hideButton = () => screen.getByRole("button", { name: "Menu verbergen" });

it("the menu takes focus when it opens and gives it back when it closes", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Menu" }));
  expect(hideButton()).toHaveFocus();
  await userEvent.click(hideButton());
  expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();
});

it("picking a station on a phone moves focus to its card; closing the card, to the map", async () => {
  phone = true;
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Menu" }));
  await userEvent.click(screen.getByRole("button", { name: "Kies een station…" }));
  await userEvent.click(screen.getByRole("button", { name: /^Noord .*52$/ }));
  expect(screen.getByRole("heading", { name: "Noord" })).toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "Vertrektijden sluiten" }));
  expect(screen.getByTestId("canvas")).toHaveFocus();
});

it("a click beside the station card closes it, before it stops following a train", async () => {
  await show();
  act(() => mapProps.onStationClick(STATIONS[0]));
  act(() => mapProps.onTrainClick({ id: "t" }));
  expect(screen.getByRole("button", { name: "Vertrektijden sluiten" })).toBeInTheDocument();
  act(() => mapProps.onMapBackgroundClick());
  expect(screen.queryByRole("button", { name: "Vertrektijden sluiten" })).toBeNull();
  expect(mapProps.followedTrainId).toBe("t");
  act(() => mapProps.onMapBackgroundClick());
  expect(mapProps.followedTrainId).toBeNull();
  expect(mapProps.onMapBackgroundClick).toBeUndefined();
});

it.each([
  ["a wide screen, where the menu sits beside the map: card, train, menu", false, ["card", "train", "menu"]],
  ["a phone, where the menu covers the map: menu, card, train", true, ["menu", "card", "train"]],
] as const)("clicks on empty map close one thing at a time on %s", async (_, onPhone, order) => {
  phone = onPhone;
  await show();
  act(() => mapProps.onStationClick(STATIONS[0]));
  act(() => mapProps.onTrainClick({ id: "t" }));
  await userEvent.click(screen.getByRole("button", { name: "Menu" }));
  const open = () => ({
    card: screen.queryByRole("button", { name: "Vertrektijden sluiten" }) !== null,
    train: mapProps.followedTrainId !== null,
    menu: hideButton().closest("[inert]") === null,
  });
  const left: Record<string, boolean> = { card: true, train: true, menu: true };
  expect(open()).toEqual(left);
  for (const next of order) {
    act(() => mapProps.onMapBackgroundClick());
    left[next] = false;
    expect(open()).toEqual(left);
  }
});

it("the open menu lies over the map; on a wide screen the map keeps its middle clear of it", async () => {
  await show();
  expect(mapProps.leftInset).toBe(0);
  await userEvent.click(screen.getByRole("button", { name: "Menu" }));
  expect(mapProps.leftInset).toBe(288);
  await userEvent.click(hideButton());
  expect(mapProps.leftInset).toBe(0);
});

it("on a phone the menu covers the map, so there is nothing to keep clear", async () => {
  phone = true;
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Menu" }));
  expect(mapProps.leftInset).toBe(0);
});

it("Escape from the train card moves focus to the map", async () => {
  await show();
  act(() => mapProps.onTrainClick({ id: "t" }));
  act(() => screen.getByRole("button", { name: "Kaart sluiten" }).focus());
  await userEvent.keyboard("{Escape}");
  expect(mapProps.followedTrainId).toBeNull();
  expect(screen.getByTestId("canvas")).toHaveFocus();
});

it("the privacy page takes focus, shuts off the map behind it, and gives focus back", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Menu" }));
  const link = screen.getByRole("button", { name: /Privacybeleid/ });
  await userEvent.click(link);
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveFocus();
  expect(screen.getByTestId("canvas").closest("[inert]")).not.toBeNull();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByTestId("canvas").closest("[inert]")).toBeNull();
  expect(link).toHaveFocus();
});

it("the menu says which lines are shown", async () => {
  await show();
  await userEvent.click(screen.getByRole("button", { name: "Menu" }));
  const line = screen.getByRole("button", { name: /Noord - Zuid/ });
  expect(line).toHaveAttribute("aria-pressed", "true");
  expect(line.querySelector("[data-eye]")).toHaveAttribute("data-eye", "open");
  await userEvent.click(line);
  expect(line).toHaveAttribute("aria-pressed", "false");
  expect(line.querySelector("[data-eye]")).toHaveAttribute("data-eye", "closed");
});
