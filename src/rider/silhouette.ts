import * as T from 'three';

// Only the sun sees this layer. The near camera cuts back the jacket and
// hides the rider's head and pack. The sun still sees a whole person.
export const silhouetteLayer = 3;

/** Cluster the fitted costume, face and hair in bind space. The shadow
 * texel is 7.8 mm wide. Keep the original weights and tail bones but skip
 * fine seams and overlapping, translucent strands in the depth pass. */
export function silhouette(
  uniform: T.SkinnedMesh,
  kit: T.SkinnedMesh,
  face: T.SkinnedMesh,
  hair: T.SkinnedMesh,
  bootCount: number
) {
  const positions: number[] = [],
    joints: number[] = [],
    weights: number[] = [],
    indices: number[] = [];
  let bootEnd = 0;
  for (const part of [uniform, kit, face, hair]) {
    part.castShadow = false;
    const cell = part === hair ? 0.014 : part === face ? 0.008 : 0.015;
    const {
      index,
      attributes: { position, skinIndex, skinWeight }
    } = part.geometry;
    const cells = new Map<number, number>();
    const vertices = new Uint32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i);
      const key = Math.round(x / cell) + 1024 * (Math.round(y / cell) + 1024 * Math.round(z / cell));
      let point = cells.get(key);
      if (point === undefined) {
        point = positions.length / 3;
        cells.set(key, point);
        positions.push(x, y, z);
        for (let j = 0; j < 4; j++) {
          joints.push(skinIndex.getComponent(i, j));
          weights.push(skinWeight.getComponent(i, j));
        }
      }
      vertices[i] = point;
    }
    const seen = new Set<number>();
    const count = positions.length / 3;
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      if (part === uniform && i === bootCount) bootEnd = indices.length;
      const a = vertices[index ? index.getX(i) : i];
      const b = vertices[index ? index.getX(i + 1) : i + 1];
      const c = vertices[index ? index.getX(i + 2) : i + 2];
      if (a === b || b === c || c === a) continue;
      const lo = Math.min(a, b, c),
        hi = Math.max(a, b, c);
      const key = lo + count * (a + b + c - lo - hi + count * hi);
      if (seen.has(key)) continue;
      seen.add(key);
      indices.push(a, b, c);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  const material = new T.MeshBasicMaterial({ shadowSide: T.FrontSide });
  const proxy = new T.SkinnedMesh(geometry, material);
  proxy.name = 'Rider silhouette';
  proxy.bind(uniform.skeleton, uniform.bindMatrix);
  proxy.layers.set(silhouetteLayer);
  proxy.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.52);
  proxy.castShadow = true;
  // Only the detached boot is excluded. Its hand-held mesh and the stocking
  // cast their own shadows for the few seconds of the exchange.
  proxy.onBeforeShadow = () => {
    geometry.drawRange.start = uniform.geometry.drawRange.start ? bootEnd : 0;
  };
  return proxy;
}
