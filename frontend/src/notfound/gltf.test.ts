import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { TextureLoader } from "three";
import { gltfLoader } from "./gltf";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The CSP allows blob: for images but not for fetch(): fetched textures are
// blocked on the live site, and the 404 page's train turns white.
it.each(["s12-metro.glb", "rails.glb"])("loads the textures in %s as images, never with fetch", async (file) => {
  // Browsers have this, and with it GLTFLoader fetches textures by default.
  vi.stubGlobal("createImageBitmap", vi.fn());
  const fetched = vi.fn(() => Promise.reject(new Error("blocked by the CSP")));
  vi.stubGlobal("fetch", fetched);
  URL.createObjectURL ??= () => "";
  URL.revokeObjectURL ??= () => {};
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:texture");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const asImage = vi.spyOn(TextureLoader.prototype, "load").mockImplementation(function (this: TextureLoader, _url, onLoad) {
    const texture = { image: {}, userData: {}, clone: () => texture } as never;
    onLoad?.(texture);
    return texture;
  });

  const buf = readFileSync(`public/models/${file}`);
  await gltfLoader().parseAsync(new Uint8Array(buf).buffer, "");

  expect(asImage).toHaveBeenCalled();
  expect(fetched).not.toHaveBeenCalled();
});
