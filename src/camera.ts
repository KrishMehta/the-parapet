import * as T from 'three';

import { type Crossing, GRADE, LENGTH, height, clamp, smooth, hand, mix } from './crossing';
import { pullPose, type Rider, type RiderPose } from './rider';

export type View = 'first' | 'third';
export type Look = { yaw: number; pitch: number; back: boolean };
export const straight = (): Look => ({ yaw: 0, pitch: -0.21, back: false });

// Release the load from the arms without snapping from the held pose to free fall.
const RELEASE = 0.24;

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
  const offset = 0.51 * (1 - grip) * (falling ? 1 - smooth(sim.age / RELEASE) : 1) * Math.cos(pitch);
  const opposite = smooth((0.01 - sim.side * across) / 0.78);
  const above = grip * opposite;
  aim.copy(root);
  aim.y += mix(1.02 - 0.19 * sim.crouch, 0.99, grip);
  aim.y = mix(aim.y, Math.max(aim.y, height(sim.distance) + 0.13), above);
  aim.x += forward * offset;
  aim.z -= across * offset;
  const elevation = clamp(pitch - mix(0.219, 0.121, grip), -1.568, 0.17);
  const tilt = Math.min(elevation, 0.17 - above * 1.19);
  camera.rotation.set(tilt, yaw, 0, 'YXZ');
  arm.set(0, 0, radius).applyQuaternion(camera.quaternion);
  camera.position.copy(aim).add(arm);
  const p = camera.position;
  const deck = height(-p.z);
  const tower = p.z > -0.22 && p.x * p.x + (p.z - 5) ** 2 < 28.1;
  const gate = p.z < -LENGTH + 0.65;
  if ((!falling && !grip) || tower || gate) {
    const keep = (tower && Math.abs(p.x) > 0.83 && p.z < 1.52) || (gate && Math.abs(p.x) > 1.06);
    const floor = deck + (keep ? 1.93 : 0.36);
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
    camera.fov = 59;
    chase(camera, root, sim, pitch, yaw, grip, drop);
  }
  camera.updateProjectionMatrix();
  return yaw;
}
