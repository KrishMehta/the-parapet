import assert from 'node:assert/strict';
import test from 'node:test';

import { footSpray } from '../src/precipitation';
import { GRADE, HALF_WIDTH } from '../src/crossing';

test('rain wakes follow planted boots and do not move with the rider', () => {
  const spray = footSpray();
  const left = { x: -0.052, y: 5 * GRADE, z: -5 };
  spray.land('left', left, 2.86, 4);
  left.z = -6;
  assert.deepEqual(spray.left.value.toArray(), [-0.052, -5, 4, 1]);
  spray.land('right', { x: HALF_WIDTH + 0.008, y: 0.2, z: -4 }, 1.5, 4.2);
  assert.ok(spray.right.value.z < 0);
  spray.land('right', { x: 0.15, y: 0.24, z: -4.8 }, -1.43, 4.5);
  assert.deepEqual(spray.right.value.toArray(), [0.15, -4.8, 4.5, 0.5]);
  assert.equal(spray.left.value.z, 4);
});
