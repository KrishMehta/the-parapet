import { type Crossing, clamp, height, LENGTH, START, mix, smooth } from './crossing';
import type { Contact } from './rider/pose';

type Mark = { x: number; d: number; yaw: number };
type Track = (t: number) => Mark;
type Placement = (side: number) => Contact;

function sole({ x, d, yaw }: Mark, side: number, width = 0.09, stagger = 0.054): Contact {
  const z = -d + side * (stagger * Math.cos(yaw) - width * Math.sin(yaw));
  return {
    x: x + side * (width * Math.cos(yaw) + stagger * Math.sin(yaw)),
    y: height(-z),
    z,
    heading: yaw - side * 0.048
  };
}

function swing(a: Contact, b: Contact, t: number, clearance: number) {
  const f = smooth(t);
  const z = mix(a.z, b.z, f);
  return {
    x: mix(a.x, b.x, f),
    y: mix(a.y, b.y, f) + clearance * Math.sin(Math.PI * t),
    z,
    heading: mix(a.heading ?? 0, b.heading ?? 0, f)
  };
}

// Choreographed steps on the landings. Sample the track at the middle of the
// next stance, then hold that exact footprint until its next toe-off. Heading
// is in world space so a pivot moves one boot at a time.
export function paces(progress: number, count: number, track: Track, first = 1, from?: Placement, to?: Placement) {
  const cycle = clamp(progress) * count;
  const step = Math.min(count - 1, Math.floor(cycle));
  const t = cycle - step;
  const moving = step % 2 === 0 ? first : -first;
  const pivot = Math.abs(track(1).yaw - track(0).yaw) > 1;
  const lateral = !pivot && Math.abs(track(1).x - track(0).x) > 0.5;
  const plant = (i: number, side: number) => {
    if (i < 0) return from ? from(side) : sole(track(0), side);
    if (i >= count - 2) return to ? to(side) : sole(track(1), side);
    const mark = track((i + 1.5) / count);
    // Pivot on the ball of each foot. Leave room for the toe box as
    // the free leg comes around the planted boot.
    return sole(mark, side, pivot ? 0.137 : lateral ? 0.149 : 0.086, pivot ? 0.08 * side : lateral ? -0.02 * side : 0);
  };
  const foot = (side: number) => {
    if (side !== moving) return plant(step - 1, side);
    const a = plant(step - 2, side),
      b = plant(step, side);
    const lift = Math.min(0.093, 0.044 + 0.053 * Math.hypot(a.x - b.x, a.z - b.z));
    const boot = swing(a, b, t, lift);
    if (pivot || lateral) {
      const arc = side * (pivot ? 0.04 : 0.03) * Math.sin(Math.PI * t) ** 2;
      boot.x += arc * Math.cos(boot.heading);
      boot.z -= arc * Math.sin(boot.heading);
    }
    return boot;
  };
  return { leftFoot: foot(-1), rightFoot: foot(1), phase: (cycle + Number(first < 0)) * Math.PI };
}

// A distance-based gait on the parapet. A walker can wait with both feet down
// or accelerate without resetting the position of the supporting foot.
export function march(d: number, step: number, across = (distance: number) => 0, start?: number, finish?: number) {
  const origin = start ?? 0;
  const last = finish === undefined ? Infinity : Math.round((finish - origin) / step);
  if (finish !== undefined) step = (finish - origin) / last;
  const cycle =
    (d - origin) / step +
    (start === undefined ? 0.5 : 0.5 * smooth((d - origin) / step)) +
    (finish === undefined ? 0 : 0.5 * smooth(1 - (finish - d) / step));
  const stance = Math.floor(cycle);
  const foot = (side: number) => {
    const plant = (i: number) => {
      if (finish !== undefined && i >= last) return sole({ x: across(finish), d: finish, yaw: 0 }, side);
      const distance = start !== undefined && i <= 0 ? start : origin + i * step;
      return {
        x: across(distance) + side * (0.057 + 0.029 * smooth((distance - LENGTH) / 1.4)),
        y: height(distance),
        z: -distance,
        heading: 0
      };
    };
    if (side === (stance % 2 === 0 ? -1 : 1) || stance > last) return plant(stance);
    const a = plant(stance - 1),
      b = plant(stance + 1);
    return swing(a, b, cycle - stance, 0.083 * clamp((a.z - b.z) / step));
  };
  return { leftFoot: foot(-1), rightFoot: foot(1), phase: cycle * Math.PI };
}

export const court = LENGTH + 5.85;
export const salute = (u: number) => ({ x: -0.78, d: court, yaw: smooth(u) * (-Math.PI + 0.37) });
export const withdraw = (u: number) => ({
  x: 0.63 * smooth((u - 0.04) / 0.39),
  d: -2.48 + 1.79 * smooth((u - 0.29) / 0.71),
  yaw: -Math.PI * (1 - smooth(u / 0.65))
});
export const advance = (u: number) => ({ x: 0, d: -3.53 + 1.39 * smooth(u), yaw: 0 });
export const emerge = (u: number) => ({ x: 0, d: mix(-2.14, START, smooth(u)), yaw: 0 });

export const leadStride = court / Math.round(court / 0.586);
const reach = 0.5 * leadStride;
export const launch = (u: number) => ({
  x: 0.63 * (1 - smooth(u * 1.2)),
  d: -0.69 + (0.69 + reach) * u * u,
  yaw: 0.76 * Math.sin(Math.PI * Math.min(u * 1.44, 1))
});
export const launchStep = (u: number) =>
  paces(u, 4, launch, -1, undefined, side => {
    const d = side < 0 ? 0 : leadStride;
    return { x: side * 0.057, heading: 0, y: height(d), z: -d };
  });
export const jackStride = 0.553;
export const jackJoin = -4.5 * jackStride;
export const pursue = (u: number) => ({
  x: -1.07 * (1 - smooth(u * 1.13)),
  d: mix(-3.72, jackJoin, u ** 1.44),
  yaw: -0.41 * (1 - u) - 0.78 * Math.sin(Math.PI * Math.min(u * 1.12, 1))
});
export const pursueStep = (u: number) =>
  paces(u, 4, pursue, 1, undefined, side => ({
    x: side * 0.057,
    heading: 0,
    y: 0,
    z: (side < 0 ? 4 : 5) * jackStride
  }));

const strides = 10;
const entry = (t: number) => 1 - (1 - clamp(t / 3.5)) ** 1.54;
const seconds = (progress: number) => 3.5 * (1 - (1 - progress) ** (1 / 1.54));

/** Keep the last simulated stance through the gate. The footfall, spray and
 * sound use the same contact, even if a frame spans the instant of landing. */
export function courtyardSteps(sim: Pick<Crossing, 'feet' | 'x'>, t: number, previous: number) {
  const progress = entry(t);
  const enter = (u: number) => ({
    x: sim.x * (1 - u),
    d: LENGTH + 4.12 * u,
    yaw: 0.38 * smooth((seconds(u) - 1.12) / (2.45 - 1.12))
  });
  const start = sim.feet.leftPlanted ? 1 : -1;
  const feet = paces(progress, strides, enter, start, side => (side < 0 ? sim.feet.left : sim.feet.right));
  const count = Math.floor(strides * progress);
  const boot = (count % 2 === 1) === sim.feet.leftPlanted ? 'right' : 'left';
  const contact = boot === 'right' ? feet.rightFoot : feet.leftFoot;
  return {
    ...enter(progress),
    feet,
    speed: 1.82 * (1 - clamp(t / 3.5)) ** 0.54,
    land:
      count > Math.floor(strides * entry(previous))
        ? ({ boot, contact, age: t - seconds(count / strides) } as const)
        : undefined
  };
}
