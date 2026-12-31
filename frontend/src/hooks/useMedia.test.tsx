import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useMedia } from "./useMedia";

afterEach(() => vi.unstubAllGlobals());

it("follows the screen as it turns or resizes, and lets go afterwards", () => {
  const listeners = new Set<() => void>();
  const mq = {
    matches: false,
    addEventListener: (_: string, l: () => void) => void listeners.add(l),
    removeEventListener: (_: string, l: () => void) => void listeners.delete(l),
  };
  vi.stubGlobal("matchMedia", () => mq);
  const { result, unmount } = renderHook(() => useMedia("(max-width: 47.99rem)"));
  expect(result.current).toBe(false);
  act(() => {
    mq.matches = true;
    listeners.forEach((l) => l());
  });
  expect(result.current).toBe(true);
  unmount();
  expect(listeners.size).toBe(0);
});
