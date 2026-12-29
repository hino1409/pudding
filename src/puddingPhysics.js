import { CFG } from './config.js';
import { HEIGHT as H, smoothNormals } from './puddingShape.js';

const P = CFG.physics, EPS = 5e-4;
const clamp = (v, a) => Math.max(-a, Math.min(a, v));
const soft = (v, max) => max * Math.tanh(v / max); // 上限へなめらかに近づける

// kk,cc：HPの段階による硬さと減衰の倍率
function spring(s, target, c, dt, kk, cc) {
  s.v += (c.k * kk * (target - s.p) - c.c * cc * s.v) * dt;
  s.p += s.v * dt;
}

// 弾性の揺れ。必ず元に戻る変形だけを扱い、戻らない変形は PuddingDamage の静止形(rest)が持つ
export class PuddingPhysics {
  constructor(damage) {
    this.damage = damage;
    this.parts = [damage.custard, damage.caramel];
    // x,z:慣性の傾き　y:伸縮　tx,tz:旋回の外側方向　dent:被弾のへこみ
    this.x = {}; this.z = {}; this.y = {}; this.tx = {}; this.tz = {}; this.dent = {};
    this.all = [this.x, this.z, this.y, this.tx, this.tz, this.dent];
    this.reset();
  }
  reset() {
    for (const s of this.all) s.p = s.v = 0;
    this.hx = 0; this.hz = 1;
    this.boost = 0; // 被弾の直後だけ、変形の上限を広げる
    this.dirty = true;
    this.flush();
  }
  hit(dx, dz) {
    const l = Math.hypot(dx, dz);
    this.hx = l > 0.01 ? dx / l : 0;
    this.hz = l > 0.01 ? dz / l : 1;
    this.dent.v += P.dent.kick;
    this.y.p = -0.6; this.y.v = 0; // ぺしゃんこから跳ね返る
    this.boost = 1;
    this.dirty = true; // 止まっている間も、つぶれた形を見せる
  }
  update(dt, m) {
    const { lean: L, bounce: B, turn: T } = P, { k: kk, c: cc } = this.damage.now;
    this.x.v -= clamp(m.ax * dt, 7) * L.impulse;
    this.z.v -= clamp(m.az * dt, 7) * L.impulse;
    spring(this.x, -m.vx * L.vel, L, dt, kk, cc);
    spring(this.z, -m.vz * L.vel, L, dt, kk, cc);
    // 左右の旋回は符号つき。外側へたわみ、外側が沈む
    const s2 = m.vx * m.vx + m.vz * m.vz;
    let tx = 0, tz = 0;
    if (s2 > 1) {
      const turn = ((m.vx - m.ax * dt) * m.vz - (m.vz - m.az * dt) * m.vx) / s2 / dt;
      const k = clamp(turn * T.gain, T.max) / Math.sqrt(s2);
      tx = -m.vz * k; tz = m.vx * k;
    }
    spring(this.tx, tx, T, dt, kk, cc);
    spring(this.tz, tz, T, dt, kk, cc);
    if (m.jumped) this.y.v += B.jump;
    if (m.impact) this.y.v = -m.impact * B.land;
    spring(this.y, m.air ? Math.abs(m.vy) * B.air : 0, B, dt, kk, cc);
    spring(this.dent, 0, P.dent, dt, kk, cc);
    this.boost = Math.max(0, this.boost - dt / 0.9);
    let energy = 0;
    for (let i = 0; i < this.all.length; i++) energy += Math.abs(this.all[i].p);
    if (energy > EPS) this.dirty = true;
  }
  flush() {
    if (this.damage.rebuild()) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    const amp = this.damage.now.amp;
    const s = soft(this.y.p, Math.min(0.5, P.bounce.max * amp * (1 + 1.6 * this.boost))), sy = 1 + s, side = 1 / Math.sqrt(sy);
    const lx = soft(this.x.p, P.lean.max * amp), lz = soft(this.z.p, P.lean.max * amp);
    const tx = soft(this.tx.p, P.turn.max * amp), tz = soft(this.tz.p, P.turn.max * amp);
    const d = soft(this.dent.p, P.dent.max), { hx, hz } = this;
    for (const { geo, rest: base } of this.parts) {
      const pos = geo.attributes.position, out = pos.array;
      for (let i = 0; i < base.length; i += 3) {
        const x = base[i], y = base[i + 1], z = base[i + 2], h = y / H;
        const r = side * (1 - s * 0.5 * Math.sin(Math.PI * h));
        const c = x * hx + z * hz, q = c > 0 ? c * c * (0.3 + 0.7 * h) * d : 0;
        out[i] = x * r + (lx - tx * 0.6) * h * h - hx * q;
        out[i + 1] = y * sy + (x * tx + z * tz) * h - q * h * 0.6;
        out[i + 2] = z * r + (lz - tz * 0.6) * h * h - hz * q;
      }
      pos.needsUpdate = true;
      smoothNormals(geo);
    }
  }
}
