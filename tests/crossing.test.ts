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
