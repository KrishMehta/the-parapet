import * as T from 'three';

import { RISE, height } from './crossing';
import { silhouetteLayer } from './rider/silhouette';
import { V } from './stone';

export const lightVector = V(0.49, 0.52, -0.76).normalize();

/** Small HDR lighting probe. The visible sky is supplied by the mountain scene. */
function skyProbe() {
  const w = 192,
    h = 96,
    buf = new Uint16Array(w * h * 4);
  const dir = V(),
    sunColor = new T.Color(0xffe9cd);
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
      // A narrow light source under the cloud shelf gives wet leather a
      // long rim. The forest cuts into the sky at the foot of the pass.
      const ridge = 0.038 + 0.085 * Math.cos(u * 5) + 0.04 * Math.sin(u * 15);
      const openness = T.MathUtils.smoothstep(dir.y, ridge - 0.08, ridge + 0.09);
      const slit = Math.exp(-((dir.y - 0.21) ** 2) * 72);
      col.multiplyScalar(0.074 + openness * (0.945 + 0.69 * slit));
      const sun = light ** 420 * 21 + light ** 25 * 2.15;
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
  scene.environmentIntensity = hdr ? 0.35 : 0.78;
}

/** Follow the walker with a small, texel-stable shadow map. The two axes
 * match the directional light's orthographic camera, including on the slope. */
export function mountainLight(scene: T.Scene, low: boolean) {
  const ambient = new T.HemisphereLight(0xc9deff, 0x62524e, 1.26);
  const sun = new T.DirectionalLight(0xffeed8, 2.48);
  const right = V(0, 1, 0).cross(lightVector).normalize();
  const up = lightVector.clone().cross(right);
  sun.castShadow = !low;
  sun.shadow.camera.layers.enable(silhouetteLayer);
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 34 });
  sun.shadow.normalBias = 0.008;
  sun.shadow.bias = -0.000105;
  sun.shadow.radius = 2.6;
  const fill = new T.DirectionalLight(0xc4dfff, 0.81);
  fill.position.set(-4, 3, 7);
  const flame = (x: number, y: number, z: number, power: number, reach: number) => {
    const light = new T.PointLight(0xffa753, power, reach);
    light.position.set(x, y, z);
    scene.add(light);
    return light;
  };
  const fire = flame(-0.797, 1.1, 4.97, 10, 5.7);
  const lantern = flame(1.16, 1.77, 0.72, 5.2, 4.8);
  const threshold = flame(-1.49, RISE + 2.49, -71.1, 16, 7.2);
  flame(0.08, RISE + 2.76, -91.34, 38, 9.8);
  scene.add(ambient, sun, sun.target, fill);
  const target = sun.target.position;
  const texel = 12 / sun.shadow.mapSize.x;
  function snap(axis: T.Vector3) {
    const n = target.dot(axis);
    target.addScaledVector(axis, texel * Math.round(n / texel) - n);
  }
  function update(t: number, distance: number, light = 0) {
    target.set(0, height(distance) + 0.75, -distance);
    snap(right);
    snap(up);
    sun.position.copy(target).addScaledVector(lightVector, 18.5);
    ambient.intensity = 1.26 + 0.56 * light;
    fill.intensity = 0.81 + 0.78 * light;
    sun.intensity = 2.48 + 0.31 * light;
    fire.intensity = 10.6 + 0.37 * Math.sin(13.1 * t) + 0.29 * Math.sin(20.3 * t);
    lantern.intensity = 5.12 + 0.23 * Math.cos(8.2 * t) + 0.15 * Math.sin(13.4 * t);
    threshold.intensity = 17.4 + 0.58 * Math.sin(10.1 * t);
  }
  update(0, 0);
  return update;
}
