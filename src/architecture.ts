import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { Batch, random, type XYZ } from './stone';

type Surface = Parameters<Batch['put']>[1];
type Point = [number, number];
type Course = [number, number, number?];

/** A faceted profile with independent radiance at each horizontal course. */
function profile(b: Batch, material: Surface, at: XYZ, sides: number, levels: Course[], size = 1) {
  const pos: number[] = [],
    uv: number[] = [],
    colors: number[] = [],
    index: number[] = [];
  const color = new T.Color();
  const circumference = levels[0][1] * size * Math.PI * 2;
  for (let i = 0; i < sides; i++) {
    const shade = 0.9 + 0.1 * Math.cos(i * 17);
    for (let j = 0; j < levels.length - 1; j++) {
      const base = pos.length / 3;
      for (const step of [0, 1]) {
        const [y, radius, tint] = levels[j + step];
        color.setHex(tint ?? 0xffffff).multiplyScalar(shade);
        for (const k of [i, i + 1]) {
          const theta = (Math.PI * 2 * k) / sides;
          pos.push(size * radius * Math.sin(theta), y * size, size * radius * Math.cos(theta));
          uv.push((k / sides) * circumference * 0.7, y * size * 0.67);
          colors.push(color.r, color.g, color.b);
        }
      }
      index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  b.put(geo, material, at);
  geo.dispose();
}

/** Return points in a facade's own horizontal, vertical and outward axes. */
export function facade([x, y, z]: XYZ, yaw: number) {
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw);
  return (u: number, v: number, depth = 0): XYZ => [x + cos * u + sin * depth, y + v, z - sin * u + cos * depth];
}

export function lamp(b: Batch, x: number, y: number, z: number, s = 1, close = false) {
  const c: XYZ = [x, y, z];
  const ring = (material: Surface, levels: Course[]) => profile(b, material, c, 8, levels, s);
  const point = (a: number, radius: number, h: number): XYZ => [
    x + Math.sin(a) * s * radius,
    y + h * s,
    z + Math.cos(a) * s * radius
  ];
  // The pierced brass foot and flared hood protect the leaded glass from the storm.
  ring('iron', [
    [-0.12, 0.01],
    [-0.12, 0.186],
    [-0.085, 0.186],
    [-0.04, 0.102],
    [0.008, 0.12],
    [0.044, 0.161]
  ]);
  ring('brass', [
    [0.028, 0.149, 0xbca577],
    [0.051, 0.168],
    [0.071, 0.166],
    [0.08, 0.127, 0x958d84]
  ]);
  ring('light', [
    [0.068, 0.115, 0x9b6e48],
    [0.151, 0.121, 0xf5e2c4],
    [0.264, 0.13, 0xfff6eb],
    [0.392, 0.14, 0xbd8859]
  ]);
  ring('brass', [
    [0.381, 0.135, 0xaea08c],
    [0.39, 0.203],
    [0.401, 0.205],
    [0.416, 0.189, 0xbdad92]
  ]);
  ring('iron', [
    [0.412, 0.195],
    [0.448, 0.136],
    [0.531, 0.074],
    [0.538, 0.057],
    [0.584, 0.057]
  ]);
  ring('brass', [
    [0.581, 0.047],
    [0.591, 0.081],
    [0.609, 0.081],
    [0.646, 0.027],
    [0.668, 0.009]
  ]);
  if (close) {
    ring('brass', [
      [-0.093, 0.188],
      [-0.079, 0.188],
      [-0.07, 0.171]
    ]);
    ring('iron', [
      [0.13, 0.125],
      [0.14, 0.126]
    ]);
    ring('iron', [
      [0.315, 0.137],
      [0.326, 0.138]
    ]);
  }
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * i) / 4;
    b.beam('iron', point(a, 0.121, 0.064), point(a, 0.145, 0.398), 0.019 * s, 0.019 * s, 0);
    if (!close) continue;
    const pivot = point(a + Math.PI / 8, 0.119, 0.132);
    b.beam('brass', pivot, point(a, 0.139, 0.225), 0.0055 * s, 0.0055 * s, 0, 0xb9ab94);
    b.beam('brass', pivot, point(a + Math.PI / 4, 0.139, 0.225), 0.0055 * s, 0.0055 * s, 0, 0xb9ab94);
    b.beam('brass', point(a, 0.139, 0.225), point(a + Math.PI / 8, 0.13, 0.323), 0.0055 * s, 0.0055 * s, 0);
    b.beam(
      'brass',
      point(a + Math.PI / 4, 0.139, 0.225),
      point(a + Math.PI / 8, 0.13, 0.323),
      0.0055 * s,
      0.0055 * s,
      0
    );
    b.beam('brass', point(a, 0.14, 0.448), point(a, 0.077, 0.534), 0.013 * s, 0.013 * s, 0, 0xaa967c);
    b.beam('iron', point(a, 0.062, 0.535), point(a, 0.062, 0.589), 0.015 * s, 0.015 * s, 0);
  }
}

/** One convex piece of stone or glass, in the local plane of a facade. */
function prism(b: Batch, material: Surface, at: XYZ, yaw: number, path: Point[], depth: number, tint: number) {
  const points = path.map(([x, y]) => new T.Vector2(x, y));
  const block = new T.ExtrudeGeometry(new T.Shape(points), { depth, bevelEnabled: false });
  b.put(block, material, at, [1, 1, 1], [0, yaw, 0], tint, [0.61, 0.61, at[0] * 0.23, at[2] * 0.29]);
  block.dispose();
}

/** Each side springs from a different centre for a pointed arch. The inner
 * and outer curves meet on the centre line, including the crown stone. */
export function arch(
  b: Batch,
  at: XYZ,
  yaw: number,
  radius: number,
  rise: number,
  width: number,
  depth: number,
  count: number,
  material: Surface = 'stone',
  tint = 0xd2d4da,
  wall?: [number, number]
) {
  const r = (radius * radius + rise * rise) / (2 * radius);
  const axis = radius - r;
  if (wall) {
    // Continuous spandrel behind the separate stones. A single piece closes
    // the vault in silhouette, even above or under an oblique sightline.
    const [half, h] = wall;
    const points: Point[] = [
      [-half, 0],
      [-half, h],
      [half, h],
      [half, 0]
    ];
    for (let i = count; i >= -count; i--) {
      const a = (1 - Math.abs(i) / count) * Math.acos(-axis / r);
      points.push([Math.sign(i) * (axis + r * Math.cos(a)), r * Math.sin(a)]);
    }
    prism(b, 'granite', at, yaw, points, depth * 0.762, 0x9da4b1);
  }
  const rand = random(Math.round((radius + at[2]) * 473));
  const piece = new T.Color();
  for (const sign of [-1, 1]) {
    const edge = (p: number, offset: number): Point => {
      const radial = r + offset;
      const a = p * Math.acos(-axis / radial);
      return [sign * (axis + radial * Math.cos(a)), radial * Math.sin(a)];
    };
    for (let j = 0; j < count; j++) {
      const left = j === 0 ? 0 : (j + 0.008) / count;
      const right = j === count - 1 ? 1 : (j + 0.992) / count;
      const keystone = j === count - 1;
      const w = width * (keystone ? 1.09 : 1);
      piece.setHex(tint).multiplyScalar(keystone ? 1.1 : 0.67 + rand() * 0.32);
      const path = [edge(left, 0), edge(left, w), edge(right, w), edge(right, 0)];
      prism(b, material, at, yaw, path, depth * (keystone ? 1.05 : 0.97 + rand() * 0.03), piece.getHex());
    }
  }
}

/** A recessed leaded window. Its reveal shades the lower sill and the
 * ironwork is independent of the glowing glass, including in reflections. */
export function lancet(b: Batch, at: XYZ, yaw: number, width: number, height: number, tint: number, pair = false) {
  const p = facade(at, yaw);
  const turn: XYZ = [0, yaw, 0];
  const r = width * 0.5;
  const rise = width * 0.79;
  const wall = height - rise;
  const frame = Math.min(0.129, width * 0.26);
  const gothic = (w: number, h: number, peak: number): Point[] => [
    [-w, 0],
    [w, 0],
    [w, h],
    [w * 0.76, h + peak * 0.48],
    [0, h + peak],
    [-w * 0.76, h + peak * 0.48],
    [-w, h]
  ];
  prism(b, 'black', p(0, -0.056, -0.17), yaw, gothic(r + 0.044, wall + 0.09, rise), 0.182, 0xffffff);
  const n = pair ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const x = pair ? r * (i - 0.5) : 0;
    const half = (r / n) * 0.74;
    const top = pair ? wall + rise * 0.27 : wall + rise * 0.72;
    if (tint) {
      prism(b, 'light', p(x, 0.086, 0.015), yaw, gothic(half, wall - 0.18, top - wall), 0.009, tint);
      const panes = Math.max(2, Math.round(wall / 0.35));
      for (let k = 1; k < panes; k++) {
        b.box('iron', p(x, (wall * k) / panes, 0.03), [half * 2.36, 0.025, 0.036], 0, 0xbda48c, turn);
      }
    }
  }
  if (pair) {
    b.box('stone', p(0, wall / 2, 0.062), [0.092, wall, 0.12], 0, 0xe0e2e3, turn);
    const oculus = p(0, wall + rise * 0.446, 0.042);
    b.hoop('stone', oculus, r * 0.256, r * 0.074, turn, 12, 4);
    if (tint) b.put(new T.CircleGeometry(r * 0.25, 12), 'light', oculus, [1, 1, 1], turn, tint);
  }
  for (const side of [-1, 1]) {
    b.box('stone', p(side * (r + frame * 0.5), wall / 2, 0.041), [frame, wall, 0.212], 0, 0xaeb3b9, turn);
    b.box('slate', p(side * (r + frame * 0.5), wall, 0.057), [frame + 0.065, 0.137, 0.262], 0, 0xafadc8, turn);
  }
  b.box('stone', p(0, -0.027, 0.059), [width + frame * 3, 0.14, 0.342], 0, 0xd1d4ce, turn);
  b.box('slate', p(0, -0.145, 0.022), [width + frame * 2.37, 0.113, 0.29], 0, 0xc9cdf0, turn);
  arch(b, p(0, wall, -0.067), yaw, r, rise, frame, 0.229, 3);
}

/** Overlapping skirts flare out at the eaves of the wet slate roof. */
export function spire(b: Batch, [x, y, z]: XYZ, radius: number, height: number, sides = 16) {
  const c: XYZ = [x, y, z];
  const shape: Course[] = [
    [0, 0.75, 0x938a81],
    [0.017, 1.02, 0x8c8b8c],
    [0.046, 1.026],
    [0.11, 0.83],
    [0.235, 0.69, 0xe3e5ed],
    [0.239, 0.72],
    [0.51, 0.41, 0xc9cbd5],
    [0.513, 0.438],
    [0.77, 0.181, 0xbbc9d6],
    [0.776, 0.19],
    [1, 0.018]
  ];
  profile(
    b,
    'slate',
    c,
    sides,
    shape.map(([h, r, color]) => [h * height, r * radius, color])
  );
  for (let j = 0; j < sides; j += 2) {
    const a = (j * Math.PI * 2) / sides;
    const edge = (i: number): XYZ => {
      const [h, r] = shape[i];
      return [x + (radius * r + 0.01) * Math.sin(a), y + height * h, z + (radius * r + 0.01) * Math.cos(a)];
    };
    for (const [i, k] of [
      [2, 3],
      [3, 5],
      [5, 7],
      [7, 9],
      [9, 10]
    ]) {
      b.beam('iron', edge(i), edge(k), radius * 0.017, radius * 0.015, 0, 0xbcbbbc);
    }
  }
  const peak = y + height;
  b.rod('brass', [x, peak - 0.27, z], [x, peak + radius * 0.33, z], radius * 0.041, 8, 0xf9d598, 0.05);
  b.rod('brass', [x, peak - 0.21, z], [x, peak - 0.064, z], radius * 0.075, 8, 0xffeeb7, 0.63);
}

/** Casks and boxed stores are kept against the wall, outside the approach. */
export function barrel(b: Batch, x: number, y: number, z: number, size = 1) {
  const p: XYZ = [x, y, z];
  profile(
    b,
    'timber',
    p,
    12,
    [
      [0, 0.27, 0x8b8075],
      [0.25, 0.311],
      [0.47, 0.325],
      [0.71, 0.307],
      [0.89, 0.266],
      [0.89, 0.254, 0xc7b8a7],
      [0.878, 0.25],
      [0.878, 0.002]
    ],
    size
  );
  for (const [h, r] of [
    [0.047, 0.288],
    [0.25, 0.321],
    [0.64, 0.326],
    [0.82, 0.288]
  ]) {
    profile(
      b,
      'iron',
      p,
      12,
      [
        [h, r],
        [h + 0.043, r]
      ],
      size
    );
  }
}

export function crate(b: Batch, [x, y, z]: XYZ, width: number, height: number, depth: number, yaw: number) {
  const p = facade([x, y, z], yaw);
  const turn: XYZ = [0, yaw, 0];
  b.box('timber', p(0, height * 0.5), [width, height, depth], 0, 0x97846d, turn);
  for (const s of [-1, 1]) {
    const u = (s * width) / 2 - s * 0.033;
    const w = (s * depth) / 2 + s * 0.007;
    b.box('iron', p(u, height * 0.5), [0.054, height + 0.014, depth + 0.043], 0, 0xd5cabf, turn);
    b.box('timber', p(0, height - 0.032, w), [width + 0.02, 0.072, 0.062], 0, 0xbeb2a0, turn);
    b.box('timber', p(0, 0.047, w), [width + 0.02, 0.082, 0.062], 0, 0xbeb2a0, turn);
    b.beam('timber', p(-width * 0.441, 0.082, w), p(width * 0.441, height - 0.069, w), 0.061, 0.062, 0);
  }
}

export function ledger(b: Batch) {
  const rand = random(245);
  const x = 1.72,
    z = 1.86;
  // Saw-horse desk with cross rails, trestles and a drop-front brass lock.
  b.box('timber', [x, 0.945, z], [1.03, 0.108, 0.642], 0.012, 0xd8c5a5, [0, 0, 0], [0.89, 0.54]);
  b.box('timber', [x, 0.828, z], [0.883, 0.128, 0.472], 0.006, 0x967862);
  b.box('iron', [x, 0.856, z + 0.24], [0.114, 0.106, 0.037]);
  b.rod('brass', [x, 0.85, z + 0.25], [x, 0.85, z + 0.285], 0.024, 6);
  for (const u of [x - 0.411, x + 0.411]) {
    b.box('timber', [u, 0.051, z], [0.133, 0.1, 0.59], 0.009, 0xa3957f);
    for (const dir of [-1, 1]) {
      b.beam('timber', [u, 0.042, z + 0.226 * dir], [u, 0.902, z + 0.102 * dir], 0.082, 0.087, 0.006);
      b.box('iron', [u, 0.109, z + 0.215 * dir], [0.092, 0.051, 0.096]);
      b.rod('brass', [u, 0.986, z + 0.26 * dir], [u, 1.004, z + 0.26 * dir], 0.018, 7);
    }
  }
  b.box('timber', [x, 0.247, z], [0.911, 0.062, 0.381], 0.007);
  // Raised spine, uneven parchment, rulings and two columns of entries.
  b.box('timber', [1.676, 1.012, z], [0.54, 0.023, 0.425], 0.004, 0x845445);
  for (const side of [-1, 1]) {
    const u = 1.676 + side * 0.124;
    const tilt = side * 0.052;
    b.put(
      new T.BoxGeometry(0.242, 0.032, 0.397),
      'stone',
      [u, 1.043, z],
      [1, 1, 1],
      [0, 0, tilt],
      new T.Color(3.28, 2.3, 1.26),
      [0.096, 0.14]
    );
    b.box('iron', [u - 0.06, 1.057, z], [0.002, 0.001, 0.36], 0, 0x82442b);
    for (let i = 0; i < 13; i++) {
      const row = 1.69 + i * 0.027;
      b.box('iron', [u - 0.084, 1.056, row], [0.016, 0.001, 0.003], 0, 0x884626);
      for (let j = 0; j < 3; j++) {
        const left = j * 0.046 - 0.029;
        b.box(
          'iron',
          [u + left, 1.06 + left * tilt, row + rand() * 0.004],
          [0.012 + rand() * 0.034, 0.001, 0.002 + rand() * 0.003],
          0,
          0x4e2a1a,
          [0, 0, tilt]
        );
      }
    }
  }
  b.box('iron', [1.676, 1.038, z], [0.02, 0.026, 0.398], 0, 0x753d29);
  b.rod('brass', [1.489, 1.056, 1.725], [1.489, 1.072, 1.725], 0.036, 10, 0xf82619);
  b.box('timber', [1.45, 1.02, 2.027], [0.038, 0.016, 0.146], 0, 0xeb4b25);
  // A stoppered inkpot, feather and a pair of sealed dispatches.
  profile(b, 'iron', [2.038, 1, 1.965], 8, [
    [0, 0.043],
    [0.051, 0.05],
    [0.072, 0.027],
    [0.098, 0.028]
  ]);
  b.rod('brass', [2.038, 1.084, 1.965], [2.038, 1.097, 1.965], 0.031, 8);
  b.rod('brass', [2.038, 1.055, 1.965], [2.158, 1.33, 1.965], 0.004, 6, 0xffdb92, 0.3);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const h = i * 0.016;
      const q = 0.014 * Math.sin((i * Math.PI) / 10) + 0.014;
      b.beam(
        'stone',
        [2.077 + h * 0.44, 1.142 + h, 1.965],
        [2.096 + h * 0.44 + q * side, 1.184 + h, 1.965],
        0.014,
        0.003,
        0,
        i % 2 ? 0xd6c5a9 : 0xb0a693
      );
    }
  }
  for (const w of [1.649, 1.712]) {
    b.rod('stone', [1.956, 1.032, w], [2.217, 1.032, w], 0.033, 8, 0xf5d9a4);
    b.rod('brass', [2.056, 1.032, w], [2.085, 1.032, w], 0.035, 8, 0xcc5440);
  }
}

/** Two planked leaves with strap hinges, rivets and a drop ring. */
export function door(b: Batch, at: XYZ, yaw: number, half: number, height: number) {
  const p = facade(at, yaw);
  const turn: XYZ = [0, yaw, 0];
  const rand = random(Math.round(Math.abs(at[2] * 252)));
  b.box('black', p(0, height * 0.5, -0.048), [half * 2 + 0.14, height, 0.11], 0, 0xd0c8bc, turn);
  b.box('timber', p(0, height - 0.052, 0.095), [half * 2 + 0.24, 0.123, 0.217], 0, 0x988975, turn);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const u = s * (((i + 0.5) * half) / 5);
      b.box(
        'timber',
        p(u, height * 0.49, 0.034),
        [half / 5 - 0.013, height * 0.974, 0.071],
        0,
        new T.Color(0xb39c88).multiplyScalar(0.44 + rand() * 0.33).getHex(),
        turn,
        [half * 0.08, height * 0.34, rand(), rand()]
      );
    }
    b.box('timber', p(s * half, height / 2, 0.071), [0.134, height, 0.174], 0, 0xb6a38a, turn);
    for (const h of [0.162, 0.62, 0.86]) {
      b.box('iron', p(s * half * 0.519, height * h, 0.097), [half * 0.903, 0.103, 0.056], 0, 0xa59883, turn);
      for (const x of [0.126, 0.873]) {
        b.rod(
          'brass',
          p(x * s * half, h * height, 0.125),
          p(x * s * half, h * height, 0.155),
          0.028,
          6,
          0xad9277,
          0.39
        );
      }
    }
    b.box('iron', p(s * 0.168, height * 0.43, 0.088), [0.12, 0.177, 0.042], 0, 0xcfb591, turn);
    b.hoop('brass', p(s * 0.168, height * 0.42, 0.133), 0.082, 0.014, turn, 8, 3, 0xb59474);
  }
}

/** Weather the lower arrises independently. The full top footprint is kept
 * at the simulation's width, grade and longitudinal joints. */
export function coping(b: Batch, at: XYZ, size: XYZ, slope: number, tint: number, offset: [number, number]) {
  const stone = new RoundedBoxGeometry(...size, 1, 0.007);
  const pos = stone.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const [u, v] = offset;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const low = y < 0;
    const grain = Math.sin(97 * u + Math.sign(x) * 11 + Math.sign(z) * 33 + (low ? 1 : 0));
    const seam = Math.abs(z) > size[2] / 2 - 0.004;
    if (low) {
      pos.setX(i, x - Math.sign(x) * (0.005 + 0.003 * grain + v * 0.001));
      pos.setZ(i, z - Math.sign(z) * (0.006 + 0.005 * grain));
    }
    const shade = (seam ? 0.68 : 1) * (low ? 0.66 : 0.974) * (1 + 0.082 * grain);
    colors.set([shade, shade, shade], i * 3);
  }
  stone.setAttribute('color', new T.BufferAttribute(colors, 3));
  b.put(stone, 'lip', at, [1, 1, 1], [slope, 0, 0], tint, [0.35, 0.6, u, v]);
  stone.dispose();
}

/** One side of a springing arch beneath a pier. The underside curves
 * away from the hands and feet of anyone dangling from the cap. */
export function springer(b: Batch, at: XYZ, side: number, grade: number) {
  const yaw = Math.PI / 2;
  const p = facade(at, yaw);
  const point = (t: number, inset: number): Point => {
    const a = (t * Math.PI) / 2;
    const u = side * (4.796 - (4.374 + inset) * Math.cos(a));
    return [u, (4.668 + inset) * Math.sin(a) + grade * u];
  };
  const count = 11;
  const outline: Point[] = [
    [0, 0],
    [0, 5.25],
    [side * 4.796, 5.25 + side * 4.796 * grade]
  ];
  for (let i = count; i >= 0; i--) outline.push(point(i / count, 0.11));
  prism(b, 'granite', p(0, 0, -0.196), yaw, outline, 0.392, 0x8b98ab);
  for (let i = 0; i < count; i++) {
    const from = (i + 0.008) / count;
    const to = (i + 0.992) / count;
    const w = 0.486 - 0.065 * to;
    prism(
      b,
      'stone',
      p(0, 0, -w / 2),
      yaw,
      [point(from, 0), point(to, 0), point(to, 0.4), point(from, 0.4)],
      w,
      i % 2 ? 0xa2aabb : 0xadb7bf
    );
  }
}
