import assert from 'node:assert/strict';
import test from 'node:test';

import { height, Feet, LENGTH } from '../src/crossing';
import {
  courtyardSteps,
  advance,
  court,
  emerge,
  jackJoin,
  jackStride,
  launchStep,
  leadStride,
  march,
  paces,
  pursueStep,
  salute,
  withdraw
} from '../src/footwork';
import type { Contact } from '../src/rider/pose';

function matches(a: Contact, b: Contact) {
  return Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y, (a.heading ?? 0) - (b.heading ?? 0)) < 1e-8;
}

function sameStance(a: ReturnType<typeof paces>, b: ReturnType<typeof paces>) {
  assert.ok(matches(a.leftFoot, b.leftFoot));
  assert.ok(matches(a.rightFoot, b.rightFoot));
}

test('The waiting candidate has both feet down and the runners join on matching footprints', () => {
  const wait = march(0.46, 0.441, undefined, 0.46);
  for (const boot of [wait.leftFoot, wait.rightFoot]) assert.equal(boot.y, height(-boot.z));
  sameStance(launchStep(1), march(leadStride / 2, leadStride, undefined, undefined, court));
  sameStance(pursueStep(1), march(jackJoin, jackStride));
  sameStance(
    march(court, leadStride, () => -0.78, undefined, court),
    paces(0, 5, salute, -1)
  );
  sameStance(paces(1, 7, withdraw, -1), launchStep(0));
  sameStance(paces(1, 4, advance), paces(0, 4, emerge));
});

// Sweep the heel and toe centres in plan. At least one sole has to stay
// planted and the opposing toe box must clear the stance boot all the way.
test('The roll call, pursuit and greeting keep the support boot planted through each turn', () => {
  for (const sample of [
    (u: number) => paces(u, 7, withdraw, -1),
    (u: number) => paces(u, 4, advance),
    (u: number) => paces(u, 4, emerge),
    launchStep,
    pursueStep,
    (u: number) => paces(u, 5, salute, -1)
  ]) {
    let prev = sample(0);
    for (let frame = 1; frame <= 840; frame++) {
      const next = sample(frame / 840);
      const { leftFoot: a, rightFoot: b } = next;
      assert.ok(matches(a, prev.leftFoot) || matches(b, prev.rightFoot));
      assert.ok(Math.min(a.y - height(-a.z), b.y - height(-b.z)) < 1e-7);
      const c = Math.cos(b.heading ?? 0),
        s = Math.sin(b.heading ?? 0);
      for (let d = -0.035; d <= 0.155; d += 0.01) {
        const x = a.x - b.x - Math.sin(a.heading ?? 0) * d;
        const z = a.z - b.z - Math.cos(a.heading ?? 0) * d;
        const closest = Math.min(0.155, Math.max(-0.035, -x * s - z * c));
        assert.ok(Math.hypot(x + closest * s, z + closest * c) > 0.112, 'overlapping boot at frame ' + frame);
      }
      prev = next;
    }
  }
});

test('Courtyard spray starts on the boot landing, including a final sprint or a slow frame', () => {
  for (const planted of [true, false])
    for (const rate of [12, 30, 60, 120]) {
      const sim = { x: 0.118, feet: new Feet(LENGTH, 0.118) };
      sim.feet.leftPlanted = planted;
      const a = courtyardSteps(sim, 0, 0);
      assert.ok(matches(a.feet.leftFoot, sim.feet.left) && matches(a.feet.rightFoot, sim.feet.right));
      const marks = [];
      for (let i = 1; i <= rate * 4; i++) {
        const { land } = courtyardSteps(sim, i / rate, (i - 1) / rate);
        if (!land) continue;
        assert.ok(land.age >= -1e-7 && land.age <= 1 / rate + 1e-7);
        assert.ok(Math.abs(land.contact.y - height(-land.contact.z)) < 1e-7);
        assert.equal(land.boot, (marks.length % 2 === 0) === planted ? 'right' : 'left');
        marks.push(land);
      }
      assert.equal(marks.length, 10);
    }
});
