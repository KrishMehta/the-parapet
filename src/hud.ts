import { type Controls, type Crossing, clamp, LENGTH } from './crossing';
import { icon } from './glyphs';
import type { Device } from './input';
import { modes } from './menu';
import { timeLabel, type Preferences } from './settings';
import { introLine } from './story';

const beats: [number, string][] = [
  [4, 'Think of the map. Start in the north.'],
  [19, 'Six provinces. Six crowns.'],
  [33, 'Then came the Unification.'],
  [47, 'One kingdom. Navarre.'],
  [63, 'Dad drew those borders in the air.'],
  [82, 'I trace them with my feet.'],
  [104, 'Left. Right. Keep the rhythm.']
];

const bindings = {
  keys: {
    view: 'V',
    walk: 'W',
    shift: 'A / D',
    brace: 'F',
    catch: 'E',
    dash: 'Shift',
    pull: 'Space',
    skip: 'Space',
    look: 'Q',
    center: 'C'
  },
  pad: {
    view: 'D-pad ↑',
    walk: 'L ↑',
    shift: 'L ↔',
    brace: 'LT',
    catch: 'X',
    dash: 'RT',
    pull: 'A',
    skip: 'A',
    look: 'Y',
    center: 'R3'
  },
  touch: {
    view: 'Camera',
    walk: 'Drag up',
    shift: 'Left stick',
    brace: 'Brace',
    catch: 'Catch',
    dash: 'Dash',
    pull: 'Pull',
    skip: 'Tap',
    look: 'Look back',
    center: 'Center'
  }
};

function label(id: string, text: string) {
  const target = document.getElementById(id)!;
  if (target.textContent !== text) target.textContent = text;
}

function visible(id: string, value: boolean) {
  const target = document.getElementById(id)!;
  if (target.hidden === value) target.hidden = !value;
}

export class Hud {
  root = document.querySelector<HTMLElement>('#hud')!;
  private state = '';
  private prompt = '';
  private direction = 0;
  private steps = 0;
  private next = 0;
  private thought = '';
  private readUntil = 0;

  constructor(action: (id: string) => void) {
    this.root.innerHTML = `
      <div id="shade"></div>
      <div id="course"><small id="zone"></small><div id="distance"></div><div id="clock"></div></div>
      <div id="signal"><span id="wind"></span><small id="response"></small></div>
      <div id="chase"></div><div id="heard"></div>
      <div id="utilities"><span id="muted">${icon('muted')}</span>
        <button class="utility" id="pause" title="Pause" aria-label="Pause">${icon('pause')}</button>
      </div>
      <div id="task" role="status"><small id="cue"></small><div id="prompt"></div>
        <div id="hold"><i></i></div>
      </div>
      <div id="weight"><i></i><b></b></div>
      <div id="breath"><small id="lungs"></small><i></i></div>
      <div id="speech"><small id="speaker"></small><span id="words"></span></div>
      <button id="skip"></button>
      <div id="viewport"></div>`;
    document.getElementById('skip')!.onclick = () => action('skip');
    document.getElementById('pause')!.onclick = () => action('pause');
  }

  reset() {
    this.steps = this.next = this.readUntil = 0;
    this.thought = '';
    this.state = '';
  }

  private caption(speaker = '', words = '') {
    label('speaker', speaker);
    label('words', words);
    visible('speech', !!words);
  }

  private kind(key: string) {
    if (this.state === key) return;
    this.state = key;
    document.body.dataset.state = key;
  }

  private note(cue: string, prompt: string) {
    visible('task', !!cue || !!prompt);
    label('cue', cue);
    if (prompt !== this.prompt) {
      document.getElementById('prompt')!.innerHTML = prompt;
      this.prompt = prompt;
    }
  }

  cinema(t: number, device: Device, prefs: Preferences, intro: boolean, story: boolean) {
    const b = bindings[device];
    this.kind(intro ? 'story' : 'arrival');
    this.root.hidden = false;
    const line = intro
      ? introLine(t)
      : t < 0.64
        ? []
        : t < 3.7
          ? story
            ? ['Rhiannon', 'You can have your boot back now.']
            : ['Riders Quadrant', 'You made it.']
          : ['The Gauntlet', 'High above the courtyard'];
    this.caption(line[0], line[1]);
    const sound = intro
      ? t < 2.1
        ? 'Boots on stone · A bell above'
        : t < 3.4
          ? 'Distant thunder'
          : t < 6.84
            ? 'Leather creaks'
            : t < 9.8
              ? 'Wind at the opening'
              : t < 10.86
                ? 'Thunder · Rain on stone'
                : t < 12.75
                  ? 'A boot skids'
                  : 'Footsteps in the rain'
      : t < 2.3
        ? 'The wind dies away'
        : '';
    visible('heard', prefs.muted && !!sound);
    if (prefs.muted) label('heard', sound);
    label('skip', device === 'touch' ? 'Skip' : b.skip + '  ·  Skip');
    label('viewport', b.view + '  ·  Switch view');
    visible('muted', prefs.muted);
  }

  play(sim: Crossing, device: Device, prefs: Preferences, controls: Controls) {
    const b = bindings[device];
    const { state, mode, warning } = sim;
    const ready = state === 'ready';
    const moving = state === 'walk';
    const hang = state === 'hang' || state === 'pull';
    const guide = prefs.guidance && mode === 'practice';
    this.kind(state);
    this.root.hidden = false;
    visible('muted', prefs.muted);
    visible('heard', false);
    label('zone', modes[mode]);
    label('distance', Math.floor(Math.max(0, sim.distance)) + ' / ' + LENGTH + ' m');
    label('clock', mode === 'trial' ? timeLabel(sim.time) : '');
    const wind = (moving || hang || state === 'reach') && Math.abs(warning) > 0.04 ? Math.sign(warning) : 0;
    visible('signal', !!wind);
    if (wind !== this.direction) {
      this.direction = wind;
      this.root.dataset.wind = String(wind);
      label('wind', wind > 0 ? 'Wind right' : wind < 0 ? 'Wind left' : '');
    }
    if (wind)
      label(
        'response',
        hang || state === 'reach'
          ? controls.brace
            ? 'Brace ready'
            : state === 'pull'
              ? 'Brace as you stand'
              : 'Wind at the edge'
          : sim.crouch > 0.75
            ? 'Braced'
            : guide
              ? 'Shift ' + (wind > 0 ? 'left' : 'right') + ' or brace'
              : device === 'touch'
                ? 'Hold Brace'
                : 'Hold ' + b.brace + ' to brace'
      );
    const pursued = sim.jackSpeed > 0 && sim.jackGap < 18 && moving;
    visible('chase', pursued);
    if (pursued) label('chase', 'Jack  ·  ' + Math.ceil(sim.jackGap) + ' m behind');

    const balance = sim.balance;
    const need = Math.abs(balance) > 0.58;
    visible('weight', moving && (mode !== 'practice' || guide));
    if (moving) {
      this.root.style.setProperty('--balance', (clamp(balance, -1.04, 1.04) * 50).toFixed(2) + '%');
      this.root.classList.toggle('unsteady', need);
    }
    visible('breath', moving && sim.effort > 0.15);
    if (sim.effort > 0.15) {
      label('lungs', sim.exhausted ? 'Catch your breath' : 'Stamina');
      this.root.style.setProperty('--air', String(1 - sim.effort));
    }
    visible('hold', hang);
    const catchHint = controls.grab
      ? 'Catch ready'
      : device === 'touch'
        ? 'Tap Catch'
        : 'Hold ' + b.catch + ' to catch';
    if (ready) {
      const hint = (key: string, text: string) => '<span><kbd>' + key + '</kbd> ' + text + '</span>';
      this.note(
        device === 'touch' ? 'Drag up on the left to step out' : 'Step out when you’re ready',
        device === 'touch'
          ? hint('Left stick', 'Balance') + hint(b.view, 'Switch view')
          : hint(b.walk, 'Walk') + hint(b.shift, 'Balance') + hint(b.brace, 'Brace') + hint(b.view, 'Switch view')
      );
    } else if (hang) {
      this.note(
        sim.grip <= 0
          ? 'Grip lost'
          : sim.grip < 0.45
            ? 'Grip fading'
            : state === 'hang'
              ? 'On the edge'
              : controls.pull
                ? 'Keep pulling'
                : 'Slipping back',
        sim.grip <= 0 ? '' : device === 'touch' ? 'Hold Pull' : 'Hold <kbd>' + b.pull + '</kbd> to climb'
      );
      this.root.style.setProperty('--grip', String(clamp(sim.grip)));
    } else if (state === 'slip' && sim.canReach) {
      this.note('Catch the edge', catchHint);
    } else if (moving && need && (mode !== 'practice' || guide)) {
      this.note('', 'Shift ' + (balance > 0 ? 'left' : 'right') + ' &nbsp; · &nbsp; ' + catchHint);
    } else if (moving && guide && !wind) {
      this.note(
        '',
        sim.time < 6
          ? device === 'touch'
            ? 'Nudge the stick to shift your weight'
            : device === 'pad'
              ? 'Tilt the left stick to balance'
              : 'Tap ' + b.shift + ' to shift your weight'
          : sim.time < 12
            ? device === 'touch'
              ? 'Tap Dash between gusts'
              : b.dash + ' to dash between gusts'
            : sim.time < 19
              ? device === 'touch'
                ? 'Swipe to look &nbsp; · &nbsp; Tap Center'
                : b.look + ' to glance back &nbsp; · &nbsp; ' + b.center + ' to center'
              : ''
      );
    } else if (moving && mode === 'story' && !wind && sim.time < 2.3) {
      this.note(
        '',
        device === 'touch'
          ? 'Tap Dash &nbsp; · &nbsp; Hold Look back'
          : b.dash + ' to dash &nbsp; · &nbsp; ' + b.look + ' to glance back'
      );
    } else this.note('', '');

    if (moving && mode === 'story' && sim.feet.count !== this.steps) {
      this.steps = sim.feet.count;
      if (this.next < beats.length && this.steps >= beats[this.next][0] && (!wind || sim.crouch > 0.7)) {
        this.thought = beats[this.next++][1];
        this.readUntil = sim.time + 2.62;
      }
    }
    const speak = mode === 'story' && moving && !need && sim.time >= 2.3 && sim.time < this.readUntil;
    this.caption('', speak ? this.thought : '');
  }
}
