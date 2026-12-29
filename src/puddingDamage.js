import { CFG } from './config.js';
import { HEIGHT, CARAMEL_SEG, SIDE, TOP, offsetPoint } from './puddingShape.js';

// 永続的な損傷。ここで「崩れた静止形」を作り、puddingPhysics がその上に弾性の揺れを足す
const D = CFG.damage;
const BLEND = ['k', 'c', 'amp', 'melt', 'tilt', 'flow', 'reach', 'control', 'sway'];
const CAP = 0.5;       // カラメルのふたの下端（輪郭上の位置 s）
const FULL = CAP - 0.02; // 皿まで流れ落ちる長さ
const TAU = Math.PI * 2;
const smooth = t => t * t * (3 - 2 * t);
const wave = (phi, h) => 0.6 * Math.sin(3 * phi + 1.3 + 2 * h) + 0.4 * Math.sin(5 * phi - 3 * h + 0.5);

export const stageOf = hp => {
  const i = CFG.stages.findIndex(s => hp >= s.min);
  return i < 0 ? CFG.stages.length - 1 : i;
};

export class PuddingDamage {
  constructor(custard, caramel) {
    this.custard = { geo: custard, base: custard.attributes.position.array.slice(), rest: custard.attributes.position.array.slice() };
    this.caramel = { geo: caramel, base: caramel.attributes.position.array.slice(), rest: caramel.attributes.position.array.slice() };
    this.now = {};
    this.p = { r: 0, y: 0 };
    this.o = [0, 0, 0];
    this.reset();
  }
  reset() {
    this.stage = 0;
    Object.assign(this.now, CFG.stages[0]);
    this.dents = [];
    this.push = { x: 0, z: 0 };   // 被弾の蓄積による傾きの向き
    this.dir = { x: 0, z: 1 };
    this.tilt = { x: 0, z: 0 };
    this.surge = 0;               // 衝撃で一時的にカラメルが速く流れる
    this.crush = 0;
    this.clock = 0;
    this.sway = { x: 0, z: 0 };
    this.dropTimer = 0;
    this.drips = Array.from({ length: 11 }, (_, i) => {
      const a = Math.sin(i * 12.9 + 4) * 0.5 + 0.5, b = Math.sin(i * 7.3 + 1) * 0.5 + 0.5;
      return { phi: (i + a * 0.6) / 11 * TAU, w: 0.11 + b * 0.12, len: FULL * (0.03 + a * 0.09), rate: 0.35 + b * 0.9, cap: 0.5 + a * 0.5, stop: i % 3 === 1 ? 0.45 + a * 0.4 : 1 };
    });
    this.touch();
  }
  touch() { this.changed = this.wet = true; }

  setHp(hp) { this.stage = stageOf(hp); }
  // dx,dz：当たった側の向き（正規化済み）。top：真上からの被弾
  hit(dx, dz, top) {
    const same = this.dents.find(d => d.x * dx + d.z * dz > D.merge && Math.abs(d.h - (top ? 0.95 : 0.7)) < 0.3);
    if (same) {
      same.goal += D.dent;
      const x = same.x * 2 + dx, z = same.z * 2 + dz, l = Math.hypot(x, z);
      same.x = x / l; same.z = z / l;
    } else this.dents.push({ x: dx, z: dz, h: top ? 0.95 : 0.7, depth: 0, goal: D.dent });
    this.push.x -= dx * D.tiltPerHit;
    this.push.z -= dz * D.tiltPerHit;
    const l = Math.hypot(this.push.x, this.push.z);
    if (l > 0.01) { this.dir.x = this.push.x / l; this.dir.z = this.push.z / l; }
    this.surge = Math.min(1.5, this.surge + 1);
  }
  shock(v) { this.surge = Math.min(1.5, this.surge + v); }

  // leanX,leanZ：弾性の傾き。皿に落ちる滴の角度を emit へ渡す
  update(dt, leanX, leanZ, grounded, emit) {
    const goal = CFG.stages[this.stage], n = this.now, k = 1 - Math.exp(-4 * dt);
    let moved = 0;
    for (const key of BLEND) { const d = (goal[key] - n[key]) * k; n[key] += d; moved += Math.abs(d); }
    this.clock += dt;

    const l = Math.hypot(this.push.x, this.push.z), mag = Math.min(D.tiltMax, n.tilt + l * 0.6);
    const tx = (this.dir.x * mag - this.tilt.x) * k, tz = (this.dir.z * mag - this.tilt.z) * k;
    this.tilt.x += tx; this.tilt.z += tz;
    moved += Math.abs(tx) + Math.abs(tz);
    for (const d of this.dents) { const g = (d.goal - d.depth) * (1 - Math.exp(-14 * dt)); d.depth += g; moved += g; }

    // ふらつき：傾いた側へゆっくり寄っていく。揺れの向きと一致させ、目で見て読めるようにする
    const a = 0.55 + 0.45 * Math.sin(this.clock * 1.9), b = 0.6 * Math.sin(this.clock * 1.27);
    this.sway.x = this.dir.x * a - this.dir.z * b;
    this.sway.z = this.dir.z * a + this.dir.x * b;

    // 側面のカラメル：傾きの下側と、衝撃の直後ほど速く流れる
    this.surge = Math.max(0, this.surge - dt * 1.2);
    const gx = this.tilt.x + leanX, gz = this.tilt.z + leanZ;
    let flowed = 0;
    for (const d of this.drips) {
      const down = Math.max(0, gx * Math.sin(d.phi) + gz * Math.cos(d.phi));
      const max = FULL * Math.min(1, n.reach * (n.reach > 0.9 ? d.stop : d.cap));
      const v = (n.flow + this.surge * 0.12 + down * 0.35) * d.rate * dt;
      if (d.len < max) { const s = Math.min(v, max - d.len); d.len += s; flowed += s; }
    }
    if (moved > 1e-4) this.changed = true;
    if (flowed > 1e-6) this.wet = true;

    const rate = goal.drops * (1 + this.surge);
    if (rate && grounded && !this.crush) {
      this.dropTimer += dt * rate;
      while (this.dropTimer > 1) {
        this.dropTimer--;
        const ready = this.drips.filter(d => d.len > FULL * 0.97);
        if (ready.length) emit(ready[Math.random() * ready.length | 0].phi);
      }
    }
  }
  setCrush(v) {
    if (v !== this.crush) this.touch();
    this.crush = v;
    if (v) for (const d of this.drips) { d.len = Math.min(FULL, d.len + 0.012); }
  }

  edge(phi) {
    let len = 0.02 + 0.008 * Math.sin(phi * 4 + 1);
    for (const d of this.drips) {
      let a = Math.abs(phi - d.phi); if (a > Math.PI) a = TAU - a;
      const q = a / (d.w * (1 + 0.9 * this.crush)); // つぶれるとカラメルも広がる
      // 根元は広く、先は細い
      if (q < 3) len = Math.max(len, d.len * (0.8 * Math.exp(-((q * 1.4) ** 4)) + 0.2 * Math.exp(-q * q)));
    }
    return CAP - len;
  }
  // カラメルのふた。下端を角度ごとに伸ばし、垂れた滴の形にする
  pour() {
    const { base } = this.caramel, n = SIDE + TOP, p = this.p;
    for (let i = 0; i <= CARAMEL_SEG; i++) {
      const phi = i / CARAMEL_SEG * TAU, sin = Math.sin(phi), cos = Math.cos(phi), e = this.edge(phi % TAU);
      for (let j = 0; j < n; j++) {
        const u = j / SIDE;
        const s = j < SIDE ? e + (0.6 - e) * u ** 1.5 : 0.6 + 0.4 * (j - SIDE) / (TOP - 1);
        const t = Math.min(1, (s - e) / 0.035), bulb = Math.exp(-(((s - e) / 0.045 - 1) ** 2));
        offsetPoint(s, -0.012 + 0.04 * Math.sqrt(t) + 0.016 * bulb, p);
        const k = (i * n + j) * 3, r = j === n - 1 ? 0 : p.r;
        base[k] = r * sin; base[k + 1] = Math.max(0.004, p.y); base[k + 2] = r * cos;
      }
    }
  }
  // 静止形の1点。水平方向は正の倍率だけを掛けるので、断面が裏返らない
  bend(x, y, z) {
    const r = Math.hypot(x, z), h = Math.min(1, y / HEIGHT), n = this.now, m = n.melt, q = this.crush, o = this.o;
    const phi = Math.atan2(x, z), rim = smooth(Math.min(1, r / 0.6));
    let sum = 0;
    if (r > 1e-4) for (const d of this.dents) {
      const c = (x * d.x + z * d.z) / r, v = (h - d.h) / 0.26;
      sum += d.depth * Math.exp((c - 1) / 0.2 - v * v);
    }
    const dent = D.dentMax * Math.tanh(sum / D.dentMax) * rim, w = wave(phi, h) * rim, low = (1 - h) * (1 - h);
    const f = (1 - dent) * (1 + m * (0.2 * low + 0.06 * w * h)) * (1 + q * (0.75 - 0.35 * h + 0.13 * w));
    const sag = 0.1 * m * h ** 4 * (1 - rim * 0.8);
    const { x: tx, z: tz } = this.tilt, keep = 1 - 0.8 * q;
    const px = x * f, pz = z * f;
    o[0] = px + tx * h * h * keep;
    o[1] = (y * (1 - 0.16 * m - 0.4 * dent * h) - sag * HEIGHT - (px * tx + pz * tz) * h * 0.45) * (1 - 0.78 * q) + q * 0.05 * w * h;
    o[2] = pz + tz * h * h * keep;
    return o;
  }
  // 変化があったときだけ静止形を作り直す。作り直したら true
  rebuild() {
    if (!this.changed && !this.wet) return false;
    // カラメルが垂れるだけの時はゆっくりなので、2回に1回だけ作り直す
    if (!this.changed && (this.turn = !this.turn)) return false;
    if (this.wet) this.pour();
    for (const part of this.changed ? [this.custard, this.caramel] : [this.caramel]) {
      const { base, rest } = part;
      for (let i = 0; i < base.length; i += 3) {
        const o = this.bend(base[i], base[i + 1], base[i + 2]);
        rest[i] = o[0]; rest[i + 1] = o[1]; rest[i + 2] = o[2];
      }
    }
    this.changed = this.wet = false;
    return true;
  }
}
