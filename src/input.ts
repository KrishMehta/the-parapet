import { straight } from './camera';
import { clamp, resting } from './crossing';
import { icon, type Glyph } from './glyphs';

export type Device = 'keys' | 'touch' | 'pad';
export type Context = 'menu' | 'story' | 'crossing' | 'arrival' | 'result' | 'paused';
export type Commands = {
  action: (id: string) => void;
  wake: () => void;
  inactive: () => void;
  refresh: () => void;
};

function control(id: string, symbol: Glyph, label: string, sticky = false) {
  return `<button class="touch" id="t-${id}" data-input="${id}" aria-label="${label}" ${sticky ? 'aria-pressed="false"' : ''}>${icon(symbol)}<span>${label}</span></button>`;
}

const padAxis = (n = 0) => Math.sign(n) * clamp((Math.abs(n) - 0.16) / 0.84);
const movement = [
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyQ',
  'KeyE',
  'KeyF',
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'Space'
];

export class Input {
  device: Device = matchMedia('(pointer:coarse)').matches ? 'touch' : 'keys';
  context: Context = 'menu';
  readonly keys = new Set<string>();
  readonly look = straight();
  readonly values = resting();
  private padButtons: boolean[] = [];
  private touching = new Map<number, string>();
  private joy?: { id: number; x: number; y: number };
  private stick = { x: 0, y: 0 };
  private mouse?: { id: number; x: number; y: number; distance: number };
  private wasLocked = false;
  private onlyRelease = false;
  private dash = false;
  private grab = false;
  private back = false;
  private menuAxis = 0;
  private root = document.querySelector<HTMLElement>('#touch')!;

  constructor(
    private canvas: HTMLCanvasElement,
    private commands: Commands
  ) {
    this.root.innerHTML = `<div id="stick"><i></i></div>
      <div class="touch-top">${control('back', 'turn', 'Look back')}${control('front', 'aim', 'Center')}${control('view', 'eye', 'Camera')}${control('pause', 'pause', 'Pause')}</div>
      <div class="touch-actions">${control('dash', 'sprint', 'Dash', true)}${control('brace', 'drop', 'Brace')}${control('grab', 'grab', 'Catch', true)}${control('pull', 'jump', 'Pull')}</div>`;
    this.setDevice(this.device);
    addEventListener('blur', () => this.loseFocus());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.loseFocus();
    });
    document.addEventListener('keydown', e => this.key(e));
    document.addEventListener('keyup', e => this.keys.delete(e.code));
    document.addEventListener(
      'pointerdown',
      e => {
        this.commands.wake();
        this.setDevice(e.pointerType === 'touch' ? 'touch' : 'keys');
      },
      true
    );
    document.addEventListener('pointerup', e => {
      this.commands.wake();
      this.release(e);
    });
    document.addEventListener('pointercancel', e => this.release(e));
    document.addEventListener('lostpointercapture', e => this.release(e));
    document.addEventListener('pointerlockchange', () => {
      const active = document.pointerLockElement === canvas;
      if (this.wasLocked && !active && this.context === 'crossing') this.commands.inactive();
      this.wasLocked = active;
      if (active) this.mouse = undefined;
    });
    canvas.addEventListener('pointerdown', e => this.pointer(e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.root.addEventListener('pointerdown', e => this.press(e));
    document.addEventListener('pointermove', e => this.move(e));
  }

  private setDevice(d: Device) {
    const changed = this.device !== d;
    this.device = d;
    document.body.dataset.device = d;
    if (changed) this.commands.refresh();
  }

  setContext(next: Context) {
    if (this.context === next) return;
    this.context = next;
    this.clear();
    if (next !== 'crossing' && document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.root.hidden = !this.inGame();
    this.root.dataset.context = next;
    this.onlyRelease = this.padButtons.length > 0;
  }

  inGame() {
    return this.context === 'crossing' || this.context === 'story' || this.context === 'arrival';
  }

  resetLook() {
    Object.assign(this.look, straight());
  }

  private loseFocus() {
    this.clear();
    if (this.inGame()) this.commands.inactive();
  }

  clear() {
    this.keys.clear();
    this.touching.clear();
    this.clearStick();
    this.mouse = undefined;
    this.dash = this.grab = this.look.back = this.back = false;
    this.root.querySelectorAll('[aria-pressed]').forEach(b => b.setAttribute('aria-pressed', 'false'));
    this.root.querySelectorAll('.down').forEach(b => b.classList.remove('down'));
    Object.assign(this.values, resting());
  }

  private key(e: KeyboardEvent) {
    if (e.metaKey || e.altKey || e.code === 'Tab' || e.defaultPrevented) return;
    this.commands.wake();
    this.setDevice('keys');
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) this.commands.action('escape');
      e.preventDefault();
      return;
    }
    if (!this.inGame()) {
      if ((this.context === 'result' || this.context === 'paused') && e.code === 'KeyR' && !e.repeat)
        this.commands.action('retry');
      else if (e.code === 'Enter' || e.code === 'Space') {
        if (
          (document.activeElement instanceof HTMLButtonElement ||
            document.activeElement instanceof HTMLAnchorElement) &&
          document.activeElement.closest('#screen')
        )
          return;
        if (!e.repeat) this.commands.action('ok');
      } else if (e.code.startsWith('Arrow')) this.commands.action(e.code.slice(5).toLowerCase());
      else return;
      e.preventDefault();
      return;
    }
    if (!movement.includes(e.code) && !['KeyC', 'KeyV', 'KeyR', 'Enter', 'KeyM', 'KeyG'].includes(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'KeyV') this.commands.action('view');
    else if (e.code === 'KeyC') this.resetLook();
    else if (e.code === 'KeyM') this.commands.action('sound');
    else if (e.code === 'KeyR') this.commands.action('retry');
    else if (e.code === 'KeyG') this.commands.action('guidance');
    else if (this.context !== 'crossing' && (e.code === 'Space' || e.code === 'Enter')) this.commands.action('skip');
    else this.keys.add(e.code);
  }

  private press(e: PointerEvent) {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-input]');
    if (!b) return;
    const name = b.dataset.input!;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    this.touching.set(e.pointerId, name);
    b.classList.add('down');
    if (name === 'view' || name === 'pause') this.commands.action(name);
    if (name === 'front') this.resetLook();
    if (name === 'dash') b.setAttribute('aria-pressed', String((this.dash = !this.dash)));
    if (name === 'grab') b.setAttribute('aria-pressed', String((this.grab = !this.grab)));
    if (name === 'back') this.back = true;
  }

  private pointer(e: PointerEvent) {
    if (!this.inGame() || this.wasLocked) return;
    this.canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.43 && this.context === 'crossing') {
      if (this.joy) return;
      this.joy = { id: e.pointerId, x: e.clientX, y: e.clientY };
      const pad = document.getElementById('stick')!;
      pad.classList.add('moving');
      pad.style.left = e.clientX + 'px';
      pad.style.top = e.clientY + 'px';
    } else if (!this.mouse) this.mouse = { id: e.pointerId, x: e.clientX, y: e.clientY, distance: 0 };
  }

  private clearStick() {
    this.joy = undefined;
    this.stick.x = this.stick.y = 0;
    document.getElementById('stick')!.classList.remove('moving');
    document.getElementById('stick')!.removeAttribute('style');
    this.root.querySelector<HTMLElement>('#stick i')!.removeAttribute('style');
  }

  private release(e: PointerEvent) {
    if (this.joy?.id === e.pointerId) this.clearStick();
    if (this.mouse?.id === e.pointerId) {
      const click = this.mouse.distance < 4 && e.type === 'pointerup' && e.pointerType === 'mouse' && e.button === 0;
      this.mouse = undefined;
      if (click && this.context === 'crossing' && !document.pointerLockElement) {
        try {
          this.canvas.requestPointerLock?.()?.catch(() => {});
        } catch {}
      }
    }
    const name = this.touching.get(e.pointerId);
    if (name) {
      document.getElementById('t-' + name)?.classList.remove('down');
      if (name === 'back') this.back = false;
      this.touching.delete(e.pointerId);
    }
  }

  private move(e: PointerEvent) {
    if (!this.inGame()) return;
    if (this.joy?.id === e.pointerId) {
      const x = e.clientX - this.joy.x,
        y = this.joy.y - e.clientY;
      const max = Math.min(52, innerHeight * 0.125);
      const f = clamp((Math.hypot(x, y) - 4) / (max - 4)) / Math.max(1, Math.hypot(x, y));
      this.stick.x = Math.abs(x) < Math.abs(y) * 0.14 ? 0 : x * f;
      this.stick.y = y * f;
      this.root.querySelector<HTMLElement>('#stick i')!.style.transform =
        `translate(${this.stick.x * max}px,${-this.stick.y * max}px)`;
      return;
    }
    if (this.wasLocked) this.rotate(e.movementX * 0.0028, e.movementY * 0.0028);
    else if (this.mouse?.id === e.pointerId) {
      const dx = e.clientX - this.mouse.x,
        dy = e.clientY - this.mouse.y;
      const speed = e.pointerType === 'touch' ? 3.67 / innerHeight : 0.004;
      this.rotate(dx * speed, dy * speed);
      this.mouse.distance += Math.hypot(dx, dy);
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    }
  }

  private rotate(dx: number, dy: number) {
    this.look.yaw -= dx;
    this.look.pitch = clamp(this.look.pitch - dy, -Math.PI / 2, 1.45);
  }

  poll(dt: number) {
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(p => p?.connected && p.mapping === 'standard');
    const buttons = pad?.buttons.map(b => b.pressed || b.value > 0.47) ?? [];
    const pressed = (i: number) => !!buttons[i] && !this.padButtons[i];
    const [x, y, u, v] = [0, 1, 2, 3].map(i => padAxis(pad?.axes[i]));
    if (pad && (buttons.some((_, i) => pressed(i)) || Math.abs(x) + Math.abs(y) + Math.abs(u) + Math.abs(v) > 0.04)) {
      if (this.device !== 'pad') this.commands.wake();
      this.setDevice('pad');
    }
    if (this.onlyRelease && !buttons[0] && !buttons[1] && Math.abs(y) < 0.2) this.onlyRelease = false;
    if (pad && this.inGame()) {
      if (pressed(12)) this.commands.action('view');
      if (pressed(11)) this.resetLook();
      if (pressed(9)) this.commands.action('pause');
      else if (pressed(8)) this.commands.action('retry');
      else if (this.context !== 'crossing' && pressed(0)) this.commands.action('skip');
      this.rotate(u * dt * 2.6, v * dt * 2.15);
    } else if (pad) {
      const axis = y < -0.55 ? -1 : y > 0.55 ? 1 : x < -0.55 ? -2 : x > 0.55 ? 2 : 0;
      if (pressed(9)) this.commands.action('escape');
      else if (pressed(8) && (this.context === 'result' || this.context === 'paused')) this.commands.action('retry');
      else if (pressed(1)) this.commands.action('escape');
      else if (pressed(0)) this.commands.action('ok');
      else
        for (const [i, a] of ['up', 'down', 'left', 'right'].entries()) {
          if (pressed(i + 12) || (axis !== this.menuAxis && [-1, 1, -2, 2][i] === axis)) this.commands.action(a);
        }
      this.menuAxis = axis;
    }
    if (!pad && this.padButtons.length && this.device === 'pad') {
      this.setDevice(matchMedia('(pointer:coarse)').matches ? 'touch' : 'keys');
      this.loseFocus();
    }
    this.padButtons = buttons;
    const held = (...codes: string[]) => codes.some(code => this.keys.has(code));
    const active = (key: string) => Array.from(this.touching.values()).includes(key);
    this.look.back = this.back || held('KeyQ') || !!buttons[3];
    const state = this.values;
    state.forward = clamp(
      +held('KeyW', 'ArrowUp') - +held('KeyS', 'ArrowDown') + this.stick.y - (this.onlyRelease ? 0 : y),
      -1,
      1
    );
    state.steer = clamp(+held('KeyD', 'ArrowRight') - +held('KeyA', 'ArrowLeft') + this.stick.x + x, -1, 1);
    state.dash = this.dash || held('ShiftLeft', 'ShiftRight') || !!buttons[7];
    state.brace = active('brace') || held('KeyF', 'ControlLeft', 'ControlRight') || !!buttons[6] || !!buttons[1];
    state.grab = this.grab || held('KeyE') || !!buttons[2] || !!buttons[5];
    state.pull = active('pull') || held('Space') || (!!buttons[0] && !this.onlyRelease);
    return state;
  }
}
