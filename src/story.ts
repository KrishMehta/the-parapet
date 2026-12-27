import * as T from 'three';

import { clamp, smooth, height, hand, GRADE, JACK_START, LENGTH, RISE, START, mix, type Crossing } from './crossing';
import { reflectRider } from './reflection';
import { createRider, pullPose, type Rider, type RiderPose } from './rider';
import { LANDING_OFFSET, REST_PITCH, CHASE_FOV, type View, type Look } from './camera';
import type { SoundEvent } from './audio';

export const INTRO = 15.8;
export const ENDING = 7.2;
const ease = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

export const introCues: [number, SoundEvent][] = [
  [0.08, 'bell'],
  [0.13, 'left'],
  [0.43, 'right'],
  [0.76, 'left'],
  [1.1, 'right'],
  [1.44, 'left'],
  [1.84, 'right'],
  [2.09, 'thunder'],
  [3.41, 'exchange'],
  [5.52, 'exchange'],
  [6.97, 'left'],
  [7.37, 'right'],
  [7.78, 'left'],
  [8.21, 'right'],
  [9.83, 'thunder'],
  [10.86, 'slip'],
  [11.31, 'catch'],
  [12.34, 'fall'],
  [13.33, 'left'],
  [13.84, 'right'],
  [14.4, 'left'],
  [14.94, 'right']
];

export function introLine(time: number) {
  if (time < 2.26) return ['Southern turret', 'Two hundred and fifty. The last step.'];
  if (time < 4.56) return ['Violet', 'Smooth soles? Here. Trade me your left boot.'];
  if (time < 6.86) return ['Rhiannon', 'Then we each have one that grips.'];
  if (time < 8.54) return ['Roll call', 'Matthias. Sorrengail.'];
  if (time < 10.65) return ['Xaden Riorson', 'The rain won’t buy you any time.'];
  if (time < 12.74) return ['Rhiannon', 'Hold on!'];
  if (time < 14.89) return ['Rhiannon', 'Find me in the courtyard.'];
  return ['', ''];
}

export function weatherAt(t: number) {
  return {
    exposure: 0.09 + ease(t, 1.25, 2.65) * 0.57 + ease(t, 7.3, 9.7) * 0.34,
    rain: 0.018 + ease(t, 9.48, 10.71) * 0.982
  };
}

function actor(r: Rider, dt: number, x: number, d: number, yaw: number, pose: RiderPose = {}, y = height(d)) {
  r.group.visible = true;
  r.group.position.set(x, y, -d);
  r.group.rotation.set(0, yaw, 0);
  r.update(dt, pose);
}

function climbing(t: number) {
  // Six final risers and a level pace onto the landing. Keep the sole under the planted ankle.
  const step = t / 0.277;
  const lift = (i: number) => Math.min(0, (i - 5) * 0.166);
  const boot = (left: boolean) => {
    const phase = step + (left ? 0 : 1);
    const stance = Math.floor(phase / 2) * 2 - (left ? 0 : 1);
    const u = clamp((phase % 2) - 1);
    const z = (i: number) => Math.max(3.5, 6.09 - Math.min(i, 5) * 0.3 - Math.max(0, i - 5) * 0.435);
    return {
      x: left ? -0.086 : 0.086,
      y: mix(lift(stance), lift(stance + 2), smooth(u)) + 0.124 * Math.sin(Math.PI * u),
      z: mix(z(stance), z(stance + 2), smooth(u))
    };
  };
  return { leftFoot: boot(true), rightFoot: boot(false), phase: step * Math.PI };
}

// Sample the company by distance. A foot in stance stays on one world point
// while the other swings between adjacent placements. Stop on the landing.
function march(d: number, step = 0.582, finish = Infinity, across = (distance: number) => 0) {
  const cycle = d / step + 0.5;
  const stance = Math.floor(cycle);
  const t = cycle - stance;
  const foot = (side: number) => {
    const planted = side === (stance % 2 === 0 ? -1 : 1);
    const from = Math.min(finish, (stance - (planted ? 0 : 1)) * step);
    const to = Math.min(finish, (stance + (planted ? 0 : 1)) * step);
    const distance = mix(from, to, smooth(t));
    return {
      x: across(distance) + side * (0.057 + 0.029 * ease(distance, LENGTH, LENGTH + 1.4)),
      y: height(distance) + (planted ? 0 : 0.083 * Math.sin(Math.PI * t) * clamp((to - from) / step)),
      z: -distance
    };
  };
  return { leftFoot: foot(-1), rightFoot: foot(1), phase: cycle * Math.PI };
}

function takeStep(camera: T.PerspectiveCamera, yaw: number, pitch: number, fov: number) {
  camera.rotation.set(clamp(pitch, -Math.PI / 2, 1.49), yaw, 0, 'YXZ');
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

export async function company(scene: T.Scene, low: boolean) {
  const [rhi, xaden, jack, candidate, scribe, first, second] = await Promise.all([
    createRider(1, low, true),
    createRider(8, low, false, true),
    createRider(4, true),
    createRider(10, true),
    createRider(7, true, false, true),
    createRider(3, true),
    createRider(6, true)
  ]);
  const cast = [rhi, xaden, jack, candidate, scribe, first, second];
  for (const r of cast) scene.add(r.group);
  if (!low) reflectRider(rhi.group);
  const hide = () => {
    for (const r of cast) r.group.visible = false;
  };
  hide();

  const waiting = (dt: number, t = INTRO) => {
    const approach = ease(t, 0.17, 2.15);
    const call = ease(t, 6.81, 8.07);
    const incident = ease(t, 10.53, 11.21);
    const follow = incident * (1 - ease(t, 13.11, 14.97));
    const scan = 0.39 * (1 - approach) + 0.28 * (1 - call);
    actor(xaden, dt, -1.57, -1.237, -2.18, {
      state: 'idle',
      gaze: { yaw: -0.042 - 0.65 * scan + 1.04 * incident, pitch: -0.08 - 0.22 * (1 - approach) - 0.35 * follow }
    });
    const write = 1 - ease(t, 6.66, 7.24) * (1 - ease(t, 8.04, 8.59));
    actor(scribe, dt, 1.74, -1.34, 2.81, {
      state: 'idle',
      leftHand: { x: 1.91, y: 1.08, z: 1.76 },
      gaze: { yaw: 0.62 - 0.69 * write + 0.81 * follow, pitch: -0.052 - 0.69 * write + 0.35 * follow }
    });
    actor(first, dt, -2.19, -2.4, -0.73, {
      untraded: true,
      gaze: { yaw: -0.54 * (1 - call) + 0.38 * incident, pitch: -0.08 - 0.28 * follow }
    });
    actor(second, dt, 2.57, -3.19, 0.67, {
      untraded: true,
      gaze: { yaw: 0.56 * (1 - call) - 0.39 * incident, pitch: -0.11 - 0.26 * follow }
    });
  };

  function crossingAhead(dt: number, d: number, speed: number, wind: number, end: number) {
    const sidestep = smooth((d - LENGTH) / 4);
    const turn = ease(end, 0.25, 1.63);
    const arrival = Math.min(d, LENGTH + 5.85);
    const velocity = arrival < LENGTH + 5.85 ? speed : 0;
    actor(rhi, dt, -0.78 * sidestep, arrival, turn * (-Math.PI + 0.37), {
      state: turn > 0 ? 'greet' : d < LENGTH ? 'balance' : velocity ? 'move' : 'idle',
      speed: velocity,
      wind,
      slope: d < LENGTH ? Math.atan(GRADE) : 0,
      progress: turn,
      ...(velocity ? march(arrival, 0.586, LENGTH + 5.85, a => -0.78 * smooth((a - LENGTH) / 4)) : {}),
      balance: 0.22 * wind
    });
  }

  return {
    hide,
    cast,
    intro(hero: Rider, camera: T.PerspectiveCamera, view: View, t: number, dt: number, still: boolean, look: Look) {
      hide();
      waiting(dt, t);
      const trade = clamp((t - 2.2) / 4.4);
      const toFloor = ease(t, 0, 2.17);
      const approach = ease(t, 6.8, 8.71);
      const emerge = ease(t, 13.21, 15.64);
      const kneel = ease(t, 2.25, 3.67) * (1 - ease(t, 5.53, 6.72));
      const z = mix(6.24, 3.53, Math.min(1, t / 2.2)) - approach * 1.39 - emerge * (2.14 + START);
      const h = Math.min(0, ((4.59 - z) * 0.166) / 0.3);
      const pose: RiderPose =
        t < 2.2
          ? { state: 'move', speed: 1.26, untraded: true, ...climbing(t) }
          : t < 6.61
            ? { state: 'exchange', progress: trade }
            : { state: 'move', speed: 1.14 * Math.sin(approach * Math.PI) + 0.43 * Math.sin(emerge * Math.PI) };
      hero.setFirstPerson(view === 'first');
      actor(hero, dt, 0, -z, 0, pose, h);
      const withdraw = ease(t, 6.6, 8.45);
      const start = ease(t, 12.3, 13.06);
      const step = Math.max(0, t - 12.71);
      const lead = step * 1.96 - 0.69;
      if (lead >= 0) crossingAhead(dt, lead, 1.96, 0.09, 0);
      else
        actor(
          rhi,
          dt,
          0.63 * withdraw * (1 - start),
          -2.48 + withdraw * 1.79 + step * 1.96,
          Math.PI * (1 - ease(t, 6.6, 7.44)),
          t < 6.61
            ? {
                state: 'exchange',
                progress: trade,
                gaze: {
                  yaw: 0.038,
                  pitch: -0.32 * (1 - ease(t, 0.43, 2.05)) - 0.074 * ease(t, 2.16, 2.53),
                  smile: 0.29 * ease(t, 1.58, 2.28) * (1 - ease(t, 2.45, 3.04)) + 0.25 * ease(t, 5.54, 6.45)
                }
              }
            : {
                state: 'move',
                speed: 1.52 * Math.sin(withdraw * Math.PI) + start * 1.96,
                gaze: {
                  yaw: 0.23 * withdraw * (1 - start),
                  pitch: -0.41 * ease(t, 10.77, 11.41) * (1 - ease(t, 12.37, 13.06))
                }
              }
        );
      // Jack waits to one side so the chase camera can leave the stairwell.
      actor(jack, dt, -1.07, -3.72, -0.41, { untraded: true });
      const incident = t - 10.73;
      // Keep the demonstration close enough to see the hand catch on
      // a phone, with a clear lane for the next walker.
      const lip = 4.08;
      const elapsed = clamp(t - 7.08, 0, 3.65);
      const pace = (lip - 0.46) / (3.65 - 0.24);
      const distance = 0.46 + pace * (elapsed < 0.48 ? (elapsed * elapsed) / 0.96 : elapsed - 0.24);
      if (incident < 0) {
        actor(candidate, dt, 0.25 * ease(t, 10.35, 10.73), distance, 0, {
          untraded: true,
          state: 'balance',
          speed: pace * clamp(elapsed / 0.48),
          ...march(distance, 0.441, Infinity, a => 0.25 * ease(a, lip - 0.434, lip)),
          slope: Math.atan(GRADE),
          wind: 0.46,
          balance: ease(t, 10.33, 10.72)
        });
      } else if (incident < 0.51) {
        const p = clamp(incident / 0.51);
        actor(
          candidate,
          dt,
          0.25 + 0.3 * smooth(p / 0.72),
          lip,
          (smooth(p / 0.82) * Math.PI) / 2,
          {
            untraded: true,
            state: 'reach',
            progress: p,
            leftHand: hand(1, lip, true),
            rightHand: hand(1, lip, false)
          },
          height(lip) - 1.75 * p * p * (2.7 - 1.7 * p)
        );
      } else if (incident < 1.61) {
        const root = pullPose(1, lip, 0);
        actor(
          candidate,
          dt,
          root.x,
          lip,
          root.yaw,
          {
            untraded: true,
            state: 'hang',
            leftHand: hand(1, lip, true),
            rightHand: hand(1, lip, false),
            grip: 1 - (incident - 0.51) / 1.1
          },
          root.y
        );
      } else if (incident < 4) {
        const fall = incident - 1.61;
        actor(
          candidate,
          dt,
          0.55 + fall * 0.78,
          lip,
          Math.PI / 2,
          { untraded: true, state: 'fall' },
          height(lip) - 1.75 - 4.905 * fall * fall
        );
      }

      const xadenLook = ease(t, 7.52, 8.67) * (1 - ease(t, 9.87, 10.68));
      const slipLook = ease(t, 10.33, 11.19) * (1 - ease(t, 12.5, 13.59));
      const back = look.back ? Math.PI : 0;
      const yaw = (still ? 0.69 : 1) * xadenLook * 0.97 + look.yaw + back;
      if (view === 'first') {
        camera.position.copy(hero.eye);
        if (t < 2.19) camera.position.y = h + 1.61;
        const pitch =
          -0.06 +
          0.102 * toFloor -
          (still ? 0.127 : 0.185) * (1 - ease(t, 0.17, 1.82)) -
          1.08 * kneel -
          0.383 * slipLook -
          (0.042 - REST_PITCH) * emerge;
        takeStep(camera, yaw, pitch + look.pitch - REST_PITCH, 72 - (still ? 0 : 6.6 * slipLook));
      } else {
        camera.position.set(
          0.47 * (toFloor - emerge) + 0.35 * kneel - 1.42 * slipLook + LANDING_OFFSET * emerge,
          h + 2.04 + 0.35 * kneel + 0.14 * slipLook + 0.05 * emerge,
          Math.min(8.79, z + 2.56 - 0.33 * kneel + 0.401 * emerge)
        );
        takeStep(
          camera,
          0.14 * (toFloor - emerge) + 0.22 * kneel + 0.29 * xadenLook - 0.34 * slipLook + look.yaw + back,
          -0.29 - 0.22 * kneel + look.pitch - REST_PITCH - 0.03 * emerge,
          58 + (CHASE_FOV - 58) * emerge
        );
      }
      return yaw;
    },
    play(sim: Crossing, dt: number, waitTime: number, end: number, camera: T.PerspectiveCamera, view: View) {
      hide();
      if (sim.mode !== 'story') return;
      const nearest = sim.distance < 12;
      if (nearest) waiting(dt);
      // When the player sprints from the first step, Rhiannon sprints too.
      const d = Math.max(5.37 + 1.96 * (waitTime + sim.time), sim.distance + 4.91);
      crossingAhead(dt, d, d > sim.distance + 4.92 ? 1.96 : sim.speed, sim.wind, end);
      if (end > 0) return;
      const moving = sim.jack > -1;
      const turn = ease(sim.time, JACK_START - 0.7, JACK_START + 0.28);
      actor(jack, dt, -1.07 * (1 - turn), sim.jack - 1.02 * (1 - turn), -0.41 * (1 - turn), {
        untraded: true,
        state: moving ? 'balance' : turn > 0 ? 'move' : 'idle',
        speed: sim.jackSpeed,
        ...(moving ? march(sim.jack, 0.553) : {}),
        wind: sim.wind,
        slope: sim.jack > 0 ? Math.atan(GRADE) : 0,
        balance: sim.wind * 0.18
      });
      // A pursuing rider is never allowed between the camera and the player's shoulders.
      if (
        view === 'third' &&
        (camera.position.distanceToSquared(jack.group.position) < 3.8 || (camera.position.z > -sim.jack && !nearest))
      ) {
        jack.group.visible = false;
      }
    }
  };
}

export function arrival(
  hero: Rider,
  camera: T.PerspectiveCamera,
  view: View,
  sim: Crossing,
  t: number,
  dt: number,
  still: boolean,
  look: Look
) {
  const walk = 1 - (1 - clamp(t / 3.5)) ** 1.54;
  const glimpse = ease(t, 3.59, 6.42);
  const greet = ease(t, 1.12, 2.45);
  const threshold = 1 - ease(t, 0, 1.13);
  const crouch = sim.crouch * (1 - ease(t, 0, 0.42));
  const d = LENGTH + 4.12 * walk;
  const x = sim.x * (1 - walk);
  actor(hero, dt, x, d, 0.38 * greet, {
    state: 'move',
    crouch,
    speed: 1.82 * (1 - clamp(t / 3.5)) ** 0.54,
    ...march(d, 0.538, LENGTH + 4.12, s => sim.x * clamp(1 - (s - LENGTH) / 4.12))
  });
  hero.setFirstPerson(view === 'first');
  const spin = look.yaw + (look.back ? Math.PI : 0);
  if (view === 'first') {
    camera.position.copy(hero.eye);
    camera.position.y = RISE + 1.62 - 0.457 * crouch - 0.058 * threshold;
    const pitch = mix(REST_PITCH, -0.023, greet) + 0.36 * glimpse;
    camera.position.y += 0.75 * glimpse;
    takeStep(
      camera,
      0.38 * greet + 0.12 * glimpse + spin,
      pitch + look.pitch - REST_PITCH,
      72 - (still ? 0 : 26 * glimpse)
    );
  } else {
    camera.position.set(
      x + mix(0.16, LANDING_OFFSET, threshold) - 0.79 * glimpse,
      RISE + 1.99 + 0.43 * glimpse + 0.1 * threshold - 0.19 * crouch,
      -d + 2.961
    );
    takeStep(
      camera,
      0.211 * greet + 0.275 * glimpse + spin,
      -0.31 + 0.139 * greet + 0.485 * glimpse + look.pitch - REST_PITCH - 0.01 * threshold,
      CHASE_FOV - (still ? 0 : 12 * glimpse)
    );
  }
  return d;
}

export function title(hero: Rider, camera: T.PerspectiveCamera, t: number, dt: number, still: boolean) {
  hero.setFirstPerson(false);
  const sway = still ? 0 : 0.05 * Math.sin(t * 0.28);
  actor(hero, dt, 0, 5.044, 0, {
    state: 'balance',
    wind: 0.29,
    pack: 0.18,
    balance: 0.073 + sway,
    slope: Math.atan(GRADE)
  });
  camera.position.set(-0.948 + sway, 1.62, -1.26);
  takeStep(camera, 0, -0.012, 51.5);
  const offset = camera.aspect < 1 ? 0.17 : -0.113;
  camera.setViewOffset(innerWidth, innerHeight, innerWidth * offset, 0, innerWidth, innerHeight);
}
