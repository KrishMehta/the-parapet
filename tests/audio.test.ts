import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { clips } from '../src/audio/clips';
import { spatial, type SoundFrame } from '../src/audio';

const frame: SoundFrame = {
  wind: 0, warning: 0, rain: 1, exposure: 1, jack: 3, speed: 1.6, effort: 0, yaw: 0, hang: false, fall: false
};

test('The warning starts upwind and the sound tracks the look direction', () => {
  const right = { ...frame, warning: 0.7 };
  assert.ok(spatial(right).gustPan < -0.7);
  assert.ok(spatial({ ...right, yaw: Math.PI }).gustPan > 0.7);
  assert.ok(spatial({ ...frame, warning: -0.7 }).gustPan > 0.7);
  assert.ok(spatial({ ...right, wind: 0.9 }).gustPan > 0);
  assert.ok(Math.abs(spatial({ ...right, yaw: Math.PI / 2 }).gustPan) < 1e-8);
});

test('Jack gets louder and clearer nearby and follows the camera through a glance back', () => {
  const near = spatial(frame);
  const far = spatial({ ...frame, jack: 15 });
  assert.ok(near.jackGain > 4 * far.jackGain);
  assert.ok(near.jackCutoff > far.jackCutoff);
  assert.equal(spatial({ ...frame, jack: Infinity }).jackGain, 0);
  assert.ok(spatial({ ...frame, yaw: Math.PI / 2 }).jackPan < -0.9);
  assert.ok(spatial({ ...frame, yaw: -Math.PI / 2 }).jackPan > 0.9);
  assert.ok(spatial({ ...frame, yaw: Math.PI }).jackCutoff > near.jackCutoff);
});

test('The local effects fit the 32 kHz mono sprite without overlap', () => {
  const audio = readFileSync('public/audio/foley.mp3');
  const info = audio.indexOf('Info');
  assert.ok(info >= 0);
  assert.equal(audio.readUInt32BE(info + 12), audio.length);
  const seconds = audio.readUInt32BE(info + 8) * 1152 / 32000;
  let end = 0;
  for (const [start, duration] of Object.values(clips)) {
    assert.ok(start > end && duration > 0);
    end = start + duration;
  }
  assert.ok(end < seconds && seconds - end < 0.2);
});
