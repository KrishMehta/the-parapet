import assert from 'node:assert/strict';
import test from 'node:test';

import { Group, MeshStandardMaterial, PerspectiveCamera, Ray, Scene, Vector3 } from 'three';
import { Octree } from 'three/addons/math/Octree.js';

import { follow, poseRider, straight, type View } from '../src/camera';
import { buildMasonry } from '../src/course';
import { Crossing, STEP, HALF_WIDTH, LENGTH, START, height, resting } from '../src/crossing';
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

test('the landing orbit clears the arch, lamps, standards, ledger and battlements', () => {
  const scene = new Scene();
  const stone = new MeshStandardMaterial();
  const mat = new Proxy({}, { get: () => stone }) as Parameters<typeof buildMasonry>[1]['mat'];
  buildMasonry(scene, { mat });
  const world = new Octree();
  world.maxLevel = 6;
  world.trianglesPerLeaf = 32;
  world.fromGraphNode(scene);

  const ray = new Ray();
  const camera = new PerspectiveCamera(59, 16 / 9, 0.021, 5200);
  const hero = subject();
  const sim = new Crossing('practice');
  sim.state = 'walk';
  for (const distance of [START, -0.5, 0.1, 1.9, 3, LENGTH - 1.5, LENGTH - 0.1]) {
    sim.distance = distance;
    for (const x of [-0.22, 0, 0.22]) {
      sim.x = x;
      sim.crouch = Number(x < 0);
      poseRider(hero, sim, STEP);
      const last = camera.position.clone();
      for (let j = 0; j <= 120; j++) {
        follow(camera, hero, sim, 'third', { yaw: (j * Math.PI) / 60, pitch: 0.45, back: false }, false);
        if (j) assert.ok(camera.position.distanceTo(last) < 0.44, 'discontinuous orbit at ' + distance);
        last.copy(camera.position);
        for (const h of [0.082, 0.9, 1.5 - 0.43 * sim.crouch]) {
          ray.origin.set(x, height(distance) + h, -distance);
          ray.direction.copy(camera.position).sub(ray.origin);
          const length = ray.direction.length();
          ray.direction.normalize();
          const hit = world.rayIntersect(ray);
          assert.ok(!hit || hit.distance > length + 0.021, 'blocked at ' + distance + ' m, angle ' + j * 3);
        }
      }
    }
  }

  // Probe the real top and both vertical edges, away from the 2 mm mortar seams.
  ray.direction.set(0, -1, 0);
  for (const distance of [0.19, 8.16, 26.16, 38.14, LENGTH - 0.15]) {
    for (const side of [-1, 1]) {
      ray.origin.set(side * (HALF_WIDTH - 0.01), height(distance) + 1, -distance);
      const cap = world.rayIntersect(ray);
      assert.ok(cap && Math.abs(cap.distance - 1) < 0.001);
      ray.origin.x = side * (HALF_WIDTH + 0.001);
      const off = world.rayIntersect(ray);
      assert.ok(!off || off.distance > 1.3);
    }
  }
});

test('the default chase view keeps the rider and both sides of the next stone in frame', () => {
  const hero = subject(),
    sim = new Crossing('practice');
  sim.state = 'walk';
  for (const aspect of [4 / 3, 16 / 9, 844 / 390]) {
    const camera = new PerspectiveCamera(72, aspect, 0.021, 5200);
    for (const distance of [START, 0.5, 7, 35, 67, 69.67])
      for (const x of [-0.16, 0.16])
        for (const crouch of [0, 1]) {
          sim.distance = distance;
          sim.x = x;
          sim.crouch = crouch;
          poseRider(hero, sim, 0);
          follow(camera, hero, sim, 'third', straight(), false);
          camera.updateMatrixWorld();
          const check = (across: number, d: number, h = 0) => {
            const p = new Vector3(across, height(d) + h, -d).project(camera);
            assert.ok(Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.93 && p.z < 1, [x, d, h, p.x, p.y].join(' '));
          };
          for (const side of [-1, 1]) {
            check(x + side * 0.073, distance - 0.12);
            check(x + side * 0.87, distance, 1.31 - 0.39 * crouch);
            check(side * HALF_WIDTH, distance + 1.4);
          }
          check(x, distance, 1.82 - 0.42 * crouch);
        }
  }
});
