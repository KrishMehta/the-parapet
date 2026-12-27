import { ImageBitmapLoader, RepeatWrapping, Texture, TextureLoader } from 'three';

const images = new TextureLoader();
const bitmaps =
  typeof createImageBitmap === 'function'
    ? new ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' })
    : null;

// Prepare the upload off the render thread. Unlike an HTML image, an
// ImageBitmap must already have the correct orientation before upload.
export async function loadTexture(url: string) {
  if (bitmaps) {
    try {
      const texture = new Texture(await bitmaps.loadAsync(url));
      texture.flipY = false;
      texture.needsUpdate = true;
      return texture;
    } catch {
      // A browser may expose the API without accepting these WebP options.
    }
  }
  return images.loadAsync(url);
}

const repeats = new Map<string, Promise<Texture>>();

/** The cliffs, cut stone and water share the same seamless mineral and
 * flow maps. Share the GPU texture, too, including its mip chain. */
export function tiled(url: string) {
  let pending = repeats.get(url);
  if (!pending) {
    pending = loadTexture(url).then(map => {
      map.wrapS = map.wrapT = RepeatWrapping;
      map.anisotropy = 2;
      return map;
    });
    repeats.set(url, pending);
  }
  return pending;
}
