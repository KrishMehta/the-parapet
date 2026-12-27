import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  Matrix4,
  ShaderMaterial,
  Uint8BufferAttribute,
  Vector3
} from 'three';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';

import { random as generator } from '../stone';
import { loadTexture } from '../texture';
import { asset, atmosphere, binary, finish, type Weather } from './atmosphere';

// The bake stores the compact per-face topology separately from position,
// illumination and tiled coordinates. The last table anchors the chimney pots.
function decode(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let cursor = 0;
  function count() {
    const v = data.getUint32(cursor, true);
    cursor += 4;
    return v;
  }
  const chunks = count();
  if (chunks !== 3) throw new Error('Invalid number of academy precincts');
  const facades = Array.from({ length: chunks }, () => {
    const faceCount = count(),
      n = count(),
      triangles = count();
    if (cursor + faceCount + 13 * n > data.byteLength || triangles > 2 * faceCount) {
      throw new Error('Incomplete academy geometry');
    }
    const styles = bytes.subarray(cursor, cursor + faceCount);
    cursor += faceCount;
    const rgb = new Uint8Array(n * 3);
    for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) rgb[i * 3 + c] = bytes[cursor++];
    const xyz = new Float32Array(n * 3),
      tex = new Float32Array(n * 4);
    for (let c = 0; c < 5; c++) {
      let value = 0;
      for (let i = 0; i < n; i++) {
        value = ((value + data.getInt16(cursor, true)) << 16) >> 16;
        cursor += 2;
        if (c < 3) xyz[3 * i + c] = value / 64;
        else tex[4 * i + c - 3] = value / 128;
      }
    }
    const index = n < 65536 ? new Uint16Array(triangles * 3) : new Uint32Array(triangles * 3);
    let vertex = 0,
      start = 0,
      low = 0;
    for (const style of styles) {
      const corners = style & 16 ? 4 : 3;
      for (let i = 0; i < corners; i++) {
        tex[4 * (vertex + i) + 2] = style & 15;
        tex[4 * (vertex + i) + 3] = ((vertex * 1103515245) % 987) / 987;
      }
      index[start++] = vertex;
      index[start++] = vertex + 1;
      index[start++] = vertex + 2;
      if (corners === 4) {
        index[start++] = vertex;
        index[start++] = vertex + 2;
        index[start++] = vertex + 3;
      }
      vertex += corners;
      if (!(style & 32)) low = start;
    }
    if (vertex !== n || start !== index.length) throw new Error('Invalid academy topology');
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('tile', new Float32BufferAttribute(tex, 4));
    geometry.setAttribute('radiance', new Uint8BufferAttribute(rgb, 3, true));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    geometry.userData.low = low;
    return geometry;
  });
  const sockets = count();
  if (cursor + 6 * sockets !== data.byteLength) throw new Error('Incomplete chimney locations');
  // Socket coordinates are stored in 1/32 m steps in precinct order.
  const stacks = Array.from({ length: sockets }, () => {
    const p = new Vector3(
      data.getInt16(cursor, true),
      data.getInt16(cursor + 2, true),
      data.getInt16(cursor + 4, true)
    );
    cursor += 6;
    return p.multiplyScalar(1 / 32);
  });
  return { facades, stacks };
}

// The approach behind the roll-call turret. Bays use the very same
// limestone, glass and slate atlas as the southern halls across the gorge.
function northernWard(stacks: Vector3[]) {
  const stone = 0,
    trim = 1,
    window = 2,
    slit = 3,
    chapel = 4,
    roof = 5,
    gate = 6,
    flag = 7;
  const slate = 9,
    brass = 10,
    timber = 11,
    rose = 12,
    gallery = 14,
    base = 15;
  type Point = [number, number, number];
  const pos: number[] = [];
  const tile: number[] = [];
  const light: number[] = [];
  const index: number[] = [];
  const random = generator(41988);

  function quad(a: Point, b: Point, c: Point, d: Point, slot: number, u = 1, v = 1, shade = 1) {
    const n = pos.length / 3;
    const phase = random();
    const nx = b[2] - a[2],
      nz = a[0] - b[0];
    const side = (0.74 * nx - 0.17 * nz) / Math.max(Math.hypot(nx, nz), 0.01);
    const exposure = shade * (0.37 + 0.27 * side) * (0.9 + phase * 0.17);
    for (const [i, p] of [a, b, c, d].entries()) {
      pos.push(...p);
      tile.push(i === 1 || i === 2 ? u : 0, i > 1 ? v : 0, slot, phase);
      const value = Math.sqrt((exposure * (i > 1 ? 1 : 0.62)) / 2.75);
      light.push(value, value, value);
    }
    index.push(n, n + 1, n + 2, n + 2, n + 3, n);
  }

  function ring(corners: Point[], y: number, slot: number, taper = 1, shade = 1) {
    const midX = corners.reduce((sum, p) => sum + p[0], 0) / corners.length;
    const midZ = corners.reduce((sum, p) => sum + p[2], 0) / corners.length;
    const n = corners.length;
    const top = corners.map(([x, , z]): Point => [midX + (x - midX) * taper, y, midZ + (z - midZ) * taper]);
    const sx = slot === window || slot === slit ? 3.14 : slot === trim ? 2.4 : 4.6;
    const sy = slot === chapel ? 7.8 : slot === gallery ? 5.7 : 4.37;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = corners[i],
        b = corners[j];
      const u = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / sx));
      const v = Math.max(1, Math.round((y - a[1]) / sy));
      quad(a, b, top[j], top[i], slot, u, v, shade);
    }
    for (let i = 1; i < n - 1; i++) quad(top[0], top[i], top[i + 1], top[0], slot, 1, 1, shade * 1.47);
  }

  function block(x: number, z: number, w: number, d: number, y: number, h: number, slot: number, shade = 1) {
    const a = w / 2,
      b = d / 2;
    ring(
      [
        [x + a, y, z - b],
        [x - a, y, z - b],
        [x - a, y, z + b],
        [x + a, y, z + b]
      ],
      y + h,
      slot,
      1,
      shade
    );
  }

  function tower(x: number, z: number, r: number, top: number, spire: number, bays = 12) {
    function tier(radius: number, y: number, h: number, slot: number, taper = 1, shade = 1) {
      const corners = Array.from({ length: bays }, (_, i): Point => {
        const a = ((i + 0.5) * 2 * Math.PI) / bays;
        return [x + radius * Math.sin(a), y, z + radius * Math.cos(a)];
      });
      ring(corners, y + h, slot, taper, shade);
    }
    tier(r * 1.14, -11, 3 + top, base, 0.87);
    tier(r * 1.16, -11, 6.1, stone);
    tier(r * 1.18, -4.94, 0.47, trim, 0.96);
    tier(r * 1.12, -4.48, 3.51, stone, 0.98);
    tier(r * 1.14, -0.98, 0.38, trim, 0.95);
    tier(r * 1.045, top - 8.12, 0.38, trim);
    tier(r, top - 7.8, 6.94, spire > 9 ? window : slit);
    tier(r, top - 1.06, 0.61, trim, 1.13, 0.74);
    tier(r * 1.13, top - 0.46, 0.47, trim);
    // A shadowed drip course interrupts the barrel of the tower.
    if (r > 3) {
      tier(r * 1.031, top - 2.13, 0.247, slate);
      tier(r * 1.043, top - 2.02, 0.242, trim, 1.073);
    }
    if (spire) {
      tier(r * 1.21, top, spire * 0.11, roof, 0.8);
      tier(r * 0.97, top + spire * 0.11, spire * 0.36, roof, 0.62);
      tier(r * 0.64, top + spire * 0.47, spire * 0.47, roof, 0.14);
      tier(r * 0.12, top + spire * 0.936, 0.219, brass, 0.9);
      tier(r * 0.098, top + spire * 0.95, 1.21, brass, 0.024);
    } else {
      for (let i = 0; i < bays; i++) {
        const a = (i * 2 * Math.PI) / bays;
        block(x + r * Math.sin(a), z + r * Math.cos(a), 0.85, 0.82, top, 0.98, trim);
      }
    }
  }

  function hall(x: number, z: number, w: number, d: number, top: number, rise: number, style = window) {
    block(x, z, w, d, -12, 16, stone);
    block(x, z, w, d, 4, top - 4, style);
    block(x, z, w + 0.49, d + 0.49, top - 0.44, 0.51, trim);
    const left = x - w * 0.5 - 0.45,
      right = x + w * 0.5 + 0.45;
    for (const side of [-1, 1]) {
      const edge = z + side * (d * 0.5 + 0.51);
      quad(
        [left, top, edge],
        [right, top, edge],
        [right - 2.6, top + rise, z],
        [left + 2.6, top + rise, z],
        roof,
        w / 4.2,
        rise / 4.2,
        1.23
      );
      const end = side < 0 ? left : right;
      const apex: Point = [end - side * 2.6, top + rise, z];
      quad([end, top, z - d * 0.5 - 0.51], [end, top, z + d * 0.5 + 0.51], apex, apex, roof, d / 4.2, rise / 4.2);
    }
    block(x, z, w - 4.2, 0.35, top + rise - 0.18, 0.51, slate);
    for (let u = left + 0.54; u < right; u += 4.8) {
      block(u, z - d * 0.5, 0.71, 1.35, 0, top - 0.37, trim, 0.82);
      if (style === chapel) tower(u, z - d * 0.5, 0.52, top + 1, 3.3, 5);
    }
  }

  // Pitched cross gables break the long main ridges. The inset end wall
  // and overhanging eaves give the roof a true silhouette at grazing angles.
  function gable(
    x: number,
    z: number,
    w: number,
    depth: number,
    foot: number,
    top: number,
    rise: number,
    style: number
  ) {
    block(x, z + depth / 2, w, depth, foot, top - foot, style);
    block(x, z + depth / 2, w + 0.53, depth + 0.48, top - 0.21, 0.348, trim);
    const apex = top + rise;
    for (const s of [-1, 1]) {
      const edge = x + s * (w / 2 + 0.48);
      quad(
        [edge, top, z - 0.53],
        [edge, top, z + depth],
        [x, apex, z + depth],
        [x, apex, z - 0.53],
        roof,
        depth / 4.6,
        rise / 4.6,
        1.43
      );
      const end = s < 0 ? z : z + depth;
      quad(
        [x - w * 0.5, top, end],
        [x + w * 0.5, top, end],
        [x, apex - 0.11, end],
        [x, apex - 0.11, end],
        stone,
        w / 4.9,
        rise / 4.9
      );
    }
    block(x, z + depth / 2 - 0.18, 0.326, depth + 0.74, apex - 0.162, 0.321, slate);
    block(x, z - 0.43, 0.23, 0.23, apex - 0.23, 1.14, brass);
  }

  function standard(x: number, z: number, foot: number, height: number) {
    block(x, z, 0.132, 0.132, foot, height, slate);
    block(x, z, 0.23, 0.23, foot + height - 0.26, 0.62, brass);
    const h = foot + height - 0.32;
    for (let i = 0; i < 5; i++) {
      const p = pos.length / 3;
      const a = x + i * 0.548;
      quad([a, h - 1.72, z], [a + 0.548, h - 1.72, z], [a + 0.548, h, z], [a, h, z], flag, 1, 1, 1.38);
      for (let j = 0; j < 4; j++) tile[(p + j) * 4] = (i + (j === 1 || j === 2 ? 1 : 0)) / 5;
    }
  }

  block(0, 38, 109, 6, -12, 13, base);
  block(0, 38, 109, 6, 1, 5.5, gallery, 0.72);
  block(0, 38, 110, 6.78, 0.64, 0.49, trim);
  for (let x = -54.5; x <= 54.6; x += 109 / 24) {
    block(x, 34.9, 0.96, 1.61, -12, 17.8, trim, 0.74);
    block(x, 34.9, 1.39, 2.1, 5.24, 0.54, trim);
    block(x, 34.6, 1.54, 2.31, -12, 12.6, stone, 0.92);
    block(x, 34.2, 1.62, 2.54, -12, 9.42, trim, 0.78);
    block(x, 34.2, 1.83, 2.74, -2.71, 0.29, trim, 1.19);
  }
  block(0, 38, 110, 6.71, 6.36, 0.59, trim);
  for (let x = -53; x <= 53; x += 2.65) block(x, 35.6, 1.31, 0.91, 6.91, 1.05, trim);
  for (const sign of [-1, 1]) {
    tower(10.8 * sign, 34, 3.8, 12.6, sign < 0 ? 8.1 : 0);
    tower(33.5 * sign, 35, 5.7, sign < 0 ? 12.6 : 14.7, sign < 0 ? 0 : 11);
    tower(52 * sign, 40, 4.5, 17.3, 9.7);
    hall(sign * 33, 52, 33, 10.4, sign < 0 ? 19 : 16.7, 7.1);
    tower(40 * sign, 54.4, 1.47, 23.1, 5.21, 7);
    tower(21 * sign, 55, 1.22, 21.5, 4.97, 7);
    hall(sign * 25, 31.8, 8.6, 9.2, sign < 0 ? 7.9 : 9.7, 4.4, slit);
    for (let j = 0; j < 4; j++) {
      const x = sign * (20.86 + j * 2.77);
      block(x, 27.42, 0.68, 1.49, -9.7, 14, trim, 0.85);
      block(x, 26.84, 0.89, 1.03, 4.06, 0.32, trim, 1.33);
    }
  }
  // The northern gate is 7.6 m above the meadow. The lower flight and
  // landings bridge this difference instead of letting the arch hang free.
  for (let i = 0; i < 46; i++) {
    const h = -i * 0.203;
    const z = 29.232 - 0.417 * i;
    block(0, z, 8.2, 0.422, -9.95, h + 9.95, trim, 0.848);
    if (i % 3 !== 0) continue;
    for (const side of [-1, 1]) {
      block(side * 4.274, z - 0.417, 0.832, 1.259, -10, h + 10.569, stone);
      block(side * 4.274, z - 0.417, 1.051, 1.259, h + 0.53, 0.21, slate);
    }
  }
  for (const s of [-1, 1]) {
    block(s * 5.149, 29, 1.277, 1.361, -10, 21.73, trim, 0.842);
    block(s * 5.149, 28.86, 1.64, 1.692, 10.772, 0.478, trim, 1.285);
    block(s * 5.149, 28.81, 1.82, 1.791, -9.64, 10.223, base);
    block(s * 5.149, 28.65, 1.958, 1.839, 0.533, 0.247, trim);
    block(s * 5.205, 28.241, 0.787, 0.417, 1.33, 4.741, slit, 0.821);
    for (const i of [1, 16, 31, 46]) {
      const z = 29.23 - 0.417 * i;
      const h = -0.203 * i;
      block(s * 4.284, z, 1.169, 1.167, h - 1, 2.866, trim, 0.921);
      block(s * 4.284, z, 1.261, 1.232, h + 1.793, 0.201, slate);
      block(s * 4.284, z, 0.656, 0.662, h + 1.904, 1.019, brass, 1.51);
      block(s * 4.284, z, 0.831, 0.839, h + 2.906, 0.21, slate);
    }
    standard(s * 10.81, 30.49, 11.32, 5.76);
    standard(s * 52, 39.97, 26.42, s < 0 ? 3.96 : 3.22);
    const top = s < 0 ? 19 : 16.7;
    for (let j = 0; j < 4; j++) {
      const u = s * (20.904 + j * 7.716);
      gable(u, 47.237, 3.854, 4.913, top - 0.588, top + 1.983, 2.678, timber);
    }
  }
  block(0, 34.1, 15.2, 9.2, -11, 23.2, stone);
  quad([-4.6, 0, 29.4], [4.6, 0, 29.4], [4.6, 11, 29.4], [-4.6, 11, 29.4], gate);
  block(0, 34.1, 15.8, 9.7, 12.19, 0.52, trim);
  block(0, 34.1, 16.5, 10.14, 12.661, 0.22, slate);
  block(0, 33.758, 13.46, 9.594, 12.874, 3.012, timber);
  block(0, 33.482, 14.2, 10.441, 15.79, 0.391, trim);
  gable(0, 28.082, 6.561, 10.84, 12.62, 16.14, 4.268, window);
  for (const s of [-1, 1]) {
    const x = s * 6.773;
    for (let i = 0; i < 3; i++) {
      block(x + s * i * 0.484, 28.883, 0.384, 0.692, 16.218, 0.788, trim);
    }
  }
  hall(-5, 72, 60, 19, 24.4, 11.3, chapel);
  for (let i = 0; i < 7; i++) {
    const x = -29.6 + 8.4 * i;
    const h = 1.5 + random() * 4.4;
    block(x, 74, 1.39, 1.56, 28, 7 + h, stone);
    block(x, 74, 1.79, 2.07, 35 + h, 0.51, trim);
    stacks.push(new Vector3(x, 35.52 + h, 74));
  }
  block(-1.46, 60.29, 13.468, 6.331, -10.2, 22.914, stone);
  gable(-1.46, 57.2, 13.46, 17.1, 12.61, 26.14, 11.12, chapel);
  quad([-6.33, 17.62, 57.101], [3.41, 17.62, 57.101], [3.41, 27.34, 57.101], [-6.33, 27.34, 57.101], rose);
  for (const s of [-1, 1]) {
    tower(-1.46 + s * 6.52, 57.38, 0.974, 27.402, 5.238, 7);
    block(-1.46 + s * 5.782, 57.391, 0.86, 1.546, 12.394, 13.934, trim, 1.02);
  }
  // A narrow belfry on the western wing gives the halls a distinct profile.
  block(16.3, 63.54, 7.47, 7.167, -10.22, 45.108, slit);
  block(16.3, 63.54, 8.23, 7.799, 34.804, 0.702, trim);
  block(16.3, 63.54, 7.669, 7.267, 35.435, 5.906, gallery, 0.76);
  block(16.3, 63.54, 8.382, 8.001, 41.246, 0.674, trim);
  for (const s of [-1, 1]) {
    tower(16.3 + s * 3.44, 60.16, 0.921, 42.293, 4.668, 8);
  }
  const hipped: Point[] = [
    [20.7, 41.866, 59.32],
    [11.9, 41.866, 59.32],
    [11.9, 41.866, 67.76],
    [20.7, 41.866, 67.76]
  ];
  ring(hipped, 51.638, roof, 0.098, 1.21);
  standard(16.3, 63.54, 51.529, 3.288);
  tower(31.6, 75, 8.9, 31, 17.4, 16);
  tower(-32.8, 68, 6.4, 32.6, 14.3, 14);
  tower(-23.8, 83, 4.87, 30.63, 12.5);

  const mesh = new BufferGeometry();
  mesh.setIndex(index);
  mesh.setAttribute('position', new Float32BufferAttribute(pos, 3));
  mesh.setAttribute('tile', new Float32BufferAttribute(tile, 4));
  mesh.setAttribute('radiance', new Float32BufferAttribute(light, 3));
  return mesh;
}

/** Narrow ribbons stay anchored to the chimney pots. Flecks of vapour
 * spread and drift with the same weather clock as the storm and pennants. */
function plumes(stacks: Vector3[], weather: Weather, low: boolean) {
  const pos: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  const segments = low ? 5 : 8;
  for (const [i, p] of stacks.entries()) {
    if (i % (low ? 4 : 2) !== 0) continue;
    for (let k = 0; k <= segments; k++) {
      const start = pos.length / 3;
      for (const side of [-1, 1]) {
        pos.push(p.x, p.y, p.z);
        uv.push(side, k / segments);
      }
      if (k < segments) index.push(start, start + 1, start + 2, start + 2, start + 1, start + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingBox();
  g.boundingBox!.expandByScalar(19);
  const smoke = new Mesh(
    g,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      uniforms: { ...weather },
      vertexShader: /* glsl */ `
      uniform float weatherTime, wind, drift;
      varying vec3 vPlume;
      void main() {
        float age=uv.y;
        float phase=fract(dot(position.xz,vec2(.37,.79)));
        float lift=(8.7+8.8*phase)*age;
        float gust=.21+.16*wind+.18*sin(drift*.34);
        float twist=sin(age*10.1-weatherTime*1.47+phase*17.);
        vec3 p=position+vec3(gust*age*lift+.66*twist*age,lift-.26,.19*lift*age);
        vec3 across=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
        p+=across*(uv.x*(.59+age*3.27));
        vPlume=vec3(uv,phase*17.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      uniform float weatherTime;
      varying vec3 vPlume;
      void main() {
        // MSAA can interpolate slightly beyond the triangle at the top.
        // A negative base under the fractional power produces black seams.
        float age=clamp(vPlume.y,0.,1.);
        float cycle=age*24.-weatherTime*2.82+vPlume.z;
        float u=vPlume.x+(.13+.08*age)*sin(cycle*.7);
        float band=.47+.28*sin(cycle+u*3.)+.24*cos(1.83*cycle-u*4.);
        float weight=exp(-u*u*6.8)*(.078+.186*band)*pow(1.-age,1.68);
        vec3 tint=mix(vec3(.171,.191,.217),vec3(.421,.463,.501),.45+age*.41);
        gl_FragColor=vec4(tint,weight);
        ${finish}
      }
    `
    })
  );
  smoke.name = 'Chimney smoke';
  return smoke;
}

export async function academy(weather: Weather, low: boolean) {
  const group = new Group();
  group.name = 'The citadel';
  const [{ facades, stacks }, stonework] = await Promise.all([
    binary('academy.bin').then(data => decode(gunzipSync(new Uint8Array(data)))),
    loadTexture(asset('stonework.webp'))
  ]);
  stonework.anisotropy = 4;
  const material = new ShaderMaterial({
    uniforms: { ...weather, stonework: { value: stonework } },
    side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 tile;
      attribute vec3 radiance;
      uniform float weatherTime, wind;
      varying vec3 vWorld,vLight;
      varying vec4 vTile;
      void main() {
        vTile=tile;
        vLight=radiance*radiance*2.75;
        vWorld=position;
        if (tile.z==7.) {
          float curl=sin(weatherTime*3.65-position.x*1.56+position.z*.41+tile.y*1.3);
          vWorld+=vec3(.15,.21,.52)*curl*tile.x*(1.+abs(wind));
        }
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      uniform sampler2D stonework;
      varying vec3 vWorld,vLight;
      varying vec4 vTile;
      void main() {
        float slot=floor(vTile.z+.5);
        vec2 cell=vec2(mod(slot,4.),3.-floor(slot/4.));
        vec2 uv=(cell+.046875+.90625*fract(vTile.xy))*.25;
        vec2 dx=dFdx(vTile.xy)*.2265625;
        vec2 dy=dFdy(vTile.xy)*.2265625;
        vec4 finishMap=textureGrad(stonework,uv,dx,dy);
        vec3 surface=pow(finishMap.rgb,vec3(2.2));
        vec2 local=fract(vTile.xy);
        vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        vec3 eye=normalize(cameraPosition-vWorld);
        float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.);
        float exposure=dot(vLight,vec3(.28,.52,.2));
        float skylight=smoothstep(.09,.59,vLight.b);
        float back=max(0.,dot(n,sun));
        vec3 sky=vec3(.55,.733,.963)*exposure+vec3(.026,.044,.067);
        sky+=vec3(.316,.211,.106)*back*skylight;
        if (slot==15.) sky=max(sky,vec3(.173,.228,.29));
        vec3 color=surface*sky*(.848+.25*vTile.w);
        if (slot==10.) color+=vec3(.172,.083,.019);

        // Wet, shaded beds under the drip edges, with runoff continuing
        // over successive courses in world space.
        if (slot<5. || slot==8. || slot>=14.) {
          float u=vWorld.x*.231+vWorld.z*.281;
          float flow=sin(u*3.4+sin(.09*vWorld.y+u*8.17)*.69);
          float stain=smoothstep(.376,.95,flow)*(.55+.38*sin(u*8.11+vWorld.y*.304));
          float edge=smoothstep(.56,.96,local.y);
          color*=1.-.153*stain-.146*edge;
          color+=vec3(.031,.042,.057)*rim*skylight*(1.-stain*.52);
        }
        // Each room stays lit independently of the camera. Amber pools
        // spill over the reveal and the coloured glass of the rose windows.
        float room=fract(dot(floor(vTile.xy),vec2(.42981,.36731))+vTile.w);
        float light=smoothstep(.197,.679,room);
        vec3 candle=mix(vec3(2.28,.602,.086),vec3(3.32,1.51,.429),room);
        float glass=1.-finishMap.a;
        if (slot==12.) {
          candle=mix(vec3(3.8,.835,.174),vec3(.597,1.39,2.525),smoothstep(.013,.075,finishMap.b-finishMap.r));
          if(length(local-.5)<.09) candle=vec3(4.58,2.4,.41);
          light=.838;
        } else if (slot==3.) {
          float pane=1.-smoothstep(.086,.161,finishMap.r);
          glass+=pane*.361*smoothstep(.67,.738,room);
        }
        if (slot==2. || slot==4. || slot==11. || slot==12.) {
          vec2 centre=(local-vec2(.5,.459))*vec2(5.68,2.96);
          float spill=exp(-dot(centre,centre))*light;
          color+=vec3(.083,.034,.013)*spill;
        }
        color+=candle*glass*light*(.846+.21*(1.-local.y));
        // Cool grazing highlights pick out slate, warmer facets face the pass.
        if (slot==5. || slot==13. || slot==9.) {
          vec3 h=normalize(sun+eye);
          float glint=pow(max(0.,dot(n,h)),21.);
          color+=vec3(.044,.068,.095)*rim*skylight;
          color+=vec3(.279,.186,.104)*glint*skylight*(.685+finishMap.g);
        }
        gl_FragColor = vec4(aerialPerspective(color,vWorld),1.);
        ${finish}
      }
    `
  });
  // Bring the western gate down to the training terraces, above the
  // courtyard. The two other wards stand across the water, on the north.
  const placements = [
    new Matrix4()
      .makeTranslation(49, 1.94, -179)
      .multiply(new Matrix4().makeScale(0.78, 0.555, 0.78))
      .multiply(new Matrix4().makeRotationY(Math.PI / 9))
      .multiply(new Matrix4().makeTranslation(-175, 130, 220)),
    new Matrix4()
      .makeTranslation(147, 85, -33)
      .multiply(new Matrix4().makeScale(0.73, 0.77, 0.73))
      .multiply(new Matrix4().makeRotationY(Math.PI)),
    new Matrix4().makeTranslation(-241, 94, -49).multiply(new Matrix4().makeScale(0.74, 0.76, 0.74))
  ];
  // The supplied model joins the three lists of 27, 9 and 6 chimney pots.
  stacks.forEach((p, i) => p.applyMatrix4(placements[i < 27 ? 0 : i < 36 ? 1 : 2]));
  facades.forEach((geometry, i) => {
    geometry.applyMatrix4(placements[i]);
    if (low) geometry.setDrawRange(0, geometry.userData.low);
    const precinct = new Mesh(geometry, material);
    precinct.renderOrder = 92;
    precinct.name = ['The lantern keep', 'Outer wards', 'Northern march'][i];
    group.add(precinct);
  });
  const chimneys: Vector3[] = [];
  const turn = new Matrix4()
    .makeTranslation(5, -0.8, 19)
    .multiply(new Matrix4().makeRotationY(-0.083))
    .multiply(new Matrix4().makeScale(0.91, 0.84, 0.91));
  const north = northernWard(chimneys).applyMatrix4(turn);
  for (const p of chimneys) stacks.push(p.applyMatrix4(turn));
  const ward = new Mesh(north, material);
  ward.name = 'The northern gatehouse';
  ward.renderOrder = 91;
  group.add(ward, plumes(stacks, weather, low));
  return { wards: group, stonework };
}
