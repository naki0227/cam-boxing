import type { Action } from "./motion";

export type Scene = "menu" | "fight" | "final" | "result";
type Punch = {
  move: Action;
  hit: boolean;
  special: boolean;
  combo?: number;
  counter?: boolean;
};
const step = 60 / 144 / 4;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// "After the Bell" – 144 BPM, D minor. All instruments and effects are
// synthesized locally, with the same graph for live and offline rendering.
export class Score {
  readonly master: DynamicsCompressorNode;
  readonly band: GainNode;
  readonly fx: GainNode;
  private noise: AudioBuffer;
  constructor(readonly ctx: BaseAudioContext) {
    const master = (this.master = ctx.createDynamicsCompressor());
    master.threshold.value = -11;
    master.knee.value = 9;
    master.ratio.value = 7;
    master.attack.value = 0.002;
    master.release.value = 0.14;
    master.connect(ctx.destination);
    this.band = ctx.createGain();
    this.band.gain.value = 0.64;
    this.band.connect(master);
    this.fx = ctx.createGain();
    this.fx.connect(master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    let seed = 271;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
  }
  private env(
    bus: GainNode,
    t: number,
    d: number,
    vol: number,
    pan = 0,
    attack = 0.003,
  ) {
    const gain = this.ctx.createGain(),
      stereo = this.ctx.createStereoPanner();
    stereo.pan.value = pan;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.00001, t + d);
    gain.connect(stereo).connect(bus);
    return gain;
  }
  private tone(
    bus: GainNode,
    t: number,
    f: number,
    end: number,
    d: number,
    vol: number,
    type: OscillatorType = "sine",
    pan = 0,
    attack = 0.003,
  ) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + d * 0.58);
    osc.connect(this.env(bus, t, d, vol, pan, attack));
    osc.start(t);
    osc.stop(t + d);
  }
  private air(
    bus: GainNode,
    t: number,
    f: number,
    end: number,
    d: number,
    vol: number,
    pan = 0,
    attack = 0.003,
  ) {
    const src = this.ctx.createBufferSource(),
      filter = this.ctx.createBiquadFilter();
    src.buffer = this.noise;
    filter.type = "bandpass";
    filter.Q.value = 0.85;
    filter.frequency.setValueAtTime(f, t);
    filter.frequency.exponentialRampToValueAtTime(end, t + d);
    src.connect(filter).connect(this.env(bus, t, d, vol, pan, attack));
    src.start(t, t % 0.42, d);
  }
  private pluck(t: number, midi: number, d: number, v: number, pan = 0) {
    const f = hz(midi);
    this.tone(this.band, t, f, f, d, v, "triangle", pan, 0.008);
    this.tone(
      this.band,
      t,
      f * 2.003,
      f * 2,
      d * 0.56,
      v * 0.34,
      "sine",
      pan,
      0.005,
    );
    this.tone(
      this.band,
      t + step * 3,
      f,
      f,
      d * 0.83,
      v * 0.24,
      "triangle",
      -pan,
    );
  }
  tick(n: number, t: number, scene: Scene) {
    const bar = Math.floor(n / 16) % 8,
      k = n % 16;
    const root = [38, 38, 34, 36, 38, 41, 34, 33][bar];
    const minor = bar === 0 || bar === 1 || bar === 4;
    const live = scene === "fight" || scene === "final";
    if (scene === "result") return;
    if (k === 0) {
      for (const [i, pitch] of [
        root + 12,
        root + (minor ? 15 : 16),
        root + 19,
        root + 26,
      ].entries()) {
        const f = hz(pitch);
        this.tone(
          this.band,
          t,
          f * 0.997,
          f * 1.003,
          2.48,
          0.049,
          "triangle",
          i % 2 ? 0.52 : -0.52,
          0.17,
        );
      }
    }
    // Syncopated sub bass with an audible upper partial on phone speakers.
    if ([0, 3, 6, 10, 12, 15].includes(k)) {
      const f = hz(root + (k === 15 ? 12 : k === 10 ? 7 : 0));
      this.tone(this.band, t, f * 1.04, f, 0.44, 0.148);
      this.tone(this.band, t, f * 2, f * 2, 0.32, 0.064, "triangle");
    }
    if (k % 4 === 2) {
      const degrees = [12, 19, 24, minor ? 15 : 16];
      this.pluck(
        t,
        root + degrees[Math.floor(k / 4)] + 12,
        0.53,
        live ? 0.039 : 0.069,
        k < 8 ? -0.53 : 0.53,
      );
    }
    if (!live) return;
    if (
      [0, 6, 10].includes(k) ||
      (k === 14 && bar % 2 === 1) ||
      (scene === "final" && k % 4 === 0)
    ) {
      this.tone(this.band, t, 163, 44, 0.265, 0.42);
      this.tone(this.band, t, 69, 45, 0.42, 0.19);
      this.air(this.band, t, 4000, 900, 0.037, 0.11);
    }
    if (k === 4 || k === 12) {
      this.tone(this.band, t, 225, 150, 0.21, 0.176);
      this.air(this.band, t, 3200, 960, 0.25, 0.34);
      this.air(this.band, t + 0.013, 5600, 1300, 0.23, 0.16, 0.22);
    }
    if (k % 2 === 0 || scene === "final" || (bar % 4 === 3 && k >= 12))
      this.air(
        this.band,
        t,
        9700,
        6100,
        k % 4 === 2 ? 0.15 : 0.059,
        k % 2 ? 0.042 : 0.087,
        k % 4 === 2 ? 0.36 : -0.32,
      );
    const riff = bar % 2 === 0 ? [74, 77, 81, 79, 77] : [72, 74, 77, 76, 69];
    const index = [0, 3, 6, 10, 12].indexOf(k);
    if (index >= 0) {
      const m = bar === 7 ? [76, 73, 69, 73, 76][index] : riff[index];
      this.pluck(t, m, index === 2 ? 0.86 : 0.49, 0.079);
      if (scene === "final") this.pluck(t, m - 12, 0.43, 0.082, -0.16);
    }
  }
  bell(t = this.ctx.currentTime) {
    for (const [freq, v] of [
      [830, 0.113],
      [1328, 0.064],
      [1964, 0.048],
      [3090, 0.028],
    ])
      this.tone(this.fx, t, freq, freq * 0.997, 1.85, v);
    this.air(this.fx, t, 3800, 700, 0.08, 0.24);
  }
  cue(freq: number, t = this.ctx.currentTime) {
    this.tone(this.fx, t, freq, freq, 0.24, 0.11);
  }
  punch(p: Punch, t = this.ctx.currentTime, instant = false) {
    const side = p.move.startsWith("left") ? -0.36 : 0.36;
    const hit = t + (instant ? 0 : p.special ? 0.177 : 0.123);
    const level = p.special ? 1.28 : p.counter ? 1.12 : 0.89;
    const f = p.move.endsWith("upper")
      ? 130
      : p.move.endsWith("hook")
        ? 148
        : p.move === "left_punch"
          ? 215
          : 172;
    if (!instant) this.air(this.fx, t, 340, 3100, 0.21, 0.19, side, 0.062);
    if (!p.hit) return;
    this.tone(this.fx, hit, f, 43, 0.245, 0.39 * level, "sine", side * 0.5);
    this.tone(
      this.fx,
      hit,
      f * 1.47,
      78,
      0.125,
      0.12 * level,
      "triangle",
      side,
    );
    this.air(this.fx, hit, 2600, 370, 0.115, 0.52 * level, side);
    this.air(this.fx, hit + 0.014, 630, 190, 0.33, 0.24 * level);
    if (p.combo && p.combo >= 2)
      this.cue(hz(74 + Math.min(p.combo, 8)), hit + 0.047);
    if (!p.special) return;
    this.tone(this.fx, hit, 84, 31, 0.76, 0.28);
    if (p.move.endsWith("upper")) {
      this.air(this.fx, hit, 220, 1650, 1.05, 0.57, side, 0.134);
      for (let i = 0; i < 12; i++)
        this.air(
          this.fx,
          hit + 0.035 * i,
          2100 + i * 211,
          370,
          0.06,
          0.23,
          Math.sin(i) * 0.56,
        );
    } else if (p.move.endsWith("hook")) {
      for (let i = 0; i < 5; i++)
        this.air(
          this.fx,
          hit + i * 0.052,
          3800 - i * 460,
          380,
          0.42,
          0.27,
          side * (2 - i),
          0.039,
        );
      this.tone(this.fx, hit, 670, 89, 0.48, 0.084, "triangle");
    } else {
      for (let i = 0; i < 8; i++) {
        this.air(
          this.fx,
          hit + i * 0.039,
          6300,
          980,
          0.081,
          0.28 - i * 0.022,
          Math.cos(i * 3) * 0.58,
        );
        this.tone(
          this.fx,
          hit + i * 0.039,
          1220 - i * 68,
          280,
          0.06,
          0.054,
          "sawtooth",
        );
      }
    }
  }
  crowd(t = this.ctx.currentTime) {
    for (const side of [-0.72, 0.72]) {
      this.air(this.fx, t, 550, 1030, 2.25, 0.25, side, 0.215);
      this.air(this.fx, t + 0.12, 1600, 520, 1.73, 0.17, -side, 0.36);
      this.tone(
        this.fx,
        t + 0.21,
        1280 + side * 180,
        1720,
        0.66,
        0.021,
        "sine",
        side,
        0.13,
      );
    }
  }
  finish(win: boolean, t = this.ctx.currentTime) {
    this.bell(t);
    this.crowd(t);
    const notes = win ? [62, 69, 74, 77, 81, 86] : [69, 65, 62, 57];
    notes.forEach((m, i) =>
      this.tone(
        this.fx,
        t + 0.26 + i * 0.105,
        hz(m),
        hz(m),
        1.4,
        0.114,
        "triangle",
      ),
    );
  }
}

export const sixteenth = step;
