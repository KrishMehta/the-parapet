import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Sphere,
  Vector3,
  type Texture
} from 'three';

import { random as generator } from '../stone';
import { atmosphere, finish, type Weather } from './atmosphere';
import { trainingHill } from './course';
import { across, lips, riverWidth, riverY, riverZ, smooth } from './water';

const noise = (() => {
  const sample = generator(14721);
  const lattice = Float32Array.from({ length: 256 * 256 }, () => 2 * sample() - 1);
  const value = (x: number, z: number) => lattice[(x & 255) + 256 * (z & 255)];
  return (x: number, z: number) => {
    const i = Math.floor(x);
    const j = Math.floor(z);
    const u = smooth(0, 1, x - i);
    const v = smooth(0, 1, z - j);
    const a = value(i, j) * (1 - u) + value(i + 1, j) * u;
    const b = value(i, j + 1) * (1 - u) + value(i + 1, j + 1) * u;
    return a * (1 - v) + b * v;
  };
})();

// Survey the tops of the outer wards and blend the surrounding rock up
// to the retaining walls. Each entry gives the center, shelf radius and
// elevation, in metres relative to the threshold.
const westernWards = [
  [-127.5, 69.2, 18, 7.6],
  [-90.9, 126.1, 14, 18.8],
  [-34.5, 93.1, 24, 11],
  [-137.4, 196.7, 23, 12],
  [125.1, 119.6, 21, -4.6],
  [160.1, 233.4, 19, 17.9]
];

// Each bank has a riverbed, a talus slope, a near-vertical wall, then a
// shoulder where the towers stand. The grid folds around each ledge so
// the walls can overhang the boulders and trees underneath.
export function bank(x: number, s: number, point: Vector3) {
  const sign = Math.sign(s);
  const d = Math.abs(s);
  const side = sign * 36;
  const crest = smooth(61, 71, d);
  const steep = smooth(11, 23, d) * (1 - crest);
  const w = (riverWidth(x) - 10) * smooth(0, 10, d) * (1 - smooth(12, 46, d));
  const u = x - 0.13 * s + 0.76 * noise(x * 0.13, side + d * 0.127);
  const bed = s + 0.27 * x + 2.4 * noise(x * 0.034, s * 0.041);
  const face = noise(u * 0.069, bed * 0.029);
  const layer = noise(u * 0.21, bed * 0.142);
  const split = noise(u * 0.31, bed * 0.63);
  const jut = noise(u * 0.82, bed * 0.21);
  const fissure = Math.max(0, 1 - 4.1 * Math.abs(split - 0.22));
  const fracture = 1.6 * face + 0.96 * layer + 0.48 * jut + 0.29 * split - 0.51 * fissure;
  const reach = Math.abs(x);
  const valley = smooth(24, 125, reach);
  const width = 1 + valley * (0.29 + 0.21 * noise(x * 0.019, side));
  const horizon = Math.max(0, (d - 68) / 60);
  const floor = 0.46 * Math.min(10, d) + 1.12 * Math.max(0, Math.min(d - 10, 10));
  const edge = 20 + (d - 20) * 0.326;
  const till = d < 20 ? d : edge + Math.max(0, d - 68) * 1.65 + 1170 * horizon ** 3.3;
  const erosion = 0.45 * smooth(0, 10, d) + 1.59 * steep;
  const distance = till * width + w + erosion * fracture;
  const z = riverZ(x) + sign * distance;
  const table = s < 0 ? -4.4 : -8.4;
  const foot = riverY - 4.64 + floor;
  let y = foot + (table - foot) * Math.max(0, Math.min(1, (d - 20) / 48));
  y += fracture * (0.21 + 1.16 * smooth(6, 14, d));
  y += (3.6 * face + 1.38 * split + 1.5 * Math.sin(bed * 0.71)) * steep;
  y += 0.66 * noise(x * 1.46, s * 1.43) * smooth(4, 12, d);
  y += valley * smooth(12, 61, d) * (3.2 + 19 * noise(x * 0.022, d * 0.016 + side));

  if (crest > 0) {
    const r = Math.hypot(x, z + 35);
    const ridge = 1 - Math.abs(noise(x * 0.005, z * 0.005));
    const elevation =
      noise(x * 0.012, z * 0.013) * 0.26 +
      0.61 * ridge +
      0.13 * noise(x * 0.034, z * 0.042) +
      0.043 * noise(x * 0.096, z * 0.091);
    y += crest * (smooth(65, 136, r) * (19 * elevation + 1.6) + smooth(211, 765, r) * (212 * elevation - 47));
    // The five training flights follow the dip of this rock shelf.
    if (s < 0) y = trainingHill(x, z, y, fracture);
    else {
      for (const [cx, cz, radius, level] of westernWards) {
        const f = smooth(radius + 21, radius - 1, Math.hypot(x - cx, z - cz));
        y += (level - y + 0.67 * fracture) * f;
      }
      if (z > 18 && z < 84 && reach < 76) {
        const f = smooth(18, 31, z) * smooth(84, 52, z) * smooth(76, 49, reach);
        y += (-4.6 - y + 0.7 * fracture) * f;
      }
    }
    // Cut a shallow runnel above each lip. The banks rise just above the
    // stream so the surface disappears into rock at its head.
    for (const [source, level, edge, width, range] of lips) {
      const upstream = (edge - z) * Math.sign(range);
      const offset = Math.abs(x - source);
      if (upstream < -0.72 || upstream > 15 || offset > width + 4) continue;
      const f = smooth(-0.72, 1.4, upstream) * smooth(15, 10, upstream) * smooth(width + 4, width * 0.48, offset);
      const banks = smooth(width * 0.2, width * 0.83, offset) + smooth(7.6, 10, upstream);
      y += (level + 0.053 * upstream - 0.43 + 1.01 * banks - y) * f;
    }
    const court = smooth(27, 14, reach) * (1 - smooth(93, 121, -z));
    y = Math.min(y, y * (1 - court) + table * court);
  }
  point.set(x + steep * (0.39 * layer + 0.3 * split), y, z);
}

// Terraced outcrops rooted in the same surface as the conifers. Slabs
// have a buried heel, a vertical joint and a broken sloping cap. The
// colors fade down the wall into the sheltered underside of each lip.
function ledges(low: boolean, stone: ShaderMaterial, rows: number, cols: number) {
  const points: number[] = [];
  const exposure: number[] = [];
  const index: number[] = [];
  const random = generator(6185);
  const p = new Vector3();
  const sides = 6;
  function slab(x: number, y: number, z: number, size: number, rise: number, reach: number, dip: number) {
    const first = points.length / 3;
    const turn = random() * 0.96;
    const tint = 0.69 + 0.34 * random();
    const lean = random() * 0.43 - 0.13;
    const bevel = 0.17 + random() * 0.3;
    for (let j = 0; j <= 2; j++) {
      for (let i = 0; i < sides; i++) {
        const angle = turn + (Math.PI * 2 * (i + random() * 0.22)) / sides;
        const scale = (0.84 + 0.21 * random()) * (j === 0 ? 0.73 : j === 1 ? 1 : 0.91);
        const width = (Math.sin(angle) * scale + lean * j) * size;
        const heel = Math.sign(z + 35) * (j === 0 ? 0.72 : j === 1 ? 0.06 : 0);
        const depth = (Math.cos(angle) * scale + heel) * reach;
        const height = (j === 0 ? -2.31 : j === 1 ? -bevel : 0.64) + random() * 0.28;
        points.push(x + width, y + rise * height + dip * width, z + depth);
        exposure.push((j === 0 ? 0.39 : j === 1 ? 0.73 : 1.19) * tint);
        if (j === 0) continue;
        const a = first + (j - 1) * sides + i;
        const b = first + (j - 1) * sides + ((i + 1) % sides);
        index.push(a, b, b + sides, a, b + sides, a + sides);
      }
    }
    points.push(x + 1.63 * lean * size, y + rise * 0.92, z);
    exposure.push(tint);
    const head = first + 3 * sides;
    for (let i = 0; i < sides; i++) index.push(head, head - sides + i, head - sides + ((i + 1) % sides));
    for (let i = 1; i < sides - 1; i++) index.push(first, first + i + 1, first + i);
  }

  for (const s of [-1, 1]) {
    for (let i = 0; i < (low ? 105 : 245); i++) {
      // Round to a rendered vertex. Sampling the continuous relief between
      // vertices can leave an overhang clear of the lower-detail rock face.
      const x = across(Math.round((random() - 0.5) * 1.34 * cols) / cols);
      const d = (Math.round(((17 + random() * 56) * rows) / 128) * 128) / rows;
      const size = 0.92 + random() * 3.26;
      const angle = -0.23 + 0.53 * random();
      const rise = size * (d < 60 ? 0.44 + random() * 0.77 : 0.42 + random() * 0.31);
      if (Math.abs(x) < 12 && d > 58) continue;
      bank(x, s * d, p);
      slab(p.x, p.y - 0.24 * rise, p.z + 0.48 * s * size, size, rise, size * 1.14, angle);
      if (low) continue;
      for (const side of [-1, 1]) {
        const width = size * (random() * 0.36 + 0.26);
        const offset = 0.49 * size * side;
        slab(
          p.x + offset,
          p.y - rise * random() + offset * angle,
          p.z + s * size * (0.28 - random() * 0.19),
          width,
          rise * 0.73,
          width * 1.72,
          angle
        );
      }
    }
  }
  // The stream fans out where it is split by rock teeth on the bluff.
  for (const [x, y, z, width, reach] of lips) {
    const s = Math.sign(reach);
    for (const side of [-1, 1]) {
      for (let j = 0; j < 12; j++) {
        const size = 0.31 + random() * 1.58;
        const xx = x + side * (0.44 * width + size * 0.68 + random() * 2.51);
        const zz = z + s * (0.94 - 3.65 * random());
        slab(xx, y - 0.76, zz, size, size * 1.43, 1.17 * size, 0.24);
      }
    }
    slab(x, y - 1.76, z, width, 1.44, 2.14, 0.19);
  }

  const geometry = new BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('exposure', new Float32BufferAttribute(exposure, 1));
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, stone);
  mesh.name = 'Fractured ledges';
  mesh.renderOrder = 106;
  return mesh;
}

function ground(weather: Weather, flow: Texture, cliff: Texture, strata: Texture) {
  return new ShaderMaterial({
    uniforms: { ...weather, cliff: { value: cliff }, strata: { value: strata }, flow: { value: flow } },
    vertexShader: /* glsl */ `
      attribute float exposure;
      varying vec3 vWorld, vNormal;
      varying float vLight;
      void main() {
        vNormal = normal;
        vLight = exposure;
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec3 vWorld, vNormal;
      varying float vLight;
      uniform sampler2D cliff, flow, strata;
      void main() {
        vec3 flatNormal = normalize(cross(dFdx(vWorld),dFdy(vWorld)));
        vec3 face = normalize(mix(vNormal,flatNormal,.24));
        vec2 uv = vec2(vWorld.x + .54*vWorld.z, vWorld.y-.31*vWorld.z);
        vec3 fold = texture2D(flow, uv*.014).rgb;
        vec3 detail = texture2D(flow, uv*.068).rgb;
        vec3 warp = .032 * vWorld + .058*(fold-.5) + .016*(detail-.5);
        warp.y += .19*warp.x-.096*warp.z;
        vec3 a = texture2D(cliff,mat2(.978,.208,-.208,.978)*warp.xy).rgb;
        vec3 b = texture2D(cliff,mat2(.92,-.39,.39,.92)*warp.zy+vec2(.172,.47)).rgb;
        vec3 c = texture2D(cliff,warp.xz-.39).rgb;
        vec3 weight = pow(abs(face),vec3(3.));
        weight /= dot(weight,vec3(1.));
        vec3 rock = weight.z*a+weight.x*b+weight.y*c;
        vec3 grit = texture2D(cliff,uv*.108+.023*fold.rg).rgb;
        vec2 stria = vec2(vWorld.x-.15*vWorld.y+.32*vWorld.z,
          vWorld.y+.16*vWorld.x-.4*vWorld.z)*vec2(.053,.068)+.015*fold.gb;
        vec3 seams = texture2D(strata,stria).rgb;
        float joint = dot(seams,vec3(.3,.59,.11));
        float lamina = clamp(1.+(joint-.209)*9.34,.17,1.82);
        float grain = clamp(1.+3.74*(rock.r-.5)+2.18*(grit.r-.5),.12,2.);
        vec3 n = normalize(face+vec3(rock.g-.5,rock.b-.5,grit.g-.5)*1.15);
        float light = (.71+.92*max(0.,dot(n,sun))+.58*n.y)*vLight;
        light *= .59+.41*smoothstep(-61.,3.,vWorld.y);
        vec3 stone = mix(vec3(.033,.046,.064),vec3(.084,.089,.095),smoothstep(.22,.86,fold.r));
        stone *= lamina;
        float moss = smoothstep(.61,.92,face.y*.62+.52*fold.b+.3*(detail.g-.5));
        vec3 grass = mix(vec3(.025,.049,.039),vec3(.07,.089,.046),detail.g);
        vec3 terrain = mix(stone,grass,moss)*grain*light;
        vec3 ray = normalize(vWorld-cameraPosition);
        float gloss = pow(max(0.,dot(reflect(ray,n),sun)),15.);
        float wet = 1.-smoothstep(-60.4,-58.9,vWorld.y);
        terrain = terrain*(1.-.4*wet)+vec3(.065,.101,.14)*gloss*(1.-moss)*light;
        // Deep shade inside cracks and under the two wall landings.
        float abutment = (1.-smoothstep(8.,17.,abs(vWorld.x))) *
          (1.-smoothstep(3.,11.,abs(vWorld.z+70.)));
        terrain *= 1.-.38*abutment;
        gl_FragColor = vec4(aerialPerspective(terrain,vWorld),1.);
        ${finish}
      }
    `
  });
}

function forest(weather: Weather, firs: Texture) {
  return new ShaderMaterial({
    uniforms: { ...weather, firs: { value: firs } },
    vertexShader: /* glsl */ `
      attribute vec3 root;
      attribute vec3 tree;
      varying vec2 vUv;
      varying vec3 vLight, vWorld;
      uniform float weatherTime, wind;
      void main() {
        vec3 view = normalize(cameraPosition-root);
        vec3 lateral = normalize(vec3(view.z,.0,-view.x));
        float crown = position.z;
        float width = tree.x*.457;
        vec3 local = lateral*(position.x*width);
        local.y = position.y*tree.x*.966;
        float v = (192.+position.y*320.)/512.;
        if (crown>.5) {
          local += vec3(-lateral.z,0.,lateral.x)*((.5-position.y)*width);
          local.y = tree.x*.57;
          if (view.y<.26) local=vec3(0.);
          v = (32.+position.y*128.)/512.;
        }
        float lean = .12*wind+.048*sin(weatherTime*1.6+root.x*.26+root.z*.13);
        vWorld = root+local+vec3(lean*position.y,0.,0.);
        vUv = vec2((tree.y+position.x+.5)/8.,v);
        float rim = .5+.5*dot(lateral,vec3(.76,.233,-.54))*position.x*2.;
        vLight = vec3(tree.y,tree.z*(rim+.37),mix(position.y,.79,crown));
        gl_Position = projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${atmosphere}
      varying vec2 vUv;
      varying vec3 vLight, vWorld;
      uniform sampler2D firs;
      void main() {
        vec4 needles = texture2D(firs,vUv);
        if (needles.a<.39) discard;
        vec3 base = mix(vec3(.014,.041,.042),vec3(.069,.093,.058),vLight.x/7.);
        float tint = .29+1.09*vLight.z;
        vec3 energy = vec3(.39,.51,.66)+vec3(.51,.57,.53)*vLight.y*tint;
        float branch = clamp(1.+2.8*(needles.r-.54),.16,1.64);
        vec3 color = base*energy*tint*branch;
        gl_FragColor = vec4(aerialPerspective(color,vWorld),1.);
        ${finish}
      }
    `
  });
}

function trees(roots: number[], info: number[], bounds: Box3, near: boolean) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      [-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0, -0.5, 0, 1, 0.5, 0, 1, -0.5, 1, 1, 0.5, 1, 1],
      3
    )
  );
  geometry.setIndex(near ? [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7] : [0, 1, 2, 2, 1, 3]);
  geometry.setAttribute('root', new InstancedBufferAttribute(new Float32Array(roots), 3));
  geometry.setAttribute('tree', new InstancedBufferAttribute(new Float32Array(info), 3));
  geometry.instanceCount = roots.length / 3;
  geometry.boundingBox = bounds.expandByScalar(23);
  geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
  return geometry;
}

export function relief(weather: Weather, low: boolean, flow: Texture, cliff: Texture, strata: Texture, firs: Texture) {
  const land = new Group();
  const masonry = ground(weather, flow, cliff, strata);
  const foliage = forest(weather, firs);
  const cols = low ? 80 : 132;
  const rows = low ? 68 : 116;
  land.add(ledges(low, masonry, rows, cols));
  const random = generator(14721);
  const p = new Vector3();
  const n = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const step = cols + 1;

  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const points = new Float32Array((cols + 1) * (rows + 1) * 3);
      const triangles = [];
      const order = sx * sz > 0;
      for (let i = 0; i <= rows; i++)
        for (let j = 0; j <= cols; j++) {
          const k = i * step + j;
          bank(across((sx * j) / cols), (sz * 128 * i) / rows, p);
          p.toArray(points, k * 3);
          if (i && j) {
            const s = k - step - 1;
            if (order) triangles.push(s, s + step, k, s, k, s + 1);
            else triangles.push(s, k, s + step, s, s + 1, k);
          }
        }
      const mesh = new BufferGeometry();
      const position = new Float32BufferAttribute(points, 3);
      mesh.setAttribute('position', position);
      mesh.setIndex(triangles);
      mesh.computeVertexNormals();
      const normal = mesh.getAttribute('normal');
      const ao = new Float32Array(position.count);
      // Bent ledges darken the rock beneath them. Sample the same triangles
      // that will be rendered when placing the roots of trees on each slope.
      const roots: number[] = [];
      const info: number[] = [];
      const infoGrid: number[] = [];
      for (let i = 0; i <= rows; i++)
        for (let j = 0; j <= cols; j++) {
          const k = i * step + j;
          p.fromBufferAttribute(position, k);
          n.fromBufferAttribute(normal, k);
          let shadow = 0;
          for (const d of [-1, 1, step, -step, -step - 1, step + 1]) {
            if (k + d < 0 || k + d >= position.count) continue;
            a.fromBufferAttribute(position, k + d).sub(p);
            shadow += Math.max(0, n.dot(a) / Math.max(a.length(), 0.001));
          }
          ao[k] = Math.max(0.25, 1 - shadow * 0.26);
          const r = Math.hypot(p.x, p.z + 35);
          if (!i || !j || r > (low ? 492 : 655) || p.y < riverY + 0.6) continue;
          if (
            (Math.abs(p.x) < 19 && p.z >= -108 && p.z <= 17) ||
            (p.x > -66 && p.x < 117 && p.z < -113 && p.z > -215) ||
            (p.z > 24 && p.z < 79 && Math.abs(p.x) < 56) ||
            (p.z > -25 && westernWards.some(([cx, cz, radius]) => Math.hypot(p.x - cx, p.z - cz) < radius)) ||
            (p.z < -50 && Math.abs(p.x - 20.6) < 3.21) ||
            (p.z > -18 && Math.abs(p.x + 28) < 2.42)
          )
            continue;
          const patch = noise(p.x * 0.03, p.z * 0.043);
          if (patch < -0.56 || n.y < 0.43) continue;
          a.fromBufferAttribute(position, k - step).sub(p);
          b.fromBufferAttribute(position, k - step - 1).sub(p);
          n.crossVectors(a, b).multiplyScalar(order ? 1 : -1);
          const area = Math.abs(n.y);
          if (area < n.length() * 0.39) continue;
          const density = (0.91 + patch) * (low ? 0.046 : 0.073);
          const count = Math.min(6, Math.floor(random() + area * density));
          for (let m = 0; m < count; m++) {
            const t = Math.sqrt(random());
            const w = random();
            const height = (1.89 + 5.19 * random()) * (0.83 + Math.min(1, r / 198));
            n.copy(p)
              .addScaledVector(a, t * w)
              .addScaledVector(b, t * (1 - w));
            n.y -= 0.094 * height;
            roots.push(n.x, n.y, n.z);
            infoGrid.push(k);
            info.push(height, Math.floor(random() * 8), ao[k]);
          }
        }
      // Bake short-range canopy occlusion onto the terrain. The canopy
      // shares the sample grid, so a small patch around each root suffices.
      for (let k = 0; k < roots.length; k += 3) {
        const radius = info[k] * 0.46;
        const x = roots[k],
          z = roots[k + 2];
        const center = infoGrid[k / 3];
        const span = Math.min(6, Math.ceil(radius));
        for (let j = -span; j <= span; j++)
          for (let i = -span; i <= span; i++) {
            const index = center + j * step + i;
            if (index < 0 || index >= position.count) continue;
            const dx = position.getX(index) - x;
            const dz = position.getZ(index) - z;
            const d2 = (dx * dx + dz * dz) / (radius * radius);
            if (d2 < 1) ao[index] = Math.max(0.23, ao[index] * (0.46 + 0.54 * d2));
          }
      }
      mesh.setAttribute('exposure', new Float32BufferAttribute(ao, 1));
      const tile = new Mesh(mesh, masonry);
      tile.name = 'Schist and moss';
      tile.renderOrder = 110;
      land.add(tile);
      // Outer trees are visible from the side only. Omitting the overhead
      // crown there avoids drawing a degenerate quad for every distant fir.
      for (const near of [true, false]) {
        const anchors = [];
        const species = [];
        const bounds = new Box3();
        for (let k = 0; k < roots.length; k += 3) {
          p.fromArray(roots, k);
          if (near !== Math.hypot(p.x, p.z + 35) < 241) continue;
          anchors.push(p.x, p.y, p.z);
          species.push(info[k], info[k + 1], info[k + 2]);
          bounds.expandByPoint(p);
        }
        if (!anchors.length) continue;
        const grove = new Mesh(trees(anchors, species, bounds, near), foliage);
        grove.name = 'Fir and spruce';
        grove.renderOrder = 120;
        land.add(grove);
      }
    }
  return { land, rock: masonry };
}
