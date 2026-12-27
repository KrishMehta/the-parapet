import * as T from 'three';

import { type Crossing, GRADE, LENGTH, RISE, height, clamp, smooth, hand, mix } from './crossing';
import { pullPose, type Rider, type RiderPose } from './rider';

export type View = 'first' | 'third';
export type Look = { yaw: number; pitch: number; back: boolean };
export const REST_PITCH = -0.147;
export const CHASE_FOV = 61.5;
export const straight = (): Look => ({ yaw: 0, pitch: REST_PITCH, back: false });

// Release the load from the arms without snapping from the held pose to free fall.
const RELEASE = 0.24;
export const LANDING_OFFSET = 0.21;

export function poseRider(hero: Rider, sim: Crossing, dt: number) {
  const { state, distance, x, side, feet } = sim;
  const hanging = state === 'pull' || state === 'hang';
  const falling = state === 'fall' || state === 'lost';
  const pose: RiderPose = {
    state: falling ? 'fall' : 'balance',
    speed: sim.speed,
    vertical: sim.vertical,
    balance: sim.balance,
    crouch: sim.crouch,
    wind: sim.wind,
    pack: sim.pack,
    phase: feet.phase,
    grip: sim.grip,
    slope: Math.atan(GRADE)
  };
  hero.group.rotation.set(0, 0, 0);
  hero.group.position.set(x, height(distance) - sim.drop, -distance);
  if (hanging) {
    const root = pullPose(side, distance, sim.pull);
    hero.group.position.set(root.x, root.y, root.z);
    hero.group.rotation.y = root.yaw;
    pose.state = state;
    pose.balance = 0;
    pose.crouch = 0;
    pose.progress = sim.pull;
    pose.leftHand = hand(side, distance, true);
    pose.rightHand = hand(side, distance, false);
  } else if (state === 'reach' || (falling && sim.reach === 1 && sim.age < RELEASE)) {
    hero.group.rotation.y = (side * sim.turn * Math.PI) / 2;
    pose.state = 'reach';
    pose.balance = 0;
    pose.progress = falling ? 1 - smooth(sim.age / RELEASE) : sim.reach;
    pose.leftHand = hand(side, distance, true);
    pose.rightHand = hand(side, distance, false);
  } else if (falling || state === 'slip') {
    pose.state = 'fall';
    hero.group.rotation.y = (side * sim.turn * Math.PI) / 2;
  } else {
    pose.leftFoot = feet.left;
    pose.rightFoot = feet.right;
  }
  hero.update(dt, pose);
}

const aim = new T.Vector3();
const arm = new T.Vector3();

// Look over nearby lamps, the roll desk, candidates and flagstaffs. Evaluate
// the whole sightline, with a soft margin so an orbit does not pop on contact.
// Each entry is x, z, footprint radius and top above the landing, in metres.
const turret = [
  [1.72, 1.86, 0.59, 1.24],
  [1.74, 1.34, 0.31, 1.77],
  [-1.57, 1.237, 0.31, 1.8],
  [-2.19, 2.4, 0.32, 1.76],
  [2.57, 3.19, 0.32, 1.78]
];
const courtyard: number[][] = [];
for (const side of [-1, 1]) {
  turret.push([1.35 * side, 0.42, 0.46, 2.06], [2.754 * side, 1.078, 0.21, 4.6], [2.59 * side, 0.98, 0.43, 1.46]);
  courtyard.push([1.68 * side, -70.32, 0.38, 2.56], [2.9 * side, -70.22, 0.27, 7.1]);
}

function clearLanding(distance: number, tilt: number, across: number, forward: number, radius: number) {
  const start = distance < 4;
  const ground = start ? 0 : RISE;
  const objects = start ? turret : courtyard;
  const desired = tilt;
  for (const [x, z, width, top] of objects) {
    const dx = x - aim.x;
    const dz = z - aim.z;
    const along = dx * across + dz * forward;
    if (along < 0 || along > radius + width + 0.35) continue;
    const miss = Math.abs(dx * forward - dz * across) - width;
    const span = 0.53 + 0.28 * along;
    if (miss > span) continue;
    const margin = smooth(1 - miss / span) * smooth(along / 0.48) * smooth((radius + width + 0.35 - along) / 0.85);
    // Take the shallower arc that clears the top or brings the lens inside the obstacle's radius.
    const over = Math.atan2(aim.y - ground - top - 0.18, Math.max(0.5, along - width));
    const inside = -Math.acos(clamp((along - width - 0.32) / radius));
    tilt = Math.min(tilt, mix(desired, Math.max(-1.24, over, inside), margin));
  }
  // The portal above the last stair is taller than the camera boom.
  if (start && forward > 0) {
    const x = Math.abs(aim.x + across * 2.85);
    const nearArch = smooth((aim.z + forward * radius - 3.38) / 0.65) * smooth((x - 0.46) / 0.68);
    const limit = clamp((3.87 - aim.z) / (forward * radius));
    tilt = Math.min(tilt, mix(desired, -Math.acos(limit), nearArch));
  }
  return tilt;
}

/** Keep the aim point over the feet. Raise an orbit crossing the lip instead of cutting through it. */
function chase(
  camera: T.PerspectiveCamera,
  root: T.Vector3,
  sim: Crossing,
  pitch: number,
  yaw: number,
  grip: number,
  falling: boolean
) {
  const radius = mix(3.12, 2.65, grip);
  const forward = Math.cos(yaw),
    across = Math.sin(yaw);
  // A slight shoulder offset reveals the two edges ahead of the boots.
  const endDistance = Math.min(sim.distance, LENGTH - sim.distance);
  const shoulder = mix(LANDING_OFFSET, 0.51, smooth(endDistance / 4.5));
  const offset = shoulder * (1 - grip) * (falling ? 1 - smooth(sim.age / RELEASE) : 1) * Math.cos(pitch);
  const opposite = smooth((0.01 - sim.side * across) / 0.78);
  const above = grip * opposite;
  aim.copy(root);
  aim.y += mix(1.108 - 0.19 * sim.crouch, 0.99, grip);
  aim.y = mix(aim.y, Math.max(aim.y, height(sim.distance) + 0.13), above);
  aim.x += forward * offset;
  aim.z -= across * offset;
  const elevation = clamp(pitch - mix(0.147, 0.184, grip), -1.568, 0.17);
  let tilt = Math.min(elevation, 0.17 - above * 1.19);
  if (!falling && endDistance < 4) {
    const near = smooth((4 - endDistance) / 1.7);
    tilt = Math.min(tilt, mix(0.17, -0.32, near));
    tilt = clearLanding(sim.distance, tilt, across, forward, radius);
    const toward = sim.distance < 4 ? forward : -forward;
    if (grip && toward > 0) {
      const space = Math.max(0, endDistance - 0.14);
      const rise = -Math.acos(clamp(space / (radius * toward)));
      tilt = Math.min(tilt, mix(tilt, rise, smooth(grip / 0.7)));
    }
  }
  camera.rotation.set(tilt, yaw, 0, 'YXZ');
  arm.set(0, 0, radius).applyQuaternion(camera.quaternion);
  camera.position.copy(aim).add(arm);
  const p = camera.position;
  const deck = height(-p.z);
  const tower = p.z > -0.22 && p.x * p.x + (p.z - 5) ** 2 < 28.1;
  const gate = p.z < -LENGTH + 0.65;
  if ((!falling && !grip) || tower || gate) {
    const floor = deck + 0.36;
    if (p.y < floor) {
      p.y = floor;
      camera.rotation.x = Math.atan2(aim.y - p.y, Math.hypot(p.x - aim.x, p.z - aim.z));
    }
  }
  if ((grip || falling) && p.y < deck + 0.24 && Math.abs(p.x) < 0.36 && sim.side !== 0) {
    p.x = sim.side * 0.39;
    camera.lookAt(aim);
  }
}

export function follow(
  camera: T.PerspectiveCamera,
  hero: Rider,
  sim: Crossing,
  view: View,
  look: Look,
  bob: boolean,
  reduced = false
) {
  const root = hero.group.position;
  const hang = sim.state === 'hang' || sim.state === 'pull';
  const drop = sim.state === 'fall' || sim.state === 'lost';
  const reaching = sim.state === 'reach';
  const grip = hang
    ? 1 - smooth((sim.pull - 0.64) / 0.36)
    : reaching
      ? smooth(sim.reach)
      : drop && sim.reach === 1
        ? 1 - smooth(sim.age / RELEASE)
        : 0;
  const heading = drop ? (sim.side * Math.min(reduced ? 1 : 1.24, sim.turn) * Math.PI) / 2 : hero.group.rotation.y;
  const yaw = heading + look.yaw + (look.back ? Math.PI : 0);
  const pitch = clamp(look.pitch, -Math.PI / 2, 1.46);
  hero.setFirstPerson(view === 'first');
  if (view === 'first') {
    camera.fov = 72;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    camera.position.copy(hero.eye);
    if (sim.state === 'pull' && !reduced)
      camera.rotation.x = Math.max(-Math.PI / 2, pitch - 1.25 * Math.sin(Math.PI * sim.pull) ** 2);
    if (!hang && !drop) {
      // Remove the vertical cadence from the skinned eye, keeping the height
      // of the walking, sprinting and braced poses. Blend into a slip.
      const offEdge = reaching || sim.state === 'slip';
      const blend = offEdge ? smooth((sim.time - sim.slippedAt) / 0.21) : 0;
      const pace = Math.abs(sim.speed);
      const run = smooth((pace - 1.6) / 1.26);
      const lean = offEdge ? sim.side : clamp(sim.balance, -1, 1);
      const y =
        root.y + 1.597 - 0.457 * sim.crouch - 0.032 * smooth(pace / 0.84) - 0.029 * run - 0.018 * Math.abs(lean);
      camera.position.y = mix(y, hero.eye.y, blend);
      if (reduced || offEdge) {
        camera.position.x = mix(root.x + (reduced ? 0 : 0.177 * lean), hero.eye.x, blend);
        camera.position.z = mix(root.z - 0.15 - 0.155 * sim.crouch - 0.065 * run, hero.eye.z, blend);
      }
      if (bob && !reduced) camera.position.y += (1 - blend) * 0.018 * Math.sin(sim.feet.phase * 2) * clamp(pace);
    }
  } else {
    camera.fov = CHASE_FOV;
    chase(camera, root, sim, pitch, yaw, grip, drop);
  }
  camera.updateProjectionMatrix();
  return yaw;
}
