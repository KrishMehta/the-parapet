import type { View } from './camera';

const key = 'parapet.v1';
export type Preferences = {
  view: View;
  rider: number;
  muted: boolean;
  reduced: boolean;
  bob: boolean;
  guidance: boolean;
  best: number;
};

export function load(reduced: boolean): Preferences {
  const prefs: Preferences = { view: 'first', rider: 0, muted: false, reduced, bob: false, guidance: true, best: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    if (saved?.view === 'third') prefs.view = 'third';
    if (Number.isInteger(saved.rider) && saved.rider >= 0 && saved.rider <= 10) prefs.rider = saved.rider;
    for (const option of ['muted', 'reduced', 'bob', 'guidance'] as const) {
      if (typeof saved[option] === 'boolean') prefs[option] = saved[option];
    }
    if (Number.isFinite(saved.best) && saved.best > 0) prefs.best = saved.best;
  } catch {
    /* Private browsing may deny access. Keep the session playable. */
  }
  return prefs;
}

export function save(data: Preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function timeLabel(time: number) {
  const cs = Math.round(time * 100);
  return (
    Math.floor(cs / 6000) +
    ':' +
    String(Math.floor(cs / 100) % 60).padStart(2, '0') +
    '.' +
    String(cs % 100).padStart(2, '0')
  );
}
