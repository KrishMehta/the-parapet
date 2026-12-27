import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShaderMaterial,
  Uint8BufferAttribute
} from 'three';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';

import { random as generator } from '../stone';
import { loadTexture } from '../texture';
import { asset, atmosphere, binary, finish, type Weather } from './atmosphere';

// The bake stores the compact per-face topology separately from position,
// illumination and tiled coordinates. The frame loop only moves the pennants.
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
  return facades;
}

// The approach behind the roll-call turret. Bays use the very same
// limestone, glass and slate atlas as the southern halls across the gorge.
function northernWard() {
  const stone = 0,
    trim = 1,
    window = 2,
    slit = 3,
    chapel = 4,
    roof = 5,
    gate = 6;
  const slate = 9,
    brass = 10,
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
    if (spire) {
      tier(r * 1.21, top, spire * 0.11, roof, 0.8);
      tier(r * 0.97, top + spire * 0.11, spire * 0.36, roof, 0.62);
      tier(r * 0.6, top + spire * 0.47, spire * 0.48, roof, 0.14);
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
  block(0, 34.1, 15.2, 9.2, -11, 23.2, stone);
  quad([-4.6, 0, 29.4], [4.6, 0, 29.4], [4.6, 11, 29.4], [-4.6, 11, 29.4], gate);
  block(0, 34.1, 15.8, 9.7, 12.19, 0.52, trim);
  hall(-5, 72, 60, 19, 24.4, 11.3, chapel);
  for (let i = 0; i < 7; i++) {
    const x = -29.6 + 8.4 * i;
    const h = 1.5 + random() * 4.4;
    block(x, 74, 1.39, 1.56, 28, 7 + h, stone);
    block(x, 74, 1.79, 2.07, 35 + h, 0.51, trim);
  }
  quad([-3.9, 14.8, 61.6], [3.9, 14.8, 61.6], [3.9, 22.6, 61.6], [-3.9, 22.6, 61.6], rose);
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

export async function academy(weather: Weather, low: boolean) {
  const group = new Group();
  group.name = 'The citadel';
  const [facades, stonework] = await Promise.all([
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
        // Each room is stable in world space. Only a few catch the last
        // daylight or have a lamp burning behind the tracery.
        float room=fract(dot(floor(vTile.xy),vec2(.42981,.36731)) + vTile.w);
        float lamp = slot==12. ? .76 : smoothstep(.24,.63,room);
        vec3 candle = vec3(2.96,1.03,.182)*(1.-finishMap.a)*lamp;
        float exposure = dot(vLight,vec3(.28,.52,.2));
        vec3 sky = vec3(.52,.73,.96)*exposure+vec3(.027,.046,.067);
        if (slot==15.) sky = max(sky,vec3(.179,.244,.32));
        vec3 color = surface*sky*(.87+.2*vTile.w)+candle;
        if (slot==10.) color += vec3(.112,.056,.014);
        // Grazing reflections on rain-wet slate. The baked radiance
        // attenuates the sheen where the roof falls into shadow.
        vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        if (slot==5. || slot==13. || slot==9.) {
          vec3 eye=normalize(cameraPosition-vWorld);
          float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.);
          vec3 h=normalize(sun+eye);
          float light=pow(max(0.,dot(n,h)),14.);
          float open=smoothstep(.09,.59,vLight.b);
          color+=vec3(.027,.049,.067)*rim*open;
          color+=vec3(.104,.051,.019)*light*open*(.78+finishMap.g);
        }
        gl_FragColor = vec4(aerialPerspective(color,vWorld),1.);
        ${finish}
      }
    `
  });
  // Bring the western gate down to the training terraces, above the
  // courtyard. The two other wards stand across the water, on the north.
  facades[0]
    .translate(-175, 130, 220)
    .rotateY(Math.PI / 9)
    .scale(0.78, 0.555, 0.78)
    .translate(49, 1.94, -179);
  facades[1].rotateY(Math.PI).scale(0.73, 0.77, 0.73).translate(147, 85, -33);
  facades[2].scale(0.74, 0.76, 0.74).translate(-241, 94, -49);
  facades.forEach((geometry, i) => {
    if (low) geometry.setDrawRange(0, geometry.userData.low);
    const precinct = new Mesh(geometry, material);
    precinct.renderOrder = 92;
    precinct.name = ['The lantern keep', 'Outer wards', 'Northern march'][i];
    group.add(precinct);
  });
  const north = northernWard().scale(0.91, 0.84, 0.91).rotateY(-0.083).translate(5, -0.8, 19);
  const ward = new Mesh(north, material);
  ward.name = 'The northern gatehouse';
  ward.renderOrder = 91;
  group.add(ward);
  return { wards: group, stonework };
}
