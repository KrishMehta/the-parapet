import {
  BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, TorusGeometry, type SkinnedMesh
} from 'three';

import { exchangeBoot, gaiterTilt } from './motion';
import { ease } from './recovery';

/** Sort the triangles once. A view change then only changes a draw range.
 * Keeping the same skeleton and skin takes the camera out of the pose solve. */
function split(mesh: SkinnedMesh) {
  const { position, uv } = mesh.geometry.attributes;
  const { index } = mesh.geometry;
  const boot: number[] = [], limbs: number[] = [], body: number[] = [];
  for (let i = 0; i < index!.count; i += 3) {
    const a = index!.getX(i), b = index!.getX(i + 1), c = index!.getX(i + 2);
    const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    const y = (position.getY(a) + position.getY(b) + position.getY(c)) / 3;
    const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
    // Leave the training quiver and twin swords behind on Conscription Day.
    if ((mesh.name === 'Kit2' || mesh.name === 'Kit9') && z > 0.122 && y > 1.045) continue;
    const trouser = y > 0.331 && uv.getX(a) > 0.5 && uv.getY(a) > 0.25 && uv.getY(a) < 0.5;
    const high = Math.max(position.getY(a), position.getY(b), position.getY(c));
    if (mesh.name === 'Uniform' && x < 0 && !trouser && high < 0.455) boot.push(a, b, c);
    else if (y < 0.887 || Math.abs(x) > 0.245) limbs.push(a, b, c);
    else body.push(a, b, c);
  }
  mesh.geometry.setIndex(boot.concat(limbs, body));
  return {
    boot,
    show(first: boolean, off: boolean) {
      const start = off ? boot.length : 0;
      mesh.geometry.setDrawRange(start, boot.length + limbs.length + (first ? 0 : body.length) - start);
    }
  };
}

function bootProp(mesh: SkinnedMesh, triangles: number[]) {
  const geometry = new BufferGeometry();
  const { attributes } = mesh.geometry;
  for (const key of ['position', 'normal', 'uv', 'color']) {
    const attr = attributes[key];
    const values = new Float32Array(triangles.length * attr.itemSize);
    for (let i = 0; i < triangles.length; i++) {
      const id = triangles[i];
      for (let j = 0; j < attr.itemSize; j++) values[i * attr.itemSize + j] = attr.getComponent(id, j);
    }
    geometry.setAttribute(key, new Float32BufferAttribute(values, attr.itemSize));
  }
  geometry.translate(0.095, -0.093, 0);
  const body = new Mesh(geometry, mesh.material);
  body.matrixAutoUpdate = false;
  const lining = new MeshStandardMaterial({ color: 0x171415, side: DoubleSide, roughness: 0.72 });
  const inner = new CylinderGeometry(0.065, 0.051, 0.185, 24, 2, true).translate(0, 0.264, 0.009);
  const rim = new TorusGeometry(0.069, 0.007, 8, 32).rotateX(Math.PI / 2).translate(0, 0.357, 0.008);
  const bottom = new CylinderGeometry(0.054, 0.051, 0.012, 19).translate(0, 0.179, 0.009);
  body.add(new Mesh(inner, lining), new Mesh(rim, lining), new Mesh(bottom, lining));
  return { body, dispose() {
    for (const part of [geometry, inner, rim, bottom]) part.dispose();
    lining.dispose();
  } };
}

function stocking(group: Group) {
  const wool = new MeshStandardMaterial({ color: 0x26232a, roughness: 0.86 });
  const leg = new CylinderGeometry(0.056, 0.037, 0.439, 16, 12).translate(0, -0.216, 0);
  const shinRing = leg.attributes.position;
  for (let i = 0; i < shinRing.count; i++) {
    const y = shinRing.getY(i);
    const width = 1 + 0.19 * Math.exp(-(((y + 0.172) / 0.096) ** 2));
    shinRing.setX(i, shinRing.getX(i) * width);
    shinRing.setZ(i, shinRing.getZ(i) * width * 1.095 + 0.007);
  }
  leg.computeVertexNormals();
  const toe = new SphereGeometry(1, 24, 16).scale(0.051, 0.046, 0.12).translate(0, -0.041, -0.057);
  const sole = toe.attributes.position;
  for (let i = 0; i < sole.count; i++) {
    const h = sole.getY(i);
    const rear = ease(-0.113, -0.019, sole.getZ(i));
    const lift = Math.max(0, h + 0.042);
    sole.setY(i, Math.max(-0.086, h + lift * (0.86 * rear - 0.471)));
    sole.setX(i, sole.getX(i) * (1 - 0.15 * rear + 0.123 * Math.sin(sole.getZ(i) * 48)));
  }
  toe.computeVertexNormals();
  const shin = new Mesh(leg, wool), foot = new Mesh(toe, wool);
  group.getObjectByName('CalfL')!.add(shin);
  group.getObjectByName('BootL')!.add(foot);
  return {
    show(value: boolean) { shin.visible = foot.visible = value; },
    dispose() { leg.dispose(); toe.dispose(); wool.dispose(); }
  };
}

export function fitGear(group: Group, primary: SkinnedMesh, kit: SkinnedMesh, inverse: boolean, officer: boolean) {
  const uniform = split(primary);
  const guards = split(kit);
  const { position, color } = primary.geometry.attributes;
  const dye: number[] = [];
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) >= 0.445) continue;
    dye.push(i, color.getX(i), color.getY(i), color.getZ(i));
  }

  function tint(traded: boolean) {
    for (let j = 0; j < dye.length; j += 4) {
      const i = dye[j];
      const borrowed = !officer && (position.getX(i) < 0 && traded ? !inverse : inverse);
      const top = ease(0.029, 0.046, position.getY(i));
      const r = borrowed ? 1.5 + 2.8 * top : 0.83;
      const g = borrowed ? 0.82 + 0.87 * top : 0.93;
      const b = borrowed ? 0.47 + 0.27 * top : 1.07;
      color.setXYZ(i, Math.min(1, dye[j + 1] * r), Math.min(1, dye[j + 2] * g), Math.min(1, dye[j + 3] * b));
    }
    color.needsUpdate = true;
  }

  let prop: ReturnType<typeof bootProp> | undefined;
  let sock: ReturnType<typeof stocking> | undefined;
  let first = false, off = false, swapped = true;
  tint(true);
  function reveal() {
    uniform.show(first, off);
    guards.show(first, false);
  }
  reveal();
  return {
    view(value: boolean) {
      first = value;
      reveal();
    },
    exchange(progress: number) {
      const traded = progress >= 0.77;
      const detached = progress >= 0.24 && !traded;
      if (traded !== swapped) {
        swapped = traded;
        tint(traded);
      }
      if (detached !== off) {
        off = detached;
        if (!prop) {
          prop = bootProp(primary, uniform.boot);
          group.add(prop.body);
          sock = stocking(group);
        }
        prop.body.visible = off;
        sock!.show(off);
        reveal();
      }
      if (off) {
        const turn = ease(0.35, 0.66, progress);
        prop!.body.position.copy(exchangeBoot(progress));
        const body = prop!.body;
        const t = gaiterTilt(progress);
        const theta = Math.PI * turn;
        const a = Math.cos(theta), b = Math.sin(theta);
        const { x, y, z } = body.position;
        body.matrix.set(
          a, -(0.501 * a + 0.283 * b) * t, b, x,
          0, 1 - 0.19 * t, 0, y,
          -b, (0.501 * b - 0.283 * a) * t, a, z,
          0, 0, 0, 1
        );
        body.matrixWorldNeedsUpdate = true;
      }
    },
    dispose() {
      prop?.dispose();
      sock?.dispose();
    }
  };
}
