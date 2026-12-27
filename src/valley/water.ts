import { DROP, LENGTH } from '../crossing';

export const riverY = -DROP;
export const riverZ = (x: number) =>
  -LENGTH / 2 +
  2.45 * Math.sin(x * 0.085) +
  0.92 * Math.sin(x * 0.19) +
  10 * Math.sin(x * 0.028) * smooth(18, 104, Math.abs(x));
export const riverWidth = (x: number) => 10.4 + 1.84 * Math.cos(x * 0.16) + 1.18 * Math.sin(x * 0.41);
export const across = (u: number) => u * (79 + 170 * u ** 2 + 979 * u ** 8);

export function smooth(a: number, b: number, x: number) {
  const s = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return s * s * (3 - s * 2);
}

// A main fall, a split stream on the same lip, and runoff on each bank.
// The last coordinate is horizontal travel from the lip to the plunge.
export const lips = [
  [21.8, -4.04, -70.12, 3.45, 30.5],
  [18.84, -4.37, -69.77, 1.37, 30.56],
  [-51.3, -6.61, -74.85, 1.82, 31.89],
  [-28.7, -11.77, -1.21, 3.51, -27.45]
];
