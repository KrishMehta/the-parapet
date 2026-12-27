import { clips } from './clips';

export interface SoundFrame {
  wind: number;
  warning: number;
  rain: number;
  exposure: number;
  jack: number;
  jackSpeed?: number;
  speed: number;
  effort: number;
  yaw: number;
  hang: boolean;
  fall: boolean;
}

export type SoundEvent =
  | 'left' | 'right' | 'slip' | 'catch' | 'pull' | 'fall' | 'safe' | 'thunder' | 'distant' | 'exchange' | 'bell';

type Clip = keyof typeof clips;
type Track = 'pass' | 'rain' | 'foley';

const still: SoundFrame = {
  wind: 0, warning: 0, rain: 0, exposure: 0, jack: Infinity, speed: 0, effort: 0, yaw: 0, hang: false, fall: false
};
const unit = (x: number) => Math.min(1, Math.max(0, x));
const vary = (lo: number, hi: number) => lo + (hi - lo) * Math.random();

export function spatial({ yaw, jack, wind, warning }: SoundFrame) {
  // World +X is right, Jack is along +Z. The gust is first heard upwind.
  const right = Math.cos(yaw);
  const distance = Math.max(0, jack);
  const approach = warning ? 1 - unit((Math.abs(wind) - 0.12) / 0.5) : 0;
  return {
    jackPan: -0.91 * Math.sin(yaw),
    jackGain: 1 / Math.sqrt(1 + (distance / 4.2) ** 2.8),
    jackCutoff: 550 + (11200 - 4200 * Math.max(0, right)) / (1 + 0.22 * distance),
    gustPan: right * (0.64 * wind * (1 - approach) - 0.82 * Math.sign(warning) * approach)
  };
}

function gain(ctx: AudioContext, sink: AudioNode, value = 1) {
  const node = ctx.createGain();
  node.gain.value = value;
  node.connect(sink);
  return node;
}

function channel(ctx: AudioContext, sink: AudioNode) {
  const pan = ctx.createStereoPanner();
  const level = gain(ctx, sink, 0);
  const filter = ctx.createBiquadFilter();
  filter.frequency.value = 13000;
  filter.Q.value = -2;
  filter.connect(pan).connect(level);
  return { filter, pan: pan.pan, gain: level.gain };
}

function mixBus(ctx: AudioContext) {
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -9;
  limit.knee.value = 8;
  limit.ratio.value = 5;
  limit.attack.value = 0.003;
  limit.release.value = 0.19;
  limit.connect(ctx.destination);
  const master = gain(ctx, limit, 0);
  const stone = gain(ctx, master);

  // Early reflections from the circular stairwell, then a much later return from across the water.
  const tower = gain(ctx, master, 1);
  const cliff = gain(ctx, master, 0);
  for (const [i, [time, level, cutoff, pan]] of [
    [0.027, 0.24, 4950, -0.46], [0.049, 0.19, 3440, 0.56], [0.119, 0.13, 2020, -0.29], [0.238, 0.089, 1650, 0.42]
  ].entries()) {
    const echo = ctx.createDelay(0.3);
    echo.delayTime.value = time;
    const wall = channel(ctx, i < 3 ? tower : cliff);
    wall.pan.value = pan;
    wall.gain.value = level;
    wall.filter.frequency.value = cutoff;
    stone.connect(echo).connect(wall.filter);
    if (i < 3) wall.filter.connect(gain(ctx, echo, 0.37));
  }
  const jack = channel(ctx, stone);
  const sky = channel(ctx, master);
  const wind = channel(ctx, master);
  const gust = channel(ctx, master);
  const whistle = channel(ctx, master);
  whistle.filter.type = 'bandpass';
  whistle.filter.Q.value = 6;
  const rain = channel(ctx, master);
  return { master, stone, tower, cliff, jack, sky, wind, gust, whistle, rain };
}

function ramp(param: AudioParam, value: number, now: number, seconds = 0.045) {
  param.setTargetAtTime(value, now, seconds);
}

export class Soundscape {
  private prepared?: AudioContext;
  private ctx?: AudioContext;
  private bus?: ReturnType<typeof mixBus>;
  private frame = still;
  private activated = false;
  private paused = false;
  private muted = false;
  private suspendTimer = 0;
  private foley?: AudioBuffer;
  private lead = 0;
  private loops = new Map<'wind' | 'gust' | 'rain', AudioBufferSourceNode>();
  private shots = new Map<AudioBufferSourceNode, GainNode>();
  private pending: [SoundEvent, number][] = [];
  private nextMix = 0;
  private breathIn = 0.23;
  private beatIn = 0.1;
  private stepIn = 0;
  private strainIn = 0.6;
  private hushed = 0;
  private stress = 0;
  private airborne = 0;
  private lastWarning = 0;
  private foot = 0;
  private pursuer = 0;
  private breathing = 0;

  /** Pay Chromium's cold audio device cost while the scene is still loading. */
  prepare() {
    if (this.muted || this.prepared || this.ctx || typeof window === 'undefined' || !window.AudioContext) return;
    const ua = navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } };
    if (!ua.userAgentData?.brands?.some(entry => entry.brand === 'Chromium') || document.hidden) return;
    try {
      this.prepared = new AudioContext({ latencyHint: 'interactive' });
      void this.prepared.suspend().catch(() => {});
    } catch {
      // A gesture may still grant access.
    }
  }

  /** Call from a key, pointer or touch gesture. A muted first visit opens no device. */
  unlock() {
    this.activated = true;
    if (this.muted || typeof window === 'undefined' || !window.AudioContext) return;
    if (!this.ctx) {
      try {
        const ctx = this.prepared ?? new AudioContext({ latencyHint: 'interactive' });
        this.prepared = undefined;
        this.bus = mixBus(ctx);
        this.ctx = ctx;
        let decoder: BaseAudioContext = ctx;
        try {
          decoder = new OfflineAudioContext(2, 1, 32000);
        } catch {
          // Some devices only offer decoding at their native sample rate.
        }
        for (const name of ['foley', 'pass', 'rain'] as const) void this.load(name, decoder);
        this.applyVolume();
      } catch {
        // Audio can be unavailable in an embedded or privacy-restricted page.
        return;
      }
    }
    if (!this.paused && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }

  setMuted(value: boolean) {
    if (value && !this.muted) this.stopShots();
    this.muted = value;
    if (this.activated && !value) this.unlock();
    this.applyVolume();
  }

  pause(value: boolean) {
    if (value === this.paused) return;
    this.paused = value;
    this.applyVolume();
  }

  private applyVolume() {
    const ctx = this.ctx;
    if (!ctx || !this.bus) return;
    window.clearTimeout(this.suspendTimer);
    const audible = !this.muted && !this.paused;
    ramp(this.bus.master.gain, audible ? 1 : 0, ctx.currentTime, 0.01);
    if (!audible) {
      this.pending.length = 0;
      this.suspendTimer = window.setTimeout(() => void ctx.suspend().catch(() => {}), 80);
    } else if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }
  }

  private stopShots() {
    const now = this.ctx?.currentTime ?? 0;
    for (const [source, level] of this.shots) {
      ramp(level.gain, 0, now, 0.008);
      source.stop(now + 0.045);
    }
    this.pending.length = 0;
  }

  /** Clear the last attempt, including scheduled exhales and trailing thunder. */
  reset() {
    this.stopShots();
    this.frame = still;
    this.breathIn = 0.23;
    this.beatIn = 0.1;
    this.strainIn = 0.6;
    this.lastWarning = this.stepIn = this.hushed = this.stress = this.airborne = this.nextMix = 0;
    this.mix(this.ctx?.currentTime ?? 0);
  }

  private async load(name: Track, decoder: BaseAudioContext) {
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'audio/' + name + '.mp3');
      if (!response.ok) return;
      const buffer = await decoder.decodeAudioData(await response.arrayBuffer());
      if (name === 'foley') {
        this.foley = buffer;
        // A few MP3 decoders keep the encoder's leading frame.
        const start = buffer.getChannelData(0).findIndex(sample => Math.abs(sample) > 0.014);
        this.lead = Math.max(0, Math.min(0.055, start / buffer.sampleRate - clips.heel0[0] - 0.0015));
        for (const [key, time] of this.pending.splice(0)) {
          if (performance.now() - time < 600) this.play(key);
        }
      } else if (name === 'pass') {
        this.loop('wind', buffer);
        this.loop('gust', buffer, 7.4);
      } else {
        this.loop('rain', buffer);
      }
    } catch {
      // An unavailable track leaves the other effects and visual cues intact.
    }
  }

  private loop(name: 'wind' | 'gust' | 'rain', buffer: AudioBuffer, offset = 0) {
    if (!this.ctx || !this.bus) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(this.bus[name].filter);
    if (name === 'gust') source.connect(this.bus.whistle.filter);
    this.loops.set(name, source);
    source.start(0, offset);
  }

  private hit(clip: Clip, level: number, rate = 1, pan = 0, delay = 0,
              bus: 'stone' | 'sky' | 'jack' | 'master' = 'stone', offset = 0, duration?: number) {
    const ctx = this.ctx;
    if (!ctx || !this.bus || !this.foley || level < 0.001 || this.shots.size > 30) return;
    const sink = bus === 'sky' || bus === 'jack' ? this.bus[bus].filter : this.bus[bus];
    const volume = gain(ctx, sink, level);
    const source = ctx.createBufferSource();
    source.buffer = this.foley;
    source.playbackRate.value = rate;
    const panner = pan ? ctx.createStereoPanner() : undefined;
    if (panner) {
      panner.pan.value = pan;
      source.connect(panner).connect(volume);
    } else source.connect(volume);
    this.shots.set(source, volume);
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
      panner?.disconnect();
      this.shots.delete(source);
    };
    const [start, length] = clips[clip];
    source.start(ctx.currentTime + delay, start + offset + this.lead, duration ?? length - offset);
  }

  private breathe(effort: number, release = false) {
    this.breathing = (this.breathing + (Math.random() < 0.5 ? 1 : 2)) % 3;
    const clip = ('breath' + this.breathing) as Clip;
    const level = 0.175 + 0.11 * effort;
    const rate = vary(0.74, 0.84) + 0.29 * effort;
    const out = release ? 0.075 : 0.42 / rate + 0.19 * (1 - effort);
    if (!release) this.hit(clip, level * 0.7, rate, -0.04, 0, 'master', 0, 0.415);
    this.hit(clip, release ? 0.27 : level, release ? 0.56 : rate * 0.83, 0.04, out, 'master', 0.415);
    this.breathIn = release ? 3.3 : vary(2.69, 2.97) - 1.57 * effort;
  }

  play(event: SoundEvent) {
    if (!this.ctx || this.muted || this.paused) return;
    if (!this.foley) {
      if (this.pending.length > 5) this.pending.shift();
      this.pending.push([event, performance.now()]);
      return;
    }
    const rate = vary(0.93, 1.06);
    switch (event) {
      case 'left':
      case 'right': {
        const side = event === 'left' ? -1 : 1;
        const pace = unit(Math.abs(this.frame.speed) / 3.5);
        const pan = 0.17 * side * Math.cos(this.frame.yaw);
        this.foot = (this.foot + 1 + Math.floor(Math.random() * 3)) % 4;
        this.hit(('heel' + this.foot) as Clip, 0.37 + 0.16 * pace, rate * (side < 0 ? 1.12 : 0.89), pan);
        this.hit(('wet' + this.foot) as Clip, this.frame.rain * (0.13 + 0.088 * pace), rate - 0.13 * side, pan, 0.01);
        this.hit(('leather' + this.foot) as Clip, 0.065 + 0.06 * pace, rate, -pan, 0.037);
        break;
      }
      case 'slip':
        this.hit('scrape', 0.36, rate, -0.19);
        this.hit('strain', 0.21, 1.19, 0.21, 0.036);
        break;
      case 'catch':
        this.hushed = 0.56;
        this.hit('grip', 0.54, rate, -0.31);
        this.hit('wet2', 0.22, 1.18, 0.32, 0.048);
        this.hit('land', 0.42, 0.82, 0, 0.082);
        this.hit('strain', 0.33, 0.87, 0, 0.167);
        this.breathIn = 0.31;
        this.strainIn = 1.12;
        break;
      case 'pull':
        this.hit('strain', 0.34, 0.79);
        this.hit('grip', 0.27, 0.85, -0.13, 0.27);
        this.hit('leather2', 0.24, 0.69, 0.15, 0.54);
        this.breathIn = 0.09;
        break;
      case 'fall':
        this.hushed = 0.46;
        this.hit('leather1', 0.34, rate);
        this.hit('pulse', 0.41, 0.71, 0, 0.08, 'master');
        break;
      case 'safe':
        this.hushed = 0.88;
        this.hit('land', 0.31, rate);
        this.breathe(0, true);
        break;
      case 'distant':
        this.hit('thunder', 0.268, rate * 0.94, -0.37 * Math.cos(this.frame.yaw), 0, 'sky');
        break;
      case 'thunder':
        this.hit('thunder', 0.61, rate, -0.18, 0, 'sky');
        break;
      case 'exchange':
        this.hit('leather0', 0.29, 0.83, -0.23);
        this.hit('grip', 0.23, 0.76, 0.24, 0.37);
        this.hit('heel3', 0.26, 1.09, -0.3, 0.75);
        break;
      case 'bell':
        this.hit('bell', 0.46, rate, 0.29);
        break;
    }
  }

  update(dt: number, frame: SoundFrame) {
    this.frame = frame;
    const ctx = this.ctx;
    if (!ctx || this.muted || this.paused) return;
    const delta = Math.max(0, Math.min(dt, 0.12));
    const effort = unit(Math.max(frame.effort, Math.abs(frame.speed) / 4.4, frame.hang ? 1 : 0));
    this.stress += (effort - this.stress) * (1 - Math.exp(-delta * (effort > this.stress ? 2.2 : 0.49)));
    this.hushed = Math.max(0, this.hushed - delta);
    this.airborne = frame.fall ? unit(this.airborne + 0.83 * delta) : 0;
    if (ctx.currentTime >= this.nextMix) this.mix(ctx.currentTime);
    if (!this.foley || ctx.state !== 'running') return;

    const warning = Math.sign(frame.warning);
    if (warning && warning !== this.lastWarning) {
      this.hit('snap', 0.35 * frame.exposure, vary(0.81, 1.12), spatial(frame).gustPan);
    }
    this.lastWarning = warning;
    if (frame.fall) return;
    if ((this.breathIn -= delta) <= 0) this.breathe(this.stress);
    if ((this.beatIn -= delta) <= 0) {
      this.hit('pulse', 0.22 * this.stress ** 2, 0.88 + 0.24 * this.stress, 0, 0, 'master');
      this.beatIn = 0.88 - 0.42 * this.stress;
    }
    if (frame.hang && (this.strainIn -= delta) <= 0) {
      this.hit('strain', 0.21, vary(0.77, 1.24), vary(-0.3, 0.3));
      this.strainIn = vary(1.21, 1.52);
    }
    const speed = frame.jackSpeed ?? 1.45;
    if (frame.jack < 24 && speed > 0 && (this.stepIn -= delta) <= 0) {
      this.pursuer = (this.pursuer + 1 + Math.floor(Math.random() * 3)) % 4;
      const rate = vary(0.68, 0.81);
      this.hit(('heel' + this.pursuer) as Clip, 0.64, rate, 0, 0, 'jack');
      this.hit(('wet' + this.pursuer) as Clip, frame.rain * 0.19, rate, 0, 0.024, 'jack');
      this.hit('land', 0.25, 1.33, 0, 0.041, 'jack');
      this.stepIn += Math.max(0.265, 0.29 + 0.25 / speed);
    }
  }

  private mix(now: number) {
    const bus = this.bus;
    if (!bus) return;
    this.nextMix = now + 0.027;
    const f = this.frame;
    const angle = spatial(f);
    const outside = unit(f.exposure);
    const rush = unit(Math.abs(f.wind) + 0.69 * Math.abs(f.warning) + this.airborne);
    const headroom = 1 - 0.76 * unit(3 * this.hushed);
    const warning = Math.abs(f.warning) * (1 - unit(Math.abs(f.wind)));
    const wind = this.loops.get('wind');
    const gust = this.loops.get('gust');
    if (wind) ramp(wind.playbackRate, 0.83 + 0.14 * outside + 0.26 * rush, now, 0.21);
    if (gust) ramp(gust.playbackRate, 1.08 + 0.55 * rush + 0.62 * this.airborne, now, 0.159);
    ramp(bus.wind.gain, headroom * (0.096 + 0.22 * outside + 0.15 * rush), now, 0.104);
    ramp(bus.wind.filter.frequency, 370 + 7130 * outside, now, 0.09);
    ramp(bus.wind.pan, 0.39 * f.wind * Math.cos(f.yaw), now, 0.15);
    ramp(bus.gust.gain, headroom * outside * (0.034 + 0.44 * rush), now, 0.084);
    ramp(bus.gust.pan, angle.gustPan, now, 0.093);
    ramp(bus.whistle.gain, 1.35 * outside * headroom * warning, now, 0.09);
    ramp(bus.whistle.pan, angle.gustPan, now, 0.075);
    ramp(bus.whistle.filter.frequency, 455 + 410 * warning, now, 0.33);
    ramp(bus.rain.gain, headroom * f.rain * (0.035 + 0.153 * outside + 0.043 * rush), now, 0.092);
    ramp(bus.rain.pan, 0.26 * angle.gustPan, now, 0.12);
    ramp(bus.rain.filter.frequency, 420 + 10600 * outside, now, 0.08);
    ramp(bus.sky.gain, 0.61 + 0.39 * outside, now);
    ramp(bus.sky.filter.frequency, 295 + 4120 * outside, now);
    ramp(bus.tower.gain, 1 - outside, now, 0.14);
    ramp(bus.cliff.gain, outside, now, 0.14);
    ramp(bus.jack.gain, angle.jackGain, now);
    ramp(bus.jack.pan, angle.jackPan, now);
    ramp(bus.jack.filter.frequency, angle.jackCutoff, now);
  }
}
