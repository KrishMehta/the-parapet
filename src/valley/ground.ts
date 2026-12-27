import { Mesh, Raycaster, type Material, type Object3D } from 'three';

import { LENGTH } from '../crossing';
import { riverY } from './water';

// Only a few dozen triangles are relevant at any point on a fall. Bin
// their projections once so a physics tick needs neither raycasting nor
// allocations. Use actual triangle planes, including the overhangs.
export function groundQuery(scenery: Object3D, rock: Material) {
  const surfaces: Mesh[] = [];
  const cols = 16;
  const rows = Math.ceil(LENGTH / 2) + 16;
  const col = (x: number) => Math.floor(x / 2) + cols / 2;
  const row = (z: number) => Math.floor((z + LENGTH) / 2) + 8;
  const cells = Array.from({ length: cols * rows }, (): number[] => []);
  scenery.traverse(node => {
    if (!(node instanceof Mesh) || node.material !== rock) return;
    surfaces.push(node);
    const points = node.geometry.attributes.position.array;
    const triangles = node.geometry.index!.array;
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i] * 3;
      const b = triangles[i + 1] * 3;
      const c = triangles[i + 2] * 3;
      const x = points[a],
        y = points[a + 1],
        z = points[a + 2];
      const left = Math.max(0, col(Math.min(x, points[b], points[c])));
      const right = Math.min(cols - 1, col(Math.max(x, points[b], points[c])));
      if (left > right) continue;
      const near = Math.max(0, row(Math.min(z, points[b + 2], points[c + 2])));
      const far = Math.min(rows - 1, row(Math.max(z, points[b + 2], points[c + 2])));
      if (near > far || Math.max(y, points[b + 1], points[c + 1]) <= riverY) continue;
      const ux = points[b] - x,
        uy = points[b + 1] - y,
        uz = points[b + 2] - z;
      const vx = points[c] - x,
        vy = points[c + 1] - y,
        vz = points[c + 2] - z;
      const area = ux * vz - uz * vx;
      if (area >= -1e-10) continue; // Vertical or facing down.
      for (let j = near; j <= far; j++)
        for (let k = left; k <= right; k++) {
          cells[j * cols + k].push(x, y, z, vz / area, -vx / area, uy, -uz / area, ux / area, vy);
        }
    }
  });
  return (x: number, z: number) => {
    const j = row(z);
    const k = col(x);
    if (j < 0 || j >= rows || k < 0 || k >= cols) {
      // Sightlines elsewhere in the valley sit outside the playable area.
      const ray = new Raycaster();
      ray.ray.origin.set(x, 1500, z);
      ray.ray.direction.set(0, -1, 0);
      return Math.max(riverY, ray.intersectObjects(surfaces, false)[0]?.point.y ?? riverY);
    }
    const cell = cells[j * cols + k];
    let height = riverY;
    for (let i = 0; i < cell.length; i += 9) {
      const dx = x - cell[i],
        dz = z - cell[i + 2];
      const u = dx * cell[i + 3] + dz * cell[i + 4];
      const v = dx * cell[i + 6] + dz * cell[i + 7];
      if (u < -1e-8 || v < -1e-8 || u + v > 1 + 1e-8) continue;
      height = Math.max(height, cell[i + 1] + u * cell[i + 5] + v * cell[i + 8]);
    }
    return height;
  };
}
