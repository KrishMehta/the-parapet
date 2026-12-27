import { icon, wordmark, crestRule, wingArrow, type Glyph } from './glyphs';
import { presets } from './rider';
import { timeLabel, type Preferences } from './settings';
import type { Device } from './input';
import type { Crossing } from './crossing';

export type Panel =
  'home' | 'paused' | 'help' | 'settings' | 'riders' | 'credits' | 'result' | 'loading' | 'error' | 'none';
export const modes = { story: 'Conscription Day', practice: 'Practice', trial: 'Time Trial' };

const art = import.meta.glob<string>('./rider/portraits/*.webp', { eager: true, query: '?url', import: 'default' });
const portrait = (i: number, small = false) =>
  art['./rider/portraits/' + presets[i].name.split(' ')[0].toLowerCase() + (small ? '-small' : '') + '.webp'];
const name = (i: number) => presets[i].name;

const action = (id: string, label: string, primary = false) =>
  `<button type="button" data-act="${id}" class="${primary ? 'primary' : ''}">${wingArrow}<span>${label}</span></button>`;
const utility = (id: string, glyph: Glyph, label: string) =>
  `<button type="button" class="utility" data-act="${id}" title="${label}" aria-label="${label}">${icon(glyph)}</button>`;
const back = '<button class="back" data-act="back">' + icon('back') + ' Back</button>';
const line = '<div class="ruling"></div>';
const heading = (label: string, title: string) =>
  `<header><small>${label}</small><h2>${title}</h2>${crestRule}</header>`;

const controls = [
  ['Walk and shift weight', 'W A S D / Arrows', 'Left stick', 'Drag left stick'],
  ['Look around', 'Click or drag', 'Right stick', 'Swipe on right'],
  ['Change view', 'V', 'D-pad Up', 'Camera'],
  ['Look back', 'Hold Q', 'Hold Y', 'Hold Look back'],
  ['Recenter', 'C', 'R3', 'Center'],
  ['Brace low', 'Hold F or Ctrl', 'Hold LT or B', 'Hold Brace'],
  ['Dash', 'Hold Shift', 'Hold RT', 'Tap Dash'],
  ['Catch the edge', 'Hold E', 'Hold X or RB', 'Tap Catch'],
  ['Pull up', 'Hold Space', 'Hold A', 'Hold Pull'],
  ['Pause / Retry', 'Esc / R', 'Menu / View', 'Pause / Retry']
];

function help(device: Device) {
  const column = device === 'keys' ? 1 : device === 'pad' ? 2 : 3;
  return `<section class="folio instructions">
    ${heading(device === 'keys' ? 'Keyboard and mouse' : device === 'pad' ? 'Controller' : 'Landscape touch', 'How to play')}
    <p>Keep your weight over the stone. Tap against the wind or brace before the gust hits. The brown left boot slips first.</p>
    <dl>${controls.map(row => `<div><dt>${row[0]}</dt><dd>${row[column]}</dd></div>`).join('')}</dl>
    <p>Dash in the lulls to outrun Jack. If you slip, catch the lip while it’s in reach, then hold on and pull up before your grip runs out.</p>
    ${back}
  </section>`;
}

function roster(i: number) {
  const tiles = presets
    .map(
      ({ name }, j) => `
    <button data-act="pick-${j}" aria-label="${name}" aria-pressed="${i === j}">
      <img alt="" src="${portrait(j, true)}" draggable="false">
    </button>`
    )
    .join('');
  return `<div id="portrait"><img src="${portrait(i)}" alt="${name(i)}" draggable="false"></div>
    <section class="folio picker">
      ${heading('Practice &amp; Time Trial', 'Choose rider')}
      <div class="roster">${tiles}</div>
      <div class="choose">${utility('prev', 'back', 'Previous rider')}<h3>${name(i)}</h3>${utility('next', 'back', 'Next rider')}</div>
      <div class="menu">${action('select', 'Select rider', true)}</div>
      <p>Violet leads the story on Conscription Day.</p>
      ${back}
    </section>`;
}

export class Menu {
  root = document.querySelector<HTMLElement>('#screen')!;
  panel: Panel = 'none';
  candidate = 0;
  private active?: HTMLButtonElement;
  private startX?: number;

  constructor(
    private prefs: Preferences,
    private act: (id: string) => void
  ) {
    this.root.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (b) this.act(b.dataset.act!);
    });
    this.root.addEventListener('pointerover', e => {
      if (e.pointerType === 'touch') return;
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
      if (b && !b.disabled) this.light(b);
    });
    this.root.addEventListener('focusin', e => {
      if (e.target instanceof HTMLButtonElement) this.light(e.target);
    });
    this.root.addEventListener('pointerdown', e => {
      if (this.panel === 'riders' && (e.target as HTMLElement).closest('#portrait')) this.startX = e.clientX;
    });
    this.root.addEventListener('pointerup', e => {
      if (this.startX !== undefined && this.panel === 'riders' && Math.abs(e.clientX - this.startX) > 34)
        this.act(e.clientX > this.startX ? 'prev' : 'next');
      this.startX = undefined;
    });
  }

  private light(b: HTMLButtonElement) {
    this.active?.classList.remove('active');
    this.active = b;
    b.classList.add('active');
  }

  navigate(id: string) {
    if (!['ok', 'down', 'up', 'left', 'right'].includes(id)) return false;
    if (this.panel === 'riders' && (id === 'left' || id === 'right')) {
      this.act(id === 'left' ? 'prev' : 'next');
    } else if (id === 'ok') {
      this.active?.click();
    } else {
      const items = Array.from(this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')).filter(
        btn => !btn.closest('.roster') && btn.offsetWidth
      );
      const i = this.active ? items.indexOf(this.active) : -1;
      const next = items[(i + (id === 'up' || id === 'left' ? -1 : 1) + items.length) % items.length];
      if (next) {
        this.light(next);
        next.focus({ preventScroll: true });
        next.scrollIntoView({ block: 'nearest' });
      }
    }
    return true;
  }

  show(panel: Panel, device: Device, sim: Crossing, focus = '', record = false) {
    this.panel = panel;
    const p = this.prefs;
    document.body.dataset.panel = panel;
    const sound = utility('sound', p.muted ? 'muted' : 'sound', p.muted ? 'Enable sound' : 'Mute sound');
    const full = utility(
      'full',
      document.fullscreenElement ? 'shrink' : 'expand',
      document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'
    );
    const tools = `<div class="utilities">${sound}${document.fullscreenEnabled ? full : ''}</div>`;
    let text = '';
    if (panel === 'home')
      text = `
      <section class="lobby">${wordmark}
        <div class="menu">
          ${action('story', modes.story, true)}
          ${action('practice', modes.practice)}
          ${action('trial', modes.trial)}
          ${line}${action('help', 'How to play')}${action('settings', 'Settings')}${action('credits', 'Credits')}
        </div>
      </section>
      <button data-act="riders" class="identity">
        <span><small>Change rider</small><b>${name(p.rider)}</b></span>
        <i><img src="${portrait(p.rider, true)}" alt=""></i>
      </button>${tools}
      ${p.best ? `<div class="best">Time Trial best &nbsp; ${timeLabel(p.best)}</div>` : ''}`;
    if (panel === 'paused')
      text = `<section class="folio">
      ${heading(modes[sim.mode], 'Paused')}
      <div class="menu">${action('resume', 'Resume', true)}${action('retry', 'Retry crossing')}
       ${line}${action('help', 'How to play')}${action('settings', 'Settings')}${action('home', 'Return to title')}</div>
      </section>${tools}`;
    if (panel === 'help') text = help(device);
    if (panel === 'riders') text = roster(this.candidate);
    if (panel === 'settings') {
      const setting = (id: string, label: string, value: string | boolean, disabled = false) => `
        <button class="option" data-act="${id}" ${disabled ? 'disabled' : ''}><span>${label}</span><b>${typeof value === 'boolean' ? (value ? 'On' : 'Off') : value}</b></button>`;
      text = `<section class="folio options">
        ${heading('The Parapet', 'Settings')}
        ${setting('view', 'Camera', p.view === 'first' ? 'First person' : 'Third person')}
        ${setting('sound', 'Sound', !p.muted)}
        ${setting('reduced', 'Reduced motion', p.reduced)}
        ${setting('bob', 'Head bob', p.bob && !p.reduced, p.reduced)}
        ${setting('guidance', 'Practice guidance', p.guidance)}
        <p>Reduced motion softens the weather and turns off head bob. Your view is saved across runs.</p>
        ${back}
      </section>`;
    }
    if (panel === 'credits')
      text = `<section class="folio credits">
      ${heading('A game by Krish Mehta', 'Credits')}
      <p>An unofficial fan game inspired by Rebecca Yarros’s <em>Fourth Wing</em>. No affiliation with the author or publisher.</p>
      <p>Riders, portraits, landscape and field recordings adapted from <em>The Gauntlet</em>.</p>
      <p>Alpine terrain adapted from swissALTI3D, ©swisstopo.</p>
      <p>Materials by Poly Haven. Character references from MakeHuman Community. Effects from Kenney, National Park Service and Versilian Studios.</p>
      <a href="${import.meta.env.BASE_URL}credits.txt" target="_blank" rel="noopener noreferrer">Full credits and licences</a>
      ${back}
    </section>`;
    if (panel === 'result') {
      const won = sim.state === 'safe';
      const result = won
        ? sim.slips
          ? 'Recovered the edge'
          : 'Flawless crossing'
        : 'The parapet claimed another name.';
      const tip =
        sim.jackGap < 2
          ? 'Jack caught up. Dash between gusts.'
          : sim.catches
            ? 'Pull up before your grip runs out.'
            : 'Brace before a gust or tap against the wind.';
      text = `<section class="folio result">
        ${heading(modes[sim.mode], won ? 'Across' : 'Fallen')}
        <p>${won ? result : tip}</p>
        <div class="record">${won ? timeLabel(sim.time) : Math.floor(Math.max(0, sim.ledge)) + ' m'}<small>${won ? (record ? 'New personal best' : sim.mode === 'trial' ? 'Best ' + timeLabel(p.best) : 'Riders Quadrant') : 'of 70 m'}</small></div>
        <div class="menu">${action('retry', won ? 'Cross again' : 'Retry', true)}
        ${!won && sim.mode !== 'practice' ? action('practice', 'Practice') : ''}
        ${action('home', 'Return to title')}</div>
      </section>`;
    }
    if (panel === 'loading' || panel === 'error')
      text = `<section class="folio">
      ${heading('The Parapet', panel === 'loading' ? 'Preparing…' : 'Load interrupted')}
      ${panel === 'error' ? '<p>Check your connection and reload the game.</p><div class="menu">' + action('reload', 'Reload', true) + action('home', 'Back') + '</div>' : ''}
    </section>`;
    this.root.innerHTML = text;
    this.root.hidden = panel === 'none';
    this.active = undefined;
    const next = this.root.querySelector<HTMLButtonElement>(
      focus ? '[data-act="' + focus + '"]' : '.primary, .option, .back'
    );
    if (next) this.light(next);
  }
}
