import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { Mesh, Raycaster, Texture, Vector3 } from 'three';

import { DROP, HALF_WIDTH, LENGTH, height } from '../src/crossing';
import { course, escarpment } from '../src/valley/course';
import { groundQuery } from '../src/valley/ground';
import { relief } from '../src/valley/relief';
import { river } from '../src/valley/river';
import { lips, riverY, riverZ } from '../src/valley/water';

const weather = { weatherTime: { value: 0 }, drift: { value: 0 }, wind: { value: 0 } };

test('the six alpine sectors meet along every shared edge, including the closing seam', () => {
  const data = readFileSync(new URL('../public/valley/relief.bin', import.meta.url));
  const columns = 257,
    rows = 129,
    sectors = 6;
  assert.equal(data.length, 2 * columns * rows * sectors);
  const height = (sector: number, row: number, col: number) =>
    data.readInt16LE(2 * ((sector * rows + row) * columns + col));
  for (let sector = 0; sector < sectors; sector++) {
    for (let row = 0; row < rows; row++) {
      assert.equal(height(sector, row, columns - 1), height((sector + 1) % sectors, row, 0));
    }
  }
});

for (const low of [false, true]) {
  test(`${low ? 'mobile' : 'desktop'} falls meet the visible cliff or water`, () => {
    const map = new Texture();
    const { land, rock } = relief(weather, low, map, map, map, map);
    land.add(river(weather, low, map, rock));
    const ground = groundQuery(land, rock);
    const surfaces: Mesh[] = [];
    land.traverse(node => {
      if (node instanceof Mesh && node.material === rock) surfaces.push(node);
    });
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
    const check = (x: number, z: number) => {
      ray.ray.origin.set(x, 300, z);
      const top = ray.intersectObjects(surfaces, false)[0].point.y;
      const y = ground(x, z);
      assert.ok(Math.abs(Math.max(top, riverY) - y) < 1e-5, `${x}, ${z} hit ${top} but returned ${y}`);
      return y;
    };
    assert.equal(riverZ(0), -LENGTH / 2);
    assert.equal(check(0, riverZ(0)), -DROP);
    for (let d = 0; d <= LENGTH; d += 2) {
      const x = (-1) ** (d / 2) * (HALF_WIDTH + 0.094 * d);
      assert.ok(check(x, -d) < height(d) - 2);
    }
    for (const d of [0, LENGTH]) assert.ok(check(0, -d) > -44);
    for (const [x, y, z, , reach] of lips) {
      assert.ok(Math.abs(check(x, z) - y) < 3);
      assert.equal(check(x + 0.84, z + reach), riverY);
    }
  });

  test(`the training wheel clears the ${low ? 'mobile' : 'desktop'} hillside from the courtyard`, () => {
    const map = new Texture();
    const { group, drum } = course(weather, map, map);
    const { land, rock } = relief(weather, low, map, map, map, map);
    const origin = new Vector3(0, 5, -76);
    group.updateMatrixWorld();
    const direction = drum.getWorldPosition(new Vector3()).sub(origin);
    const distance = direction.length();
    const ray = new Raycaster(origin, direction.normalize(), 0, distance);
    const hills = land.children.filter(node => node instanceof Mesh && node.material === rock);
    assert.equal(ray.intersectObjects([...hills, escarpment(rock, low)], false).length, 0);
  });
}
