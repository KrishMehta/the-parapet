import * as T from 'three';

import { type Crossing, GRADE, height, clamp, smooth, hand } from './crossing';
import { pullPose, type Rider, type RiderPose } from './rider';

export type View = 'first' | 'third';
export type Look = { yaw: number; pitch: number; back: boolean };
export const straight = (): Look => ({ yaw: 0, pitch: -0.21, back: false });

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
  } else if (falling) {
    hero.group.rotation.y = side * Math.min(1.3, sim.age * 1.4);
  } else {
    pose.leftFoot = feet.left;
    pose.rightFoot = feet.right;
    if (state === 'slip') {
      pose.state = 'fall';
      hero.group.rotation.y = (side * smooth(sim.age / 0.5) * Math.PI) / 2;
    }
  }
  hero.update(dt, pose);
}

const aim = new T.Vector3();
const arm = new T.Vector3();

export function follow(camera: T.PerspectiveCamera, hero: Rider, sim: Crossing, view: View, look: Look, bob: boolean) {
  const root = hero.group.position;
  const hang = sim.state === 'hang' || sim.state === 'pull';
  const drop = sim.state === 'fall' || sim.state === 'lost';
  const yaw = (hang ? hero.group.rotation.y : 0) + look.yaw + (look.back ? Math.PI : 0);
  const pitch = clamp(look.pitch, -Math.PI / 2, 1.46);
  hero.setFirstPerson(view === 'first');
  if (view === 'first') {
    camera.fov = 72;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    camera.position.copy(hero.eye);
    if (!hang && !drop && sim.state !== 'slip') {
      camera.position.y = root.y + 1.605 - 0.36 * sim.crouch;
      if (bob) camera.position.y += 0.018 * Math.sin(sim.feet.phase * 2) * clamp(Math.abs(sim.speed));
    }
  } else {
    camera.fov = 59;
    const distance = hang ? 2.44 : 2.93;
    aim.copy(root);
    aim.y += hang ? 1.06 : 1.14 - 0.17 * sim.crouch;
    const tilt = clamp(pitch - 0.095, -1.568, 0.91);
    camera.rotation.set(tilt, yaw, 0, 'YXZ');
    arm.set(0, 0, distance).applyQuaternion(camera.quaternion);
    camera.position.copy(aim).add(arm);
    if (!drop && !hang) {
      camera.position.y = Math.max(camera.position.y, height(-camera.position.z) + 0.35);
    }
  }
  camera.updateProjectionMatrix();
  return yaw;
}
