import { CFG } from './config.js';

// 効果音。音声ファイルは使わず、Web Audio API でその場で合成する
const S = CFG.sound, T = CFG.finale;
const METAL = [1, 2.76, 5.4, 8.93]; // 金属の棒の倍音

// 1回の発音。部品（音程・ノイズ・金属音）を重ねて作る
class Voice {
  constructor(sound, at, pan, gain) {
    this.s = sound; this.ctx = sound.ctx; this.at = at; this.left = 0;
    this.out = this.ctx.createGain();
    this.out.gain.value = gain;
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) { p.pan.value = pan; this.pan = p.pan; this.out.connect(p); this.tail = p; } else this.tail = this.out;
    this.tail.connect(sound.bus);
  }
  // 音量の形：素早く立ち上がり、なめらかに消える
  env(gain, t, dur, attack) {
    const g = this.ctx.createGain(), a = this.at + t;
    g.gain.setValueAtTime(0, a);
    g.gain.linearRampToValueAtTime(gain, a + Math.min(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0005, a + dur);
    g.gain.linearRampToValueAtTime(0, a + dur + 0.01);
    g.connect(this.out);
    return g;
  }
  run(node, t, dur) {
    node.start(this.at + t);
    node.stop(this.at + t + dur + 0.03);
    this.left++; this.s.active++;
    node.onended = () => { this.s.active--; if (--this.left === 0) this.tail.disconnect(); };
  }
  // f0→f1 へ動く音。vib はプリンらしい震え [速さ, 幅]
  tone(f0, f1, dur, gain, { t = 0, type = 'sine', attack = 0.006, vib } = {}) {
    const o = this.ctx.createOscillator(), a = this.at + t;
    o.type = type;
    o.frequency.setValueAtTime(f0, a);
    o.frequency.exponentialRampToValueAtTime(f1, a + dur);
    if (vib) {
      const l = this.ctx.createOscillator(), d = this.ctx.createGain();
      l.frequency.value = vib[0]; d.gain.value = vib[1];
      l.connect(d).connect(o.frequency);
      this.run(l, t, dur);
    }
    o.connect(this.env(gain, t, dur, attack));
    this.run(o, t, dur);
  }
  noise(f0, f1, dur, gain, { t = 0, type = 'lowpass', q = 0.8, attack = 0.004 } = {}) {
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), a = this.at + t;
    n.buffer = this.s.noise; n.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, a);
    f.frequency.exponentialRampToValueAtTime(f1, a + dur);
    n.connect(f).connect(this.env(gain, t, dur, attack));
    this.run(n, t, dur);
  }
  metal(base, dur, gain, t = 0) {
    METAL.forEach((m, i) => { if (base * m < 15000) this.tone(base * m, base * m * 0.998, dur / (1 + i * 0.7), gain / (1 + i * 0.8), { t, attack: 0.001 }); });
  }
}

// o.stage：HPの段階 0〜3（低いほど低く、湿った音）　o.dur：動きの長さ　o.dir：横切る向き　o.power：強さ 0〜1
const low = o => 1 - 0.1 * (o.stage || 0), wet = o => 1 + 0.5 * (o.stage || 0);
const SOUNDS = {
  start(v) { [392, 523, 659, 784].forEach((f, i) => v.tone(f, f, 0.22, 0.2, { t: i * 0.08, type: 'triangle' })); },
  enter(v) { v.metal(1100, 0.7, 0.16); v.metal(1480, 0.7, 0.16, 0.14); v.metal(1980, 0.9, 0.18, 0.28); }, // 2本目の登場
  jump(v, o) {
    const k = low(o);
    v.tone(190 * k, 560 * k, 0.17, 0.4);
    v.tone(430 * k, 330 * k, 0.2, 0.14, { t: 0.1, vib: [26, 45] });
    v.noise(700, 1600, 0.07, 0.1 * wet(o));
  },
  land(v, o) {
    const k = low(o), p = 0.35 + 0.65 * (o.power ?? 1);
    v.tone(260 * k, 95 * k, 0.15, 0.5 * p);
    v.noise(1100, 260, 0.09, 0.22 * p * wet(o));
    v.tone(175 * k, 140 * k, 0.32, 0.16 * p, { t: 0.06, vib: [15, 40] });
  },
  wobble(v, o) { const k = low(o); v.tone(210 * k, 165 * k, 0.24, 0.11, { vib: [17, 45], attack: 0.03 }); v.noise(600, 300, 0.06, 0.04 * wet(o)); },
  drip(v) { const f = 700 + Math.random() * 500; v.tone(f, f * 1.7, 0.06, 0.1); },

  // 予告。攻撃ごとに音を変え、長さを予告時間に合わせる
  warn_chase(v, o) { v.metal(1250, 0.2, 0.1); v.metal(1250, 0.2, 0.1, o.dur * 0.35); v.metal(1500, 0.25, 0.13, o.dur * 0.7); },
  warn_slam(v, o) { v.tone(140, 620, o.dur, 0.16, { type: 'triangle', attack: 0.3, vib: [9, 14] }); v.noise(200, 1400, o.dur, 0.06, { attack: 0.5 }); },
  warn_scoop(v, o) { v.noise(1800, 3600, o.dur, 0.07, { type: 'bandpass', q: 5, attack: 0.4 }); [0, 0.33, 0.66].forEach(t => v.tone(520, 660, 0.12, 0.14, { t: t * o.dur, type: 'triangle' })); },
  warn_feint(v, o) { for (let t = 0; t < o.dur - 0.05; t += 0.075) v.metal(1250 + 260 * ((t / 0.075 | 0) % 2), 0.08, 0.075, t); },
  warn_feintHit(v, o) { v.tone(880, 880, 0.1, 0.16, { type: 'square' }); v.tone(1175, 1175, 0.18, 0.16, { t: 0.12, type: 'square' }); v.metal(1500, 0.25, 0.12, o.dur * 0.7); },

  strike_chase(v, o) { v.noise(500, 2600, 0.2, 0.3, { type: 'bandpass', q: 1.2, attack: 0.1 }); clink(v, o.dur * 2 / 3, 0.2); },
  strike_slam(v) { v.tone(1500, 260, 0.18, 0.24); v.noise(3000, 700, 0.18, 0.6, { type: 'bandpass', q: 1 }); },
  strike_scoop(v, o) {
    v.noise(380, 1500, o.dur * 0.5, 0.34, { type: 'bandpass', q: 1.4, attack: o.dur * 0.3 });
    v.noise(1500, 420, o.dur * 0.5, 0.34, { t: o.dur * 0.45, type: 'bandpass', q: 1.4, attack: 0.08 });
    v.noise(4200, 5200, o.dur * 0.85, 0.05, { type: 'bandpass', q: 9, attack: 0.2 });
    if (v.pan) { v.pan.setValueAtTime(-0.7 * o.dir, v.at); v.pan.linearRampToValueAtTime(0.7 * o.dir, v.at + o.dur); }
  },
  strike_feint(v) { v.noise(500, 1500, 0.12, 0.2, { type: 'bandpass', q: 1.2, attack: 0.05 }); v.tone(420, 640, 0.14, 0.12, { t: 0.15, type: 'triangle' }); },
  slam(v) { // 着地と衝撃波
    v.tone(130, 38, 0.42, 0.8, { attack: 0.002 });
    v.noise(2600, 160, 0.3, 0.45);
    clink(v, 0, 0.26);
    v.noise(300, 1300, 0.5, 0.16, { t: 0.05, type: 'bandpass', q: 1, attack: 0.1 });
  },

  hit(v, o) {
    const k = low(o);
    v.tone(320 * k, 62 * k, 0.24, 0.65, { attack: 0.002 });
    v.noise(2400, 280, 0.2, 0.42 * Math.min(1.7, wet(o)));
    v.tone(200 * k, 130 * k, 0.42, 0.2, { t: 0.08, vib: [13, 60] });
    if (o.metal) v.metal(1650, 0.3, 0.13);
  },
  launch(v, o) { const k = low(o); v.tone(170 * k, 820 * k, 0.34, 0.3, { t: 0.05, vib: [20, 60] }); },
  dodge(v) { v.tone(988, 988, 0.12, 0.13, { type: 'triangle' }); v.tone(1319, 1319, 0.26, 0.13, { t: 0.07, type: 'triangle' }); },

  collapse(v) {
    v.tone(300, 40, 0.7, 0.7, { vib: [11, 40] });
    v.noise(1800, 180, 0.55, 0.5);
    v.tone(150, 70, 0.8, 0.25, { t: 0.18, vib: [8, 45] });
    for (let i = 0; i < 9; i++) { const f = 160 + Math.random() * 260; v.tone(f, f * 2, 0.08, 0.13, { t: 0.3 + i * 0.09 + Math.random() * 0.05 }); } // 泡
    v.noise(2600, 4600, T.scoop - T.low, 0.12, { t: T.low, type: 'bandpass', q: 6, attack: 0.1 }); // 皿をこする
    v.metal(1900, 0.35, 0.1, T.scoop);
    v.noise(500, 2800, 0.45, 0.3, { t: T.hold, type: 'bandpass', q: 4, attack: 0.25 }); // すする
    v.tone(240, 900, 0.4, 0.16, { t: T.hold + 0.05, vib: [24, 70], attack: 0.15 });
  },
  clear(v) { // 逃げ切り
    [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36], [880, 0.6], [1047, 0.76]].forEach(([f, t], i) => v.tone(f, f, i === 5 ? 1 : 0.24, 0.17, { t, type: 'triangle' }));
    [523, 659, 784].forEach(f => v.tone(f, f, 1, 0.08, { t: 0.76 }));
    v.metal(2093, 0.8, 0.06, 0.76);
  },
  over(v) { [[523, 494], [440, 415], [349, 330], [262, 196]].forEach(([a, b], i) => v.tone(a, b, i === 3 ? 0.9 : 0.26, 0.2, { t: i * 0.2, type: 'triangle', vib: [6, i === 3 ? 7 : 2] })); },
};
// スプーンが陶器に当たる音
function clink(v, t, gain) { v.metal(1900, 0.32, gain * 0.6, t); v.tone(3150, 3120, 0.12, gain * 0.5, { t, attack: 0.001 }); v.noise(5000, 1500, 0.04, gain, { t }); }

export const SOUND_NAMES = Object.keys(SOUNDS);
const KEY = 'pudding-muted';
// 出力の最終段。0.7 までは素通し、それ以上はなだらかに丸め、0.98 を超えない（入力 2 倍まで対応）
const CLIP = Float32Array.from({ length: 2049 }, (_, i) => {
  const x = (i / 1024 - 1) * 2, a = Math.abs(x);
  return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
});

export class Sound {
  // ctx を渡すと、その中で鳴らす（テストの OfflineAudioContext 用）
  constructor(ctx = null) {
    this.ctx = null; this.active = 0; this.last = {}; this.long = [];
    this.muted = false;
    try { this.muted = localStorage.getItem(KEY) === '1'; } catch { /* 保存できない環境では毎回オン */ }
    this.offline = !!ctx;
    if (ctx) { this.muted = false; this.build(ctx); }
  }
  build(ctx) {
    this.ctx = ctx;
    const rate = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, rate, rate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

    // 発音 → bus →（そのまま＋短い残響）→ リミッター → 音量 → 上限を守る → 消音
    this.bus = ctx.createGain();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -5; limit.knee.value = 4; limit.ratio.value = 14; limit.attack.value = 0.002; limit.release.value = 0.12;
    const len = Math.floor(rate * 0.5), ir = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4; }
    const room = ctx.createConvolver(), send = ctx.createGain();
    room.buffer = ir; send.gain.value = S.reverb;
    this.bus.connect(limit);
    this.bus.connect(send).connect(room).connect(limit);
    const level = ctx.createGain(), clip = ctx.createWaveShaper();
    level.gain.value = S.volume / 2; // CLIP の入力が 2 倍までなので半分にして渡す
    clip.curve = CLIP;
    limit.connect(level).connect(clip).connect(this.master).connect(ctx.destination);
  }
  // 音の装置の準備。0.5秒ほど画面が止まることがあるので、スタート画面のうちに済ませる（ここではまだ鳴らせない）
  prepare() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (C) this.build(new C());
  }
  // ブラウザの決まりで、ボタンやキーの操作から呼ばないと音が出ない。失敗してもゲームは続ける
  async unlock() {
    try {
      this.prepare();
      if (this.ctx && this.ctx.state !== 'running') await this.ctx.resume();
    } catch (e) { console.warn('効果音を使えません', e); }
  }
  // 一時停止。鳴りかけの音も止まり、再開すると続きから鳴る
  suspend() { this.ctx?.suspend().catch(() => {}); }
  setMuted(v) {
    this.muted = v;
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* 保存できなくても続ける */ }
    if (this.ctx) this.master.gain.setTargetAtTime(v ? 0 : 1, this.ctx.currentTime, 0.015);
  }
  play(name, o = {}) {
    // 止まっている間に予約すると、再開時に一斉に鳴ってしまう
    if (!this.ctx || !(this.offline || this.ctx.state === 'running') || this.active > S.voices) return;
    const now = this.ctx.currentTime, gap = S.gap[name];
    if (gap && now - (this.last[name] ?? -9) < gap) return;
    this.last[name] = now;
    const v = new Voice(this, now + (o.delay || 0), Math.max(-0.8, Math.min(0.8, o.pan || 0)), S.gain[name] ?? 1);
    SOUNDS[name](v, o);
    if (o.dur) { this.long = this.long.filter(q => q.left > 0); this.long.push(v); }
  }
  // 予告や横切りなどの長い音を、途中で切る
  cut() {
    if (this.ctx) for (const v of this.long) { v.out.gain.cancelScheduledValues(this.ctx.currentTime); v.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); }
    this.long = [];
  }
}
