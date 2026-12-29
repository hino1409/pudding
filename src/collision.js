import { CFG } from './config.js';

const L = CFG.attacks.slam, WAVE_REACH = L.waveWidth + 0.5;
// 衝撃波が届く限界（プリンの中心で測る。予告の円と共用）
export const WAVE_LIMIT = L.waveTo + WAVE_REACH;
const H = CFG.hit, R = CFG.player.hitRadius, HEIGHT = 1.4;

// 水平は楕円（プリン半径ぶん拡大）、高さは minY〜maxY
export function hits(player, v) {
  const p = player.pos;
  if (p.y > v.maxY || p.y + HEIGHT < v.minY) return false;
  const dx = (p.x - v.x) / (v.rx + R), dz = (p.z - v.z) / (v.rz + R);
  return dx * dx + dz * dz <= 1;
}

export class SpoonHitbox {
  constructor() {
    this.bowl = { name: 'bowl', x: 0, z: 0, rx: H.bowlRx, rz: H.bowlRz, minY: 0, maxY: 0 };
    this.handle = { name: 'handle', x: 0, z: 0, rx: H.handleR, rz: H.handleR, minY: 0, maxY: 0 };
    this.reset();
  }
  reset() { this.touched = false; }
  // 1回の攻撃で最初に触れた瞬間だけ、当たった部位を返す
  contact(player, spoon) {
    if (this.touched) return null;
    const b = this.bowl, h = this.handle;
    b.x = h.x = spoon.x; b.z = spoon.z; b.minY = spoon.y; b.maxY = spoon.y + 0.5;
    const t = Math.max(0, Math.min(H.handleReach, (spoon.z - H.handleStart - player.pos.z) / H.handleLen));
    h.z = spoon.z - H.handleStart - H.handleLen * t;
    const y = spoon.y + 0.5 + 2.5 * t;
    h.minY = y - H.handleR; h.maxY = y + H.handleR;
    const part = hits(player, b) ? b : hits(player, h) ? h : null;
    if (part) this.touched = true;
    return part;
  }
  // 衝撃波。跳んでいれば当たらない
  waveContact(player, center, radius) {
    if (this.touched || player.pos.y > L.waveHeight) return false;
    const d = Math.hypot(player.pos.x - center.x, player.pos.z - center.z);
    return this.touched = Math.abs(d - radius) < WAVE_REACH;
  }
  // 攻撃終了。一度も触れていなければ回避成功
  finish() {
    const dodged = !this.touched;
    this.reset();
    return dodged;
  }
}
