import * as T from 'three';

import { Soundscape } from './audio';
import { Crossing, STEP, resting, clamp } from './crossing';
import { createCourse } from './course';
import { createRider } from './rider';
import { createValley } from './valley';
import { follow, poseRider, straight, type View } from './camera';
import { storm } from './storm';
import { reflections } from './light';
import './menu.css';

async function start() {
  const canvas = document.querySelector('canvas')!;
  const hud = document.querySelector<HTMLElement>('#hud')!;
  const low = matchMedia('(pointer:coarse)').matches;
  const renderer = new T.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = T.PCFShadowMap;
  const camera = new T.PerspectiveCamera(72, 1, 0.021, 5200);
  const scene = new T.Scene();
  const sound = new Soundscape();
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();
  const [valley, course, hero] = await Promise.all([createValley(scene, low), createCourse(scene, low), createRider()]);
  scene.add(hero.group);
  const weather = storm(scene, low);
  reflections(renderer, scene);
  let sim = new Crossing('story');
  let view: View = 'first';
  try {
    if (JSON.parse(localStorage.getItem('parapet.v1') ?? '{}').view === 'third') view = 'third';
  } catch {}
  let look = straight();
  let paused = false;
  const keys = new Set<string>();
  addEventListener('keydown', e => {
    if (e.metaKey || e.altKey || e.repeat) return;
    e.preventDefault();
    sound.unlock();
    keys.add(e.code);
    if (e.code === 'KeyV') {
      view = view === 'first' ? 'third' : 'first';
      try {
        localStorage.setItem('parapet.v1', JSON.stringify({ view }));
      } catch {}
    }
    if (e.code === 'KeyC') look = straight();
    if (e.code === 'KeyR') {
      sim = new Crossing('story');
      look = straight();
      sound.reset();
      sound.pause((paused = false));
    }
    if (e.code === 'Escape') sound.pause((paused = !paused));
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => {
    keys.clear();
    sound.pause((paused = true));
  });
  canvas.onpointermove = e => {
    if (!e.buttons || paused) return;
    look.yaw -= e.movementX * 0.004;
    look.pitch = clamp(look.pitch - e.movementY * 0.004, -Math.PI / 2, 1.46);
  };
  const down = (...codes: string[]) => codes.some(code => keys.has(code));
  const input = resting();
  let last = performance.now(),
    budget = 0,
    clock = 0;
  document.querySelector('#loader')!.remove();
  hud.hidden = false;
  const paint = () => {
    const now = performance.now();
    const dt = paused ? 0 : clamp((now - last) / 1000, 0, 0.12);
    last = now;
    clock += dt;
    look.back = down('KeyQ');
    input.forward = Number(down('KeyW', 'ArrowUp')) - Number(down('KeyS', 'ArrowDown'));
    input.steer = Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft'));
    input.brace = down('ControlLeft', 'ControlRight', 'KeyF');
    input.dash = down('ShiftLeft', 'ShiftRight');
    input.grab = down('KeyE');
    input.pull = down('Space');
    budget += dt;
    while (budget >= STEP) {
      sim.tick(input);
      budget -= STEP;
    }
    poseRider(hero, sim, dt);
    const yaw = follow(camera, hero, sim, view, look, false);
    course.update(clock, sim.distance);
    weather(clock, dt, sim.wind, sim.warning, 1, false);
    valley.update(clock, camera, sim.wind);
    if (!paused) {
      sound.update(dt, {
        wind: sim.wind,
        warning: sim.warning,
        rain: 1,
        exposure: 1,
        jack: sim.jackGap,
        jackSpeed: sim.jackSpeed,
        speed: sim.speed,
        effort: sim.effort,
        yaw,
        hang: sim.state === 'hang',
        fall: sim.state === 'fall'
      });
      for (const cue of sim.events) sound.play(cue);
      sim.events.length = 0;
    }
    hud.textContent = paused
      ? 'Paused · Esc'
      : sim.state === 'ready'
        ? 'The Parapet    ·    W to step out    ·    V to switch view'
        : sim.state === 'lost'
          ? 'Fallen   ·   R to try again'
          : sim.state === 'safe'
            ? 'The Riders Quadrant   ·   R to play again'
            : sim.state === 'hang' || sim.state === 'pull'
              ? 'Hold Space to climb'
              : sim.state === 'slip'
                ? 'E to catch'
                : Math.floor(sim.distance) +
                  ' m   ·   ' +
                  (sim.warning ? (sim.warning > 0 ? 'Wind →' : '← Wind') + '    ·   F to brace' : 'A / D to balance');
    renderer.render(scene, camera);
    requestAnimationFrame(paint);
  };
  paint();
}
start().catch(e => {
  document.querySelector('#loader p')!.textContent = 'Unable to load the crossing. Reload with WebGL 2 enabled.';
  console.error(e);
});
