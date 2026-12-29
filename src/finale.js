import * as THREE from 'three';
import { CFG } from './config.js';

const T = CFG.finale, SIZE = CFG.player.size, ROOM = CFG.plateRadius - 0.2 - 2.4 * SIZE;
const span = (t, a, b) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

// HP0の演出：つぶれる → カラメルが広がる → スプーンがすくって持ち去る
export class Finale {
  constructor(player, spoon, caramel) {
    this.player = player; this.spoon = spoon; this.caramel = caramel;
    this.center = new THREE.Vector3();
    this.from = new THREE.Vector3();
    this.origin = new THREE.Vector3();
  }
  start() {
    this.t = this.ring = 0;
    this.fall = this.player.pos.y;
    this.origin.copy(this.player.pos).setY(0);
    // 縁に埋まらないよう、つぶれながら広がれる所まで内側へ滑らせる
    this.center.copy(this.origin).clampLength(0, ROOM);
    this.from.copy(this.spoon.mesh.position);
    this.caramel.splash(this.player.pos, 0, 0, 34);
  }
  // 演出が終わったら true
  update(dt) {
    const t = this.t += dt, { x, z } = this.center, p = this.player, s = this.spoon.mesh;
    // つぶれて一度はね返り、落ち着く
    const squash = Math.min(1.08, 1 - Math.exp(-7 * t) * Math.cos(11 * t));
    p.collapse(dt, squash);

    // カラメルの輪が外へ広がる
    for (this.ring += dt * 90; this.ring > 1; this.ring--) {
      if (t > 1.3) continue;
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * (0.9 + 1.9 * span(t, 0, 1.2));
      this.caramel.pour(x + Math.sin(a) * r, z + Math.cos(a) * r, 0.35 + Math.random() * 0.25, 0.5);
    }

    this.spoon.tilt(s.rotation.z * 0.9);
    // スプーン：離れる → 奥で低く構える → 手前へすくう → 持ち上げる
    const back = z - 3.4;
    if (t < T.crush) s.position.copy(this.from);
    else if (t < T.away) {
      const k = span(t, T.crush, T.away);
      s.position.set(this.from.x + (x - this.from.x) * k, this.from.y + (2 - this.from.y) * k, this.from.z + (back - this.from.z) * k);
    } else {
      const up = span(t, T.hold, T.end) ** 1.5;
      s.position.set(x, 2 - 1.95 * span(t, T.away, T.low) + up * 11, back + (z - back) * span(t, T.low, T.scoop) - up * 5);
    }
    const k = span(t, T.low + 0.15, T.scoop);
    p.mesh.scale.setScalar(SIZE + (0.58 - SIZE) * k); // スプーンに収まる大きさへ
    const y = Math.max(0, this.fall - 11 * t * t);
    const slide = span(t, 0, 0.45);
    if (t < T.scoop) p.pos.set(this.origin.x + (x - this.origin.x) * slide, y + 0.3 * k, this.origin.z + (z - this.origin.z) * slide);
    else p.pos.copy(s.position).setY(s.position.y + 0.25);
    return t >= T.end;
  }
  reset() { this.player.mesh.scale.setScalar(SIZE); }
}
