/** Where keyboard focus can be sent on the map page, as selectors. */
export const MAP = ".maplibregl-canvas";
export const MENU_BUTTON = "#menu-button";
export const BOARD = "#departure-board";
export const TRAIN_CARD = "[data-train-card]";

/** Focuses the first of these that is on the page, without scrolling to it. */
export function focusFirst(...selectors: string[]) {
  for (const s of selectors) {
    const el = document.querySelector<HTMLElement>(s);
    if (el) return el.focus({ preventScroll: true });
  }
}
