/** Metres, seconds, radians. The direction of travel is world -Z. */
export const STEP = 1 / 120;
export const LENGTH = 70;
export const HALF_WIDTH = 0.23;
export const GRADE = 0.05;
export const DROP = 61;
export const RISE = GRADE * LENGTH;
export const START = -1.47;
export const JACK_START = 9.45;
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const height = (distance: number) => GRADE * clamp(distance, 0, LENGTH);
export type Mode = 'story' | 'practice' | 'trial';
export type State = 'ready' | 'walk' | 'slip' | 'reach' | 'hang' | 'pull' | 'fall' | 'lost' | 'safe';
export type Controls = { forward: number; steer: number; dash: boolean; brace: boolean; grab: boolean; pull: boolean };
export type Contact = { x: number; y: number; z: number };
export type Cue = 'left' | 'right' | 'slip' | 'catch' | 'fall' | 'pull' | 'safe';
export const resting = (): Controls => ({ forward: 0, steer: 0, dash: false, brace: false, grab: false, pull: false });

// The calm intervals are long enough for a counterstep or a short burst of speed.
const gusts = [
  [3.9, 1.32, 0.85],
  [9.1, 1.56, -0.94],
  [14.6, 1.08, -0.76],
  [18.8, 1.61, 0.99],
  [24.4, 1.42, -0.88],
  [29, 1.22, 0.79],
  [33.2, 1.62, -0.99],
  [38.5, 1.16, 0.77],
  [42.3, 1.45, 0.95],
  [47.4, 1.47, -0.97],
  [51.9, 1.65, 1],
  [56.5, 1.34, -0.88]
];

export function weather(time: number) {
  const t = time % 60;
  let gust = 0,
    warning = 0;
  for (const [start, duration, strength] of gusts) {
    const p = t - start;
    if (p < -1.55 || p > duration) continue;
    warning = strength * smooth((p + 1.55) / 0.46) * smooth((duration - p) / 0.32);
    gust = strength * smooth(p / 0.33) * smooth((duration - p) / 0.44);
  }
  const wind = 0.039 * Math.sin(2.32 * t) + 0.045 * Math.sin(0.87 * t) + gust;
  return { wind: clamp(wind, -1, 1), gust, warning };
}

export function hand(side: number, distance: number, left: boolean): Contact {
  const z = -distance + (left ? 1 : -1) * side * 0.22;
  return { x: side * HALF_WIDTH, z, y: height(-z) };
}

export function traction(left: boolean, wetness: number, pace: number) {
  return (1 - clamp(wetness) * (left ? 0.44 : 0.12)) * (1 - 0.22 * clamp(pace / 3));
}

const foot = (x: number, distance: number) => ({ x, y: height(distance), z: -distance });

/** The stance foot never interpolates. Only the swinging one tracks a future foothold. */
export class Feet {
  left: Contact;
  right: Contact;
  leftPlanted = true;
  phase = 0;
  count = 0;
  private duration = 0;
  private elapsed = 0;
  private from: Contact;

  constructor(distance: number, x = 0) {
    this.left = foot(x - 0.07, distance + 0.04);
    this.right = foot(x + 0.07, distance - 0.04);
    this.from = { ...this.right };
  }

  get planted() {
    return this.leftPlanted ? this.left : this.right;
  }

  step(distance: number, x: number, speed: number, vx: number, crouch: number) {
    const s = Math.abs(speed);
    const target = this.leftPlanted ? this.right : this.left;
    const side = this.leftPlanted ? 1 : -1;
    if (!this.duration) {
      const offset = Math.hypot(target.x - x - side * 0.064, target.z + distance);
      if (s < 0.06 && Math.abs(vx) < 0.08 && offset < 0.09 && Math.abs(this.planted.z + distance) < 0.11) return;
      this.from = { ...target };
      this.duration = clamp(0.53 / (s + 0.25) + 0.046, 0.214, 0.48);
      if (s < 0.1) this.duration = 0.25;
      this.elapsed = 0;
    }
    this.elapsed += STEP;
    const p = clamp(this.elapsed / this.duration);
    const reach = (1.43 - p) * this.duration;
    const dx = x + clamp(vx * reach, -0.12, 0.12) + side * (0.053 + 0.023 * crouch);
    const dz = -distance - speed * reach + side * 0.03 * (1 - clamp(s * 2));
    const blend = smooth(p);
    target.x = mix(this.from.x, dx, blend);
    target.z = mix(this.from.z, dz, blend);
    target.y = height(-target.z) + Math.sin(p * Math.PI) * (0.045 + s * 0.022) * (1 - crouch * 0.38);
    this.phase = (this.leftPlanted ? p : 1 + p) * Math.PI;
    if (p < 1) return;
    this.duration = 0;
    this.leftPlanted = !this.leftPlanted;
    this.count++;
    return this.leftPlanted ? 'left' : 'right';
  }
}

export class Crossing {
  state: State = 'ready';
  time = 0;
  age = 0;
  distance = START;
  x = 0;
  speed = 0;
  vx = 0;
  pack = 0;
  packVelocity = 0;
  crouch = 0;
  effort = 0;
  wetness = 0.84;
  wind = 0;
  warning = 0;
  gust = 0;
  side = 0;
  grip = 1;
  reach = 0;
  turn = 0;
  ledge = START;
  private from = { x: 0, drop: 0, turn: 0, duration: 0 };
  pull = 0;
  drop = 0;
  vertical = 0;
  catches = 0;
  slips = 0;
  slippedAt = -Infinity;
  jack = -2.7;
  jackSpeed = 0;
  shove = 0;
  feet = new Feet(START);
  events: Cue[] = [];
  private restingTime = 0;
  exhausted = false;

  constructor(readonly mode: Mode) {}

  get jackGap() {
    return this.mode === 'story' ? Math.max(0, this.distance - this.jack) : Infinity;
  }
  get balance() {
    return (this.x + this.vx * 0.17 + this.pack * 0.018) / HALF_WIDTH;
  }
  get canReach() {
    return (
      this.state === 'slip' &&
      this.distance > 0.29 &&
      this.distance < LENGTH - 0.29 &&
      this.drop <= 0.61 &&
      Math.abs(this.x) - HALF_WIDTH <= 0.5
    );
  }

  private enter(state: State, cue?: Cue) {
    this.state = state;
    this.age = 0;
    if (cue) this.events.push(cue);
  }

  private fall() {
    this.enter('fall', 'fall');
    this.vx = this.side * Math.max(0.5, this.side * this.vx);
    this.speed *= 0.72;
  }

  private weather() {
    const { wind, gust, warning } = weather(this.time);
    this.wind = wind;
    this.gust = gust;
    this.warning = warning;
    this.wetness = Math.min(1, this.wetness + STEP * 0.017);
    if (this.mode !== 'story') return;

    // Jack has his own pace and departure time. His shove is an impulse the player can resist.
    this.jackSpeed = this.time < JACK_START ? 0 : this.jack < 31 ? 1.36 : this.jack < 54 ? 2.12 : 1.73;
    if (this.shove > 0.75 || this.state === 'pull') this.jackSpeed = 0;
    this.jack = Math.min(this.jack + STEP * this.jackSpeed, this.distance - 0.81);
    this.shove = Math.max(0, this.shove - STEP);
    if (this.jackGap < 0.82 && this.state === 'walk' && !this.shove) {
      this.shove = 2.25;
      this.vx += (Math.sign(this.x) || 1) * (1.38 - 0.34 * this.crouch);
      this.packVelocity += Math.sign(this.vx) * 4;
    }
  }

  tick(input: Controls, ground?: (x: number, z: number) => number) {
    if (this.state === 'safe' || this.state === 'lost') return;
    if (this.state === 'ready') {
      if (input.forward <= 0) return;
      this.enter('walk');
    }
    this.time += STEP;
    this.age += STEP;
    this.weather();
    if (this.state === 'fall') {
      this.turn += STEP * 0.31;
      this.vertical -= 9.81 * STEP;
      this.drop -= this.vertical * STEP;
      this.x += this.vx * STEP;
      this.distance += this.speed * STEP;
      const surface = ground?.(this.x, -this.distance) ?? -DROP;
      if (height(this.distance) - this.drop <= surface + 0.12) {
        this.drop = height(this.distance) - surface - 0.12;
        this.enter('lost');
      }
      return;
    }
    if (this.state === 'reach') {
      // Committing to the catch takes time. Turn toward the wall before the hands take the load.
      const p = (this.reach = clamp(this.age / this.from.duration));
      this.turn = mix(this.from.turn, 1, smooth(p / 0.82));
      this.x = mix(this.from.x, this.side * (HALF_WIDTH + 0.32), smooth(p / 0.72));
      this.drop = mix(this.from.drop, 1.75, p * p * (2.7 - 1.7 * p));
      if (p === 1) {
        this.crouch = 0;
        this.grip = 1;
        this.catches++;
        this.enter('hang', 'catch');
      }
      return;
    }
    if (this.state === 'hang' || this.state === 'pull') {
      this.grip -= STEP * (0.166 + Math.abs(this.gust) * 0.035);
      if (this.grip <= 0) {
        // Lose height along the same contact path before the fingers release.
        this.grip = 0;
        this.pull = Math.max(0, this.pull - STEP * 2.2);
        if (!this.pull) this.fall();
        return;
      }
      if (this.state === 'hang' && input.pull && this.age >= 0.18) this.enter('pull', 'pull');
      if (this.state === 'pull') {
        this.pull = clamp(this.pull + STEP * (input.pull ? 0.67 : -0.47));
        if (this.pull === 0) this.enter('hang');
        if (this.pull === 1) {
          this.drop = this.x = this.vx = this.vertical = this.pack = this.packVelocity = this.crouch = 0;
          this.feet = new Feet(this.distance);
          this.restingTime = this.reach = this.turn = this.pull = 0;
          this.effort = 0.78;
          this.enter('walk');
        }
      }
      return;
    }

    const steer = clamp(input.steer, -1, 1);
    this.crouch += clamp(Number(input.brace) - this.crouch, -STEP * 3.9, STEP * 5);
    const dash = input.dash && !input.brace && !this.exhausted;
    const targetSpeed = clamp(input.forward, -0.63, 1) * mix(dash ? 2.86 : 1.62, 0.55, this.crouch);
    this.speed += clamp(targetSpeed - this.speed, -5.9 * STEP, 4.4 * STEP);
    this.effort = clamp(this.effort + STEP * (this.speed > 2 ? 0.145 : -0.105));
    if (this.effort >= 1) this.exhausted = true;
    if (this.effort < 0.43) this.exhausted = false;
    const pace = Math.abs(this.speed);
    const grip = traction(this.feet.leftPlanted, this.wetness, pace);
    const lean = (0.06 + 0.047 * pace) * Math.sin(this.feet.phase) + this.wind * (0.65 + 0.15 * pace) - 0.31 * steer;
    this.packVelocity += ((lean - this.pack) * 37 - 6.5 * this.packVelocity) * STEP;
    this.pack += this.packVelocity * STEP;

    // The pack is a damped pendulum. Drag arrests velocity but never attracts the rider to the centre.
    const force = (this.wind * (1.49 + pace * 0.31) + this.pack * 0.31) * (1 - 0.935 * this.crouch);
    const leg = steer * (1.9 + grip * 1.53) * (1 - this.crouch * 0.4);
    const drag = 2.35 + 3.65 * grip + 2.3 * this.crouch;
    this.vx += (force + leg - this.vx * drag) * STEP;
    this.x += this.vx * STEP;
    if (this.state === 'slip') {
      this.turn = 0.74 * smooth(this.age / 0.58);
      this.vertical -= 4.7 * STEP;
      this.drop -= this.vertical * STEP;
      this.speed *= 0.95;
      if (input.grab && this.canReach) {
        this.from = { x: this.x, drop: this.drop, turn: this.turn, duration: 0.46 - 0.165 * (this.drop / 0.61) };
        this.pull = this.speed = this.vx = this.vertical = 0;
        this.enter('reach');
      } else if (
        this.drop < 0.23 &&
        this.x * this.side < HALF_WIDTH - 0.016 &&
        (steer * this.side < 0 || input.brace)
      ) {
        this.vertical = this.drop = this.restingTime = this.turn = 0;
        this.feet = new Feet(this.distance, this.x);
        this.enter('walk');
      } else if (this.drop > 0.61 || Math.abs(this.x) - HALF_WIDTH > 0.5) this.fall();
      return;
    }

    this.distance = Math.max(START, this.distance + STEP * this.speed);
    if (this.distance === START && this.speed < 0) this.speed = 0;
    const contact = this.feet.step(this.distance, this.x, this.speed, this.vx, this.crouch);
    if (contact) this.events.push(contact);
    const foot = this.feet.planted;
    const missed = -foot.z > 0 && -foot.z < LENGTH && Math.abs(foot.x) > HALF_WIDTH + 0.046;
    this.restingTime = missed ? this.restingTime + STEP : 0;
    if (this.distance >= LENGTH) {
      this.distance = LENGTH;
      this.enter('safe', 'safe');
    } else if (this.distance < 0) {
      // The opening through the real turret is wider than the stone beyond.
      const rim = 0.86;
      this.x = clamp(this.x, -rim, rim);
    } else if (Math.abs(this.x) > HALF_WIDTH || this.restingTime > 0.11) {
      this.side = Math.sign(this.x || foot.x);
      this.slips++;
      this.slippedAt = this.time;
      this.ledge = this.distance;
      this.enter('slip', 'slip');
    }
  }
}
