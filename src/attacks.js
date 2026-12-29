import { CFG } from './config.js';

const S = CFG.spoon, A = CFG.attacks, L = A.slam, C = A.scoop, F = A.feint;
const smooth = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
// すくいの高さ。皿の縁をまたぐ所だけ持ち上げる
const sweepY = x => 0.01 + 0.5 * smooth((Math.abs(x) - 7.4) / 1.6);

// 攻撃を追加するときは、同じ形のオブジェクトをここに足して CFG.attacks の order と weight に書く
// marker：予告の形（drop＝その場、slam＝その場＋衝撃波、lane＝横一列）
// strike は当たり判定が有効なら true。衝撃波は ai.wave に半径を入れる
const chase = {
  telegraph: S.telegraph, duration: S.attack, recovery: S.recovery,
  marker: 'drop', shake: 0.15,
  hint: '中心を範囲の外へ！（赤：スプーン／橙：柄）',
  // 準備ができたら true
  approach(ai, dt, player, elapsed) {
    const p = ai.pos, dx = player.pos.x - p.x, dz = player.pos.z - p.z, d = Math.hypot(dx, dz);
    const step = Math.min(d, Math.min(S.maxSpeed, S.speed + elapsed * S.speedUp) * dt);
    if (d > 0) { p.x += dx / d * step; p.z += dz / d * step; }
    p.y += (S.hover - p.y) * (1 - Math.exp(-4 * dt));
    return (d < S.range + (ai.others.length ? CFG.second.apart : 0) && ai.t > 0.5) || ai.t > S.chaseLimit;
  },
  aim(ai, player) {
    ai.target.set(player.pos.x, 0, player.pos.z);
  },
  windup(ai, k) {
    ai.goal.set(ai.target.x, S.hover + 1.2, ai.target.z);
    ai.pos.lerpVectors(ai.from, ai.goal, k);
  },
  // 前2/3で振り下ろし、残りは皿を押さえる。true の間は当たり判定が有効
  strike(ai, k) {
    const d = Math.min(1, k * 1.5);
    ai.pos.lerpVectors(ai.from, ai.target, d * d);
    return true;
  },
};

// 真上へ高く構え、まっすぐ落とす。着地で衝撃波が広がる
const slam = {
  ...chase,
  telegraph: L.telegraph, duration: L.fall + (L.waveTo - L.waveFrom) / L.waveSpeed, recovery: L.recovery,
  marker: 'slam', shake: 0.35,
  hint: '範囲の外へ出て、着地に合わせてジャンプ！（青：衝撃波）',
  windup(ai, k, player) {
    if (k < L.track) this.aim(ai, player);
    ai.goal.set(ai.target.x, L.rise, ai.target.z);
    ai.pos.lerpVectors(ai.from, ai.goal, smooth(k / 0.8));
  },
  strike(ai, k) {
    const t = k * this.duration, d = Math.min(1, t / L.fall);
    ai.pos.lerpVectors(ai.from, ai.target, d * d);
    ai.wave = t > L.fall ? L.waveFrom + (t - L.fall) * L.waveSpeed : 0;
    return t < L.fall + 0.08;
  },
};

// プリンから遠い側の皿の外に構え、低く横切る
const scoop = {
  telegraph: C.telegraph, duration: C.x * 2 / C.speed, recovery: C.recovery,
  marker: 'lane', shake: 0.05,
  hint: 'ジャンプで飛び越えろ！（青：跳べる／橙：跳べない）',
  begin(ai, player) { ai.dir = player.pos.x > 0 ? 1 : -1; },
  approach(ai, dt, player) {
    ai.goal.set(-ai.dir * C.x, 1.6, player.pos.z);
    ai.pos.lerp(ai.goal, 1 - Math.exp(-6 * dt));
    return ai.pos.distanceTo(ai.goal) < 0.5 || ai.t > 1.5;
  },
  aim(ai, player) { ai.target.set(0, 0, player.pos.z); },
  windup(ai, k, player) {
    if (k < C.track) this.aim(ai, player);
    ai.goal.set(-ai.dir * C.x, sweepY(C.x), ai.target.z);
    ai.pos.lerpVectors(ai.from, ai.goal, smooth(k / 0.8));
    ai.roll = ai.dir * 0.25 * k;
  },
  strike(ai, k) {
    const x = ai.dir * C.x * (2 * k - 1);
    ai.pos.set(x, sweepY(x), ai.target.z);
    ai.roll = -ai.dir * 0.25;
    return x * ai.dir < C.lift;
  },
  hit(ai, player) { player.launch(ai.dir * C.push, C.up, 0); },
};

// 追尾と同じ構えから途中で止め、狙い直して本命を落とす。構えの震えが見分ける手がかり
const feint = {
  ...chase,
  telegraph: F.telegraph, duration: F.fake, next: 'feintHit',
  windup(ai, k) { chase.windup(ai, k); ai.roll = Math.sin(ai.t * 38) * 0.14; },
  strike(ai, k) {
    ai.pos.y = ai.from.y - 2 * Math.sin(Math.PI * k);
    ai.roll = 0;
    return false;
  },
};
const feintHit = { ...chase, telegraph: F.again, hint: 'フェイント！ もう一度よけろ！' };

export const ATTACKS = { chase, slam, scoop, feint, feintHit };
for (const [name, a] of Object.entries(ATTACKS)) a.name = name; // 効果音の名前にも使う
