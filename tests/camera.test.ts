import assert from 'node:assert/strict';
import test from 'node:test';

import { Group, PerspectiveCamera, Vector3 } from 'three';

import { follow, poseRider, straight, type View } from '../src/camera';
import { Crossing, STEP, HALF_WIDTH, height, resting } from '../src/crossing';
import type { Rider } from '../src/rider';

function subject(): Rider {
  const group = new Group();
  const eye = new Vector3();
  return {
    group,
    eye,
    update() {
      eye.copy(group.position).add(new Vector3(0, 1.605, -0.14));
    },
    dispose() {},
    setFirstPerson() {}
  };
}

test('switching every tick preserves held controls, look, step times and recovery', () => {
  const hero = subject(),
    camera = new PerspectiveCamera(72, 16 / 9, 0.021, 5200);
  const player = new Crossing('story'),
    reference = new Crossing('story');
  const look = { yaw: 0.79, pitch: -0.32, back: true };
  const seen = new Set<string>();
  const input = { ...resting(), forward: 1 };
  for (let i = 0; i < 8.5 / STEP; i++) {
    input.grab = reference.time >= 4;
    input.pull = reference.time > 5.96;
    const controls = { ...input };
    const original = { ...look };
    player.tick(input);
    reference.tick(controls);
    seen.add(player.state);
    poseRider(hero, player, STEP);
    const view: View = i % 2 ? 'third' : 'first';
    const yaw = follow(camera, hero, player, view, look, false);
    assert.equal(yaw, follow(camera, hero, player, view === 'third' ? 'first' : 'third', look, false));
    assert.deepEqual(look, original);
    assert.deepEqual(input, controls);
    assert.deepEqual(player, reference);
  }
  assert.deepEqual([...seen], ['walk', 'slip', 'reach', 'hang', 'pull']);
  assert.equal(player.state, 'walk');
  assert.equal(player.catches, 1);
});

test('the chase camera clears the lip throughout the orbit on either side', () => {
  const camera = new PerspectiveCamera(59, 16 / 9, 0.021, 5200);
  const hero = subject();
  for (const side of [-1, 1]) {
    const s = new Crossing('practice');
    s.distance = 31;
    s.side = side;
    for (const p of [0, 0.1, 0.32, 0.6, 0.77, 0.9, 0.98]) {
      s.state = p === 0 ? 'hang' : 'pull';
      s.pull = p;
      poseRider(hero, s, STEP);
      for (let i = 0; i < 64; i++)
        for (const pitch of [1.2, 0.27, -0.21, -0.84, -Math.PI / 2]) {
          const look = { ...straight(), yaw: (Math.PI * i) / 32, pitch };
          follow(camera, hero, s, 'third', look, false);
          const { x, y, z } = camera.position;
          assert.ok(Math.abs(x) > HALF_WIDTH + 0.03 || y > height(-z) + 0.05);
          assert.ok(camera.position.distanceTo(hero.group.position) > 1);
          assert.ok(camera.quaternion.toArray().every(Number.isFinite));
        }
    }
  }
});
