import assert from 'node:assert/strict';
import test from 'node:test';

import {
  Crossing,
  HALF_WIDTH,
  LENGTH,
  STEP,
  height,
  resting,
  traction,
  weather,
  type Controls,
  type Mode
} from '../src/crossing';

function run(mode: Mode, drive: (sim: Crossing, controls: Controls) => void) {
  const sim = new Crossing(mode);
  const input = { ...resting(), forward: 1 };
  for (let tick = 0; tick < 90 / STEP; tick++) {
    drive(sim, input);
    sim.tick(input);
    if (sim.state === 'safe' || sim.state === 'lost') break;
  }
  return sim;
}

test('wait at the opening without moving the storm or starting the clock', () => {
  const sim = new Crossing('story');
  for (let i = 0; i < 6000; i++) sim.tick({ ...resting(), steer: 1 });
  assert.deepEqual(sim, new Crossing('story'));
});

test('the first gust is visible before it strikes and defeats forward alone', () => {
  assert.equal(weather(3).gust, 0);
  assert.ok(weather(3).warning > 0.8);
  for (const dash of [false, true]) {
    const sim = run('story', (_, i) => {
      i.dash = dash;
    });
    assert.equal(sim.state, 'lost');
    assert.equal(sim.slips, 1);
    assert.ok(sim.distance < 16);
  }
});

test('an early weight transfer or a brief low stance can beat the storm without a slip', () => {
  for (const mode of ['practice', 'trial', 'story'] as const) {
    for (const brace of [true, false]) {
      const sim = run(mode, (s, i) => {
        if (brace) i.brace = Math.abs(s.gust) > 0.13;
        else i.steer = Math.abs(s.balance) > 0.24 ? -Math.sign(s.balance) : 0;
      });
      assert.equal(sim.state, 'safe');
      assert.equal(sim.distance, LENGTH);
      assert.equal(sim.slips, 0);
    }
  }
});

test('the smooth sole loses more traction on wet stone', () => {
  assert.equal(traction(true, 0, 1), traction(false, 0, 1));
  assert.ok(traction(true, 1, 1) < traction(false, 1, 1));
  assert.ok(traction(true, 1, 2) < traction(true, 1, 1));
});

test('support coordinates stay planted between contacts', () => {
  const sim = new Crossing('trial');
  for (let i = 0; i < 3 / STEP; i++) {
    const foot = sim.feet.planted;
    const marker = { ...foot };
    sim.tick({ ...resting(), forward: 1 });
    if (sim.feet.planted === foot) assert.deepEqual(foot, marker);
    assert.ok(Math.abs(foot.y - height(-foot.z)) < 1e-6);
    assert.ok(Math.abs(foot.x) < HALF_WIDTH);
  }
});

test('an edge catch on either side allows a pull or an exhausted fall', () => {
  for (const side of [-1, 1]) {
    for (const haul of [true, false]) {
      const sim = new Crossing('practice');
      const input = { ...resting(), forward: 1 };
      while (sim.distance < 2) sim.tick(input);
      input.steer = side;
      input.grab = true;
      for (let i = 0; i < 2 / STEP && sim.state !== 'hang'; i++) sim.tick(input);
      assert.equal(sim.state, 'hang');
      assert.equal(sim.side, side);
      const distance = sim.distance;
      for (let i = 0; i < (haul ? 1.9 : 11) / STEP; i++) sim.tick({ ...resting(), pull: haul });
      assert.equal(sim.state, haul ? 'walk' : 'lost');
      if (haul) assert.equal(distance, sim.distance);
    }
  }
});

test('timed dashes and braces win with different reaction times and frame rates', () => {
  for (const rate of [30, 60, 120])
    for (const delay of [0.16, 0.31, 0.53, 0.82]) {
      const period = Math.round(1 / STEP / rate);
      let warning = false,
        at = 0,
        tick = 0;
      const sim = run('story', (s, i) => {
        i.dash = true;
        if (tick++ % period) return;
        const warned = Math.abs(s.warning) > 0.04;
        if (warned !== warning) {
          at = s.time + delay;
          warning = warned;
        }
        if (s.time >= at) i.brace = warning;
      });
      assert.equal(sim.state, 'safe');
      assert.equal(sim.slips, 0);
      assert.ok(sim.jackGap > 1 && sim.jackGap < 16);
    }
});

test('the chase punishes constant bracing, but practice has no pursuer', () => {
  const story = run('story', (_, i) => {
    i.brace = true;
  });
  assert.equal(story.state, 'lost');
  assert.ok(story.jackGap < 2);
  const solo = run('practice', (_, i) => {
    i.brace = true;
  });
  assert.equal(solo.state, 'walk');
  assert.equal(solo.jackGap, Infinity);
});

test('the lip has to be within reach and the catch is a continuous descent', () => {
  for (const delay of [0.01, 0.25, 0.46, 0.62]) {
    const sim = new Crossing('practice');
    const input = { ...resting(), forward: 1 };
    for (let n = 0; n < 11 / STEP; n++) {
      const p = sim.drop;
      input.grab = sim.state === 'slip' && sim.age >= delay;
      sim.tick(input);
      if (sim.state === 'reach' || sim.state === 'hang') assert.ok(sim.drop >= p && sim.drop - p < 0.085);
      if (sim.state === 'hang' || sim.state === 'lost') break;
    }
    assert.equal(sim.state, delay > 0.51 ? 'lost' : 'hang');
  }
});

test('a fall finishes at the sampled terrain surface without counting the drift as distance walked', () => {
  const s = new Crossing('practice');
  const input = { ...resting(), forward: 1 };
  for (let i = 0; i < 10 / STEP && s.state !== 'lost'; i++) s.tick(input, () => -8.8);
  assert.equal(s.state, 'lost');
  assert.ok(Math.abs(height(s.distance) - s.drop + 8.68) < 0.001);
  assert.ok(s.distance > s.ledge);
});

test('a short counterstep can regain the stance before a hand catch is needed', () => {
  const s = new Crossing('practice');
  const i = { ...resting(), forward: 1 };
  while (s.time < 2) s.tick(i);
  i.steer = 1;
  while (s.x < 0.156 && s.time < 3) s.tick(i);
  i.steer = 0;
  while (s.state === 'walk' && s.time < 3.4) s.tick(i);
  assert.equal(s.state, 'slip');
  i.steer = -1;
  for (let n = 0; n < 40 && s.state === 'slip'; n++) s.tick(i);
  assert.equal(s.state, 'walk');
  assert.equal(s.catches, 0);
});
