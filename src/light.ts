import * as T from 'three';

import { V } from './stone';

export const lightVector = V(0.56, 0.72, -0.54).normalize();

/** Small HDR lighting probe. The visible sky is supplied by the mountain scene. */
function skyProbe() {
  const w = 192,
    h = 96,
    buf = new Uint16Array(w * h * 4);
  const dir = V(),
    sunColor = new T.Color(0xffe8bd);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x / w) * Math.PI * 2 - Math.PI,
        v = (y / h - 0.5) * Math.PI;
      dir.set(Math.cos(u) * Math.cos(v), Math.sin(v), Math.sin(u) * Math.cos(v));
      const light = Math.max(0, dir.dot(lightVector));
      const col = new T.Color(0xadc8ea).lerp(
        new T.Color(0xf3dcc2),
        Math.pow(1 - Math.abs(dir.y), 4) * (0.48 + light * 0.35)
      );
      col.multiplyScalar(dir.y < 0 ? 0.075 : 1.15);
      const sun = light ** 620 * 17 + light ** 25 * 2.35;
      const off = (y * w + x) * 4;
      for (const [c, value] of [
        col.r + sun * sunColor.r,
        col.g + sun * sunColor.g,
        col.b + sun * sunColor.b,
        1
      ].entries())
        buf[off + c] = T.DataUtils.toHalfFloat(value);
    }
  const t = new T.DataTexture(buf, w, h, T.RGBAFormat, T.HalfFloatType);
  t.mapping = T.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** On GPUs without float render targets, the normal renderer cannot
 * prefilter an HDR map. Bake diffuse sky and progressively wider sun
 * reflections straight into a small 8-bit cubemap instead. */
function compactSky() {
  const dir = V(),
    sky = new T.Color(0xadd2ff),
    warm = new T.Color(0xf3dcc2);
  const tone = new T.Color(),
    sun = new T.Color(0xffe8bd);
  const levels: T.CubeTexture[] = [];
  for (let size = 64, lod = 0; size >= 1; size >>= 1, lod++) {
    const rough = 1 - Math.sqrt(1 - Math.min(1, lod / 5));
    const blur = 0.075 + 0.91 * rough ** 1.6;
    const faces: T.DataTexture[] = [];
    for (let face = 0; face < 6; face++) {
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const u = (2 * (x + 0.5)) / size - 1,
            v = (2 * (y + 0.5)) / size - 1;
          if (face === 0) dir.set(-1, -v, -u);
          if (face === 1) dir.set(1, -v, u);
          if (face === 2) dir.set(-u, 1, v);
          if (face === 3) dir.set(-u, -1, -v);
          if (face === 4) dir.set(-u, -v, 1);
          if (face === 5) dir.set(u, -v, -1);
          dir.normalize();
          const toward = Math.max(0, dir.dot(lightVector));
          const light = 0.075 + 1.075 * T.MathUtils.smoothstep(dir.y, -blur, blur);
          tone.copy(sky).lerp(warm, (1 - Math.abs(dir.y)) ** 4 * (0.48 + 0.46 * toward));
          tone.multiplyScalar(light);
          const halo = (toward ** (28 / (1 + 12 * rough ** 2)) * 2.4) / (1 + 11 * rough ** 2);
          const i = 4 * (size * y + x);
          data[i] = Math.min(255, (tone.r + sun.r * halo) * 112);
          data[i + 1] = Math.min(255, (tone.g + sun.g * halo) * 112);
          data[i + 2] = Math.min(255, (tone.b + sun.b * halo) * 112);
          data[i + 3] = 255;
        }
      faces.push(new T.DataTexture(data, size, size));
    }
    levels.push(new T.CubeTexture(faces));
  }
  const cube = levels[0];
  cube.name = 'Baked sky';
  cube.mipmaps = levels.slice(1);
  cube.generateMipmaps = false;
  cube.isPMREMTexture = true;
  cube.minFilter = T.LinearMipmapLinearFilter;
  cube.needsUpdate = true;
  return cube;
}

export function reflections(renderer: T.WebGLRenderer, scene: T.Scene) {
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  scene.environment = hdr ? skyProbe() : compactSky();
  scene.environmentIntensity = hdr ? 0.42 : 0.91;
}
