import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STATIONS } from "../test/fixtures";
import { SearchBox } from "../travel/SearchBox";
import { StationPicker } from "./StationPicker";

const pointer = (coarse: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: coarse && q.includes("coarse"), media: q, addEventListener() {}, removeEventListener() {} }));

const field = () => screen.getByRole("button", { name: /Kies een station/ });
async function openList() {
  const onPick = vi.fn();
  render(<StationPicker stations={STATIONS} colorOf={() => "#123456"} onPick={onPick} />);
  await userEvent.click(field());
  return { onPick, dialog: screen.getByRole("dialog", { name: "Station kiezen" }) };
}

describe("station list on a touch screen", () => {
  beforeEach(() => pointer(true));

  it("closes with its button, without picking a station", async () => {
    const { onPick, dialog } = await openList();
    await userEvent.click(within(dialog).getByRole("button", { name: "Stationslijst sluiten" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
    await userEvent.click(field()); // and opens again
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("puts focus on its title, so no ring shows around the close button", async () => {
    const { dialog } = await openList();
    expect(within(dialog).getByRole("heading", { name: "Station kiezen" })).toHaveFocus();
  });

  it("closes with a tap beside it, not with one inside", async () => {
    const { onPick, dialog } = await openList();
    await userEvent.click(within(dialog).getByRole("heading"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(dialog);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("lists every station by name, with lines and step-free marks, and picks one", async () => {
    const { onPick, dialog } = await openList();
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows).toHaveLength(STATIONS.length);
    expect(rows[0]).toHaveTextContent(/^Amstelstation.*51 53 54$/);
    expect(within(dialog).getByText("Centraal Station")).toBeInTheDocument(); // in full, not "CS"
    expect(within(rows[0]).getByText("Rolstoeltoegankelijk")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: /^Noord .*52$/ }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(STATIONS.find((s) => s.name === "Amsterdam, Noord"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("station list with a mouse", () => {
  beforeEach(() => pointer(false));
  const name = () => document.activeElement?.textContent ?? "";

  it("shows the same lines and step-free marks as on a phone", async () => {
    const { onPick, dialog } = await openList();
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows).toHaveLength(STATIONS.length);
    expect(rows[0]).toHaveTextContent(/^Amstelstation.*51 53 54$/);
    expect(within(rows[0]).getByText("Rolstoeltoegankelijk")).toBeInTheDocument();
    expect(within(rows[0]).getByText("51")).toHaveStyle({ backgroundColor: "#123456" });
    await userEvent.click(within(dialog).getByRole("button", { name: /^Noord .*52$/ }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith(STATIONS.find((s) => s.name === "Amsterdam, Noord"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes with a click beside it", async () => {
    const { onPick, dialog } = await openList();
    await userEvent.click(dialog);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });

  it("works with the keyboard as a select does", async () => {
    const onPick = vi.fn();
    render(<StationPicker stations={STATIONS} colorOf={() => "#123456"} onPick={onPick} />);
    field().focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(name()).toMatch(/^Amstelstation/);
    await userEvent.keyboard("{End}");
    const last = name();
    await userEvent.keyboard("{Home}{ArrowUp}");
    expect(name()).toMatch(/^Amstelstation/);
    expect(last).not.toMatch(/^Amstelstation/);
    await userEvent.keyboard("station z"); // a space in a name does not pick
    expect(name()).toMatch(/^Station Zuid/);
    expect(onPick).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(onPick).toHaveBeenCalledExactlyOnceWith(STATIONS.find((s) => s.name === "Amsterdam, Station Zuid"));
  });

  it("keeps Escape and letters to itself: the app has uses for them too", async () => {
    const app = vi.fn();
    window.addEventListener("keydown", app);
    await openList();
    await userEvent.keyboard("n{Escape}");
    expect(app).not.toHaveBeenCalled();
    window.removeEventListener("keydown", app);
  });
});

it("Android's back button closes the travel page's list instead of the page", async () => {
  pointer(true);
  const watchers: { onclose: (() => void) | null; destroy: () => void }[] = [];
  vi.stubGlobal("CloseWatcher", class {
    onclose = null;
    destroy = vi.fn();
    constructor() {
      watchers.push(this);
    }
  });
  render(<SearchBox label="Van station" placeholder="Van" stations={STATIONS} lineIds={[]} colorOf={() => "#123456"} mode="station" onStation={() => {}} />);
  await userEvent.click(screen.getByRole("button", { name: /Van station/ }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  act(() => watchers[watchers.length - 1].onclose!());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(watchers[watchers.length - 1].destroy).toHaveBeenCalled();
  vi.unstubAllGlobals();
});
