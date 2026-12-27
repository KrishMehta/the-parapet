import { ImageBitmapLoader, Texture, TextureLoader } from 'three';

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
