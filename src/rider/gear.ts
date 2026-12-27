import {
  BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  TubeGeometry, Vector3, type SkinnedMesh
} from 'three';

import { exchangeBoot } from './motion';
import { ease } from './recovery';

/** Sort the triangles once. A view change then only changes a draw range.
 * Keeping the same skeleton and skin takes the camera out of the pose solve. */
function split(mesh: SkinnedMesh) {
  const { position } = mesh.geometry.attributes;
  const { index } = mesh.geometry;
  const boot: number[] = [], limbs: number[] = [], body: number[] = [];
  for (let i = 0; i < index!.count; i += 3) {
    const a = index!.getX(i), b = index!.getX(i + 1), c = index!.getX(i + 2);
    const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    const y = (position.getY(a) + position.getY(b) + position.getY(c)) / 3;
    const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
    // Leave the training quiver and twin swords behind on Conscription Day.
    if ((mesh.name === 'Kit2' || mesh.name === 'Kit9') && z > 0.122 && y > 1.045) continue;
    if (mesh.name === 'Uniform' && x < 0 && y < 0.445) boot.push(a, b, c);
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
  return new Mesh(geometry, mesh.material);
}

function stocking() {
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0.01, 0), new Vector3(0, -0.244, 0.012), new Vector3(0, -0.425, 0),
    new Vector3(0, -0.461, -0.033), new Vector3(0, -0.466, -0.151)
  ]);
  const geometry = new TubeGeometry(curve, 21, 0.048, 10);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = geometry.attributes.uv.getX(i);
    const centre = curve.getPointAt(t);
    const size = (1.23 - 0.43 * ease(0.37, 0.66, t) + 0.09 * ease(0.74, 0.85, t)) * (1 - ease(0.92, 1, t));
    const v = new Vector3().fromBufferAttribute(p, i).sub(centre).multiplyScalar(size).add(centre);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return new Mesh(geometry, new MeshStandardMaterial({ color: 0x26212a, roughness: 0.85 }));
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
          group.add(prop);
          sock = stocking();
          group.getObjectByName('CalfL')!.add(sock);
        }
        prop.visible = sock!.visible = off;
        reveal();
      }
      if (off) {
        const turn = ease(0.27, 0.735, progress);
        prop!.position.copy(exchangeBoot(progress));
        prop!.rotation.set(-0.139 * Math.sin(Math.PI * turn), Math.PI * turn, 0, 'YXZ');
      }
    },
    dispose() {
      prop?.geometry.dispose();
      sock?.geometry.dispose();
      sock?.material.dispose();
    }
  };
}
