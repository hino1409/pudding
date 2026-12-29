import * as THREE from 'three';
import { CFG } from './config.js';
import { ATTACKS } from './attacks.js';

const A = CFG.attacks, TWO = CFG.second;

export class SpoonAI {
  // home：待機する場所　skip：最初に全種類を見せる順番を飛ばす
  constructor(spoon, home = [0, 5, -7], skip = false) {
    this.home = new THREE.Vector3(...home);
    this.skip = skip;
    this.others = []; // 同時に戦っている他のスプーン
    this.spoon = spoon;
    this.pos = spoon.mesh.position;
    this.target = new THREE.Vector3();
    this.goal = new THREE.Vector3();
    this.from = new THREE.Vector3();
    this.result = { active: false, ended: false, wave: 0 };
    this.reset();
  }
  reset() {
    this.pos.copy(this.home);
    this.attack = ATTACKS.chase;
    this.others = [];
    this.repeat = this.roll = 0;
    this.count = this.skip ? A.order.length : 0;
    this.last = this.force = '';
    this.dir = 1;
    this.spoon.tilt(0);
    this.spoon.warn(null);
    this.spoon.showWave(null, 0);
    this.set('idle');
  }
  // 最初は決まった順で全種類を見せ、その後は重みつきの抽選
  pick() {
    let name = this.force || A.order[this.count];
    if (!name) {
      const pool = A.order.filter(n => n !== this.last || this.repeat < 2);
      let r = Math.random() * pool.reduce((s, n) => s + A.weight[n], 0);
      name = pool.find(n => (r -= A.weight[n]) < 0) || pool[0];
    }
    this.count++;
    this.repeat = name === this.last ? this.repeat + 1 : 1;
    this.last = name;
    return ATTACKS[name];
  }
  // プリンのそばの、画面に映る所へ上から降りてくる。攻撃はしない
  enter(player) {
    this.reset();
    const { x, z } = player.pos;
    this.goal.set(x + (x > 0 ? -3 : 3), 2.4, z - 1.5);
    this.pos.copy(this.goal).setY(14);
    this.set('enter');
  }
  // 攻撃 a の予告を始めて t 秒たった時点から見て、当たり始めと当たり終わりまでの秒数
  window(a, t = 0) {
    const n = ATTACKS[a.next], s = a.telegraph - t + (n ? a.duration + n.telegraph : 0);
    return [s, s + (n || a).duration];
  }
  // いま出している攻撃の [当たり始め, 当たり終わり] までの秒数。攻撃中でなければ null
  danger() {
    const a = this.attack;
    if (this.state === 'telegraph') return this.window(a, this.t);
    if (this.state !== 'attack') return null;
    return a.next ? this.window(a, a.telegraph + this.t) : [0, a.duration - this.t];
  }
  // 他のスプーンの攻撃と十分に間があくか。あかなければ予告を始めずに待つ
  clear() {
    const [s, e] = this.window(this.attack);
    return this.others.every(o => { const d = o.danger(); return !d || s >= d[1] + TWO.gap || e + TWO.gap <= d[0]; });
  }
  // 近づく間、他のスプーンとぶつからないように離れる
  spread(dt) {
    for (const { pos: q } of this.others) {
      const dx = this.pos.x - q.x, dz = this.pos.z - q.z, d = Math.hypot(dx, dz);
      if (d < TWO.apart) this.pos.x += (dx < 0 ? -1 : 1) * Math.min(TWO.apart - d, 9 * dt);
    }
  }
  // 狙いを定めて予告を始める
  threaten(player) {
    this.attack.aim(this, player);
    this.spoon.warn(this.target, 0, this.attack.marker, this.dir);
    this.set('telegraph');
  }
  set(state) {
    this.state = state;
    this.t = this.wave = 0;
    this.from.copy(this.pos);
  }
  get hint() { return this.state === 'telegraph' || this.state === 'attack' ? this.attack.hint : ''; }
  update(dt, player, elapsed) {
    this.t += dt;
    const a = this.attack;
    const out = this.result;
    out.active = out.ended = false;
    const z = this.spoon.mesh.rotation.z;
    this.spoon.tilt(z + (this.roll - z) * (1 - Math.exp(-18 * dt)));
    switch (this.state) {
      case 'enter': {
        const k = Math.min(1, this.t / TWO.enter), d = 1 - (1 - Math.min(1, k * 1.8)) ** 3;
        this.pos.lerpVectors(this.from, this.goal, d);
        this.roll = Math.sin(k * 14) * 0.2 * (1 - k);
        if (k === 1) { this.roll = 0; this.set('idle'); }
        break;
      }
      case 'idle':
        if (this.t > 0.8) {
          this.attack = this.pick();
          this.set('approach');
          this.attack.begin?.(this, player);
        }
        break;
      case 'approach':
        if (a.approach(this, dt, player, elapsed) && this.clear()) this.threaten(player);
        else this.spread(dt);
        break;
      case 'telegraph': {
        const k = Math.min(1, this.t / a.telegraph);
        a.windup(this, k, player);
        this.spoon.warn(this.target, k, a.marker, this.dir);
        if (k === 1) this.set('attack');
        break;
      }
      case 'attack': {
        const k = Math.min(1, this.t / a.duration);
        out.active = a.strike(this, k);
        if (k === 1) {
          this.roll = 0;
          if (a.next) { this.attack = ATTACKS[a.next]; this.threaten(player); }
          else { out.ended = true; this.spoon.warn(null); this.set('recovery'); }
        }
        break;
      }
      case 'recovery':
        if (this.t > a.recovery * (this.others.length ? TWO.recovery : 1)) this.set('return');
        break;
      case 'return': {
        const k = Math.min(1, this.t / CFG.spoon.back);
        this.pos.lerpVectors(this.from, this.home, k);
        if (k === 1) this.set('idle');
      }
    }
    out.wave = this.wave;
    this.spoon.showWave(this.target, this.wave);
    return out;
  }
}
