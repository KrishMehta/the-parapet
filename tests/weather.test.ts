import assert from 'node:assert/strict';
import test from 'node:test';

import { footSpray } from '../src/precipitation';
import { thunderhead } from '../src/valley/squall';
import { GRADE, HALF_WIDTH, weather } from '../src/crossing';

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

test('the cloud light and thunder clear the gust warnings at slow and fast frame rates', () => {
  for (const hz of [24, 30, 60, 120]) {
    let rumbles = 0,
      peaks = 0,
      wasLit = false;
    for (let i = 1; i <= hz * 61; i++) {
      const t = i / hz,
        last = (i - 1) / hz;
      const { level, rumble } = thunderhead(false, t, last, false);
      assert.ok(level >= 0 && level <= 0.45);
      if (level > 0 || rumble) assert.equal(weather(t).warning, 0);
      if (rumble) rumbles++;
      if (level > 0 && !wasLit) peaks++;
      wasLit = level > 0;
      assert.equal(thunderhead(false, t, t, false).rumble, false);
      assert.equal(thunderhead(false, t, last, true).level, 0);
    }
    assert.equal(peaks, 4);
    assert.equal(rumbles, 4);
  }
  assert.ok(thunderhead(true, 9.02, 8.98, false).level > 0.4);
  assert.equal(thunderhead(true, 9.02, 8.98, true).level, 0);
});
