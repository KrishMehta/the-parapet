/** Metres, seconds, radians. The direction of travel is world -Z. */
export const STEP = 1 / 120;
export const LENGTH = 70;
export const HALF_WIDTH = .23;
export const GRADE = .05;
export const DROP = 61;
export const RISE = GRADE * LENGTH;
export const START = -.36;
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x));
export const mix = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
export const height = (distance: number) => GRADE * clamp(distance, 0, LENGTH);
export type Mode = 'story' | 'practice' | 'trial';
export type State = 'ready' | 'walk' | 'slip' | 'hang' | 'pull' | 'fall' | 'lost' | 'safe';
export type Controls = { forward: number; steer: number; dash: boolean; brace: boolean; grab: boolean; pull: boolean };
export type Contact = { x: number; y: number; z: number };
export type Cue = 'left' | 'right' | 'slip' | 'catch' | 'fall' | 'pull' | 'safe';
export const resting = (): Controls => ({ forward: 0, steer: 0, dash: false, brace: false, grab: false, pull: false });

// The calm intervals are long enough for a counterstep or a short burst of speed.
const gusts = [
  [3.9, 1.32, .85], [9.1, 1.56, -.94], [14.6, 1.08, -.76], [18.8, 1.61, .99],
  [24.4, 1.42, -.88], [29, 1.22, .79], [33.2, 1.62, -.99], [38.5, 1.16, .77],
  [42.3, 1.45, .95], [47.4, 1.47, -.97], [51.9, 1.65, 1], [56.5, 1.34, -.88]
];

export function weather(time: number) {
  const t = time % 60;
  let gust = 0, warning = 0;
  for (const [start, duration, strength] of gusts) {
    const p = t - start;
    if (p < -1.55 || p > duration) continue;
    warning = strength * smooth((p + 1.55) / .46) * smooth((duration - p) / .32);
    gust = strength * smooth(p / .33) * smooth((duration - p) / .44);
  }
  const wind = .039 * Math.sin(2.32 * t) + .045 * Math.sin(.87 * t) + gust;
  return { wind: clamp(wind, -1, 1), gust, warning };
}

export function hand(side: number, distance: number, left: boolean): Contact {
  const z = -distance + (left ? 1 : -1) * side * .22;
  return { x: side * HALF_WIDTH, z, y: height(-z) };
}

export function traction(left: boolean, wetness: number, pace: number) {
  return (1 - clamp(wetness) * (left ? .44 : .12)) * (1 - .22 * clamp(pace / 3));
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
    this.left = foot(x - .07, distance + .04);
    this.right = foot(x + .07, distance - .04);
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
      const offset = Math.hypot(target.x - x - side * .064, target.z + distance);
      if (s < .06 && Math.abs(vx) < .08 && offset < .09 && Math.abs(this.planted.z + distance) < .11) return;
      this.from = { ...target };
      this.duration = clamp(.53 / (s + .25) + .046, .214, .48);
      if (s < .1) this.duration = .25;
      this.elapsed = 0;
    }
    this.elapsed += STEP;
    const p = clamp(this.elapsed / this.duration);
    const reach = (1.43 - p) * this.duration;
    const dx = x + clamp(vx * reach, -.12, .12) + side * (.053 + .023 * crouch);
    const dz = -distance - speed * reach + side * .03 * (1 - clamp(s * 2));
    const blend = smooth(p);
    target.x = mix(this.from.x, dx, blend);
    target.z = mix(this.from.z, dz, blend);
    target.y = height(-target.z) + Math.sin(p * Math.PI) * (.045 + s * .022) * (1 - crouch * .38);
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
  wetness = .84;
  wind = 0;
  warning = 0;
  gust = 0;
  side = 0;
  grip = 1;
  pull = 0;
  drop = 0;
  vertical = 0;
  catches = 0;
  slips = 0;
  jack = -2.7;
  jackSpeed = 0;
  shove = 0;
  feet = new Feet(START);
  events: Cue[] = [];
  private restingTime = 0;
  exhausted = false;

  constructor(readonly mode: Mode) {}

  get jackGap() { return this.mode === 'story' ? Math.max(0, this.distance - this.jack) : Infinity; }
  get balance() { return (this.x + this.vx * .17 + this.pack * .018) / HALF_WIDTH; }
  get canReach() { return this.state === 'slip' && this.drop <= .61 && Math.abs(this.x) - HALF_WIDTH <= .5; }

  private enter(state: State, cue?: Cue) {
    this.state = state;
    this.age = 0;
    if (cue) this.events.push(cue);
  }

  private fall() {
    this.enter('fall', 'fall');
    this.vx = this.side * Math.max(.5, this.side * this.vx);
    this.speed *= .72;
  }

  private weather() {
    const { wind, gust, warning } = weather(this.time);
    this.wind = wind;
    this.gust = gust;
    this.warning = warning;
    this.wetness = Math.min(1, this.wetness + STEP * .017);
    if (this.mode !== 'story') return;

    // Jack has his own pace and departure time. His shove is an impulse the player can resist.
    this.jackSpeed = this.time < 9.5 ? 0 : this.jack < 44 ? 1.24 : 2.22;
    if (this.shove > .75 || this.state === 'pull') this.jackSpeed = 0;
    this.jack = Math.min(this.jack + STEP * this.jackSpeed, this.distance - .81);
    this.shove = Math.max(0, this.shove - STEP);
    if (this.jackGap < .82 && this.state === 'walk' && !this.shove) {
      this.shove = 2.25;
      this.vx += (Math.sign(this.x) || 1) * (1.38 - .34 * this.crouch);
      this.packVelocity += Math.sign(this.vx) * 4;
    }
  }

  tick(input: Controls) {
    if (this.state === 'safe' || this.state === 'lost') return;
    if (this.state === 'ready') {
      if (input.forward <= 0) return;
      this.enter('walk');
    }
    this.time += STEP;
    this.age += STEP;
    this.weather();
    if (this.state === 'fall') {
      this.vertical -= 9.81 * STEP;
      this.drop -= this.vertical * STEP;
      this.x += this.vx * STEP;
      this.distance += this.speed * STEP;
      if (this.drop >= DROP + height(this.distance)) this.enter('lost');
      return;
    }
    if (this.state === 'hang' || this.state === 'pull') {
      this.grip -= STEP * (.166 + Math.abs(this.gust) * .035);
      if (this.grip <= 0) {
        this.fall();
        return;
      }
      if (this.state === 'hang' && input.pull && this.age >= .18) this.enter('pull', 'pull');
      if (this.state === 'pull') {
        this.pull = clamp(this.pull + STEP * (input.pull ? .67 : -.47));
        if (this.pull === 0) this.enter('hang');
        if (this.pull === 1) {
          this.drop = this.x = this.vx = this.vertical = this.pack = this.packVelocity = this.crouch = 0;
          this.feet = new Feet(this.distance);
          this.effort = .78;
          this.enter('walk');
        }
      }
      return;
    }

    const steer = clamp(input.steer, -1, 1);
    this.crouch += clamp(Number(input.brace) - this.crouch, -STEP * 3.9, STEP * 5);
    const dash = input.dash && !input.brace && !this.exhausted;
    const targetSpeed = clamp(input.forward, -.63, 1) * mix(dash ? 2.86 : 1.62, .55, this.crouch);
    this.speed += clamp(targetSpeed - this.speed, -5.9 * STEP, 4.4 * STEP);
    this.effort = clamp(this.effort + STEP * (this.speed > 2 ? .145 : -.105));
    if (this.effort >= 1) this.exhausted = true;
    if (this.effort < .43) this.exhausted = false;
    const pace = Math.abs(this.speed);
    const grip = traction(this.feet.leftPlanted, this.wetness, pace);
    const lean = (.06 + .047 * pace) * Math.sin(this.feet.phase) + this.wind * (.65 + .15 * pace) - .31 * steer;
    this.packVelocity += ((lean - this.pack) * 37 - 6.5 * this.packVelocity) * STEP;
    this.pack += this.packVelocity * STEP;

    // The pack is a damped pendulum. Drag arrests velocity but never attracts the rider to the centre.
    const force = (this.wind * (1.49 + pace * .31) + this.pack * .31) * (1 - .935 * this.crouch);
    const leg = steer * (1.9 + grip * 1.53) * (1 - this.crouch * .4);
    const drag = 2.35 + 3.65 * grip + 2.3 * this.crouch;
    this.vx += (force + leg - this.vx * drag) * STEP;
    this.x += this.vx * STEP;
    if (this.state === 'slip') {
      this.vertical -= 4.7 * STEP;
      this.drop -= this.vertical * STEP;
      this.speed *= .95;
      if (input.grab && this.canReach) {
        this.catches++;
        this.drop = 1.75;
        this.pull = this.speed = this.vx = this.vertical = 0;
        this.x = this.side * (HALF_WIDTH + .32);
        this.grip = 1;
        this.enter('hang', 'catch');
      } else if (this.drop < .23 && this.x * this.side < HALF_WIDTH - .016 && (steer * this.side < 0 || input.brace)) {
        this.vertical = this.drop = 0;
        this.feet = new Feet(this.distance, this.x);
        this.enter('walk');
      } else if (!this.canReach) this.fall();
      return;
    }

    this.distance = Math.max(START, this.distance + STEP * this.speed);
    if (this.distance === START && this.speed < 0) this.speed = 0;
    const contact = this.feet.step(this.distance, this.x, this.speed, this.vx, this.crouch);
    if (contact) this.events.push(contact);
    const foot = this.feet.planted;
    const missed = -foot.z > 0 && -foot.z < LENGTH && Math.abs(foot.x) > HALF_WIDTH + .046;
    this.restingTime = missed ? this.restingTime + STEP : 0;
    if (this.distance < 0) {
      // The opening through the real turret is wider than the stone beyond.
      const rim = .74;
      this.x = clamp(this.x, -rim, rim);
    } else if (Math.abs(this.x) > HALF_WIDTH || this.restingTime > .11) {
      this.side = Math.sign(this.x || foot.x);
      this.slips++;
      this.enter('slip', 'slip');
    } else if (this.distance >= LENGTH) {
      this.distance = LENGTH;
      this.enter('safe', 'safe');
    }
  }
}
