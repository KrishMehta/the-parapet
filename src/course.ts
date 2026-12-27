import * as T from 'three';

import { DROP, GRADE, HALF_WIDTH, LENGTH, RISE, height } from './crossing';
import { wetStone, wetPaving } from './storm';
import { A, Batch, materials, random, type XYZ } from './stone';

type Palette = Awaited<ReturnType<typeof materials>>;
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
    b.box(
      name,
      [0, height(d) - h / run, -d - (h * GRADE) / run],
      [w, depth, length * run],
      name === 'lip' ? 0.007 : 0.003,
      tint,
      [angle, 0, 0],
      name === 'lip' ? [0.35, 0.6, r(), r()] : [length * 0.46, depth * 0.46]
    );
  };
  block(35, HALF_WIDTH * 2 - 0.002, 0.32, LENGTH, 0.0035, 'slate', 0x757778);
  block(35, 0.422, 1.18, LENGTH, 0.3, 'granite', 0xa0b0c9);
  for (let d = 0; d < LENGTH;) {
    const step = LENGTH - d < 1.05 ? LENGTH - d : 0.54 + r() * 0.31;
    const tint = new T.Color(0xe2edf7).multiplyScalar(0.65 + 0.35 * r()).getHex();
    block(d + step / 2, HALF_WIDTH * 2, 0.317, step - 0.002, 0, 'lip', tint);
    d += step;
  }
  b.bake(kit, scene);

  // Thin masonry ribs beneath the cap. No structure rises above the walking surface.
  for (const d of [16, 54]) {
    const top = height(d) - 1.25;
    b.rod('granite', [0, -DROP - 3, -d], [0, top - 5, -d], 1.32, 8, 0x909db4, 0.57);
    b.rod('slate', [0, top - 6.8, -d], [0, top - 6.42, -d], 0.94, 8);
    b.box('granite', [0, top - 2.95, -d], [0.74, 6, 1.12], 0.03, 0xa0abb8, [angle, 0, 0], [1, 3]);
    for (const sign of [-1, 1]) {
      b.beam('granite', [0, top - 6, -d], [0, top - 0.18 + 0.22 * sign, -d - sign * 4.5], 0.58, 1);
      for (let i = 0; i < 7; i++) {
        const offset = sign * (0.5 + 0.7 * i);
        const h = 5.5 - i * 0.76;
        b.box('slate', [0, top - h / 2 + offset * GRADE, -d - offset], [0.42, h, 0.68], 0.009);
      }
    }
  }
  b.bake(kit, scene, false);
}

function lamp(b: Batch, x: number, y: number, z: number, s = 1) {
  b.rod('iron', [x, y - 0.12 * s, z], [x, y + 0.08 * s, z], 0.16 * s, 8, 0xbbafa4, 1.23);
  b.rod('light', [x, y, z], [x, y + 0.39 * s, z], 0.115 * s, 8, 0xffffff, 1.16);
  b.rod('brass', [x, y + 0.39 * s, z], [x, y + 0.42 * s, z], 0.22 * s, 8);
  b.rod('iron', [x, y + 0.42 * s, z], [x, y + 0.67 * s, z], 0.21 * s, 8, 0xffffff, 0.11);
  for (let i = 0; i < 6; i++) {
    const a = x + 0.14 * s * Math.sin((i * Math.PI) / 3),
      c = z + 0.14 * s * Math.cos((i * Math.PI) / 3);
    b.rod('iron', [a, y, c], [a, y + 0.42 * s, c], 0.017 * s, 6);
  }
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
  }
  for (const side of [-1, 1]) {
    b.box('granite', [1.53 * side, 0.19, 6.98], [0.6, 5.74, 5.21], 0.014, 0x969caf, [0, 0, 0], [2.7, 2.58]);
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
    for (const z of [5.8, 8.45]) {
      b.beam('iron', [side * 1.28, 0.34, z], [side * 0.97, 0.54, z], 0.055);
      lamp(b, side * 0.97, 0.57, z, 0.82);
    }
  }
  for (let j = 0; j < 17; j++) {
    const a = ((j + 0.5) * Math.PI) / 17;
    b.box(
      'stone',
      [1.48 * Math.cos(a), 2.5 + 1.48 * Math.sin(a), 4.34],
      [j === 8 ? 0.8 : 0.58, 0.282, 0.55],
      0.012,
      j === 8 ? 0xf7ddaf : 0xb4b6ba,
      [0, 0, a],
      [0.49, 0.23, j * 0.14, 0.3]
    );
  }
  b.box('black', [0, 0.32, 9.39], [3, 6.61, 0.3]);
  b.box('slate', [0, 3.77, 6.94], [3.6, 0.47, 5.18], 0.04, 0xd2c7bb, [0, 0, 0], [2, 3]);
  for (let i = 1; i < 44; i++) {
    const a = (Math.PI * i) / 22;
    if (i === 1 || i === 43) continue;
    const p = (h: number, r = 4.78): XYZ => [Math.sin(a) * r, h, centre - Math.cos(a) * r];
    const turn: XYZ = [0, -a, 0];
    b.box('granite', p(0.335), [0.73, 0.67, 0.52], 0.013, 0xa5aeba, turn, [0.56, 0.34, i * 0.337, 0.15]);
    b.box('stone', p(0.69), [0.693, 0.11, 0.645], 0.012, 0xcdd2d9, turn, [0.43, 0.43, i * 0.17, 0.4]);
    if (i % 2 === 0) {
      b.box('stone', p(1.04), [0.718, 0.68, 0.56], 0.016, 0xb9c0cb, turn, [0.55, 0.34, i * 0.287, 0.22]);
      b.box('slate', p(1.39), [0.78, 0.096, 0.62], 0.013, 0xf0eff4, turn, [0.42, 0.42, 0.3, i * 0.25]);
    }
  }
  // A slate threshold closes the tangent gap where the flat cap meets the circular floor.
  b.box('stone', [0, -0.14, 0.192], [1.95, 0.28, 0.386], 0.004, 0xb5bfcb, [0, 0, 0], [1.2, 0.38]);
  for (const side of [-1, 1]) {
    lamp(b, 1.346 * side, 1.52, 0.42, 0.8);
    b.rod('iron', [side * 2.13, 0.36, 0.9], [side * 2.13, 4.29, 0.9], 0.047, 10);
    b.rod('brass', [side * 2.13, 4.23, 0.9], [side * 2.13, 4.58, 0.9], 0.082, 6, 0xffffff, 0.05);
  }

  // Roll desk, open ledger, inkpot, quill.
  b.box('timber', [1.72, 0.96, 1.86], [1.03, 0.085, 0.64], 0.015, 0xc7bfa4, [0, 0, 0], [1.4, 0.48]);
  for (const x of [1.31, 2.13])
    for (const z of [1.63, 2.09]) b.box('timber', [x, 0.47, z], [0.082, 0.94, 0.087], 0.009);
  for (const s of [-1, 1]) {
    b.box(
      'timber',
      [1.69 + s * 0.122, 1.026, 1.86],
      [0.235, 0.041, 0.395],
      0.007,
      0xffe8b9,
      [0, 0, s * 0.04],
      [0.08, 0.2]
    );
    for (let i = 0; i < 15; i++) {
      b.box(
        'iron',
        [1.69 + s * 0.122, 1.05, 1.695 + i * 0.023],
        [0.16 - Math.sin(i * 18) * 0.018, 0.001, 0.003],
        0,
        0x563520,
        [0, 0, s * 0.04]
      );
    }
  }
  b.rod('iron', [2.04, 1, 1.96], [2.04, 1.08, 1.96], 0.04);
  b.rod('brass', [2.04, 1.05, 1.96], [2.15, 1.33, 1.96], 0.005);
  b.rod('stone', [2.081, 1.16, 1.96], [2.15, 1.35, 1.96], 0.022, 6, 0xf0e2d1, 0.04);
  b.bake(kit, scene);
}

function gate(b: Batch, y: number) {
  const r = random(856);
  // The sheltered stair beyond the courtyard, with a raised portcullis.
  const z = -93.44;
  for (let i = 0; i < 17; i++) {
    const a = (Math.PI * (i + 0.5)) / 17;
    const x = 2.23 * Math.cos(a);
    b.box(
      'stone',
      [x, y + 3.73 + 2.23 * Math.sin(a), z],
      [i === 8 ? 0.77 : 0.54, 0.403, 1.21],
      0.016,
      new T.Color(0xbac5d4).multiplyScalar(0.72 + 0.27 * r()).getHex(),
      [0, 0, a],
      [0.49, 0.39, r(), 0]
    );
    const top = 3.73 + 2.45 * Math.sin(a);
    if (top < 6.3)
      b.box('granite', [x, y + (top + 6.6) * 0.5, z - 0.09], [0.51, 6.6 - top, 1], 0, 0.82 < r() ? 0xbec7d3 : 0xa9b0bb);
  }
  for (const side of [-1, 1]) {
    b.box('granite', [side * 3.02, y + 4.39, z - 0.28], [1.28, 4.37, 1.19]);
    b.box('stone', [side * 3.04, y + 6.45, z - 0.07], [2.72, 0.25, 1.7], 0.018);
    b.box('slate', [side * 3.14, y + 6.79, z - 0.1], [2.53, 0.39, 1.63], 0.01);
    for (let i = 0; i < 3; i++)
      b.box('stone', [side * (2.1 + i * 0.96), y + 7.23, z - 0.14], [0.59, 0.55, 0.86], 0.009);
    b.box('granite', [side * 2.43, y + 1.91, z - 0.53], [0.81, 3.82, 3.3]);
    for (const h of [0, 0.36, 3.38, 3.67]) {
      b.box('stone', [side * 2.37, y + h + 0.12, z + 0.24], [0.94, 0.24, 2.23], 0.015, 0xb2c0d0);
    }
    for (let k = 0; k < 11; k++) {
      b.box('stone', [side * 2.3, y + 0.48 + k * 0.26, z + 0.84], [0.45, 0.258, 0.65], 0.009, 0xb5bdcc);
    }
    lamp(b, side * 1.84, y + 1.91, z + 0.95, 1.28);
    b.rod('iron', [side * 1.84, y + 1.84, z + 0.95], [side * 2.32, y + 1.69, z + 0.66], 0.052);
    b.box('slate', [side * 2.21, y + 1.9, z - 3.28], [0.65, 4.1, 6]);
    b.box('timber', [side * 1.84, y + 1.84, z - 1.08], [0.27, 3.68, 1.65], 0.014, 0x8e7661, [0, side * 0.32, 0]);
    for (const h of [0.43, 2.17, 3.08])
      b.box('iron', [side * 1.69, y + h, z - 1.08], [0.07, 0.11, 1.66], 0.004, 0xc8b9a5, [0, side * 0.32, 0]);
  }
  b.box('slate', [0, y + 6.41, z], [4.8, 0.29, 1.65], 0.014);
  for (let j = -2; j <= 2; j++) b.box('granite', [j * 0.8, y + 6.86, z], [0.55, 0.59, 0.97], 0.01);
  b.box('black', [0, y + 2.46, z - 5.64], [4.55, 5.4, 0.22]);
  for (let k = 0; k < 9; k++)
    b.box('stone', [0, y + 0.075 + k * 0.157, z - 0.29 - k * 0.35], [4, 0.15, 0.36], 0.01, 0x918f8b);
  for (let j = -5; j <= 5; j++) {
    const u = j * 0.34;
    const h = Math.sqrt(4 - u * u);
    b.rod('iron', [u, y + 3.28, z - 0.31], [u, y + 3.93 + h, z - 0.31], 0.044, 6);
    b.rod('iron', [u, y + 3.01, z - 0.31], [u, y + 3.29, z - 0.31], 0.005, 5, 0xa49376, 11);
  }
  for (const h of [3.64, 4.45, 5.21]) {
    const w = Math.sqrt(4 - (h - 3.72) ** 2);
    b.rod('iron', [-w, y + h, z - 0.31], [w, y + h, z - 0.31], 0.061, 8);
  }
}

function gallery(b: Batch, y: number, side: number) {
  // Gabled bays between the warm pools of light along the yard walls.
  const x = side * 9.78;
  const rand = random(side + 4);
  for (let i = 0; i < 5; i++) {
    const z = -77.02 - i * 3.39;
    b.box('granite', [x + 0.25 * side, y + 3.3, z], [0.43, 1.97, 3.4]);
    b.box('black', [x + 0.27 * side, y + 1.31, z], [0.12, 2.62, 2.69]);
    b.box('timber', [x + 0.19 * side, y + 1.2, z], [0.12, 2.42, 2.46], 0.009, 0x453e3b);
    for (const s of [-1, 1]) {
      b.box('stone', [x, y + 1.22, z + s * 1.41], [0.43, 2.48, 0.46], 0.022, 0x8892a0);
      b.box('slate', [x, y + 0.23, z + s * 1.41], [0.66, 0.46, 0.63], 0.012);
      b.box('stone', [x, y + 2.42, z + s * 1.41], [0.62, 0.24, 0.69], 0.019);
      for (let j = 0; j < 6; j++) {
        const a = ((j + 0.5) * Math.PI) / 12;
        b.box(
          'stone',
          [x, y + 2.41 + 1.44 * Math.sin(a), z + s * 1.44 * Math.cos(a)],
          [0.54, 0.377, 0.381],
          0.011,
          new T.Color(0xadb9c5).multiplyScalar(0.69 + 0.25 * rand()).getHex(),
          [-s * a, 0, 0]
        );
      }
      b.box('iron', [x - 0.14 * side, y + 1.22, z + s * 0.09], [0.13, 2.45, 0.08]);
    }
    for (const h of [0.58, 1.82, 2.23]) b.box('iron', [x - 0.11 * side, y + h, z], [0.06, 0.09, 2.36]);
    b.box('iron', [x - 0.09 * side, y + 3.12, z], [0.16, 0.94, 0.91]);
    for (let pane = -1; pane <= 1; pane++) {
      b.box('light', [x - 0.18 * side, y + 3.12, z + pane * 0.245], [0.024, 0.72, 0.161]);
    }
    b.box('iron', [x - 0.21 * side, y + 3.12, z], [0.043, 0.055, 0.85]);
    b.box('granite', [x, y + 4.19, z], [0.88, 0.48, 3.4]);
    b.box('slate', [x, y + 4.54, z], [1.18, 0.21, 3.43], 0.013);
  }
  // Dark verge and jointed drain covers.
  b.box('slate', [side * 8.73, y + 0.009, -84.4], [0.46, 0.033, 17.9], 0.005);
  for (let i = 0; i < 36; i++) b.box('iron', [side * 8.73, y + 0.026, -76 - i * 0.474], [0.24, 0.02, 0.031]);
}

function courtyard(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const y = RISE;
  gate(b, y);
  b.box('granite', [0, y - 22, -82], [22, 43.9, 24], 0, 0x8f99af, [0, 0, 0], [9, 17]);
  b.box('cobble', [0, y - 0.06, -82], [22, 0.12, 24], 0.006, 0xbac9d9, [0, 0, 0], [7, 8]);
  for (const s of [-1, 1]) {
    gallery(b, y, s);
    const x = s * 6.8;
    b.rod('iron', [s * 5.44, y + 1.46, -69.24], [s * 8.21, y + 1.46, -69.24], 0.055, 9);
    for (const tip of [5.42, 8.23]) {
      b.rod('brass', [s * (tip - 0.079), y + 1.46, -69.24], [s * (tip + 0.079), y + 1.46, -69.24], 0.099, 8);
      b.beam('iron', [s * tip, y + 1.47, -69.24], [s * tip, y + 0.77, -70.24], 0.08);
    }
    const z = -73.4;
    b.rod('granite', [x, -24, z], [x, y + 8.63, z], 2.84, 18, 0x9aa6bb, 0.86);
    for (const h of [0, 0.43, 4.59, 8.34, 8.78]) {
      b.rod('slate', [x, y + h, z], [x, y + h + 0.24, z], 2.62, 18, 0xe5ebee, 1.045);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const p = (h: number, r: number): XYZ => [x + Math.sin(a) * r, y + h, z + Math.cos(a) * r];
      b.box('granite', p(9.27, 2.33), [0.77, 0.89, 0.49], 0.025, 0xc6cace, [0, a, 0]);
      b.box('slate', p(9.76, 2.33), [0.85, 0.16, 0.59], 0.022, 0xe1e5ee, [0, a, 0]);
      if (i % 2) {
        b.box('black', p(6.36, 2.45), [0.48, 1.9, 0.105], 0, 0xffffff, [0, a, 0]);
        b.box('light', p(6.36, 2.5), [0.24, 1.65, 0.05], 0, 0xffffff, [0, a, 0]);
        b.box('iron', p(6.36, 2.54), [0.33, 0.046, 0.04], 0, 0xffffff, [0, a, 0]);
      }
    }
    b.rod('slate', [x, y + 8.95, z], [x, y + 15.16, z], 2.34, 16, 0x9b99a9, 0.02);
    b.rod('brass', [x, y + 14.9, z], [x, y + 16.21, z], 0.085, 8, 0xffffff, 0.03);
    for (let i = 0; i < 14; i++) {
      const xx = (1.7 + 0.65 * i) * s;
      b.box('granite', [xx, y + 0.36, -70.32], [0.65, 0.72, 0.62], 0.012, 0xc2cbd9);
      b.box('stone', [xx, y + 0.77, -70.32], [0.65, 0.113, 0.77], 0.02, 0xb7bfc8);
      if (!(i % 2)) b.box('stone', [xx, y + 1.13, -70.32], [0.62, 0.69, 0.53], 0.018, 0x939fae);
    }
    for (let i = 0; i < 7; i++) {
      const zz = -72.51 - i * 3.39;
      b.box('granite', [10.5 * s, y + 1.63, zz], [0.85, 3.26, 3.4], 0, 0xaeb9c9, [0, 0, 0], [1.6, 2.5]);
      b.box('slate', [10.08 * s, y + 1.88, zz], [0.58, 3.77, 0.59], 0.03);
      lamp(b, 9.7 * s, y + 2.25, zz, 1.57);
    }
    b.rod('iron', [s * 2.9, y, -70.22], [s * 2.9, y + 6.64, -70.22], 0.073, 12);
    b.rod('brass', [s * 2.9, y + 6.6, -70.22], [s * 2.9, y + 7.1, -70.22], 0.14, 6, 0xffffff, 0.04);
    lamp(b, s * 1.68, y + 1.59, -70.32, 1.44);
    b.box('granite', [s * 6.67, y + 1.5, -93.76], [9.25, 3, 0.75], 0, 0x9baac7, [0, 0, 0], [4, 2]);
    for (let j = 0; j < 10; j++) b.box('slate', [s * (2.45 + 0.91 * j), y + 3.32, -93.76], [0.52, 0.65, 0.8], 0.043);
    b.rod('granite', [s * 2.41, y, -93], [s * 2.41, y + 6, -93], 0.8, 10);
    b.rod('slate', [s * 2.41, y + 6, -93], [s * 2.41, y + 9, -93], 1.06, 10, 0xffffff, 0.012);
  }
  b.bake(kit, scene);
}

function buttresses(scene: T.Scene, kit: Palette) {
  const b = new Batch();
  const y = RISE;
  const r = random(988);
  // The southern retaining wall climbs from the cliff in three yokes.
  for (const side of [-1, 1]) {
    for (const x of [2.84, 4.95, 8.7, 10.62]) {
      const c = side * x;
      const depth = 0.82 + x * 0.037;
      b.box('granite', [c, y - 11.2, -69.98], [0.78, 21.5, depth], 0.028, 0xadbaca, [0, 0, 0], [0.6, 9.4]);
      b.box('slate', [c, y - 0.48, -69.9], [1.06, 0.29, depth + 0.16], 0.028);
      for (const h of [2, 6.5, 12]) {
        b.box('stone', [c, y - h, -69.94], [0.94, 0.41, depth + 0.12], 0.021, 0x92a0b6);
        b.box('slate', [c, y - h + 0.26, -69.94], [1.08, 0.12, depth + 0.21], 0.009);
      }
      b.box('granite', [c, y - 15.24, -69.36], [1.14, 13.3, depth], 0.015, 0x9fb3c8, [0, 0, 0], [0.6, 5.82]);
      b.box('slate', [c, y - 8.36, -69.45], [1.38, 1.23, 1.62], 0.017, 0xbcc4d2, [0.51, 0, 0]);
    }
    for (const i of [1.17, 3.88, 9.65]) {
      const top = i === 1.17 ? -3.46 : -2.76;
      b.box('black', [side * i, y + top, -69.946], [0.37, 1.74, 0.13]);
      b.box('light', [side * i, y + top - 0.08, -69.85], [0.139, 1.34, 0.053]);
      b.box('iron', [side * i, y + top, -69.81], [0.24, 0.066, 0.035]);
      for (const d of [-1, 1]) {
        b.box('slate', [side * i + d * 0.267, y + top, -69.864], [0.18, 1.82, 0.21], 0.012);
        b.beam(
          'stone',
          [side * i + d * 0.291, y + top + 0.86, -69.79],
          [side * i, y + top + 1.31, -69.79],
          0.174,
          0.29,
          0.01,
          0x929fac
        );
      }
    }
    b.box('slate', [side * 5.92, y - 0.27, -70.011], [10.18, 0.32, 0.62], 0.01);
    b.box('stone', [side * 5.92, y - 0.058, -70.011], [10.18, 0.11, 0.73], 0.008, 0x98a4b6, [0, 0, 0], [6, 0.2]);
    for (let i = 0; i < 12; i++) {
      const x = side * (1.12 + i * 0.841);
      b.box('slate', [x, y - 0.62, -69.77], [0.37, 0.67, 0.38], 0.021);
      b.box('granite', [x, y - 1, -69.89], [0.27, 0.33, 0.31], 0.014, 0xa1a1aa, [0.47, 0, 0]);
    }
  }

  // Stone dressings on the circular north tower and a peaked roof over the staircase.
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
    b.box('stone', at(-0.67, 5.021), [0.39, 0.76, 0.396], 0.027, 0x9ca7b4, turn);
    b.box('slate', at(-1.16, 5.01), [0.28, 0.29, 0.25], 0.01, 0xc6ccda, turn);
    if (i % 4 === 1 || i % 4 === 2) {
      b.box('slate', at(-4.3, 5.066), [0.56, 2.53, 0.12], 0.009, 0x71788d, turn);
      b.box('black', at(-4.29, 5.15), [0.32, 2.08, 0.05], 0, 0xffffff, turn);
      if (r() > 0.3) b.box('light', at(-4.3, 5.18), [0.14, 1.78, 0.035], 0, 0xffffff, turn);
      b.box('iron', at(-4.27, 5.21), [0.37, 0.063, 0.051], 0, 0xffffff, turn);
    }
  }
  const roof = new T.ConeGeometry(2.92, 2.32, 4);
  roof.rotateY(Math.PI / 4);
  b.put(roof, 'slate', [0, 5.09, 6.92], [1, 1, 1.4], [0, 0, 0], 0xf0f4fd, [3, 2]);
  b.rod('iron', [0, 5.96, 6.92], [0, 7.01, 6.92], 0.065, 8);
  b.rod('brass', [0, 6.81, 6.92], [0, 7.5, 6.92], 0.14, 5, 0xffffff, 0.06);
  for (const s of [-1, 1]) {
    b.beam('iron', [0, 6.27, 6.92], [s * 2.08, 3.91, 4.01], 0.112);
    b.rod('brass', [s * 1.57, 2.47, 4], [s * 1.57, 3.88, 4], 0.058, 8);
  }
  b.bake(kit, scene, false);
}

export function buildMasonry(scene: T.Scene, kit: Palette) {
  crossing(scene, kit);
  tower(scene, kit);
  courtyard(scene, kit);
  buttresses(scene, kit);
}

export async function createCourse(scene: T.Scene, low: boolean) {
  const kit = await materials(low);
  const damp = wetStone(kit.mat.lip);
  const paving = wetPaving(kit.mat.cobble);
  buildMasonry(scene, kit);
  const ambient = new T.HemisphereLight(0xd8e5ff, 0x776559, 1.6);
  const sun = new T.DirectionalLight(0xffebd0, 2.1);
  sun.position.set(8, 11, -6);
  sun.castShadow = !low;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 31 });
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 2;
  const fill = new T.DirectionalLight(0xc3dbff, 0.88);
  fill.position.set(-4, 4, 6);
  const fire = new T.PointLight(0xffaa5a, 12, 6);
  fire.position.set(-0.7, 1.37, 5.31);
  const lantern = new T.PointLight(0xffad57, 6, 4.8);
  lantern.position.set(1.15, 1.77, 0.73);
  const end = new T.PointLight(0xffbf76, 18, 7);
  end.position.set(-1.6, RISE + 2.6, -71.2);
  const arch = new T.PointLight(0xffb76b, 28, 8);
  arch.position.set(0.08, RISE + 2.73, -91.34);
  scene.add(ambient, sun, sun.target, fill, fire, lantern, end, arch);

  return {
    update(t: number, distance: number, rain = 1) {
      damp(t, rain);
      paving(t, rain);
      const d = Math.round(distance * 5) / 5;
      sun.position.set(8, 11 + height(d), -d - 6);
      sun.target.position.set(0, height(d), -d);
      fire.intensity = 11 + 0.45 * Math.sin(14 * t) + 0.37 * Math.sin(20 * t);
    }
  };
}
