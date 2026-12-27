import { CanvasTexture } from 'three';

import { smooth } from '../crossing';
import { random } from '../stone';

// A single slow rise and decay, never a strobe. The crossing clock starts
// with the first step and stops on pause. No scheduling in wall-clock time.
const tower = [
  [1.18, 0.16, 0],
  [8.84, 0.45, 1]
];
const crossing = [
  [5.88, 0.38, 2],
  [21.13, 0.27, 3],
  [35.44, 0.45, 0],
  [58.28, 0.32, 1]
];
export function thunderhead(intro: boolean, time: number, previous: number, reduced: boolean) {
  let level = 0,
    tile = 0,
    rumble = false;
  for (const [start, peak, cell] of intro ? tower : crossing) {
    const t = time - start;
    if (t < 0 || t > 1.58) continue;
    if (!intro && previous < start + 1.17 && time >= start + 1.17) rumble = true;
    if (reduced) continue;
    level = peak * smooth(t / 0.175) * (1 - smooth((t - 0.175) / 0.763)) ** 2;
    tile = cell;
  }
  return { level, tile, rumble };
}

/** Four different discharge paths on the far side of the ridge. Bake a
 * single channel mask once, then scatter it through the moving cloud deck. */
export function filaments(low: boolean) {
  const canvas = document.createElement('canvas');
  const resolution = low ? 256 : 512;
  canvas.width = canvas.height = resolution * 2;
  const c = canvas.getContext('2d')!;
  const r = random(318);
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(resolution, resolution);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  function fork(x: number, y: number, dx: number, dy: number, width: number, depth: number) {
    const line = new Path2D();
    line.moveTo(x, y);
    const n = depth === 2 ? 32 : 11;
    const spread = Math.hypot(dx, dy);
    const branch = dx > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const a = x + dx / n + (r() - 0.5) * spread * 0.074;
      const b = y + dy / n + (r() - 0.5) * spread * 0.049;
      line.lineTo((a + x) / 2 + (r() - 0.5) * spread * 0.025, (b + y) / 2 + (r() - 0.5) * spread * 0.017);
      line.lineTo(a, b);
      x = a;
      y = b;
      if (depth > 0 && i > 1 && i < 0.85 * n && r() < 0.207) {
        const d = spread * (0.14 + 0.23 * r());
        fork(x, y, (r() < 0.44 ? -branch : branch) * d, d * r() * 0.97, width * 0.526, depth - 1);
      }
    }
    for (const [s, alpha] of [
      [11, 0.043],
      [4, 0.127],
      [1, 0.97]
    ]) {
      c.lineWidth = width * s;
      c.strokeStyle = 'rgba(255,255,255,' + alpha + ')';
      c.stroke(line);
    }
  }
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(i % 2, Math.floor(i / 2));
    c.beginPath();
    c.rect(0.006, 0.006, 0.988, 0.988);
    c.clip();
    fork(0.31 + r() * 0.34, 0.055, (r() - 0.5) * 0.51, 0.93, 0.00334, 2);
    c.restore();
  }
  const map = new CanvasTexture(canvas);
  map.name = 'Distant storm forks';
  return map;
}
