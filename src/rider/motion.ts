import { Bone, Euler, Matrix4, Quaternion, Vector3, type Group, type Skeleton, type SkinnedMesh } from 'three';

import { GRADE, HALF_WIDTH, LENGTH, height } from '../crossing';
import { clamp, dangling, ease, footprint, mantle, mix } from './recovery';
import type { Contact, RiderPose } from './pose';

const { sin, cos, max, min, sqrt, abs, exp } = Math;
const vec = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const angles = (x: number, y: number, z: number) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const sides = [-1, 1] as const;
const sideLabel = (s: number) => (s === 1 ? 'R' : 'L');
const bindArm = 0.424;
const tau = Math.PI * 2;
const bootHeight = 0.087;

/** Joint transforms in rider space, independent of the scene graph and camera.
 * Solve both arms and legs without updating the whole hierarchy repeatedly. */
class Joint {
  readonly position = vec();
  readonly rotation = new Quaternion();
  readonly bind: Vector3;

  constructor(
    readonly bone: Bone,
    readonly parent?: Joint
  ) {
    this.bind = bone.position.clone();
    this.local();
  }

  origin() {
    this.position.copy(this.bone.position);
    if (this.parent) this.position.applyQuaternion(this.parent.rotation).add(this.parent.position);
    return this.position;
  }

  local(x = 0, y = 0, z = 0) {
    this.origin();
    this.bone.quaternion.setFromEuler(new Euler(x, y, z, 'YXZ'));
    this.rotation.copy(this.bone.quaternion);
    if (this.parent) this.rotation.premultiply(this.parent.rotation);
  }

  absolute(q: Quaternion) {
    this.origin();
    this.rotation.copy(q);
    this.bone.quaternion.copy(q);
    if (this.parent) this.bone.quaternion.premultiply(this.parent.rotation.clone().invert());
  }
}

/** Law-of-cosines solve. The pole is the preferred direction of the bent
 * elbow or knee. Clamping the reach avoids flipping at full extension. */
function reach(upper: Joint, lower: Joint, end: Joint, target: Vector3, pole: Vector3) {
  const first = lower.bind.length(),
    second = end.bind.length();
  const axis = target.clone().sub(upper.origin());
  const length = clamp(axis.length(), abs(first - second) + 0.002, first + second - 0.0004);
  axis.normalize();
  const forward = (length * length + first * first - second * second) / (2 * length);
  const bend = sqrt(max(0, first * first - forward * forward));
  pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  const proximal = axis.clone().multiplyScalar(forward).addScaledVector(pole, bend);
  const distal = axis.multiplyScalar(length).sub(proximal);
  upper.absolute(new Quaternion().setFromUnitVectors(lower.bind.clone().normalize(), proximal.normalize()));
  lower.absolute(new Quaternion().setFromUnitVectors(end.bind.clone().normalize(), distal.normalize()));
}

// Orient the upper sleeve in the plane of the lift. Near the crown of the
// head a shortest-arc rotation alone is ambiguous. External rotation keeps
// the armoured seam on the outside while reaching above the shoulders.
function sleeve(arm: Joint, fore: Joint, hand: Joint, chest: Joint, side: number) {
  const humerus = fore.bind.clone().normalize().applyQuaternion(arm.rotation);
  const radius = hand.bind.clone().normalize().applyQuaternion(fore.rotation);
  const relative = humerus.clone().applyQuaternion(chest.rotation.clone().invert());
  const lift = ease(0.06, 0.841, relative.y);
  const axle = vec(mix(-relative.z, 1, lift), 0, relative.x * (1 - lift));
  if (axle.lengthSq() < 0.000001) axle.x = 1;
  const roll = new Quaternion().setFromAxisAngle(axle.normalize(), Math.acos(clamp(-relative.y, -1, 1)));
  const direction = vec(0, -1, 0).applyQuaternion(roll);
  roll.premultiply(new Quaternion().setFromUnitVectors(direction, relative));
  roll.multiply(angles(0, 0, -side * bindArm)).premultiply(chest.rotation);
  arm.absolute(roll);
  fore.absolute(new Quaternion().setFromUnitVectors(humerus, radius).multiply(roll));
  return lift;
}

/** Rest-frame palm orientation. The fingers extend along -Y and flex toward
 * the thumb. Specifying a surface normal keeps the palm on the lip. */
function gripFrame(side: number, fingers: Vector3, pressure: Vector3) {
  const y = fingers.normalize().negate();
  const z = pressure.multiplyScalar(-side).cross(y).normalize();
  const x = y.clone().cross(z);
  return new Quaternion()
    .setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))
    .multiply(angles(0, 0, -side * bindArm));
}

class Spring {
  value = 0;
  velocity = 0;

  follow(goal: number, frequency: number, dt: number) {
    const shift = this.value - goal;
    const drift = this.velocity + shift * frequency;
    const decay = exp(-frequency * dt);
    this.value = goal + (shift + drift * dt) * decay;
    this.velocity = (this.velocity - frequency * drift * dt) * decay;
    return this.value;
  }
}

/** Path of the exchanged boot in the original owner's frame. The second
 * half mirrors the opposite rider as the two pass the boots side by side. */
export function exchangeBoot(progress: number) {
  const t = 0.5 * (ease(0.24, 0.477, progress) + ease(0.54, 0.77, progress));
  const arch = Math.sin(Math.PI * t);
  const offset = ease(0.65, 0.94, t);
  const draw = ease(0.24, 0.313, progress) * (1 - ease(0.315, 0.436, progress));
  const fit = ease(0.58, 0.686, progress) * (1 - ease(0.696, 0.77, progress));
  return vec(mix(-0.09, 0.09, offset) - 0.068 * arch, 0.087 + 0.126 * arch, mix(-0.131, -0.919, t) - 0.128 * (draw - fit));
}

// At the beginning and end the tall gaiter still follows the lower leg.
// In the middle of the exchange it hangs straight down from the hands.
export const gaiterTilt = (p: number) => 1 - ease(0.24, 0.363, p) + ease(0.655, 0.77, p);

function cuff(progress: number) {
  const tilt = gaiterTilt(progress);
  const towards = progress < 0.5 ? 1 : -1;
  return exchangeBoot(progress).add(vec(-0.179 * towards * tilt, 0.357 - 0.068 * tilt, -0.101 * towards * tilt));
}

type Step = { ankle: Vector3; pitch: number; yaw: number; pole: Vector3 };
type Frame = ReturnType<Motion['sample']>;

export class Motion {
  readonly eye = vec();
  readonly shoulders: [Vector3, Vector3];
  private readonly bones: Record<string, Joint> = Object.create(null);
  private readonly inverse = new Matrix4();
  private readonly support: ReturnType<typeof footprint>;
  private readonly face: SkinnedMesh[];
  private readonly bend = new Spring();
  private readonly sway = new Spring();
  private readonly cloth = new Spring();
  private time: number;
  private phase = 0;
  private breath = 0;
  private spread = 0;

  constructor(private readonly group: Group, skeleton: Skeleton, parts: SkinnedMesh[], private readonly index: number) {
    for (const bone of skeleton.bones) {
      this.bones[bone.name] = new Joint(bone, bone.parent instanceof Bone ? this.bones[bone.parent.name] : undefined);
    }
    this.shoulders = [this.bones.UpperL.position, this.bones.UpperR.position];
    this.support = footprint(parts.find(part => part.name === 'Uniform')!.geometry.attributes.position, this.bones.ThighR.bind.x);
    this.face = parts.filter(p => !!p.morphTargetInfluences);
    this.time = index * 1.381;
    this.breath = this.time * 2.2;
  }

  private local(point: Contact) {
    return vec(point.x, point.y, point.z).applyMatrix4(this.inverse);
  }

  sample(dt: number, pose: RiderPose) {
    const state = pose.state ?? 'idle';
    const speed = abs(pose.speed ?? 0);
    const turn = this.group.rotation.y;
    const wind = clamp(pose.wind ?? 0, -1, 1);
    const lean = state === 'balance' ? clamp(pose.balance ?? 0, -1, 1) : 0;
    const stress = 1 - clamp(pose.grip ?? 1);
    const progress = clamp(pose.progress ?? 0);
    const hanging = state === 'hang' || state === 'pull';
    const reaching = state === 'reach';
    const hook = reaching ? ease(0.08, 0.95, progress) : Number(hanging);
    const pull = state === 'pull' ? progress : 0;
    const edge = Math.sign(pose.leftHand?.x || turn || this.group.position.x) || 1;
    const support = hanging || reaching ? mantle(pull) : null;
    const exchange = state === 'exchange' ? ease(0, 0.23, progress) * (1 - ease(0.77, 1, progress)) : 0;
    const fall = state === 'fall' || reaching;
    const crouch = max((1 - hook) * clamp(pose.crouch ?? 0), exchange);
    const walking = state === 'move' || state === 'balance';
    const walk = walking ? ease(0.02, 0.83, speed) : 0;
    const run = walking ? ease(1.58, 3.8, speed) : 0;
    const cadence = 0.66 + 0.24 * min(speed, 2) + 0.19 * max(0, speed - 2);
    this.phase = pose.phase ?? (this.phase + dt * tau * cadence * ease(0.02, 0.22, speed)) % tau;
    this.spread = hanging ? ease(0.68, 0.98, pull)
      : mix(this.spread, state === 'balance' ? 1 : 0, dt ? 1 - exp(-13 * dt) : 1);
    this.group.updateWorldMatrix(true, false);
    this.inverse.copy(this.group.matrixWorld).invert();
    this.time += dt;
    this.breath += dt * (2.7 + 1.7 * (run + stress));
    const breathe = sin(this.breath) * (0.004 + stress * 0.009 + run * 0.003);
    const slope = pose.slope ?? 0;
    return {
      t: this.time, state, speed, phase: this.phase, cadence, spread: this.spread * (1 - Number(reaching) * hook), breathe,
      exchange, crouch, lean, wind, stress, progress, hanging, reaching, hook, pull, support, edge, fall,
      walk, run, slope, gaze: pose.gaze, vy: pose.vertical ?? 0
    };
  }

  private step(side: number, c: Frame, foot?: Contact): Step {
    const { phase, speed, t, exchange, walk, run, slope, edge, pull } = c;
    if (c.hanging) return dangling(side, edge, pull, t, this.support);
    const pole = vec(side * (0.19 + 0.42 * exchange), 0, -1);
    if (c.fall) {
      const foot = {
        ankle: vec(side * (0.19 + 0.042 * sin(t * 4.5 + side)),
          0.144 + 0.123 * (1 + side * sin(5.44 * t)), side * 0.24 * cos(t * 4.7)),
        pitch: -0.57 - 0.17 * sin(t * 3 + side), yaw: -0.12 * side, pole
      };
      this.catchStep(foot, side, c);
      return foot;
    }
    // Simulation contacts take priority over the cosmetic walk used for NPCs.
    if (foot) {
      const ankle = this.local(foot);
      const distance = -foot.z;
      let pitch = slope;
      if (slope && (distance < 0.09 || distance > LENGTH - 0.22)) {
        // At either end a boot can bridge two planes. Fit the inclination
        // over the tread and check the lowest vertex against both courses.
        const rise = height(distance + 0.119) - height(distance - 0.071);
        pitch = Math.atan(rise / 0.19);
        ankle.y += this.support(pitch, 0, side, distance);
      } else ankle.y += bootHeight / cos(slope);
      return { ankle, pitch, yaw: foot.heading === undefined ? 0 : foot.heading - this.group.rotation.y, pole };
    }
    const u = (phase / tau + (side > 0 ? 0.5 : 0) + 100) % 1;
    const duty = min(mix(0.59, 0.337, run), 0.771 * c.cadence / max(speed, 0.01));
    const length = speed * duty / c.cadence;
    const push = clamp(u / duty);
    const air = clamp((u - duty) / (1 - duty));
    const lift = sin(Math.PI * air) * walk;
    const x = side * mix(0.09, 0.067, max(c.spread, walk));
    const tuck = side < 0 && exchange ? ease(0.24, 0.34, c.progress) * (1 - ease(0.66, 0.77, c.progress)) : 0;
    const z = 0.123 * tuck + side * (0.054 + (side < 0 ? 0.077 : 0.028) * exchange) * (1 - walk)
      + length * (push - 0.477 - ease(0, 1, air) + 0.096 * sin(air * tau));
    const pitch = lift * (0.16 * (2 * air - 1) - 0.57 * run * (1 - air));
    const h = bootHeight + 0.006 * tuck + lift * (0.093 + 0.21 * run) - z * Math.tan(slope);
    return { ankle: vec(x, h, z), pitch: slope + pitch, yaw: -side * 0.048 * (1 - walk), pole };
  }

  private catchStep(foot: Step, side: number, c: Frame) {
    const { edge, t } = c;
    const p = c.reaching ? c.progress : 0;
    const { position, rotation } = this.group;
    const yaw = rotation.y;
    const drop = height(-position.z) - position.y;
    const near = 1 - ease(0.59, 1.05, abs(position.x));
    if (!near && !c.reaching) return;
    const end = dangling(side, edge, 0, t, this.support);
    const settle = ease(0.56, 0.89, p);
    const turn = near * max(ease(0, 0.57, abs(yaw)), ease(0, 0.22, drop), ease(0, 0.32, p));
    const swing = max(ease(0.05, 0.79, p), turn * 0.68);
    const ankle = foot.ankle;
    ankle.lerp(vec(side * 0.115, 0.178, side * 0.079 * cos(t * 3.01)), near);
    ankle.lerp(end.ankle, swing);
    foot.pitch = mix(mix(foot.pitch, -0.25, near), end.pitch, swing);
    foot.yaw = mix(foot.yaw, end.yaw, swing);

    // Draw the feet clear as the pelvis turns. The near knee flares out
    // first, then the boots swing down, following the load on the arms.
    const angle = yaw + foot.yaw;
    const clearance = HALF_WIDTH + 0.027 + 0.072 * abs(cos(angle)) + 0.2 * abs(sin(angle));
    const outside = edge * (position.x + ankle.x * cos(yaw) + ankle.z * sin(yaw));
    const clear = near * max(ease(0, 0.16, p), ease(0, 0.064, drop)) * (1 - settle);
    const shift = edge * max(0, clearance - outside) * clear;
    const trail = -edge * side * 0.083 * clear;
    ankle.x += cos(yaw) * shift - sin(yaw) * trail;
    ankle.z += sin(yaw) * shift + cos(yaw) * trail;
    const flare = mix(0.38, side === edge ? 1.79 : 2.58, turn);
    foot.pole.set(side * sin(flare), 0, -cos(flare)).lerp(end.pole, settle);
  }

  private torso(c: Frame, feet: Step[]) {
    const { t, walk, run, phase, lean, breathe, crouch, support, exchange } = c;
    const b = this.bones;
    const yaw = -0.101 * cos(phase - 0.6) * walk;
    const sway = 0.021 * sin(phase + 0.4) * walk + 0.037 * lean - 0.027 * exchange;
    const off = 0.004 + 0.109 * crouch;
    const pitch = mix(0.04 + 0.182 * run + 0.635 * crouch + 0.116 * exchange, support?.pitch ?? 0, c.hook);
    let height = 0.92 + breathe * 0.36 - crouch * 0.319 - exchange * 0.071;
    height -= walk * (0.032 + 0.019 * cos((phase - 0.23) * 2)) + 0.021 * run;
    const pelvis = b.Pelvis;
    if (support) pelvis.bone.position.set(sway * (1 - c.hook), mix(height, support.hip, c.hook), off * (1 - c.hook));
    else {
      pelvis.bone.position.set(sway, height, off);
      pelvis.local(-run * 0.032, yaw, -0.035 * walk * sin(phase) - lean * 0.062);
      // Yield at the pelvis before the leg reaches its limit. The soles do
      // not move with the chest, weight transfer or the bob of the step.
      if (!c.fall) {
        for (let i = 0; i < 2; i++) {
          const hip = b['Thigh' + sideLabel(sides[i])].origin();
          const ankle = feet[i].ankle;
          const radius2 = (ankle.x - hip.x) ** 2 + (ankle.z - hip.z) ** 2;
          height = min(height, ankle.y + sqrt(max(0, 0.848 ** 2 - radius2)) - hip.y + pelvis.bone.position.y);
        }
      }
      pelvis.bone.position.y = height;
    }
    pelvis.local(-run * 0.032, yaw, -0.035 * walk * sin(phase) - lean * 0.062);
    const effort = c.hook * (0.002 + c.stress * 0.012) * sin(t * 24.3);
    b.Spine.local(-pitch * 0.46 + breathe + effort, -yaw * 0.91, -0.125 * lean + (c.fall ? 0.055 * sin(4.7 * t) * (1 - c.hook) : 0));
    // The eyes lead, then the neck, then a smaller rotation of the chest.
    // Keep the pelvis, planted feet and both hand contacts in their spaces.
    const observe = c.gaze?.yaw ?? 0;
    const nod = c.gaze?.pitch ?? 0;
    b.Chest.local(-pitch * 0.68 + breathe * 1.61 + effort + nod * .12,
      .22 * observe - yaw * 1.48 + 0.01 * cos(t * 1.22), -0.13 * lean + 0.022 * c.spread * sin(t * 3.4));
    const look = mix(c.fall ? -0.26 : -0.334 * exchange, 0.225 * (1 - ease(0.25, 0.86, c.pull)), c.hook);
    b.Neck.local(pitch * 0.39 + 0.012 * cos(t) + look * 0.4 + nod * .32, .34 * observe + 0.022 * sin(t * 0.82), 0.07 * lean);
    b.Head.local(pitch * 0.36 + 0.018 * sin(t * 0.85) + look * 0.6 + nod * .56,
      .44 * observe + yaw * 0.62 + 0.046 * sin(t * 0.74), 0.066 * lean + 0.011 * sin(0.59 * t));
    this.eye.set(0, 0.017, -0.104).applyQuaternion(b.Head.rotation).add(b.Head.position).applyMatrix4(this.group.matrixWorld);
  }

  private arms(side: number, c: Frame, point?: Contact) {
    const b = this.bones;
    const key = sideLabel(side);
    const { t, run, walk, phase, lean, pull, crouch, exchange, spread } = c;
    const arm = b['Upper' + key], fore = b['Fore' + key], hand = b['Palm' + key];
    const clavicle = b['Shoulder' + key];
    const oscillation = cos(phase - 0.6 + 0.47 * run) * -side;
    const lock = c.reaching ? ease(0.26 + (side === c.edge ? 0.054 : 0), 0.94, c.progress)
      : c.hanging ? 1 - ease(0.64, 0.755, pull) : 0;
    const rise = lock * (1 - ease(0, 0.31, pull));
    clavicle.bone.position.copy(clavicle.bind);
    clavicle.local(0, side * (0.061 + 0.094 * oscillation * walk + 0.226 * lock + 0.21 * exchange),
      side * (-0.045 + 0.145 * spread + 0.41 * rise + (c.fall ? 0.187 * (1 - c.hook) : 0) + c.breathe * 3));
    const origin = arm.origin();
    const a = -0.125 - walk * (0.28 + 0.55 * run) * oscillation - 0.147 * run;
    const f = a + 0.293 + run * (0.88 + 0.36 * ease(0.12, 0.9, -oscillation)) + 0.11 * walk + c.breathe * 2;
    const wrist = origin.clone().add(vec(side * 0.103,
      -0.302 * cos(a) - 0.26 * cos(f), -0.302 * sin(a) - 0.26 * sin(f)));
    const pole = vec(side * 0.45, -0.26, 1);
    let grip = 0.19 + 0.54 * run;
    let q: Quaternion | undefined;
    let blend = 0;
    let thumb: Vector3 | undefined;
    if (spread) {
      const tilt = -0.289 - 0.12 * side * lean + 0.04 * sin(phase + side) + 0.023 * sin(4.2 * t + side);
      const span = b.UpperR.bind.x > 0.138 ? 0.275 : 0.289;
      const aim = vec(side * (span + 0.017 * oscillation - 0.09 * crouch), tilt - 0.094 * crouch,
        -0.323 + 0.025 * side * cos(phase) + 0.09 * crouch);
      wrist.lerp(origin.clone().add(aim), spread);
      pole.lerp(vec(side * 0.63, -0.45, 0.57), spread);
      q = gripFrame(side, vec(side * 0.67, -0.215, -0.76), vec(-side * 0.056, -1, 0));
      blend = spread;
      thumb = vec(0.185, -0.182, 0.216);
      grip = mix(grip, 0.052 + 0.04 * sin(t + side) + 0.053 * abs(lean), spread);
    }
    if (c.fall) {
      wrist.copy(origin).add(vec(side * (0.31 + 0.079 * sin(4.5 * t)), 0.38 + 0.118 * sin(t * 5.2 + side), 0.182 * side));
      blend = 0;
    }
    if (c.state === 'greet' && side === 1) {
      const wave = ease(0.02, 0.32, c.progress);
      wrist.lerp(origin.clone().add(vec(0.26 + 0.063 * sin(t * 4.3), 0.152, -0.24)), wave);
      q = gripFrame(side, vec(0.21 * sin(t * 4.3), 1, -0.11), vec(-0.15, 0, -1));
      blend = wave;
      grip = mix(grip, 0.013, wave);
    }
    if (exchange) {
      // The left hand offers its boot by the near rim. The right hand
      // receives the other boot on the far rim, then guides it across.
      const p = c.progress;
      const offer = cuff(p);
      const receive = vec(-offer.x, offer.y, -1.05 - offer.z);
      const take = ease(0.375, 0.463, p) * (1 - ease(0.664, 0.725, p));
      const release = ease(0.529, 0.587, p);
      const guide = ease(0.59, 0.676, p);
      const rest = vec(side * 0.337, 0.552, -0.346);
      const place = side < 0
        ? offer.lerp(rest, release).lerp(receive, guide)
        : rest.clone().lerp(receive, take);
      const hold = side < 0 ? 1 - release + guide : take;
      // Reach around the kneepad as the ankle withdraws. Pass the rim
      // under the curling fingers before lifting it toward the other hand.
      const knee = 1 - ease(0.247, 0.332, p) + ease(0.684, 0.771, p);
      const turn = side < 0 ? 1.42 * (1 - ease(0.305, 0.417, p) + ease(0.606, 0.729, p)) + 0.59 * knee : 0;
      place.x += side * (0.022 + 0.131 * sin(turn)) * hold;
      place.y += (0.028 + 0.046 * sin(turn * 2)) * hold + 0.054 * sin(guide * Math.PI);
      place.z += 0.15 * cos(turn) * hold;
      if (side < 0) {
        const sweep = sin(exchange * Math.PI);
        place.x += 0.15 * knee + 0.039 * sweep;
        place.y += 0.049 * knee + 0.28 * sweep;
        place.z -= 0.102 * knee + 0.199 * sweep;
      }
      wrist.lerp(place, exchange);
      pole.lerp(vec(side * 0.65, 0.42, 0.15), exchange);
      q = gripFrame(side, vec(-side * (0.051 + sin(turn)), -0.043, -cos(turn)), vec(0, -1, 0));
      blend = exchange * hold;
      grip = mix(0.19, 0.654, blend);
      thumb = vec(0.18, -0.29, 0.11);
    }
    if (c.hanging && pull > 0.55) {
      // Lift clear of the coping before reaching out for balance again.
      const support = c.support!;
      const lift = ease(0.55, 0.645, pull) * (1 - ease(0.76, 0.946, pull));
      wrist.lerp(vec(side * 0.379, support.hip - support.height + 0.357, -0.227), lift);
    }
    if (lock > 0 || (point && !c.support)) {
      const pressure = c.support ? lock : 1;
      const broad = b.UpperR.bind.x > 0.138;
      const target = point ? this.local(point) : vec(side * 0.22, 1.75, -0.32);
      const press = ease(0.14, 0.41, pull);
      q = gripFrame(side, vec(0, 0.83 * (1 - press), -0.55 - 0.45 * press), vec(0, -0.39 - press, -0.69));
      if (c.support) {
        const plane = angles(0, c.edge * Math.PI / 2 - this.group.rotation.y, c.edge * Math.atan(GRADE));
        q.premultiply(plane);
      }
      // The pads flatten as the forearm rolls from the vertical face onto
      // the top course. Both cuts meet the same seven-millimetre bevel.
      const pads = broad ? -0.00087 + 0.00267 * press : 0.00163 * press;
      const arch = (broad ? 0.0115 : 0.0161) * press * (1 - press) ** 2 + 0.0022 * press * (1 - press);
      const inset = (broad ? 0.032 : 0.03) - 0.0027 * press + pads - arch;
      const span = (broad ? 0.094 : 0.089) - 0.004 * press;
      const palm = vec(-side * inset, -span, 0.002).applyQuaternion(angles(0, 0, side * bindArm)).applyQuaternion(q);
      wrist.lerp(target.sub(palm), pressure);
      if (c.reaching) {
        // Sweep over the lip. Curl the fingers down only once the wrist
        // has arrived outside the wall and the forearm can bear weight.
        const arc = sin(Math.PI * pressure);
        wrist.y += 0.12 * arc;
        wrist.z += 0.096 * arc;
      }
      pole.lerp(vec(side * 0.88, -0.31 + 0.46 * press, 0.5), pressure);
      blend = pressure;
      grip = mix(grip, broad ? 0.322 - 0.34 * press - 0.156 * press ** 2 : 0.37 - 0.422 * press - 0.207 * press ** 2, pressure);
      thumb = broad ? vec(0.305, -0.313, 0.418) : vec(0.385, -0.322, 0.406);
    }
    if (blend) {
      // The scapula can advance a little before the elbow straightens.
      const line = wrist.clone().sub(origin);
      const advance = clamp(line.length() - 0.564, 0, 0.068);
      if (advance) {
        clavicle.bone.position.add(line.normalize().multiplyScalar(advance).applyQuaternion(b.Chest.rotation.clone().invert()));
        clavicle.origin();
      }
    }
    reach(arm, fore, hand, wrist, pole);
    const lift = sleeve(arm, fore, hand, b.Chest, side);
    const neutral = fore.rotation.clone().multiply(angles(0.042, -side * (0.07 + 0.18 * run), 0.028 * side));
    if (q && blend) {
      // Share pronation with the forearm so the wrist keeps its volume.
      const goal = neutral.slerp(q, blend);
      const axis = hand.bind.clone().normalize().applyQuaternion(fore.rotation);
      const delta = goal.clone().multiply(fore.rotation.clone().invert());
      const projection = delta.x * axis.x + delta.y * axis.y + delta.z * axis.z;
      const turn = 2 * Math.atan2(projection * Math.sign(delta.w), abs(delta.w));
      fore.absolute(new Quaternion().setFromAxisAngle(axis, 0.44 * turn).multiply(fore.rotation));
      hand.absolute(goal);
    } else hand.absolute(neutral);
    b['Yoke' + key].absolute(clavicle.rotation.clone().slerp(arm.rotation, 0.49 + 0.51 * lift));
    b['Scale' + key].absolute(clavicle.rotation.clone().slerp(arm.rotation, 0.785 + 0.215 * lift));
    b['Elbow' + key].absolute(arm.rotation.clone().slerp(fore.rotation, 0.5));
    b['Cuff' + key].absolute(fore.rotation.clone().slerp(hand.rotation, 0.5));
    b['Fingers' + key].local(0, 0, -0.91 * side * grip);
    b['Tips' + key].local(0, 0, -1.2 * side * grip);
    const angle = vec(-grip * 0.28, grip * 0.21, -0.54 * grip);
    if (thumb) angle.lerp(thumb, blend);
    b['Thumb' + key].local(angle.x, side * angle.y, side * angle.z);
  }

  private secondary(c: Frame, dt: number) {
    const b = this.bones;
    const { t, run, wind, phase, walk, vy } = c;
    const trail = this.bend.follow(0.17 * run + 0.075 * abs(wind) + 0.032 * max(0, -vy), 8, dt);
    const sway = this.sway.follow(c.lean * 0.37 + 0.24 * wind * (1 + 0.28 * sin(t * 1.7)), 8.5, dt);
    const flag = this.cloth.follow(0.84 * run + 0.21 * abs(wind) + 0.043 * max(0, -vy), 11, dt);
    for (let i = 0; i < 5; i++) {
      b['Tail' + i].local(-0.22 * trail + 0.018 * sin(t * 2.4 - i * 0.85), 0.006 * cos(t * 3.6 - i),
        sin(phase - i * 0.72) * walk * 0.079 - 0.22 * sway);
    }
    for (let i = 0; i < 4; i++) {
      const flutter = sin(t * 5.41 - i * 1.37) * (0.036 + 0.044 * run);
      b['Scarf' + i].local(-flag * 0.228 + flutter, flutter * 0.87, 0.055 * wind + 0.049 * sin(t * 4 - i * 0.8));
    }
    for (const side of sides) {
      b['Skirt' + sideLabel(side)].local(-0.024 - 0.08 * run + 0.042 * sin(phase + side), side * 0.019);
    }
    const blinkPhase = (t * (0.84 + 0.047 * sin(this.index * 3.71)) + 0.071 * sin(t * 0.41) + this.index * .28) % 3.3;
    const blink = ease(1.649, 1.718, blinkPhase) * (1 - ease(1.729, 1.852, blinkPhase));
    const greeting = c.state === 'greet' ? ease(0, .45, c.progress) : 0;
    const squint = .127 * greeting + .092 * abs(wind) + .066 * c.stress;
    for (const mesh of this.face) {
      const ids = mesh.morphTargetDictionary!;
      const weight = mesh.morphTargetInfluences!;
      if (ids.Blink != null) weight[ids.Blink] = mix(squint, 1, blink);
      if (ids.Glance != null) weight[ids.Glance] = 0.16 * sin(t * 1.13 + 0.7) - 0.23 * c.lean - .24 * (c.gaze?.yaw ?? 0);
      if (ids.Look != null) weight[ids.Look] = mix(0.16 * sin(t * 0.65) - 0.38 * walk, 0.46, c.hook) - .153 * greeting + .46 * (c.gaze?.pitch ?? 0);
      if (ids.Breathe != null) weight[ids.Breathe] = (0.18 + 0.41 * c.stress + 0.32 * run) * (0.62 + 0.38 * cos(this.breath));
      if (ids.Smile != null) weight[ids.Smile] = .78 * greeting + (c.gaze?.smile ?? 0);
    }
  }

  update(dt: number, pose: RiderPose) {
    const c = this.sample(dt, pose);
    const feet = [this.step(-1, c, pose.leftFoot), this.step(1, c, pose.rightFoot)];
    this.torso(c, feet);
    for (let i = 0; i < 2; i++) {
      const side = sides[i], key = sideLabel(side);
      const foot = feet[i], end = this.bones['Boot' + key];
      reach(this.bones['Thigh' + key], this.bones['Calf' + key], end, foot.ankle, foot.pole);
      end.absolute(angles(foot.pitch, foot.yaw, 0));
      this.bones['Toe' + key].local();
      this.arms(side, c, i ? pose.rightHand : pose.leftHand);
    }
    this.secondary(c, dt);
  }
}
