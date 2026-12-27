import * as T from 'three';

import { arch, barrel, coping, crate, door, facade, lamp, lancet, ledger, spire, springer } from './architecture';
import { DROP, GRADE, HALF_WIDTH, LENGTH, RISE, height } from './crossing';
import { mountainLight } from './light';
import { footSpray } from './precipitation';
import { wetView } from './reflection';
import { crossbars } from './standards';
import { wetStone, wetPaving } from './storm';
import { A, Batch, materials, random, type XYZ } from './stone';

type Palette = Pick<Awaited<ReturnType<typeof materials>>, 'mat'>;
const angle = Math.atan(GRADE);
const run = Math.hypot(1, GRADE);

function crossing(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const r = random(3426);
  // The top face and the support plane are coincident, including at both abutments.
  const block = (
    d: number,
    w: number,
    depth: number,
    length: number,
    top: number,
    name: 'lip' | 'slate' | 'granite',
    tint: number
  ) => {
    const h = top + depth / 2;
    const centre: XYZ = [0, height(d) - h / run, -d - (h * GRADE) / run];
    const size: XYZ = [w, depth, length * run];
    if (name === 'lip') coping(b, centre, size, angle, tint, [r(), r()]);
    else b.box(name, centre, size, 0, tint, [angle, 0, 0], [length * 0.46, depth * 0.46]);
  };
  block(35, HALF_WIDTH * 2 - 0.031, 0.33, LENGTH, 0.0035, 'slate', 0x666767);
  block(35, 0.401, 1.14, LENGTH, 0.316, 'granite', 0xa0b0c9);
  for (let d = 0; d < LENGTH;) {
    const step = LENGTH - d < 1.05 ? LENGTH - d : 0.54 + r() * 0.31;
    const tint = new T.Color(0xe2edf7).multiplyScalar(0.65 + 0.35 * r()).getHex();
    block(d + step / 2, HALF_WIDTH * 2, 0.317, step - 0.002, 0, 'lip', tint);
    d += step;
  }
  b.bake(kit, scene);

  // Slender springing arches spread the load into two tapered piers.
  for (const d of [16, 54]) {
    const spring = height(d) - 6.62;
    b.rod('granite', [0, -DROP - 3, -d], [0, spring, -d], 1.524, 12, 0x939fb0, 0.52);
    for (const [h, radius] of [
      [-16, 1.128],
      [-6.43, 0.975],
      [-0.94, 0.903],
      [-0.3, 0.941]
    ]) {
      b.rod('slate', [0, spring + h, -d], [0, spring + h + 0.25, -d], radius, 12, 0xe9ebf3, 1.09);
    }
    b.box('stone', [0, spring - 0.084, -d], [1.129, 0.245, 1.542], 0, 0x97a4ba);
    for (const side of [-1, 1]) springer(b, [0, spring, -d], side, GRADE);
  }
  b.bake(kit, scene, false);
}

function tower(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const radius = 5,
    centre = 5;
  const top = new T.Shape();
  top.absarc(0, 0, radius, 0, Math.PI * 2, false);
  const gap = new T.Path();
  gap.moveTo(-1.24, 0.56);
  gap.lineTo(1.24, 0.56);
  gap.lineTo(1.24, -4.18);
  gap.lineTo(-1.24, -4.18);
  gap.closePath();
  top.holes.push(gap);
  b.put(new T.ShapeGeometry(top, 32), 'cobble', [0, 0, centre], [1, 1, 1], [-A, 0, 0], 0xb2c0d1, [0.34, 0.34]);
  b.put(
    new T.CylinderGeometry(radius, 5.5, 44, 48, 1, true),
    'granite',
    [0, -22, centre],
    [1, 1, 1],
    [0, 0, 0],
    0xb4bfd3,
    [12, 17]
  );
  // Broad steps underneath the arched stair opening.
  for (let i = 0; i < 16; i++) {
    b.box(
      'stone',
      [0, -0.12 - i * 0.166, 4.59 + i * 0.3],
      [2.5, 0.239, 0.32],
      0.013,
      i % 2 ? 0xafb6c1 : 0x9ea8b5,
      [0, 0, 0],
      [1.34, 0.28, 0.2, i * 0.23]
    );
    // Narrow projecting nosings catch the light below the worn treads.
    const level = -i * 0.166;
    const front = 4.748 + i * 0.3;
    b.box('slate', [0, level - 0.052, front], [2.44, 0.032, 0.022], 0.006, 0xb8bac0);
    for (const side of [-1, 1]) {
      b.box('iron', [side * 1.054, level - 0.069, front], [0.117, 0.144, 0.028], 0, 0xbda288);
      for (const y of [0.036, 0.107]) {
        b.rod(
          'brass',
          [side * 1.054, level - y, front + 0.012],
          [side * 1.054, level - y, front + 0.022],
          0.014,
          7,
          0xaf9064,
          0.72
        );
      }
    }
  }
  for (const side of [-1, 1]) {
    b.box('granite', [1.53 * side, 0.78, 6.98], [0.6, 6.92, 5.21], 0.014, 0x969caf, [0, 0, 0], [2.7, 2.58]);
    for (let j = 0; j < 8; j++) {
      b.box(
        'stone',
        [side * 1.51, j * 0.31 + 0.155, 4.34],
        [0.66, 0.305, 0.48],
        0.017,
        j % 2 ? 0xb5babd : 0x949daa,
        [0, 0, 0],
        [0.5, 0.26, 0.3, j * 0.2]
      );
    }
    b.box('slate', [side * 1.51, 2.46, 4.34], [0.81, 0.15, 0.72], 0.01);
    for (const z of [4.96, 8.45]) {
      lamp(b, side * 0.97, z < 6 ? 0.827 : 0.57, z, 0.82, true);
    }
  }
  // Nested archivolts carry a ribbed enclosure above the last flight.
  arch(b, [0, 2.47, 4.617], Math.PI, 1.18, 1.386, 0.476, 0.585, 9, 'stone', 0xcacfd4, [1.825, 1.774]);
  arch(b, [0, 2.47, 4.069], Math.PI, 1.183, 1.381, 0.128, 0.098, 11, 'slate');
  arch(b, [0, 2.47, 4.084], Math.PI, 1.583, 1.761, 0.123, 0.105, 11);
  for (const z of [4.79, 6.86, 8.92]) {
    arch(b, [0, 2.355, z], 0, 1.138, 1.42, 0.22, 0.25, 7, 'stone', 0x9199a6, [1.272, 1.81]);
    for (const side of [-1, 1]) {
      b.box('stone', [side * 1.219, 0.078, z + 0.125], [0.174, 4.57, 0.268], 0, 0x777e8d);
      b.box('slate', [side * 1.21, 2.32, z + 0.122], [0.261, 0.197, 0.331]);
    }
  }
  for (const side of [-1, 1]) {
    // Lamps stand in shallow dressed niches. Mounts meet the wall at both ends.
    for (const z of [4.96, 8.45]) {
      const x = 1.185 * side;
      const mount = z < 6 ? 0.257 : 0;
      b.box('iron', [x, mount + 0.564, z], [0.078, 0.699, 0.177], 0.016, 0xb3a393);
      b.beam('iron', [x, mount + 0.534, z], [0.97 * side, mount + 0.511, z], 0.057, 0.059, 0);
      b.rod('brass', [x - side * 0.035, mount + 0.826, z], [x - side * 0.06, mount + 0.826, z], 0.045, 8);
    }
    // A handrail runs down the stairwell only.
    b.rod('timber', [side * 1.092, 0.88, 4.42], [side * 1.092, -1.78, 9.22], 0.049, 9, 0xbd9b7c);
    for (let j = 0; j < 5; j++) {
      const h = 0.887 - j * 0.602;
      b.beam(
        'iron',
        [side * 1.277, h - 0.197, 4.44 + j * 1.09],
        [side * 1.086, h, 4.44 + j * 1.09],
        0.056,
        0.054,
        0,
        0x92887d
      );
    }
  }
  b.box('granite', [0, 0.62, 9.39], [3, 7.29, 0.3], 0, 0x474451);
  lancet(b, [0, 0.31, 9.221], Math.PI, 0.38, 2.15, 0x796957);
  b.box('slate', [0, 4.225, 6.94], [3.91, 0.25, 5.45], 0.04, 0xd2c7bb, [0, 0, 0], [2, 3]);
  const dice = random(861);
  for (let i = 2; i < 43; i++) {
    const a = (Math.PI * i) / 22;
    const p = (h: number, r = 4.78): XYZ => [Math.sin(a) * r, h, centre - Math.cos(a) * r];
    const turn: XYZ = [0, -a, 0];
    const close = i < 7 || i > 37;
    const edge = close ? 0.012 : 0;
    b.box('granite', p(0.335), [0.724, 0.67, 0.52], 0, 0x9ca9b7, turn);
    b.box('slate', p(0.612), [0.697, 0.114, 0.591], 0, 0xa5a7a8, turn);
    b.box('stone', p(0.701), [0.69, 0.093, 0.635], edge, 0xd5d2c8, turn, [0.442, 0.416, dice(), 0.4]);
    if (i % 2 !== 0) continue;
    // Individual quoins and a projecting drip course. Avoid a repeated
    // vertical texture seam at eye level as the player leaves the turret.
    for (let j = 0; j < 3; j++) {
      const h = 0.221;
      b.box(
        'stone',
        p(0.81 + j * h),
        [0.711 + dice() * 0.009, h - 0.0025, 0.548 + dice() * 0.013],
        edge,
        j % 2 ? 0xb2b1b3 : 0xc2c6ca,
        turn,
        [0.485, 0.14, dice(), dice()]
      );
    }
    b.box('stone', p(1.329), [0.739, 0.049, 0.581], 0, 0xe1d9cc, turn);
    b.box('slate', p(1.396), [0.777, 0.087, 0.618], edge, 0xcfd1d2, turn, [0.428, 0.398, 0.3, dice()]);
    if (close) {
      const o = facade(p(0.977, 4.488), -a);
      for (const side of [-1, 1]) {
        b.box('iron', o(side * 0.206, 0, 0), [0.04, 0.37, 0.034], 0, 0xa6a598, turn);
        for (const h of [-0.138, 0.14]) {
          b.rod('brass', o(side * 0.206, h), o(side * 0.206, h, 0.031), 0.015, 6, 0xab9179, 0.53);
        }
      }
    }
  }
  // A slate threshold closes the tangent gap where the flat cap meets the circular floor.
  b.box('stone', [0, -0.14, 0.192], [1.95, 0.28, 0.386], 0.004, 0xb5bfcb, [0, 0, 0], [1.2, 0.38]);
  for (const side of [-1, 1]) {
    lamp(b, 1.346 * side, 1.52, 0.42, 0.8, true);
    b.rod('iron', [side * 2.754, 0.36, 1.078], [side * 2.754, 4.29, 1.078], 0.047, 10);
    b.rod('brass', [side * 2.754, 4.23, 1.078], [side * 2.754, 4.58, 1.078], 0.082, 6, 0xffffff, 0.05);
  }

  crossbars(b, true);
  ledger(b);
  // Inward-facing benches and expedition stores sit behind the queue.
  for (const side of [-1, 1]) {
    const x = 3.92 * side;
    b.box('timber', [x, 0.49, 5.23], [0.47, 0.084, 2.28], 0.012, 0xc5af95);
    for (const z of [4.284, 6.157]) b.box('timber', [x, 0.225, z], [0.359, 0.455, 0.123]);
    barrel(b, 2.57 * side, 0, 7.66, 1.17);
    crate(b, [3.21 * side, 0, 6.97], 0.81, 0.48, 0.64, 0.41 * side);
  }
  for (const mesh of b.bake(kit, scene)) mesh.userData.reflect = true;
}

function gate(b: Batch, y: number) {
  // A raised portcullis, nested vault and barred inner doors. Keep the
  // route visible deep into the second chamber from the crossing.
  const z = -93.44;
  const opening = 1.995,
    spring = 3.41,
    rise = 2.67;
  for (const [dz, size] of [
    [-4.15, 0.79],
    [-2.48, 0.52],
    [-0.56, 1.46]
  ]) {
    arch(
      b,
      [0, y + spring, z + dz],
      0,
      opening,
      rise,
      0.48,
      size,
      9,
      'stone',
      dz < -1 ? 0x818493 : 0xc8c6c1,
      [3.13, 3.34]
    );
  }
  arch(b, [0, y + spring, z + 0.762], 0, opening, rise, 0.171, 0.225, 11, 'slate');
  arch(b, [0, y + spring, z + 0.73], 0, 2.42, 3.13, 0.156, 0.247, 11);
  b.box('granite', [0, y + 6.74, z - 2.13], [5.95, 0.43, 6.27], 0, 0x80899a);
  b.box('stone', [0, y + 6.768, z - 0.34], [6.11, 0.138, 2.9], 0, 0xd5cfc3);
  b.box('slate', [0, y + 6.91, z - 0.33], [6.32, 0.166, 3.14]);
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.888;
    b.box('granite', [x, y + 7.332, z + 0.577], [0.592, 0.704, 0.781], 0, 0xa4afbf);
    b.box('slate', [x, y + 7.715, z + 0.577], [0.685, 0.138, 0.862]);
  }

  for (const side of [-1, 1]) {
    const x = side * 2.276;
    b.box('granite', [side * 2.64, y + 3.28, z - 2.314], [1.277, 6.55, 5.56], 0, 0x898994);
    for (let k = 0; k < 10; k++) {
      b.box(
        'stone',
        [x, y + 0.458 + k * 0.294, z + 0.623],
        [0.593, 0.291, 0.709],
        0,
        k % 2 ? 0xbac0c9 : 0xa39ea1,
        [0, 0, 0],
        [0.42, 0.206, k * 0.214, 0.08]
      );
    }
    for (const h of [0, 0.21, 3.01, 3.245]) {
      b.box('stone', [x, y + h + 0.11, z + 0.325], [0.746, 0.21, 1.482], 0, 0xd6d7d3);
    }
    for (const dz of [-2.22, -3.787]) {
      b.box('slate', [side * 1.98, y + 1.684, z + dz], [0.213, 3.39, 0.37]);
      b.box('stone', [side * 1.979, y + 3.346, z + dz], [0.38, 0.16, 0.467], 0, 0x8c8991);
    }
    for (const [u, h, d, size] of [
      [1.84, 1.91, 0.95, 1.28],
      [1.709, 2.81, -3.15, 0.84]
    ]) {
      lamp(b, side * u, y + h, z + d, size);
      b.beam('iron', [side * u, y + h - 0.062, z + d], [side * 2.05, y + h - 0.43, z + d - 0.091], 0.062, 0.064, 0);
      b.box('iron', [side * 1.936, y + h - 0.143, z + d], [0.527, 0.091, 0.284]);
    }
    // Narrow stair turrets stand clear of the carved portal.
    const tower = side * 3.329;
    const axis = z + 0.35;
    b.rod('granite', [tower, y, axis], [tower, y + 6.851, axis], 1.137, 16, 0xadb9ca, 0.85);
    for (const h of [0.28, 3.43, 6.44, 6.72]) {
      const r = 1.24 - 0.027 * h;
      b.rod('slate', [tower, y + h, axis], [tower, y + h + 0.188, axis], r, 16, 0xe8e4d8, 1.061);
    }
    lancet(b, [tower, y + 4.124, axis + 1.059], 0, 0.424, 1.94, side > 0 ? 0xac9081 : 0xd8ab81);
    spire(b, [tower, y + 6.779, axis], 1.289, 3.53, 12);
  }
  b.box('granite', [0, y + 3.286, z - 5.383], [4.72, 6.78, 0.57], 0, 0x70615c);
  door(b, [0, y + 1.65, z - 5.064], 0, 1.603, 2.751);
  lancet(b, [0, y + 4.563, z - 5.04], 0, 1.25, 1.636, 0x94725c, true);
  for (let k = 0; k < 11; k++) {
    b.box(
      'stone',
      [0, y + 0.15 * (k + 0.5), z - 0.26 - 0.342 * k],
      [4.024, 0.151, 0.347],
      0,
      k < 5 ? 0xb49778 : 0x837270,
      [0, 0, 0],
      [2.52, 0.175, k * 0.041, 0.72]
    );
  }
  b.box('slate', [0, y + 1.482, z - 4.57], [4.058, 0.33, 1.57]);
  // A double row of iron bindings seats the portcullis in the reveal.
  for (let j = -5; j <= 5; j++) {
    const u = j * 0.343;
    const top = spring + rise * Math.sqrt(1 - Math.abs(u) / opening);
    b.box('iron', [u, y + (top + 3.718) / 2, z - 0.12], [0.078, top - 2.889, 0.085]);
    b.rod('iron', [u, y + 3.305, z - 0.12], [u, y + 3.021, z - 0.12], 0.071, 4, 0xbcb2a1, 0.001);
  }
  for (const [h, w] of [
    [3.519, 4.167],
    [4.44, 3.814],
    [5.319, 2.558]
  ]) {
    b.box('iron', [0, y + h, z - 0.067], [w, 0.109, 0.06], 0, 0xe4d4bd);
    for (let j = 0.343; j < w / 2 - 0.08; j += 0.686) {
      for (const s of [-1, 1]) {
        b.rod('brass', [j * s, y + h, z - 0.042], [j * s, y + h, z + 0.016], 0.036, 6, 0xb79b73, 0.23);
      }
    }
  }
}

function gallery(b: Batch, y: number, side: number) {
  const yaw = -side * A;
  const turn: XYZ = [0, yaw, 0];
  const rand = random(side + 107);
  const bay = 3.39;
  const z0 = -72.51;
  const x = 10.417 * side;
  // The walls set back behind the outer arcade. The steps, doors and
  // stores sit under the eaves. The lanterns project over the gutter.
  b.box('granite', [side * 11.041, y + 2.14, -82.12], [0.254, 4.369, 23.932], 0, 0x8a909e);
  b.box('granite', [side * 10.44, y + 2.124, -73.13], [1.106, 4.358, 5.97], 0, 0x8b94a4);
  b.box('slate', [side * 10.63, y + 4.48, -82.122], [1.71, 0.32, 23.981], 0, 0xd7dbdf);
  b.box('stone', [side * 10.01, y + 4.271, -82.122], [0.49, 0.127, 23.968], 0, 0xbec0c2, [0, 0, 0], [0.252, 0.121]);
  for (let i = 0; i <= 6; i++) {
    const z = z0 - i * bay;
    const p = facade([x, y, z], yaw);
    b.box('granite', p(0, 1.291), [0.692, 2.612, 0.881], 0, 0xadb5c0, turn);
    b.box('slate', p(0, 0.236), [0.838, 0.478, 1.117], 0, 0xcecdca, turn);
    for (const h of [0.519, 2.336, 2.535]) {
      b.box('stone', p(0, h), [0.832, 0.144, 1.102], 0, 0xc5c7cc, turn);
    }
    b.box('iron', p(0, 1.951, 0.446), [0.169, 0.667, 0.134], 0, 0xd9d5cf, turn);
    b.beam('iron', p(0, 1.68, 0.45), p(0, 2.097, 0.763), 0.062, 0.086, 0);
    b.box('iron', p(0, 2.096, 0.646), [0.419, 0.076, 0.523], 0, 0xf1ebdd, turn);
    lamp(b, side * 9.7, y + 2.25, z, 1.37);
    if (i < 2) continue;

    const mid = z + bay / 2;
    const q = facade([x, y, mid], yaw);
    arch(b, q(0, 2.549, -0.476), yaw, 1.346, 1.481, 0.32, 0.942, 6, 'stone', 0xc8c8c4, [bay / 2, 1.849]);
    b.box('slate', q(0, 2.381, -0.353), [2.934, 0.155, 0.536], 0, 0xb8bcc2, turn);
    b.box('granite', q(0, 3.245, -0.434), [2.968, 1.658, 0.33], 0, 0x9b9ea6, turn);
    const recess = (i + side) % 3 === 0;
    if (recess) {
      b.box('timber', q(0, 1.181, -0.463), [2.895, 2.391, 0.097], 0, 0x66534a, turn);
      for (const v of [0.54, 1.52]) {
        b.box('timber', q(0, v, -0.231), [2.913, 0.125, 0.316], 0, 0x9c7f66, turn);
      }
      for (let j = 0; j < 6; j++) {
        const u = -1 + j * 0.196;
        const top = 1.741 + rand() * 0.221;
        b.rod('timber', q(u, 0.02, -0.028), q(u + 0.12, top, -0.084), 0.041, 6);
        b.rod('iron', q(u + 0.12, top, -0.084), q(u + 0.14, top + 0.278, -0.091), 0.087, 4, 0xd7cebf, 0.015);
      }
      barrel(b, ...q(0.742, 0, 0.061), 1.21);
      barrel(b, ...q(0.28, 0, 0.557), 0.832);
    } else {
      door(b, q(0, 0, -0.346), yaw, 1.259, 2.367);
    }
    const glow = [0xb1876a, 0xf5ddb5, 0x7f654d, 0xedbc8a, 0xd4b68d][(i + side + 5) % 5];
    lancet(b, q(0, 2.601, -0.237), yaw, 0.946, 1.352, glow, true);
  }
  b.box('slate', [side * 8.73, y + 0.009, -84.55], [0.459, 0.033, 17.536]);
  for (let i = 0; i < 36; i++) {
    b.box('iron', [side * 8.73, y + 0.027, -76.067 - i * 0.474], [0.362, 0.022, 0.061]);
  }
  // Quartermasters' stores in the shadow of the rear wall.
  const offset = side > 0 ? 0.89 : 0;
  crate(b, [side * (5.451 + offset), y, -92.354], 1.488, 0.83, 0.959, -side * 0.075);
  crate(b, [side * (5.297 + offset), y + 0.837, -92.353], 0.907, 0.554, 0.773, 0.059 * side);
  barrel(b, side * (6.86 + offset), y, -92.68, 1.34);
  barrel(b, side * (6.547 + offset), y, -91.861, 1.199);
  if (side < 0) crate(b, [-7.892, y, -92.601], 0.764, 0.565, 0.841, 0.274);
}

function watchtower(b: Batch, y: number, side: number) {
  const x = side * 6.8,
    z = -73.4;
  const ring = (h: number, size: number, radius: number, top: number) =>
    b.rod('slate', [x, y + h, z], [x, y + h + size, z], radius, 24, 0xf0f2f6, top / radius);
  b.rod('granite', [x, -24, z], [x, y + 8.812, z], 2.84, 24, 0xc2c8d1, 0.86);
  ring(0, 0.331, 2.861, 2.806);
  ring(0.34, 0.196, 2.806, 2.565);
  ring(3.732, 0.22, 2.53, 2.649);
  ring(4, 0.066, 2.673, 2.686);
  ring(7.579, 0.122, 2.576, 2.61);
  ring(8.232, 0.265, 2.804, 2.934);
  ring(8.493, 0.142, 2.974, 3.018);

  // Carved support teeth and flared battlements below the steep slate cap.
  // The lanterns behind the slit windows alternate with blind embrasures.
  const openings = [0xe1c4ad, 0xf4d29f, 0x675d5b, 0xb58c68, 0x8f7367, 0xe8cc9f];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const p = (h: number, r: number): XYZ => [x + Math.sin(a) * r, y + h, z + Math.cos(a) * r];
    const turn: XYZ = [0, a, 0];
    b.box('stone', p(7.977, 2.57), [0.467, 0.623, 0.526], 0, 0xa8aebb, turn);
    b.box('slate', p(8.167, 2.61), [0.699, 0.157, 0.614], 0, 0xe1e1ea, turn);
    b.box('granite', p(9.03, 2.673), [0.894, 0.839, 0.571], 0, 0xbbc1c8, turn);
    b.box('stone', p(9.437, 2.673), [0.934, 0.126, 0.625], 0, 0xc3c5c6, turn);
    b.box('slate', p(9.542, 2.673), [1.018, 0.128, 0.705], 0, 0xf4f1ed, turn);
    if (i % 2) {
      const tint = openings[((i - 1) / 2 + side + 6) % 6];
      lancet(b, p(4.794, 2.495), a, 0.716, 2.397, tint);
    } else {
      b.box('granite', p(5.851, 2.421), [0.314, 3.741, 0.334], 0, 0x8d97a5, turn);
    }
    if (Math.sin(a) * side < -0.43 && i % 2) {
      lancet(b, p(1.007, 2.536), a, 0.583, 2.153, i === 3 || i === 9 ? 0xa58069 : 0x5b4c47);
    }
  }
  spire(b, [x, y + 8.818, z], 2.599, 6.68);
}

function courtyard(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const y = RISE;
  crossbars(b, false);
  gate(b, y);
  b.box('granite', [0, y - 22, -82], [22, 43.9, 24], 0, 0x8f99af, [0, 0, 0], [9, 17]);
  b.box('cobble', [0, y - 0.06, -82], [22, 0.12, 24], 0.006, 0xbac9d9, [0, 0, 0], [7, 8]);
  for (const s of [-1, 1]) {
    gallery(b, y, s);
    watchtower(b, y, s);
    b.rod('iron', [s * 5.44, y + 1.46, -69.24], [s * 8.21, y + 1.46, -69.24], 0.055, 9);
    for (const tip of [5.42, 8.23]) {
      b.rod('brass', [s * (tip - 0.079), y + 1.46, -69.24], [s * (tip + 0.079), y + 1.46, -69.24], 0.099, 8);
      b.beam('iron', [s * tip, y + 1.47, -69.24], [s * tip, y + 0.77, -70.24], 0.08, 0.08, 0);
    }
    for (let i = 0; i < 14; i++) {
      const x = (1.7 + 0.65 * i) * s;
      const edge = i < 2 ? 0.012 : 0;
      b.box('granite', [x, y + 0.36, -70.32], [0.65, 0.72, 0.62], edge, 0xc2cbd9);
      b.box('stone', [x, y + 0.757, -70.32], [0.65, 0.113, 0.77], edge, 0xb7bfc8);
      if (i % 2) continue;
      b.box('stone', [x, y + 1.089, -70.32], [0.609, 0.579, 0.526], edge, 0xa8aeb7);
      b.box('slate', [x, y + 1.424, -70.32], [0.68, 0.113, 0.66], edge);
    }
    b.rod('iron', [s * 2.9, y, -70.22], [s * 2.9, y + 6.64, -70.22], 0.073, 12);
    b.rod('brass', [s * 2.9, y + 6.6, -70.22], [s * 2.9, y + 7.1, -70.22], 0.14, 6, 0xffffff, 0.04);
    lamp(b, s * 1.68, y + 1.59, -70.32, 1.44, true);
    // Rear curtain wall and wall walk.
    b.box('granite', [s * 6.67, y + 1.5, -93.76], [9.25, 3, 0.75], 0, 0x9baac7, [0, 0, 0], [4, 2]);
    b.box('stone', [s * 6.737, y + 2.922, -93.72], [9.21, 0.201, 1.047], 0, 0xb8b6b2);
    for (let j = 0; j < 8; j++) {
      const x = s * (4.661 + 0.881 * j);
      b.box('granite', [x, y + 3.309, -93.76], [0.58, 0.597, 0.796], 0, 0xb5bac2);
      b.box('slate', [x, y + 3.655, -93.76], [0.665, 0.137, 0.874]);
    }
  }
  for (const mesh of b.bake(kit, scene)) mesh.userData.reflect = true;
}

function buttresses(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const y = RISE;
  const r = random(988);
  // The foundations follow the ridge. Splayed lower piers and relieving
  // arches carry a narrower upper wall with paired tiers of arrow loops.
  b.box('granite', [0, y - 12.51, -70.09], [0.558, 22.4, 0.89], 0, 0x9aa5b7);
  for (const side of [-1, 1]) {
    for (const x of [2.84, 4.95, 8.7, 10.62]) {
      const c = side * x;
      const depth = 0.82 + x * 0.037;
      b.box('granite', [c, y - 11.2, -69.98], [0.78, 21.5, depth], 0, 0xadbaca);
      b.box('slate', [c, y - 0.48, -69.9], [1.06, 0.29, depth + 0.16]);
      for (const h of [2, 5.18, 7.52, 12]) {
        b.box('stone', [c, y - h, -69.94], [0.94, 0.391, depth + 0.12], 0, 0xadb8c6);
        b.box('slate', [c, y - h + 0.244, -69.94], [1.049, 0.115, depth + 0.209]);
      }
      b.box('granite', [c, y - 15.24, -69.36], [1.159, 13.32, depth], 0, 0x9fb3c8);
      b.box('slate', [c, y - 8.342, -69.36], [1.209, 1.078, 1.402], 0, 0xbcc4d2, [-0.51, 0, 0]);
      b.box('stone', [c, y - 9.116, -69.37], [1.29, 0.316, depth + 0.174], 0, 0x949bab);
    }
    for (const [x, radius] of [
      [1.39, 1.09],
      [3.897, 0.709],
      [6.827, 1.548],
      [9.657, 0.606]
    ]) {
      const u = side * x;
      arch(b, [u, y - 7.24, -70.04], 0, radius, 1.191 * radius, 0.27, 0.383, 6);
      if (x > 6 && x < 8) continue;
      const dim = 0x6f594b;
      lancet(b, [u, y - 9.681, -69.996], 0, 0.315, 1.993, r() > 0.53 ? dim : 0);
      lancet(
        b,
        [u, y - 4.238, -69.996],
        0,
        x < 2 ? 0.449 : 0.39,
        x < 2 ? 1.863 : 2.317,
        x > 8 ? 0xc89970 : side < 0 && x > 3 ? 0xbc9d81 : 0xfbe6c8
      );
    }
    b.box('slate', [side * 5.92, y - 0.27, -70.011], [10.18, 0.32, 0.62], 0.008);
    b.box('stone', [side * 5.92, y - 0.058, -70.011], [10.18, 0.11, 0.73], 0.008, 0x98a4b6, [0, 0, 0], [6, 0.2]);
    b.box('slate', [side * 5.553, y - 5.097, -70.036], [10.895, 0.291, 0.414], 0, 0xc2c8d3);
    b.box('stone', [side * 5.553, y - 4.951, -70.035], [10.895, 0.114, 0.512], 0, 0x9ca4b2);
    for (let i = 0; i < 12; i++) {
      const x = side * (1.12 + i * 0.841);
      b.box('granite', [x, y - 0.611, -69.77], [0.383, 0.614, 0.398], 0, 0xbac4d5);
      b.box('slate', [x, y - 0.881, -69.767], [0.448, 0.142, 0.425]);
      b.box('stone', [x, y - 1.029, -69.896], [0.283, 0.383, 0.318], 0, 0xa1a1aa, [0.47, 0, 0]);
    }
  }

  // Bands around the circular north tower sit inside the upper corbels.
  for (const [d, h, rad] of [
    [0.16, 0.29, 5.15],
    [0.54, 0.09, 5.12],
    [1.49, 0.18, 5.11],
    [6.9, 0.19, 5.17],
    [7.1, 0.29, 5.15],
    [12.4, 0.26, 5.24]
  ]) {
    b.put(
      new T.CylinderGeometry(rad, rad + 0.03, h, 48, 1, true),
      'slate',
      [0, -d, 5],
      [1, 1, 1],
      [0, 0, 0],
      0xffffff,
      [17, 0.31]
    );
  }
  for (let i = 0; i < 32; i++) {
    const a = ((i + 0.5) * Math.PI) / 16;
    const at = (h: number, rad: number): XYZ => [Math.sin(a) * rad, h, 5 - Math.cos(a) * rad];
    const turn: XYZ = [0, -a, 0];
    b.box('stone', at(-0.67, 5.021), [0.396, 0.76, 0.399], 0, 0x9ca7b4, turn);
    b.box('slate', at(-0.984, 5.025), [0.486, 0.142, 0.438], 0, 0xc6ccda, turn);
    b.box('slate', at(-1.189, 5.006), [0.279, 0.291, 0.247], 0, 0xc6ccda, turn);
    if (i % 4 === 1 || i % 4 === 2) {
      const lit = r() > 0.29;
      lancet(b, at(-5.556, 5.071), Math.PI - a, 0.388, 2.431, lit ? 0xe8bea0 : 0x695644);
    }
    if (i % 4 === 0) {
      b.box('granite', at(-13.376, 5.064), [1.173, 12.312, 0.738], 0, 0xb1bed2, turn);
      b.box('stone', at(-7.565, 5.173), [1.274, 0.321, 0.919], 0, 0x97a5b6, turn);
      b.box('slate', at(-12.241, 5.192), [1.361, 0.391, 0.937], 0, 0xc0c5d0, turn);
    }
  }
  const roof = new T.ConeGeometry(2.92, 2.32, 4);
  roof.rotateY(Math.PI / 4);
  b.put(roof, 'slate', [0, 5.46, 6.92], [1, 1, 1.4], [0, 0, 0], 0xf0f4fd, [3, 2]);
  b.box('iron', [0, 4.264, 6.91], [4.163, 0.118, 5.848]);
  b.rod('iron', [0, 6.48, 6.92], [0, 7.01, 6.92], 0.065, 8);
  b.rod('brass', [0, 6.81, 6.92], [0, 7.5, 6.92], 0.14, 5, 0xffffff, 0.06);
  for (const s of [-1, 1]) {
    for (const z of [4.021, 9.819]) b.beam('iron', [0, 6.63, 6.92], [s * 2.08, 4.27, z], 0.091, 0.083, 0);
    b.rod('brass', [s * 1.57, 2.47, 4.048], [s * 1.57, 4.266, 4.048], 0.043, 8);
  }
  for (const mesh of b.bake(kit, scene, false)) mesh.userData.reflect = true;
}

export function buildMasonry(scene: T.Scene, kit: Palette) {
  crossing(scene, kit);
  tower(scene, kit);
  courtyard(scene, kit);
  buttresses(scene, kit);
}

export async function createCourse(scene: T.Scene, low: boolean) {
  const kit = await materials(low);
  const wet = wetView(scene, low);
  const marks = footSpray();
  const damp = wetStone(kit.mat.lip, wet.uniforms, kit.maps, marks);
  const paving = wetPaving(kit.mat.cobble, wet.uniforms);
  buildMasonry(scene, kit);
  const light = mountainLight(scene, low);
  return {
    wet,
    marks,
    update(t: number, distance: number, rain = 1, skyLight = 0) {
      damp(t, rain);
      paving(t, rain);
      light(t, distance, skyLight);
    }
  };
}
