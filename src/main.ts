import * as T from 'three';

import { Soundscape } from './audio';
import { follow, poseRider } from './camera';
import { contacts } from './contact';
import { createCourse } from './course';
import { Crossing, JACK_START, STEP, clamp, smooth, type Mode } from './crossing';
import { Hud } from './hud';
import { Input } from './input';
import { reflections } from './light';
import { Menu, type Panel } from './menu';
import { photography } from './optics';
import { createRider, setRiderRain, presets } from './rider';
import { load, save } from './settings';
import { storm } from './storm';
import { title, company, introCues, weatherAt, arrival, INTRO, ENDING } from './story';
import { createValley } from './valley';
import { thunderhead } from './valley/squall';
import './menu.css';
import './hud.css';

type Stage = 'lobby' | 'story' | 'crossing' | 'arrival' | 'result';

const loader = document.querySelector<HTMLElement>('#loader')!;
function failed(message: string, cause?: unknown) {
  if (cause) console.error(cause);
  loader.hidden = false;
  loader.querySelector('p')!.textContent = message;
  loader.querySelector('progress')?.remove();
  if (!loader.querySelector('button')) {
    const button = document.createElement('button');
    button.textContent = 'Reload';
    button.onclick = () => location.reload();
    loader.append(button);
  }
}

async function start() {
  const canvas = document.querySelector('canvas')!;
  const low = matchMedia('(pointer: coarse)').matches;
  const portrait = matchMedia('(pointer: coarse) and (orientation: portrait)');
  const prefs = load(matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.body.dataset.still = String(prefs.reduced);

  const renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = !low;
  renderer.shadowMap.type = T.PCFShadowMap;
  const camera = new T.PerspectiveCamera(72, 1, 0.021, 5200);
  const scene = new T.Scene();
  const sound = new Soundscape();
  sound.setMuted(prefs.muted);
  sound.prepare();
  let dirty = true;
  let scale = 1;
  let frameSeconds = 0,
    frames = 0;
  const resize = () => {
    const budget = low ? 1_040_000 : 2_300_000;
    renderer.setPixelRatio(
      scale * Math.min(devicePixelRatio, low ? 1.7 : 1.35, Math.sqrt(budget / (innerWidth * innerHeight)))
    );
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  // Reduce the pixel workload only after a sustained slowdown. All HUD
  // elements stay at native resolution and the fixed simulation clock is untouched.
  function paceRendering(dt: number) {
    frameSeconds += dt;
    frames++;
    if (frameSeconds < 1.5) return;
    const rate = frames / frameSeconds;
    frames = frameSeconds = 0;
    const next = rate < 29 ? Math.max(0.64, scale - 0.12) : rate > 54 ? Math.min(1, scale + 0.04) : scale;
    if (next === scale) return;
    scale = next;
    resize();
  }
  addEventListener('resize', resize);
  resize();

  const progress = document.createElement('progress');
  loader.append(progress);
  T.DefaultLoadingManager.onProgress = (_, done, total) => {
    progress.value = Math.max(progress.value, (done / total) * 0.86);
  };
  // The cast shares several maps across separate glTF files. Coalesce
  // concurrent requests before the browser decodes each of those images.
  T.Cache.enabled = true;
  let heroId = prefs.rider;
  const [valley, course, initial] = await Promise.all([
    createValley(scene, low),
    createCourse(scene, low),
    createRider(heroId, { shadows: !low })
  ]);
  let hero = initial;
  scene.add(hero.group);
  const weather = storm(scene, low, course.marks);
  const contact = contacts(scene);
  reflections(renderer, scene);
  const lens = photography(renderer, scene, camera, low, course.wet);
  T.DefaultLoadingManager.onProgress = () => {};
  progress.value = 0.92;

  let troupe: Awaited<ReturnType<typeof company>> | undefined;
  let casting: Promise<void> | undefined;
  function assemble() {
    casting ??= company(scene, low)
      .then(result => {
        troupe = result;
      })
      .catch(error => {
        casting = undefined;
        throw error;
      });
    return casting;
  }

  let clock = 0,
    budget = 0,
    timer = 0,
    wait = 0,
    last = 0,
    record = false;
  let stage: Stage = 'lobby';
  let sim = new Crossing('story');
  const hud = new Hud(action);
  const menu = new Menu(prefs, action);
  const input = new Input(canvas, {
    action,
    wake: () => sound.unlock(),
    inactive: () => pause(),
    refresh: () => {
      if (menu.panel === 'help') show('help');
    }
  });
  const playing = () => menu.panel === 'none';
  function show(panel: Panel, focus = '') {
    const play = panel === 'none';
    menu.show(panel, input.device, sim, focus, record);
    input.setContext(play && stage !== 'lobby' ? stage : panel === 'result' || panel === 'paused' ? panel : 'menu');
    if (!play) hud.root.hidden = true;
    sound.pause(!play && stage !== 'lobby');
    last = performance.now();
    dirty = true;
  }

  function pause() {
    if (playing() && input.inGame()) show('paused');
  }

  function enter(next: Stage) {
    stage = next;
    timer = 0;
    budget = 0;
    if (next === 'lobby') {
      sound.reset();
      hud.reset();
      troupe?.hide();
      input.resetLook();
      show('home');
    } else if (next === 'result') show('result');
    else {
      if (next === 'crossing') sound.reset();
      show('none');
    }
  }

  async function prepare(mode?: Mode, intro = false) {
    if (menu.panel === 'loading') return;
    const id = mode === 'story' ? 0 : prefs.rider;
    if (id !== heroId || (mode === 'story' && !troupe)) {
      show('loading');
      try {
        if (mode === 'story' && !troupe) await assemble();
        if (heroId !== id) {
          const next = await createRider(id, { shadows: !low });
          hero.dispose();
          hero = next;
          heroId = id;
          scene.add(next.group);
        }
      } catch (error) {
        console.error(error);
        show('error');
        return;
      }
    }
    if (!mode) {
      enter('lobby');
      return;
    }
    sound.reset();
    sim = new Crossing(mode);
    record = false;
    wait = 0;
    camera.clearViewOffset();
    input.clear();
    input.resetLook();
    hud.reset();
    enter(intro ? 'story' : 'crossing');
    if (portrait.matches || document.hidden) pause();
  }

  function action(id: string) {
    if (menu.panel === 'loading' || menu.navigate(id)) return;
    const panel = menu.panel;
    if (id === 'reload') location.reload();
    if (id === 'escape' || id === 'back') {
      if (playing()) pause();
      else if (panel === 'paused') show('none');
      else if (panel === 'result' || panel === 'error') void prepare();
      else if (panel !== 'home') show(stage === 'lobby' ? 'home' : 'paused', panel);
      return;
    }
    switch (id) {
      case 'story':
      case 'practice':
      case 'trial':
        void prepare(id, id === 'story');
        return;
      case 'retry':
        void prepare(sim.mode);
        return;
      case 'home':
        void prepare();
        return;
      case 'resume':
        show('none');
        return;
      case 'pause':
        pause();
        return;
      case 'skip':
        if (stage === 'story') enter('crossing');
        else if (stage === 'arrival') enter('result');
        return;
      case 'settings':
      case 'help':
      case 'credits':
        show(id);
        return;
      case 'full':
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        else void document.documentElement.requestFullscreen?.().catch(() => {});
        return;
      case 'riders':
        menu.candidate = prefs.rider;
        show('riders');
        return;
      case 'prev':
      case 'next':
        menu.candidate = (menu.candidate + (id === 'prev' ? -1 : 1) + presets.length) % presets.length;
        show('riders');
        return;
      case 'select':
        prefs.rider = menu.candidate;
        save(prefs);
        void prepare();
        return;
      case 'sound':
        prefs.muted = !prefs.muted;
        sound.setMuted(prefs.muted);
        break;
      case 'view':
        prefs.view = prefs.view === 'first' ? 'third' : 'first';
        break;
      case 'reduced':
        prefs.reduced = !prefs.reduced;
        document.body.dataset.still = String(prefs.reduced);
        break;
      case 'guidance':
        prefs.guidance = !prefs.guidance;
        break;
      case 'bob':
        if (prefs.reduced) return;
        prefs.bob = !prefs.bob;
        break;
      default:
        if (id.startsWith('pick-')) {
          menu.candidate = Number(id.slice(5));
          show('riders');
        }
        return;
    }
    save(prefs);
    if (!playing()) show(panel, id);
  }

  document.addEventListener('fullscreenchange', () => {
    if (!playing()) show(menu.panel, 'full');
  });
  portrait.addEventListener('change', () => {
    if (portrait.matches) pause();
  });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    pause();
    failed('Graphics were interrupted. Reload to restart the crossing.');
  });

  function tick(dt: number) {
    budget += dt;
    while (budget >= STEP) {
      sim.tick(input.values, valley.ground);
      budget -= STEP;
    }
    if (sim.state === 'ready') wait += dt;
    if (sim.state === 'safe') {
      if (sim.mode === 'trial' && (!prefs.best || sim.time < prefs.best)) {
        record = true;
        prefs.best = sim.time;
        save(prefs);
      }
      enter('arrival');
    }
  }

  function frame(dt: number) {
    clock += dt;
    const previous = timer;
    const lastStep = sim.time;
    timer += dt;
    if (stage === 'story' && timer >= INTRO) enter('crossing');
    if (stage === 'crossing') tick(dt);
    let rain = 1,
      exposure = 1,
      wind = 0,
      warning = 0,
      yaw = 0,
      distance = 0,
      speed = 0,
      jack = Infinity;
    if (stage === 'lobby') {
      title(hero, camera, clock, dt, prefs.reduced);
      wind = 0.31;
      exposure = 0.42;
      rain = 0.68;
    } else if (stage === 'story') {
      yaw = troupe!.intro(hero, camera, prefs.view, timer, dt, prefs.reduced, input.look);
      for (const [at, cue] of introCues) if (previous < at && at <= timer) sound.play(cue);
      ({ exposure, rain } = weatherAt(timer));
      wind = exposure * (0.12 + 0.51 * smooth((timer - 9.7) / 1.4));
      speed = timer < 2.1 ? 1.15 : 0;
      distance = -hero.group.position.z;
      hud.cinema(timer, input.device, prefs, true, true);
    } else if (stage === 'crossing') {
      poseRider(hero, sim, dt);
      yaw = follow(camera, hero, sim, prefs.view, input.look, prefs.bob, prefs.reduced);
      troupe?.play(sim, dt, wait, 0, camera, prefs.view);
      ({ wind, warning, distance, speed } = sim);
      if (sim.time >= JACK_START) jack = sim.jackGap;
      hud.play(sim, input.device, prefs, input.values);
    } else if (stage === 'arrival') {
      const steps = arrival(hero, camera, prefs.view, sim, timer, dt, prefs.reduced, input.look);
      distance = steps.d;
      speed = steps.speed;
      if (steps.land) {
        const { boot, contact, age } = steps.land;
        sound.play(boot);
        if (!prefs.reduced) course.marks.land(boot, contact, speed, clock - age);
      }
      troupe?.play(sim, dt, wait, Math.max(timer, 0.001), camera, prefs.view);
      exposure = 1 - 0.94 * smooth(timer / 1.32);
      rain = 0.31 + 0.69 * exposure;
      wind = sim.wind * exposure;
      hud.cinema(timer, input.device, prefs, false, sim.mode === 'story');
    }
    const sky =
      stage === 'story'
        ? thunderhead(true, timer, previous, prefs.reduced)
        : thunderhead(false, sim.time, lastStep, prefs.reduced || stage !== 'crossing');
    if (sky.rumble && stage === 'crossing' && sim.state === 'walk') sound.play('distant');
    course.update(clock, distance, rain, sky.level);
    weather(clock, dt, wind, warning, rain, prefs.reduced);
    setRiderRain(rain, prefs.reduced ? 0 : clock);
    valley.update(clock, camera, wind, sky.level, sky.tile);
    contact(troupe ? [hero, ...troupe.cast] : [hero]);
    sound.update(dt, {
      wind,
      warning,
      rain,
      exposure,
      jack,
      speed,
      yaw,
      jackSpeed: sim.jackSpeed,
      effort: stage === 'crossing' ? sim.effort : 0,
      hang: sim.state === 'hang' || sim.state === 'pull',
      fall: sim.state === 'fall'
    });
    for (const event of sim.events) {
      if ((event === 'left' || event === 'right') && !prefs.reduced)
        course.marks.land(event, sim.feet[event], sim.speed, clock);
      sound.play(event);
    }
    sim.events.length = 0;
    lens.render({ time: clock, distance, wind, exposure, rain, reduced: prefs.reduced });
    if ((stage === 'crossing' && sim.state === 'lost') || (stage === 'arrival' && timer >= ENDING)) enter('result');
  }

  const paint = () => {
    const now = performance.now();
    const dt = clamp((now - last) / 1000, 0, 0.125);
    last = now;
    input.poll(dt);
    if (playing() && stage === 'crossing') paceRendering(dt);
    if (playing() || (stage === 'lobby' && !document.hidden)) frame(dt);
    else if (dirty) lens.render();
    dirty = false;
    requestAnimationFrame(paint);
  };

  title(hero, camera, 0, 0, prefs.reduced);
  valley.update(0, camera, 0);
  await lens.prepare();
  progress.value = 1;
  lens.render();
  show('home');
  loader.hidden = true;
  void assemble().catch(() => {
    /* Retry when the story is selected. */
  });
  paint();
}

start().catch(error => failed('Unable to load the crossing. Check your connection and WebGL 2 support.', error));
