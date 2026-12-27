import * as T from 'three';

import { clamp, smooth, height, hand, GRADE, JACK_START, LENGTH, RISE, START, mix, type Crossing } from './crossing';
import {
  paces,
  march,
  advance,
  withdraw,
  emerge,
  salute,
  court,
  launch,
  launchStep,
  leadStride,
  jackJoin,
  jackStride,
  pursue,
  pursueStep,
  courtyardSteps
} from './footwork';
import { reflectRider } from './reflection';
import { createRider, pullPose, type Rider, type RiderPose } from './rider';
import { LANDING_OFFSET, REST_PITCH, CHASE_FOV, type View, type Look } from './camera';
import type { SoundEvent } from './audio';

export const INTRO = 15.8;
export const ENDING = 7.2;
const ease = (t: number, a: number, b: number) => smooth((t - a) / (b - a));

export const introCues: [number, SoundEvent][] = [
  [0.03, 'left'],
  [0.08, 'bell'],
  [0.275, 'right'],
  [0.55, 'left'],
  [0.825, 'right'],
  [1.1, 'left'],
  [1.375, 'right'],
  [1.65, 'left'],
  [1.925, 'right'],
  [2.09, 'thunder'],
  [2.2, 'left'],
  [3.41, 'exchange'],
  [5.52, 'exchange'],
  [7.045, 'right'],
  [7.48, 'left'],
  [7.915, 'right'],
  [8.35, 'left'],
  [9.83, 'thunder'],
  [10.86, 'slip'],
  [11.31, 'catch'],
  [12.34, 'fall'],
  [13.8175, 'right'],
  [14.425, 'left'],
  [15.0325, 'right'],
  [15.64, 'left']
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
  const step = t / 0.275;
  const lift = (i: number) => Math.min(0, (i - 5) * 0.166);
  const boot = (left: boolean) => {
    const phase = step + (left ? 0 : 1);
    const stance = Math.floor(phase / 2) * 2 - (left ? 0 : 1);
    const u = clamp((phase % 2) - 1);
    const z = (i: number) => (i <= 5 ? 6.09 - i * 0.3 : i === 6 ? 4.124 : i === 7 ? 3.584 : 3.476);
    return {
      x: (left ? -1 : 1) * 0.09,
      y: mix(lift(stance), lift(stance + 2), smooth(u)) + 0.124 * Math.sin(Math.PI * u),
      z: mix(z(stance), z(stance + 2), smooth(u))
    };
  };
  return { leftFoot: boot(true), rightFoot: boot(false), phase: step * Math.PI };
}

function takeStep(camera: T.PerspectiveCamera, yaw: number, pitch: number, fov: number) {
  camera.rotation.set(clamp(pitch, -Math.PI / 2, 1.49), yaw, 0, 'YXZ');
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

export async function company(scene: T.Scene, low: boolean) {
  const roles = [
    () => createRider(1, { background: low, inverseBoots: true }),
    () => createRider(8, { background: low, officer: true }),
    () => createRider(4, { background: true }),
    () => createRider(10, { background: true }),
    () => createRider(7, { background: true, officer: true }),
    () => createRider(3, { background: true }),
    () => createRider(6, { background: true })
  ];
  // Retry only the roles affected by a missing download. Don't retain half
  // a cast if the connection stays down and the player returns to the menu.
  const results = await Promise.allSettled(roles.map(load => load().catch(load)));
  const cast = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) {
    for (const rider of cast) rider.dispose();
    throw failure.reason;
  }
  const [rhi, xaden, jack, candidate, scribe, first, second] = cast;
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
    const u = clamp((end - 0.55) / 1.37);
    const turn = smooth(u);
    const arrival = Math.min(d, court);
    const velocity = arrival < court ? speed : 0;
    const contacts =
      arrival < court
        ? march(arrival, leadStride, a => -0.78 * smooth((a - LENGTH) / 4), undefined, court)
        : paces(u, 5, salute, -1);
    actor(rhi, dt, -0.78 * sidestep, arrival, salute(u).yaw, {
      state: turn > 0 ? 'greet' : d < LENGTH ? 'balance' : velocity ? 'move' : 'idle',
      speed: velocity,
      wind,
      slope: d < LENGTH ? Math.atan(GRADE) : 0,
      progress: turn,
      ...contacts,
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
      const approach = clamp((t - 6.61) / 1.74);
      const toOpening = clamp((t - 13.21) / 2.43);
      const atOpening = smooth(toOpening);
      const kneel = ease(t, 2.25, 3.67) * (1 - ease(t, 5.53, 6.72));
      const z = t < 2.2 ? mix(6.24, 3.53, t / 2.2) : -(toOpening ? emerge(toOpening) : advance(approach)).d;
      const h = Math.min(0, ((4.59 - z) * 0.166) / 0.3);
      const pose: RiderPose =
        t < 2.2
          ? { state: 'move', speed: 1.26, untraded: true, ...climbing(t) }
          : t < 6.61
            ? { state: 'exchange', progress: trade }
            : {
                state: 'move',
                speed: 1.19 * Math.sin(approach * Math.PI) + 0.41 * Math.sin(toOpening * Math.PI),
                ...(toOpening
                  ? paces(toOpening, 4, emerge, 1, undefined, side => ({
                      x: side * 0.07,
                      y: 0,
                      z: -START + side * 0.04
                    }))
                  : paces(approach, 4, advance))
              };
      hero.setFirstPerson(view === 'first');
      actor(hero, dt, 0, -z, 0, pose, h);
      const u = clamp((t - 6.61) / 1.84);
      // Accelerate from rest to walking pace over the last two steps.
      const lead = (t - 12.71) * 1.96 - 0.69;
      const start = clamp(0.5 + (lead + 0.69) / (2 * 0.69 + leadStride));
      const mark = start ? launch(start) : withdraw(u);
      if (lead >= leadStride * 0.5) crossingAhead(dt, lead, 1.96, 0.09, 0);
      else
        actor(
          rhi,
          dt,
          mark.x,
          mark.d,
          mark.yaw,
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
                speed: 1.64 * Math.sin(u * Math.PI) + start * 1.96,
                ...(start ? launchStep(start) : paces(u, 7, withdraw, -1)),
                slope: start ? Math.atan(GRADE) : 0,
                gaze: {
                  yaw: 0.23 * smooth(u) * (1 - start),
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
          ...march(distance, 0.441, a => 0.25 * ease(a, lip - 0.434, lip), 0.46),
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
          (0.042 - REST_PITCH) * atOpening;
        takeStep(camera, yaw, pitch + look.pitch - REST_PITCH, 72 - (still ? 0 : 6.6 * slipLook));
      } else {
        camera.position.set(
          0.47 * (toFloor - atOpening) + 0.35 * kneel - 1.42 * slipLook + LANDING_OFFSET * atOpening,
          h + 2.04 + 0.35 * kneel + 0.14 * slipLook + 0.05 * atOpening,
          Math.min(8.79, z + 2.56 - 0.33 * kneel + 0.401 * atOpening)
        );
        takeStep(
          camera,
          0.14 * (toFloor - atOpening) + 0.22 * kneel + 0.29 * xadenLook - 0.34 * slipLook + look.yaw + back,
          -0.29 - 0.22 * kneel + look.pitch - REST_PITCH - 0.03 * atOpening,
          58 + (CHASE_FOV - 58) * atOpening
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
      const d = Math.max(5.37 + 1.96 * (waitTime + sim.time), sim.distance + 4.91 + 1.96 * end);
      crossingAhead(dt, d, d > sim.distance + 4.92 ? 1.96 : sim.speed, sim.wind, end);
      if (end > 0) return;
      const turn = clamp((sim.time - JACK_START + 1.08) / (1.08 + (jackJoin + 2.7) / 1.36));
      const moving = sim.jack >= jackJoin;
      const jackMark = pursue(turn);
      actor(jack, dt, jackMark.x, moving ? sim.jack : jackMark.d, jackMark.yaw, {
        untraded: true,
        state: moving && sim.jack > -1 ? 'balance' : turn > 0 ? 'move' : 'idle',
        speed: moving ? sim.jackSpeed : 1.78 * Math.sin(turn * Math.PI),
        ...(moving ? march(sim.jack, jackStride) : pursueStep(turn)),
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
  const { x, d, yaw, feet, speed, land } = courtyardSteps(sim, t, t - dt);
  const glimpse = ease(t, 3.59, 6.42);
  const greet = ease(t, 1.12, 2.45);
  const threshold = 1 - ease(t, 0, 1.13);
  const crouch = sim.crouch * (1 - ease(t, 0, 0.42));
  actor(hero, dt, x, d, yaw, { state: 'move', crouch, slope: Math.atan(GRADE), speed, ...feet });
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
  return { d, speed, land };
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
