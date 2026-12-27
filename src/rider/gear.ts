import {
  BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, Mesh, SphereGeometry,
  type Material, type SkinnedMesh
} from 'three';

import { exchangeBoot, gaiterTilt } from './motion';
import { ease } from './recovery';

// Trouser legs and knee plates overlap the boot cuffs. Group the low
// triangles by shared vertices so each piece travels intact. A boot panel
// extends below the knee trim (420 mm) and ends below the tops of the cuffs.
function bootVertices({ attributes: { position }, index }: BufferGeometry) {
  const parent = new Uint32Array(position.count);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  function top(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  for (let i = 0; i < index!.count; i += 3) {
    const ia = index!.getX(i), ib = index!.getX(i + 1), ic = index!.getX(i + 2);
    if (position.getY(ia) > .455 && position.getY(ib) > .455 && position.getY(ic) > .455) continue;
    const a = top(ia), b = top(ib), c = top(ic);
    const higher = position.getY(a) > position.getY(b) ? a : b;
    parent[a] = parent[b] = parent[c] = position.getY(higher) > position.getY(c) ? higher : c;
  }
  const boot = new Uint8Array(position.count);
  for (let i = 0; i < parent.length; i++) {
    if (position.getY(i) < .42 && position.getY(top(i)) < .455) boot[top(i)] = 1;
  }
  return (i: number) => boot[top(i)] === 1;
}

/** Sort the triangles once. A view change then only changes a draw range.
 * Keeping the same skeleton and skin takes the camera out of the pose solve. */
function split(mesh: SkinnedMesh, isBoot?: (i: number) => boolean) {
  const { position } = mesh.geometry.attributes;
  const { index } = mesh.geometry;
  const boot: number[] = [], limbs: number[] = [], body: number[] = [];
  for (let i = 0; i < index!.count; i += 3) {
    const a = index!.getX(i), b = index!.getX(i + 1), c = index!.getX(i + 2);
    const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    const y = (position.getY(a) + position.getY(b) + position.getY(c)) / 3;
    const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
    // Leave the training quiver and twin swords behind on Conscription Day.
    // The left pommel curves back toward the shoulder above the pack.
    if (mesh.name === 'Kit2' && z > .122 && y > 1.045) continue;
    if (mesh.name === 'Kit9' && z > .089 && y > 1.045) continue;
    if (x < 0 && isBoot?.(a)) boot.push(a, b, c);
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

// A folded welt turns into dark suede with a seam up the heel. Use the
// existing atlas and put the lining in the same draw as the detached boot.
function lining(brown: boolean) {
  const profile = [
    // Height, radius and ambient light inside the shaft.
    [.353, .078, .39], [.359, .079, .62], [.362, .076, .96], [.363, .073, 1],
    [.362, .07, .83], [.36, .068, .64], [.353, .067, .42], [.351, .068, .77],
    [.348, .067, .69], [.347, .066, .39], [.347, .066, .39], [.327, .062, .32], [.29, .055, .091],
    [.249, .053, .024], [.192, .045, .005], [.149, .036, .001], [.14, 0, 0]
  ];
  const dye = new Color(brown ? 0x87523c : 0x494145);
  const segments = 40, stride = segments + 1;
  const position: number[] = [], uv: number[] = [], color: number[] = [], index: number[] = [];
  for (let j = 0; j < profile.length; j++) {
    const [height, radius, light] = profile[j];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments, a = u * Math.PI * 2;
      const fold = .47 * Math.sin(7 * a + height * 20) + .4 * Math.sin(11 * a - height * 21);
      const r = radius * (1 + fold * (j > 5 ? .034 : .008) - (i % segments === 0 ? .028 : 0));
      const shade = light * (1 + fold * .24) * (i % segments === 0 ? .35 : 1);
      position.push(Math.sin(a) * r, height + .0011 * fold, .009 + Math.cos(a) * r * 1.035);
      color.push(dye.r * shade, dye.g * shade, dye.b * shade);
      if (j < 10) uv.push(.002 + u * .49, .502 + j * .0046);
      else uv.push(.51 + u * .21, .48 - (j - 10) * .036);
      if (i === segments || j === 9 || j === profile.length - 1) continue;
      const k = j * stride + i;
      index.push(k, k + 1, k + stride, k + 1, k + stride + 1, k + stride);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry.toNonIndexed();
}

function bootProp(mesh: SkinnedMesh, triangles: number[], brown: boolean) {
  const interior = lining(brown);
  const geometry = new BufferGeometry();
  const { attributes } = mesh.geometry;
  for (const key of ['position', 'normal', 'uv', 'color']) {
    const attr = attributes[key];
    const inside = interior.attributes[key];
    const values = new Float32Array((triangles.length + inside.count) * attr.itemSize);
    for (let i = 0; i < triangles.length; i++) {
      const id = triangles[i];
      for (let j = 0; j < attr.itemSize; j++) values[i * attr.itemSize + j] = attr.getComponent(id, j);
    }
    if (key === 'position') {
      for (let i = 0; i < triangles.length * 3; i += 3) {
        values[i] += .095;
        values[i + 1] -= .093;
      }
    }
    values.set(inside.array, triangles.length * attr.itemSize);
    geometry.setAttribute(key, new Float32BufferAttribute(values, attr.itemSize));
  }
  const body = new Mesh(geometry, mesh.material);
  body.matrixAutoUpdate = false;
  body.castShadow = body.receiveShadow = true;
  return { body, dispose() { geometry.dispose(); } };
}

function stocking(group: Group, wool: Material | Material[]) {
  function knit(shape: BufferGeometry, shin: boolean) {
    const { position, uv } = shape.attributes;
    const fibers = new Float32Array(position.count * 3);
    const yarn = new Color(0x434044), shadeColor = new Color();
    for (let i = 0; i < position.count; i++) {
      const high = position.getY(i);
      const edge = shin ? Math.abs(high + .085) : Math.abs(position.getZ(i) + .055);
      const shade = shin ? .64 + .36 * ease(-.44, -.34, high) : 1 - .42 * ease(.055, .088, edge);
      const band = shin && edge < .024 ? .55 : 1;
      uv.setXY(i, .505 + .24 * uv.getX(i), .005 + .24 * uv.getY(i));
      shadeColor.copy(yarn).multiplyScalar(shade * band).toArray(fibers, i * 3);
    }
    shape.setAttribute('color', new Float32BufferAttribute(fibers, 3));
    return new Mesh(shape, wool);
  }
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
  const shin = knit(leg, true), foot = knit(toe, false);
  shin.castShadow = foot.castShadow = shin.receiveShadow = foot.receiveShadow = true;
  group.getObjectByName('CalfL')!.add(shin);
  group.getObjectByName('BootL')!.add(foot);
  return {
    show(value: boolean) { shin.visible = foot.visible = value; },
    dispose() { leg.dispose(); toe.dispose(); }
  };
}

export function fitGear(group: Group, primary: SkinnedMesh, kit: SkinnedMesh, inverse: boolean, officer: boolean) {
  const isBoot = bootVertices(primary.geometry);
  const uniform = split(primary, isBoot);
  const guards = split(kit);
  const { position, color, uv } = primary.geometry.attributes;
  const dye: number[] = [];
  for (let i = 0; i < position.count; i++) {
    if (!isBoot(i)) continue;
    if (uv.getX(i) > .75 && uv.getY(i) < .25) continue; // Buckles retain their own alloy.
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
    bootCount: uniform.boot.length,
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
          prop = bootProp(primary, uniform.boot, inverse);
          group.add(prop.body);
          sock = stocking(group, primary.material);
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
