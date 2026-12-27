import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

import { loadTexture, tiled } from './texture';

export const A = Math.PI / 2;
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const GOLD = 0xe3b568;
export const random =
  (seed = 384) =>
  () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

type Swatch = 'stone' | 'granite' | 'cobble' | 'timber' | 'iron' | 'brass' | 'black' | 'light' | 'slate' | 'lip';
type Kit = { mat: Record<Swatch, T.MeshStandardMaterial> };
const up = V(0, 1, 0);

export async function materials(low: boolean) {
  const mapFor = async (name: string, normal = false) => {
    const map = await loadTexture(import.meta.env.BASE_URL + 'masonry/' + name + (normal ? '-n' : '') + '.webp');
    if (!normal) map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = low ? 2 : 8;
    return map;
  };
  const mat = {} as Kit['mat'];
  const strata = tiled(import.meta.env.BASE_URL + 'valley/strata.webp');
  const flow = tiled(import.meta.env.BASE_URL + 'valley/flow.webp');
  const make = (p: T.MeshStandardMaterialParameters) => new T.MeshStandardMaterial({ vertexColors: true, ...p });
  await Promise.all(
    (['stone', 'granite', 'cobble', 'timber', 'iron'] as const).map(async key => {
      const name = key === 'iron' ? 'forge' : key;
      const [map, normalMap] = await Promise.all([mapFor(name), mapFor(name, true)]);
      const metal = key === 'iron';
      mat[key] = make({
        map,
        normalMap,
        color: metal ? 0x584f4a : key === 'timber' ? 0xa3846b : 0xc3cede,
        roughness: metal ? 0.38 : 0.59,
        metalness: metal ? 0.8 : 0.04,
        normalScale: new T.Vector2(0.72, 0.72)
      });
    })
  );
  mat.granite.color.set(0xbabfcb);
  mat.granite.normalScale.set(0.31, 0.31);
  mat.brass = mat.iron.clone();
  mat.brass.color.set(0xffda87);
  mat.brass.metalness = 0.67;
  mat.brass.roughness = 0.32;
  mat.black = make({ color: 0x0d1116, roughness: 0.72 });
  mat.light = make({ color: 0xb67536, emissive: 0xffaa54, emissiveIntensity: 2.45 });
  mat.light.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;'
    );
  };
  mat.slate = mat.stone.clone();
  mat.slate.color.set(0x667487);
  mat.slate.roughness = 0.38;
  mat.lip = mat.stone.clone();
  mat.lip.normalScale.set(0.5, 0.5);
  mat.lip.roughness = 0.3;
  const maps = { fissures: { value: await strata }, erosion: { value: await flow } };
  for (const name of ['granite', 'slate', 'stone', 'iron', 'timber', 'brass'] as const) {
    masonrySurface(mat[name], maps, name);
  }
  return { mat, maps };
}

export type StoneMaps = { fissures: { value: T.Texture }; erosion: { value: T.Texture } };

function masonrySurface(material: T.MeshStandardMaterial, maps: StoneMaps, name: Swatch) {
  const rock = name === 'stone' || name === 'granite' || name === 'slate';
  const alloy = name === 'brass' || name === 'iron';
  material.customProgramCacheKey = () => (rock ? 'cut-rock' : alloy ? 'worn-metal' : 'wet-timber');
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, maps);
    shader.vertexShader =
      'varying vec3 wall,face;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nwall=position;face=normal;');
    shader.fragmentShader =
      `
      uniform sampler2D fissures,erosion;
      varying vec3 wall,face;
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        #include <map_fragment>
        // Use metres along the face, so the individual stones in a tower
        // share moss and streaks without repeating the block pattern.
        float along=wall.x+wall.z*.857;
        float cap=smoothstep(.58,.89,abs(face.y));
        vec2 uvRock=mix(vec2(along,wall.y),wall.xz,cap);
        float groundHeight=mix(0.,3.5,step(69.,-wall.z));
        float base=1.-smoothstep(.06,1.3,wall.y-groundHeight);
        vec3 breakUp=texture2D(erosion,uvRock*vec2(.143,.076)).rgb;
        float patina=texture2D(erosion,uvRock*vec2(.55,.048)+.043*breakUp.rb).r;
        float wash=smoothstep(.28,.78,patina*.7+breakUp.b*.34);
        float rim=1.-smoothstep(.1,1.6,length(vViewPosition)*.054);
        float rainFilm=(1.-cap)*wash+cap*(.52+.48*breakUp.g);
        ${
          rock
            ? `
          float grit=texture2D(fissures,uvRock*vec2(.273,.356)+breakUp.gb*.022).g;
          float crack=smoothstep(.084,.189,grit);
          float lichen=smoothstep(.585,.76,breakUp.r*.73+.5*grit+.18*base)*base;
          float shadow=mix(.55,1.,smoothstep(-5.,3.,wall.y));
          float worn=clamp(1.+(grit-.161)*2.55+(breakUp.g-.5)*.38,.55,1.49);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.27,.55,.18))),.59)*vec3(.962,.989,1.);
          diffuseColor.rgb*=shadow*mix(1.,worn*(.76+.24*crack),.56+.44*rim);
          diffuseColor.rgb*=mix(vec3(1.),vec3(.678,.823,.538),lichen);
          diffuseColor.rgb*=1.11-.31*rainFilm-.122*base;
        `
            : alloy
              ? `
          diffuseColor.rgb*=.64+.64*breakUp.r+.21*patina;
          diffuseColor.rgb+=vec3(.029,.019,.009)*smoothstep(.64,.84,breakUp.b);
        `
              : `
          diffuseColor.rgb*=vec3(.99,.91,.86)*(.89+.35*breakUp.r-.36*wash-.21*base);
        `
        }
      `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+.16*(breakUp.r-.41)-rainFilm*${alloy ? '.101' : '.219'},.182,.82);
      `
        )
        .replace(
          '#include <opaque_fragment>',
          `
        // Lantern spill from the two galleries. The nearest bay is known
        // analytically, which avoids fourteen overlapping point lights.
        float bay=clamp(floor((-wall.z-72.51)/3.39+.5),0.,6.);
        vec3 lampDelta=vec3(9.58-abs(wall.x),6.18-wall.y,-72.51-bay*3.39-wall.z);
        lampDelta.x*=sign(wall.x);
        float proximity=1./(1.+dot(lampDelta,lampDelta)*1.4);
        float falloff=max(0.,.26+dot(face,normalize(lampDelta)));
        outgoingLight+=vec3(1.,.46,.129)*(.015+diffuseColor.rgb*2.96)*max(0.,proximity-.024)*falloff;
        #include <opaque_fragment>
      `
        );
  };
}

export type XYZ = [number, number, number];
type Buffer = { ends?: number[]; pos: number[]; nrm: number[]; uv: number[]; colors: number[]; index: number[] };
const m = new T.Matrix4(),
  nm = new T.Matrix3(),
  v = V(),
  normal = V(),
  color = new T.Color();
const q = new T.Quaternion(),
  rot = new T.Euler();
// A one-segment RoundedBoxGeometry expands a 3×3 grid on each face into
// triangle corners. Restore its original indices, preserving every UV seam.
const roundedIndex = new T.BoxGeometry(1, 1, 1, 3, 3, 3).index!;
const roundedSource = new Uint16Array(6 * 4 * 4);
for (let i = 0; i < roundedIndex.count; i++) roundedSource[roundedIndex.getX(i)] = i;
const cube = new T.BoxGeometry();
const cylinders = new Map<number, T.CylinderGeometry>();
const vec = (p: XYZ) => V(p[0], p[1], p[2]);
const scale = [1, 1, 1] as XYZ;
export const directionQ = (a: XYZ, b: XYZ) => new T.Quaternion().setFromUnitVectors(up, vec(b).sub(vec(a)).normalize());

/** Combine the visible carpentry into indexed draw calls by material and spatial cell. */
export class Batch {
  streams = new Map<Swatch, Buffer>();

  put(
    geo: T.BufferGeometry,
    name: Swatch,
    center: XYZ = [0, 0, 0],
    size: XYZ = scale,
    angle: XYZ | T.Quaternion = [0, 0, 0],
    tint: number | T.Color = 0xffffff,
    tex?: [number, number, number?, number?]
  ) {
    let b = this.streams.get(name);
    if (!b) {
      b = { pos: [], nrm: [], uv: [], colors: [], index: [] };
      this.streams.set(name, b);
    }
    const offset = b.pos.length / 3;
    m.compose(vec(center), angle instanceof T.Quaternion ? angle : q.setFromEuler(rot.set(...angle)), vec(size));
    nm.getNormalMatrix(m);
    const attr = geo.attributes,
      p = attr.position,
      n = attr.normal,
      uv = attr.uv,
      vc = attr.color;
    color.set(tint);
    const rounded = geo instanceof RoundedBoxGeometry && !geo.index && p.count === roundedIndex.count;
    const count = rounded ? roundedSource.length : p.count;
    if (rounded && (name === 'granite' || name === 'lip')) geo.computeBoundingBox();
    if (name === 'lip') b.ends ??= [];
    const dims = geo.boundingBox?.getSize(V());
    for (let j = 0; j < count; j++) {
      const i = rounded ? roundedSource[j] : j;
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      normal.fromBufferAttribute(n, i).applyNormalMatrix(nm);
      b.pos.push(v.x, v.y, v.z);
      if (b.ends) b.ends.push(p.getZ(i), (dims?.z ?? 1) * 0.5);
      b.nrm.push(normal.x, normal.y, normal.z);
      const u = uv?.getX(i) ?? v.x,
        t = uv?.getY(i) ?? v.z;
      if (name === 'granite' && geo instanceof T.BoxGeometry) {
        // Use local metres, including on the narrow faces of a long box.
        const width = dims?.x ?? 1,
          height = dims?.y ?? 1,
          depth = dims?.z ?? 1;
        const face = Math.floor(j / (rounded ? 16 : 4));
        const w = face < 2 ? depth * size[2] : width * size[0];
        const h = face === 2 || face === 3 ? depth * size[2] : height * size[1];
        b.uv.push(0.74 * w * u + 0.38 * center[0] + 0.23 * center[2], 0.31 * (h * (t - 0.5) + center[1]));
      } else b.uv.push(tex ? u * tex[0] + (tex[2] ?? 0) : u, tex ? t * tex[1] + (tex[3] ?? 0) : t);
      b.colors.push(color.r * (vc?.getX(i) ?? 1), color.g * (vc?.getY(i) ?? 1), color.b * (vc?.getZ(i) ?? 1));
    }
    const index = rounded ? roundedIndex : geo.index;
    if (index) {
      for (let i = 0; i < index.count; i++) b.index.push(index.getX(i) + offset);
    } else for (let i = 0; i < count; i++) b.index.push(offset + i);
    return this;
  }

  box(
    name: Swatch,
    c: XYZ,
    size: XYZ,
    bevel = 0,
    tint = 0xffffff,
    angle: XYZ | T.Quaternion = [0, 0, 0],
    tex?: [number, number, number?, number?]
  ) {
    const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : cube;
    this.put(g, name, c, bevel ? scale : size, angle, tint, tex);
    if (bevel) g.dispose();
    return this;
  }

  beam(name: Swatch, a: XYZ, b: XYZ, w: number, h = w, bevel = 0.012, tint = 0xffffff) {
    const l = vec(a).distanceTo(vec(b));
    return this.box(
      name,
      [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5],
      [w, l, h],
      bevel,
      tint,
      directionQ(a, b),
      [w * 1.23, l * 0.65, (a[0] * 3.4) % 1, (b[1] * 0.5) % 1]
    );
  }

  rod(name: Swatch, a: XYZ, b: XYZ, r: number, n = 12, tint = 0xffffff, ratio = 1) {
    if (!cylinders.has(n)) cylinders.set(n, new T.CylinderGeometry(1, 1, 1, n));
    const geom = ratio === 1 ? cylinders.get(n)! : new T.CylinderGeometry(ratio, 1, 1, n);
    const l = vec(a).distanceTo(vec(b));
    this.put(geom, name, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [r, l, r], directionQ(a, b), tint, [
      r * Math.PI * (name === 'granite' ? 1.48 : 1.7),
      l * (name === 'granite' ? 0.31 : 0.7)
    ]);
    if (ratio !== 1) geom.dispose();
    return this;
  }

  hoop(
    name: Swatch,
    c: XYZ,
    r: number,
    wire: number,
    angle: XYZ | T.Quaternion = [0, 0, 0],
    major = 24,
    minor = 6,
    tint = 0xffffff,
    span = Math.PI * 2
  ) {
    const g = new T.TorusGeometry(r, wire, minor, major, span);
    this.put(g, name, c, scale, angle, tint);
    g.dispose();
    return this;
  }

  bake(kit: Kit, parent: T.Object3D, cast = true, receive = true) {
    const meshes: T.Mesh[] = [];
    for (const [name, b] of this.streams) {
      const g = new T.BufferGeometry();
      g.setIndex(b.index);
      g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.nrm, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new T.Float32BufferAttribute(b.colors, 3));
      if (b.ends) g.setAttribute('slab', new T.Float32BufferAttribute(b.ends, 2));
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, kit.mat[name]);
      mesh.name = name;
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.streams.clear();
    return meshes;
  }
}
