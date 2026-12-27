import { Vector3 } from 'three';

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
  return { height, outside, pitch, hip, turn: clamp(turn) };
}

export function pullPose(side: number, distance: number, progress: number) {
  const { height, outside, hip, turn } = mantle(progress);
  return {
    x: side * (0.23 + outside),
    y: 0.05 * distance + height - hip,
    z: -distance,
    yaw: side * Math.PI / 2 * (1 - turn)
  };
}

const lead = [
  // time, tangential distance, ankle height, outward offset, toe pitch
  [0, 0.229, -1.429, 0.308, -0.45],
  [0.22, 0.185, -1.218, 0.348, -0.77],
  [0.36, 0.334, -0.798, 0.33, -0.84],
  [0.48, 0.494, -0.351, 0.3, -1.04],
  [0.56, 0.551, -0.095, 0.217, -1.13],
  [0.66, 0.527, 0.218, 0.114, -0.83],
  [0.74, 0.426, 0.202, -0.095, -0.24],
  [0.82, 0.279, 0.107, -0.126, 0],
  [0.9, 0.11, 0.0925, -0.155, 0],
  [1, 0.04, 0.089, -0.16, 0]
];
const trail = [
  [0, 0.234, -1.439, 0.315, -0.51],
  [0.22, 0.173, -1.254, 0.33, -0.56],
  [0.36, 0.186, -0.975, 0.292, -0.67],
  [0.48, 0.175, -0.847, 0.252, -0.94],
  [0.56, 0.179, -0.69, 0.234, -0.95],
  [0.66, 0.216, -0.469, 0.253, -1.13],
  [0.74, 0.266, -0.241, 0.319, -1.23],
  [0.81, 0.309, 0.198, 0.19, -0.86],
  [0.86, 0.252, 0.248, -0.025, -0.51],
  [0.93, 0.111, 0.123, -0.256, -0.08],
  [1, 0.04, 0.085, -0.3, 0]
];

/** Rotate wall-space trajectories into the rider frame as the hips turn. */
export function dangling(side: number, edge: number, progress: number, time: number) {
  const { height, outside, hip, turn } = mantle(progress);
  const [span, up, out, pitch] = track(side === edge ? lead : trail, progress);
  const twist = edge * turn * Math.PI / 2;
  const sway = 1 - ease(0, 0.23, progress);
  const plant = ease(0.78, 1, progress);
  const ankle = new Vector3(side * (span + sway * 0.022 * Math.sin(time * 3.6 + side)),
    up + hip - height, out - outside + sway * 0.051 * Math.cos(time * 3.11 + side));
  // The leading leg travels along the edge until the heel clears it.
  const pole = new Vector3(side * (1 - 0.82 * plant), 0.03, -0.07 - 0.93 * plant);
  ankle.applyAxisAngle(yAxis, twist);
  ankle.lerp(new Vector3(side * 0.07, 0.0871 - side * 0.002, side * 0.04), ease(0.87, 1, progress));
  const yaw = edge * (turn - ease(0.51, 0.88, progress)) * Math.PI / 2;
  return { ankle, pitch: pitch + 0.05 * plant, yaw, pole };
}

const yAxis = new Vector3(0, 1, 0);
