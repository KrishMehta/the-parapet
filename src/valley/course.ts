import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  type Texture
} from 'three';

import { A, Batch, random, type XYZ } from '../stone';
import { atmosphere, finish, type Weather } from './atmosphere';

// The western viaduct leads to the training hill. Retain the proportions,
// switchback spacing and silhouettes of the five flights in The Gauntlet.
const width = 40.5;
const spacing = 6.9;
const yaw = 0.28;
const base: XYZ = [-56.5, 13, -130];

export function trainingHill(x: number, z: number, natural: number, detail: number) {
  const across = Math.cos(yaw) * (x - base[0]) - Math.sin(yaw) * (z - base[2]);
  const back = -Math.sin(yaw) * (x - base[0]) - Math.cos(yaw) * (z - base[2]);
  const limit = Math.min(across + 14, width + 13 - across, back + 15, 63 - back);
  if (limit <= 0) return natural;
  const t = Math.min(1, limit / 11);
  const plateau = 64.1 + 3.1 * detail + 0.16 * (back - 40);
  const slope = 1.3 + 1.48 * back + detail * 2.57;
  const hill = Math.max(-2, Math.min(plateau, slope));
  return natural + (hill - natural) * t * t * (3 - 2 * t);
}

// Separate folded surface for the steep, undercut training face. A
// heightfield alone cannot hold the four semicircular bastions.
export function escarpment(rock: ShaderMaterial, low: boolean) {
  const points = [];
  const light = [];
  const indices = [];
  const nx = low ? 58 : 119;
  const ny = low ? 56 : 112;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const rnd = random(2738);
  const smooth = (x: number) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };
  for (let i = 0; i <= ny + 6; i++) {
    const cap = Math.max(0, i - ny);
    const t = Math.min(1, i / ny);
    for (let j = 0; j <= nx; j++) {
      let x = 20 + (j / nx - 0.5) * (109 - 26 * t);
      const rise = 3 * Math.sin(0.24 * x) + 1.75 * Math.sin(0.75 * x) + 5.3 * Math.cos(0.106 * x);
      const edge = Math.max(0, Math.abs(x - 20) - 24);
      const crown = smooth((x - 26.5) / 2) * smooth((47 - x) / 6);
      const high = Math.min(50, 42 + 0.15 * x + rise - edge * 1.25);
      let y = -23 + t * (23 + high * (1 - crown) + crown * 50.1);
      const joint = Math.sin(0.91 * x - 0.16 * y) + Math.cos(0.63 * x - 0.34 * y);
      const flake = Math.sin(1.48 * y + 0.41 * x + joint * 0.6);
      const seam = Math.abs(Math.sin(0.63 * y + 0.29 * x + joint));
      const bed = 0.95 * Math.cos(y * 0.71 - 0.13 * x) + joint * 0.72 + (rnd() - 0.5) * 0.82;
      let d = 3.96 + 0.607 * Math.max(-6, y) + bed + flake * 0.36 + 1.4 * (1 - seam);
      d -= 11.4 * crown * smooth((y - 33) / 16);
      d += edge ** 2 * 0.088 + 3.21 * cap;
      y += (rnd() - 0.5) * 0.51 + 0.57 * flake - cap ** 2 * 1.13;
      x += (rnd() - 0.5) * 0.44;
      points.push(base[0] + cos * x - sin * d, base[1] + y, base[2] - sin * x - cos * d);
      light.push((0.37 + 0.49 * seam + 0.07 * joint) * (0.83 + 0.28 * rnd()));
      if (!i || !j) continue;
      const k = points.length / 3 - 1;
      indices.push(k - nx - 2, k - nx - 1, k, k, k - 1, k - nx - 2);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(points, 3));
  geo.setAttribute('exposure', new Float32BufferAttribute(light, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new Mesh(geo, rock);
  mesh.name = 'The training escarpment';
  mesh.renderOrder = 111;
  return mesh;
}

function flight(batch: Batch) {
  const ball = new SphereGeometry(1, 10, 7);
  const flag = new PlaneGeometry(2.08, 2.54, 6, 7);
  const stone = 0x879098;
  const slate = 0x464852;
  const gold = 0xc99243;
  const wood = 0x594136;
  const iron = 0x232637;
  const dark = 0x211d1b;
  const pier = (x: number, y: number, z: number, length = 4, depth = 3.6) => {
    batch.box('granite', [x, y - 0.64, z], [length, 1.18, depth], 0, slate);
    batch.box('stone', [x, y - 0.14, z], [length + 0.17, 0.37, depth + 0.23], 0, stone);
    for (const end of [-1, 1]) {
      const u = x + end * (length / 2 - 0.45);
      batch.beam('timber', [u, y - 1, z + 1.8], [u, y - 1, z - 10.6], 0.52, 0.55, 0, dark);
      batch.beam('timber', [u, y - 1, z + 1.24], [u, y - 7.2, z - 6.8], 0.43, 0.47, 0, wood);
    }
  };
  const standard = (x: number, y: number, z: number) => {
    batch.rod('brass', [x, y - 0.56, z], [x, y + 5.65, z], 0.091, 6, gold);
    batch.rod('brass', [x, y + 5.5, z], [x, y + 6.2, z], 0.24, 6, gold, 0.012);
    batch.put(flag, 'black', [x + 1.09, y + 4.08, z]);
    batch.rod('brass', [x, y + 5.38, z], [x + 2.23, y + 5.38, z], 0.082, 5, gold);
  };
  for (const [i, bottom] of [4.6, 13.4, 23.9, 39.1].entries()) {
    const side = i % 2 ? -1 : 1;
    const x = i % 2 ? 0 : width;
    const z = -spacing * (i + 0.5);
    // Corbel the landings out from the escarpment. The plinth rises
    // vertically to meet the stair, with the load carried back into rock.
    batch.rod('stone', [x, bottom - 10, z], [x, bottom - 3, z], 2.35, 14, slate, 2.09);
    batch.rod('stone', [x, bottom - 10.46, z], [x, bottom - 9.88, z], 2.62, 14, stone);
    batch.rod('granite', [x, bottom - 14, z - 1.7], [x, bottom - 9.92, z], 1.76, 14, slate, 1.32);
    batch.box('granite', [x, bottom - 6.4, z - 6], [5.7, 7.4, 11.3], 0, slate);
    for (const u of [x - 1.75, x + 1.75]) {
      batch.beam('stone', [u, bottom - 10.82, z], [u, bottom - 15, z - 9.4], 1.44, 2.71, 0, 0x505961);
    }
    for (let n = 0; n < 7; n++) {
      const a = (n - 3) * 0.51;
      batch.beam(
        'stone',
        [x + 2.5 * Math.sin(a), bottom - 9.8, z + 2.5 * Math.cos(a)],
        [x + 4.89 * Math.sin(a), bottom - 3, z + 4.89 * Math.cos(a)],
        0.43,
        0.54,
        0,
        0x707780
      );
    }
    batch.rod('granite', [x, bottom - 3.02, z], [x, bottom + 0.4, z], 4.59, 18, 0x4a5559);
    batch.rod('stone', [x, bottom - 0.95, z], [x, bottom - 0.67, z], 4.94, 18, 0x69757e);
    batch.rod('granite', [x, bottom - 3.26, z], [x, bottom - 2.57, z], 5.14, 12, stone);
    for (let k = 0; k < 17; k++) {
      const a = ((k + 0.5) * Math.PI) / 17;
      const u = x + side * 3.45 * Math.sin(a);
      const v = z + 3.45 * Math.cos(a);
      const y = bottom + (5.2 * k) / 16;
      const h = y - bottom + 3;
      batch.box('granite', [u, y - h * 0.5, v], [1.04, h, 3.1], 0, k % 2 ? 0x627180 : 0x536171, [0, side * a, 0]);
      batch.box('stone', [u, y - 0.17, v], [1.08, 0.34, 3.24], 0, stone, [0, side * a, 0]);
      if (k % 3 === 1) {
        const cx = x + side * 5.04 * Math.sin(a);
        const cz = z + 5.04 * Math.cos(a);
        batch.box('iron', [cx, y - 1.82, cz], [0.65, 1.54, 0.29], 0, dark, [0, side * a, 0]);
        batch.box('light', [cx, y - 1.82, cz], [0.27, 1.25, 0.31], 0, 0xff7b24, [0, side * a, 0]);
      }
    }
    standard(x + side * 4.21, bottom + 2.6, z);
    const top = bottom + 5.2;
    pier(x - side * 1.42, bottom, z + 3.45, 2.84);
    pier(x - side * 1.7, top, z - 3.45, 3.5);
  }

  pier(-2, 0, 0, 10, 7);
  standard(0, 0, 3.1);
  batch.rod('timber', [3, -0.54, 0], [7.57, -0.54, 0], 0.54, 10, wood);
  pier(9.45, 0, 0, 3.79);
  for (let i = 0; i < 4; i++) {
    const x = 13.74 + i * 3.56;
    const y = 0.53 + i * 0.565;
    batch.box('granite', [x, y - 3, 0], [1.62, 5.9, 1.69], 0, slate);
    batch.box('stone', [x, y - 0.32, 0], [1.94, 0.64, 2.06], 0, stone);
    batch.box('brass', [x, y - 0.91, 0], [1.71, 0.19, 1.82], 0, gold);
  }
  pier(29.2, 2.8, 0, 4.5);
  const wheel = new Batch();
  const opening = 0.745;
  const arc = 2 * (Math.PI - opening);
  for (let j = 0; j < 32; j++) {
    const a = opening + ((j + 0.5) * arc) / 32;
    wheel.box(
      'timber',
      [-3.2 * Math.cos(a), 3.2 * Math.sin(a), 0],
      [0.19, (3.2 * arc) / 32 - 0.019, 3.6],
      0,
      j % 2 ? wood : 0x72533c,
      [0, 0, -a]
    );
  }
  for (const z of [1.86, -1.86]) {
    for (const side of [-1, 1]) {
      batch.beam('timber', [34.55 + side * 3.67, -1.59, z * 1.32], [34.55, 5.28, z * 1.32], 0.41, 0.44, 0, wood);
      batch.beam(
        'timber',
        [34.55 + side * 3.67, -1.59, z * 1.32],
        [34.55 + side * 3.67, -1.59, -9.61],
        0.51,
        0.61,
        0,
        dark
      );
    }
    wheel.hoop('timber', [0, 0, z], 3.2, 0.31, [0, 0, 0], 28, 5, wood);
    wheel.hoop('brass', [0, 0, z * 1.14], 3.2, 0.086, [0, 0, 0], 28, 4, gold);
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI) / 5;
      wheel.beam('timber', [0, 0, z], [3.16 * Math.sin(a), 3.16 * Math.cos(a), z], 0.25, 0.3, 0, dark);
    }
  }
  wheel.rod('brass', [0, 0, -3.1], [0, 0, 3.1], 0.46, 9, gold);
  batch.beam('timber', [31, 2.51, 0], [40, 4.21, 0], 3.1, 0.56, 0, wood);

  for (const row of [1, 2]) {
    const spheres = row === 1;
    const z = -spacing * row;
    const count = spheres ? 6 : 4;
    for (let k = 0; k < count; k++) {
      const x = spheres ? width - 8.57 - 5.18 * k : 7.18 + 4.54 * k;
      const y = spheres ? 12.38 + 0.54 * k : 21.28 + 0.77 * k;
      const h = spheres ? 4.12 + 0.17 * (k % 2) : 2.74 + 0.11 * k;
      batch.beam('timber', [x, y, z - 14], [x, y, z + 1.28], 0.38, 0.4, 0, wood);
      batch.beam('timber', [x, y - 5, z - 11.5], [x, y, z - 1.7], 0.31, 0.31, 0, dark);
      if (spheres) {
        batch.rod('iron', [x, y, z], [x, y - h, z], 0.082, 5, dark);
        batch.put(ball, 'iron', [x, y - h, z], [0.97, 0.97, 0.97], [0, 0, 0], iron);
        batch.hoop('brass', [x, y - h, z], 0.97, 0.069, [A, 0, 0], 12, 4, gold);
      } else {
        for (const side of [-1, 1]) {
          batch.rod('iron', [x, y, z + side], [x, y - h, z + side], 0.083, 5, dark);
        }
        batch.rod('brass', [x, y - h, z - 1.35], [x, y - h, z + 1.35], 0.19, 6, gold);
      }
    }
  }
  ball.dispose();
  pier(1.68, 13.4, -spacing, 3.38);
  pier(25.4, 21.84, -2 * spacing);
  for (let i = 0; i < 3; i++) {
    const x = 29.56 + 3.42 * i;
    batch.rod('iron', [x, 16, -13.8], [x, 22.38 + i * 0.52, -13.8], 0.76, 8, iron);
    batch.rod('brass', [x, 22 + i * 0.52, -13.8], [x, 22.32 + i * 0.52, -13.8], 0.84, 8, gold);
  }
  batch.box('timber', [32.1, 16.17, -17.2], [10, 0.68, 9.95], 0, wood);
  for (const x of [28.6, 34.5]) {
    batch.beam('timber', [x, 15.9, -12.86], [x, 10.2, -19.9], 0.4, 0.42, 0, dark);
  }
  for (const z of [-22, -19.32]) batch.box('timber', [30.38, 28.4, z], [12, 0.31, 0.42], 0, wood);
  for (let i = 0; i < 7; i++) {
    const x = width - 5.344 - i * 1.635;
    const y = 28.5 + 0.173 * (i + 1);
    batch.beam('iron', [x, 28.3, -19.33], [x, y, -19.33], 0.17, 0.17, 0, iron);
    batch.rod('timber', [x, y, -22.3], [x, y, -19.1], 0.6, 10, wood);
    batch.rod('brass', [x, y, -19.1], [x, y, -18.95], 0.25, 8, gold);
  }
  pier(20.82, 30.46, -20.7, 7.75, 4.95);
  pier(14.47, 39.1, -20.7, 5, 5.1);
  for (const z of [-19.49, -21.91]) {
    batch.box('stone', [18.45, 34.8, z], [3.3, 8.64, 1.12], 0, 0x62717d);
  }
  batch.box('timber', [6, 38.8, -20.7], [12.2, 0.61, 3.4], 0, wood);
  batch.box('timber', [11, 44.02, -27.6], [20, 0.57, 4.88], 0, wood);
  for (const x of [1.2, 6.3, 12.7, 18.6]) {
    batch.beam('timber', [x, 43.56, -25.3], [x, 43.56, -37.4], 0.49, 0.49, 0, dark);
    batch.beam('timber', [x, 43.56, -25.3], [x, 37.5, -33.6], 0.4, 0.4, 0, wood);
  }
  standard(7.2, 44.3, -25.3);
  for (let j = 0; j <= 10; j++) {
    const theta = ((j + 0.5) * A) / 11;
    batch.box(
      'timber',
      [20.88 + 5.21 * Math.sin(theta), 49.51 - 5.21 * Math.cos(theta), -27.6],
      [0.79, 0.45, 4.88],
      0,
      wood,
      [0, 0, theta]
    );
  }
  batch.box('timber', [26.09, 50.34, -27.6], [0.45, 1.78, 4.88], 0, wood);
  pier(33.2, 51.1, -27.6, 14.2, 11);
  standard(28, 51.1, -22.43);
  standard(39.2, 51.1, -22.43);
  flag.dispose();
  return wheel;
}

function merge(batch: Batch, material: ShaderMaterial) {
  const positions: number[] = [];
  const colors: number[] = [];
  const fabric: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  for (const [name, buffer] of batch.streams) {
    const start = positions.length / 3;
    for (const i of buffer.index) indices.push(i + start);
    for (const p of buffer.pos) positions.push(p);
    for (const v of buffer.nrm) normals.push(v);
    for (const uv of buffer.uv) fabric.push(name === 'black' ? uv : -1);
    const gain = name === 'light' ? 3.7 : 1;
    for (const c of buffer.colors) colors.push(c * gain);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(fabric, 2));
  geometry.setIndex(indices);
  return new Mesh(geometry, material);
}

export function course(weather: Weather, cliff: Texture, stonework: Texture) {
  const group = new Group();
  group.name = 'The Gauntlet';
  group.position.set(...base);
  group.rotation.y = yaw;
  const batch = new Batch();
  const wheel = flight(batch);
  const material = new ShaderMaterial({
    uniforms: { ...weather, cliff: { value: cliff }, stonework: { value: stonework } },
    vertexColors: true,
    vertexShader: /* glsl */ `
      varying vec3 vWorld, vLight;
      varying vec2 vFlag;
      uniform float weatherTime, wind;
      void main() {
        vec3 n = mat3(modelMatrix)*normal;
        vec3 bounce = vec3(.19,.31,.48)*(.82+.66*n.y);
        vec3 direct = vec3(.61,.63,.59)*max(0.,dot(n,normalize(vec3(.48,.73,.17))));
        vLight = color.r>1. ? color : color*(bounce+direct);
        vWorld = (modelMatrix * vec4(position,1.)).xyz;
        vFlag = uv;
        if (uv.x>=0.) {
          float t = weatherTime*3.24+vWorld.x*.41;
          float flutter = sin(t+uv.y*5.8+uv.x*3.2);
          float wave = sin(t*1.6+uv.y*4.9-uv.x*3.35);
          float loose = 1.-uv.y;
          vWorld += vec3(.68*wind+.085*flutter,.24*abs(wind)+.12*wave,.47*flutter+.28*wave)*loose;
          vLight = vec3(.91+.21*wave);
        }
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec3 vWorld, vLight;
      varying vec2 vFlag;
      uniform sampler2D cliff, stonework;
      void main() {
        vec3 block = texture2D(cliff,vWorld.xy*.076+vWorld.z*.039).rgb;
        float grain = clamp(1.+3.8*(block.r-.5)+2.1*(block.b-.5),.44,1.52);
        vec3 base = vLight*grain;
        if (vFlag.x>=0.) {
          vec3 crest = texture2D(stonework,vec2(.75,.5)+.25*(.03+.94*vFlag)).rgb;
          base = vLight*crest*crest;
        }
        gl_FragColor = vec4(aerialPerspective(base,vWorld),1.);
        ${finish}
      }
    `
  });
  const scaffold = merge(batch, material);
  const drum = merge(wheel, material);
  drum.position.set(34.55, 4.61, 0);
  group.add(scaffold, drum);
  return { group, drum };
}
