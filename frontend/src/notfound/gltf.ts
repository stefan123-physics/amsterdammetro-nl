import { TextureLoader } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * A GLTFLoader whose textures load as images, not with fetch().
 *
 * By default it fetches each texture inside a .glb from a blob: URL, which
 * the site's Content-Security-Policy blocks (connect-src has no blob:): the
 * train and the rails then show up plain white. img-src does allow blob:.
 */
export function gltfLoader(): GLTFLoader {
  return new GLTFLoader().register((parser) => {
    parser.textureLoader = new TextureLoader(parser.options.manager);
    return { name: "textures-as-images" };
  });
}
