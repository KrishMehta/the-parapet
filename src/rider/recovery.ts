import { Vector3 } from 'three';

import { GRADE, HALF_WIDTH, height as stoneHeight } from '../crossing';

export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function ease(a: number, b: number, t: number) {
  const x = clamp((t - a) / (b - a));
  return x * x * (3 - 2 * x);
}

// Coordinates relative to the lip in metres. First draw the chest up, then
// roll the hips over the stone, plant one knee and turn to face the ridge.
const lift = [
  // time, hip height, outward offset, chest pitch, turn fraction
  [0, -0.652, 0.32, -0.096, 0],
  [0.1, -0.63, 0.306, -0.027, 0],
  [0.22, -0.49, 0.286, 0.21, 0],
  [0.36, -0.192, 0.282, 0.56, 0],
  [0.46, -0.049, 0.226, 0.83, 0],
  [0.56, 0.096, 0.15, 1.09, 0.035],
  [0.64, 0.21, 0.052, 1.13, 0.12],
  [0.74, 0.309, -0.048, 1.03, 0.34],
  [0.82, 0.427, -0.142, 0.823, 0.7],
  [0.91, 0.717, -0.225, 0.343, 0.96],
  [1, 0.92, -0.23, 0.04, 1]
];

function track(keys: number[][], progress: number) {
  const p = clamp(progress);
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] < p) i++;
  const a = keys[Math.max(i - 1, 0)], b = keys[i];
  const c = keys[i + 1], d = keys[Math.min(i + 2, keys.length - 1)];
  const span = c[0] - b[0], t = (p - b[0]) / span;
  function channel(j: number) {
    const u = i === 0 ? 0 : span * (c[j] - a[j]) / (c[0] - a[0]);
    const v = i + 2 === keys.length ? 0 : span * (d[j] - b[j]) / (d[0] - b[0]);
    const delta = c[j] - b[j];
    return b[j] + t * (u + t * (3 * delta - 2 * u - v + t * (u + v - 2 * delta)));
  }
  return [channel(1), channel(2), channel(3), channel(4)];
}

export function mantle(progress: number) {
  const [height, outside, pitch, turn] = track(lift, progress);
  // Keep the group at foot level again once the feet have purchase.
  const hip = mix(1.098, 0.92, ease(0, 0.2, progress)) - 0.435 * Math.sin(Math.PI * ease(0.18, 1, progress));
  return { height, outside: Math.max(-HALF_WIDTH, outside), pitch, hip, turn: clamp(turn) };
}

export function pullPose(side: number, distance: number, progress: number) {
  const { height, outside, hip, turn } = mantle(progress);
  return {
    x: side * (HALF_WIDTH + outside),
    y: stoneHeight(distance) + height - hip,
    z: -distance,
    yaw: side * Math.PI / 2 * (1 - turn)
  };
}

// Tangential distance, ankle height, outward offset and toe pitch.
const lead = [
  [0, 0.229, -1.429, 0.308, -0.45],
  [0.22, 0.185, -1.218, 0.348, -0.77],
  [0.36, 0.334, -0.798, 0.33, -0.84],
  [0.46, 0.494, -0.351, 0.3, -1.04],
  [0.52, 0.544, -0.045, 0.231, -1.13],
  [0.568, 0.529, 0.211, 0.196, -1.06],
  [0.615, 0.469, 0.236, 0.085, -0.91],
  [0.646, 0.426, 0.217, 0.041, -0.84],
  [1, 0.426, 0.217, 0.041, -0.84]
];
const trail = [
  [0, 0.234, -1.439, 0.315, -0.51],
  [0.22, 0.173, -1.254, 0.33, -0.56],
  [0.36, 0.186, -0.975, 0.292, -0.67],
  [0.48, 0.175, -0.847, 0.252, -0.94],
  [0.56, 0.179, -0.69, 0.234, -0.95],
  [0.66, 0.216, -0.469, 0.253, -1.13],
  [0.74, 0.266, -0.241, 0.319, -1.23],
  [0.795, 0.334, 0.173, 0.19, -0.86],
  [0.837, 0.298, 0.227, -0.098, -0.51],
  [0.882, 0.103, 0.143, -0.29, -0.15],
  [0.916, 0, 0.091, -0.3, 0],
  [1, 0, 0.091, -0.3, 0]
];
const kneeGuide = [
  [0, 0.36, -1.04, 0.296, 0],
  [0.45, 0.451, -0.46, 0.241, 0],
  [0.6, 0.508, -0.165, 0.268, 0],
  [0.7, 0.494, 0.046, 0.27, 0],
  [0.752, 0.368, 0.23, 0.37, 0],
  [0.79, 0.135, 0.24, 0.415, 0],
  [0.82, -0.124, 0.192, 0.326, 0],
  [0.85, -0.229, 0.235, 0.023, 0],
  [0.89, -0.159, 0.354, -0.261, 0],
  [1, -0.103, 0.51, -0.1, 0]
];
const yAxis = new Vector3(0, 1, 0);
const incline = Math.atan(GRADE);

/** Load-bearing points of one unflexed boot. Both feet share their cut,
 * but men's and women's soles differ in reach and width. Store the bottom
 * vertices in the ankle frame so the rolling toe can find the top course. */
export function footprint(positions: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number }, halfHip: number) {
  const sole: Vector3[] = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i);
    if (y < 0.09 && x > 0) sole.push(new Vector3(x - halfHip, y - 0.093, positions.getZ(i)));
  }
  return function support(pitch: number, yaw: number, side: number, distance?: number) {
    const c = Math.cos(pitch), s = Math.sin(pitch);
    let ground = 0;
    if (distance !== undefined) {
      for (const p of sole) {
        const bed = stoneHeight(distance - s * p.y - c * p.z);
        ground = Math.max(ground, bed - c * p.y + s * p.z);
      }
      return ground - stoneHeight(distance);
    }
    const nx = -side * GRADE * Math.sin(yaw);
    const ny = c + GRADE * s * Math.cos(yaw);
    const nz = -s + GRADE * c * Math.cos(yaw);
    for (const p of sole) ground = Math.max(ground, -(nx * p.x + ny * p.y + nz * p.z));
    return ground;
  };
}

/** Rotate wall-space trajectories into the rider frame as the hips turn. */
export function dangling(side: number, edge: number, progress: number, time: number, support: ReturnType<typeof footprint>) {
  const { height, outside, hip, turn } = mantle(progress);
  const leading = side === edge;
  const [span, up, out, lift] = track(leading ? lead : trail, progress);
  const yawBody = edge * (1 - turn) * Math.PI / 2;
  const sway = 1 - ease(0, 0.23, progress);
  const settle = leading ? ease(0.902, 0.991, progress) : ease(0.854, 0.903, progress);
  const place = leading ? ease(0.55, 0.638, progress) : 0;
  const roll = ease(0.645, 0.816, progress);
  const yaw = edge * (1 - ease(leading ? 0.627 : 0.509, 0.817, progress)) * Math.PI / 2;
  const pitch = mix(lift, mix(-0.843, incline, roll), place) * (1 - settle) + settle * incline;
  const ankle = new Vector3(edge * (out + HALF_WIDTH + sway * 0.051 * Math.cos(time * 3.11 + side)),
    up, -edge * side * (span + sway * 0.022 * Math.sin(time * 3.6 + side)));
  if (leading) {
    const anchor = 0.192 * Math.cos(pitch) + 0.064 * Math.sin(pitch);
    const x = edge * 0.116 + anchor * Math.sin(yaw);
    const z = -0.396 + anchor * Math.cos(yaw);
    const ground = support(pitch, yaw, side);
    ankle.lerp(new Vector3(x, ground - z * GRADE, z), place);
  }
  ankle.lerp(new Vector3(side * 0.07, 0.0871 - side * 0.002, side * 0.04), settle);
  if (leading) ankle.y += 0.061 * Math.sin(Math.PI * settle);
  const rootX = edge * (HALF_WIDTH + outside);
  ankle.x -= rootX;
  ankle.y += hip - height;
  ankle.applyAxisAngle(yAxis, -yawBody);
  const tuck = ease(0.32, 0.59, progress) * (1 - ease(0.74, 0.9, progress));
  const pole = new Vector3(side, tuck, -0.095 + 0.84 * ease(0.31, 0.533, progress));
  pole.applyAxisAngle(yAxis, Math.PI / 2 * edge * turn);
  pole.lerp(new Vector3(side * 0.235, 0.35, -1), ease(0.654, 0.814, progress));
  if (!leading) {
    const [x, y, z] = track(kneeGuide, progress);
    pole.set(edge * x - rootX, y - height, z).applyAxisAngle(yAxis, -yawBody);
    pole.x -= side * 0.095;
  }
  pole.lerp(new Vector3(side * 0.19, 0, -1), ease(0.89, 1, progress));
  return { ankle, pitch, yaw: yaw - yawBody, pole };
}
