import * as THREE from 'three';
import { CFG } from './config.js';
import { createStage } from './stage.js';
import { Player } from './player.js';
import { Spoon, spoonGeometry } from './spoon.js';
import { SpoonAI } from './spoonAI.js';
import { SpoonHitbox } from './collision.js';
import { ui } from './ui.js';
import { CaramelField } from './caramel.js';
import { Finale } from './finale.js';
import { Sound } from './sound.js';
import { Crumbs } from './crumbs.js';
import { Quality } from './quality.js';
import { dropShadow, thin } from './flat.js';
import { shareText, shareUrl } from './share.js';

const K = CFG.camera, HURT = CFG.hurt;
// 端末で「視差効果を減らす」を選んでいる人には、画面の揺れと寄りを出さない
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HALF = Math.tan(45 / 2 * Math.PI / 180) * Math.hypot(K.y, K.z); // 注目点の高さで映る、縦の片側

const pan = x => x / CFG.plateRadius * 0.6;

const RANKS = [[15000, '永遠の尊厳'], [10000, 'カラメルの覇者'], [6000, '不屈のプリン'], [3000, 'ぷるぷる初心者'], [0, '生まれたてプリン']];

export class Game {
  // slow：CPUだけで描いている（グラフィックの加速がオフ）
  constructor(renderer, slow = false) {
    this.renderer = renderer;
    this.slowView = slow;
    this.wake = () => {}; // 止めていた描画を再開する（main.js が決める）
    this.sound = new Sound();
    this.scene = createStage(renderer, slow);
    renderer.shadowMap.autoUpdate = false; // 影は render で2回に1回だけ描く
    this.quality = new Quality(renderer, slow);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
    this.focus = new THREE.Vector3();
    this.goal = new THREE.Vector3();
    this.caramel = new CaramelField(this.scene);
    this.caramel.onDrop = x => this.sound.play('drip', { pan: pan(x) });
    this.player = new Player(this.scene, this.caramel);
    this.crumbs = new Crumbs(this.scene);
    this.spoon = new Spoon(this.scene);
    const { color, home } = CFG.second, gold = new Spoon(this.scene, color, 0.012);
    this.finale = new Finale(this.player, this.spoon, this.caramel);
    this.zoom = 1;
    this.touch = false; // 指で遊んでいるか（main.js が決める）
    this.ai = new SpoonAI(this.spoon);
    this.hitbox = new SpoonHitbox();
    // スプーン1本ぶんの組。2本目は途中から on になる
    const unit = (spoon, ai, hitbox, on) => ({ spoon, ai, hitbox, on, heard: '', wave: 0 });
    this.units = [unit(this.spoon, this.ai, this.hitbox, true), unit(gold, new SpoonAI(gold, home, true), new SpoonHitbox(), false)];
    if (slow) this.lighten([this.spoon, gold]);
    this.toTitle();
  }
  // CPUだけで描く時：つやの二度塗りを省き、形を間引き、影は軽い方法で出す
  lighten(spoons) {
    this.scene.traverse(({ material: m }) => { if (m?.clearcoat) m.clearcoat = 0; });
    const { sun } = this.scene.userData, rough = spoonGeometry(20, 3, 4, 6);
    for (const s of spoons) dropShadow(s.body, sun, rough);
    for (const m of [...this.player.mesh.children]) {
      const geo = m.geometry;
      m.geometry = thin(geo, m.material === this.caramel.material ? 1 : 2, 2); // カラメルの垂れは細いので、横は間引かない
      dropShadow(m, sun, thin(geo, 4, 6));
    }
  }
  toTitle() {
    this.state = 'title';
    this.shake = this.freeze = this.slow = this.punch = 0;
    this.jumpHeld = false;
    this.guide(false);
    this.spoon.mesh.position.set(3, 1.5, -1);
    this.units[1].spoon.mesh.visible = false;
    ui.showHud(false);
    ui.show('プリンの尊厳', `食べられるくらいなら、揺れてでも逃げてやる。\n${CFG.goal}秒逃げ切ればクリア！\n移動：WASD／矢印　ジャンプ：Space　一時停止：Esc　消音：M\nスマホ：左半分をドラッグで移動、右半分タップでジャンプ${this.slowView ? '\n※ブラウザの「グラフィック アクセラレーション」がオフのため、簡単な表示で動かします。オンにすると、もっと軽くなめらかになります' : ''}`, 'START');
  }
  start() {
    this.sound.cut();
    ui.clearFx();
    this.quality.begin();
    this.lean = this.notice = 0;
    this.hudKey = '';
    this.finale.reset();
    this.caramel.reset();
    this.crumbs.reset();
    this.freeze = this.slow = this.punch = 0;
    this.jumpHeld = false;
    this.player.reset();
    this.units.forEach((u, i) => {
      u.ai.reset(); u.hitbox.reset();
      u.heard = ''; u.wave = 0;
      u.on = u.spoon.mesh.visible = i === 0;
    });
    this.killer = this.units[0];
    this.focus.set(0, 0, 0);
    this.time = this.dodges = this.shake = 0;
    this.state = 'playing';
    ui.hide();
    ui.showHud(true);
    ui.hud(this.player.hp, 0, 0);
    this.guide(true);
  }
  // START、RETRY、再開を兼ねる
  action() {
    this.wake();
    const ready = this.sound.unlock();
    if (this.state === 'paused') { this.state = 'playing'; ui.hide(); }
    else { this.start(); ready.then(() => this.sound.play('start')); }
  }
  guide(on) { this.guiding = on; ui.guide(on, this.touch); }
  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.sound.suspend();
    this.player.mesh.visible = true;
    ui.show('一時停止', 'Escでも再開できます', '再開する');
  }
  get score() { return Math.floor(this.time * 100) + this.dodges * 500; }

  update(dt, input) {
    if (this.freeze > 0 && (this.state === 'playing' || this.state === 'collapsing')) { // 被弾の瞬間だけ止める
      this.freeze -= dt;
      this.jumpHeld ||= input.jump; // 止まっている間に押したジャンプは、動き出してから効かせる
      return;
    }
    if (this.state === 'collapsing' || this.state === 'over') {
      this.caramel.update(dt);
      this.crumbs.update(dt);
      this.shake = Math.max(0, this.shake - dt);
      for (const u of this.units) if (u.on && u !== this.killer) u.spoon.mesh.position.y += 14 * dt; // 食べない方は退場
      if (this.state === 'collapsing' && this.finale.update(dt)) this.gameOver();
      return;
    }
    if (this.state === 'clearing' || this.state === 'clear') return this.celebrate(dt);
    if (this.state !== 'playing') return;
    if (this.jumpHeld) { input = { ...input, jump: true }; this.jumpHeld = false; }
    if (this.slow > 0) { this.slow -= dt; dt *= HURT.rate; }
    this.time += dt;
    if (this.guiding && this.time >= CFG.guide) this.guide(false);
    this.shake = Math.max(0, this.shake - dt);
    this.caramel.update(dt);
    this.crumbs.update(dt);
    this.player.update(dt, input);
    this.playerSounds();
    if (!this.units[1].on && this.time >= CFG.second.at) this.callSecond();
    for (const u of this.units) {
      if (u.on) this.attack(u, dt);
      if (this.player.hp === 0) return this.collapse();
    }
    if (this.time >= CFG.goal) return this.win();
    this.notice = Math.max(0, this.notice - dt);
    const next = this.next();
    for (const u of this.units) u.spoon.focus(!next || u === next ? 1 : CFG.second.dim);
    ui.warn(this.notice && !next ? 'スプーンがもう1本！' : next ? next.ai.hint : '');
  }
  callSecond() {
    const [a, b] = this.units;
    if (b.on) return;
    b.on = b.spoon.mesh.visible = true;
    b.ai.enter(this.player);
    b.ai.force = a.ai.force;
    a.ai.others = [b.ai];
    b.ai.others = [a.ai];
    this.notice = 2;
    this.sound.play('enter', { pan: 0.4 });
  }
  // 先に当たる方のスプーン。攻撃中のものがなければ null
  next() {
    let first = Infinity, unit = null;
    for (const u of this.units) {
      const d = u.on && u.ai.danger();
      if (d && d[0] < first) { first = d[0]; unit = u; }
    }
    return unit;
  }
  // スプーン1本ぶんの行動と当たり判定
  attack(u, dt) {
    const { ai, spoon, hitbox } = u, p = this.player, c = ai.target;
    const { active, ended, wave } = ai.update(dt, p, this.time);
    this.attackSounds(u, wave);
    if (active) {
      this.shake = Math.max(this.shake, ai.attack.shake);
      const part = hitbox.contact(p, spoon.mesh.position);
      if (part && p.safe === 0) {
        p.damage(CFG.spoon.damage, part.x - p.pos.x, part.z - p.pos.z);
        this.hurt(u, 1, true);
      }
    }
    if (wave && hitbox.waveContact(p, c, wave) && p.safe === 0) {
      p.damage(CFG.attacks.slam.waveDamage, c.x - p.pos.x, c.z - p.pos.z);
      this.hurt(u, 0.65, false);
    }
    if (ended && hitbox.finish()) { this.dodges++; this.sound.play('dodge'); }
  }
  playerSounds() {
    const { motion: m, physics: q, dmg, pos } = this.player, o = { stage: dmg.stage, pan: pan(pos.x) };
    if (m.jumped) this.sound.play('jump', o);
    if (m.impact > 1) this.sound.play('land', { ...o, power: Math.min(1, m.impact / 9) });
    // 急な切り返しや急停止で大きく傾いた瞬間
    const lean = Math.hypot(q.x.p, q.z.p);
    if (lean > 0.13 && this.lean <= 0.13 && pos.y === 0) this.sound.play('wobble', o);
    this.lean = lean;
  }
  attackSounds(u, wave) {
    const { state, attack: a, target, dir } = u.ai, now = state + a.name;
    if (now !== u.heard) {
      u.heard = now;
      const side = a.marker === 'lane' ? -dir * 0.7 : pan(target.x);
      if (state === 'telegraph') this.sound.play('warn_' + a.name, { dur: a.telegraph, pan: side });
      if (state === 'attack') this.sound.play('strike_' + (a.name === 'feintHit' ? 'chase' : a.name), { dur: a.duration, dir, pan: side });
    }
    if (wave && !u.wave) this.sound.play('slam', { pan: pan(target.x) });
    u.wave = wave;
  }
  // 被弾の演出と吹き飛び。power：強さ 0〜1
  hurt(u, power, metal) {
    const p = this.player, { ai } = u, { x, z } = p.away;
    this.killer = u;
    this.hitSounds(ai, metal);
    this.freeze = HURT.stop * power;
    this.slow = HURT.slow;
    this.punch = CALM ? 0 : power;
    this.shake = Math.max(this.shake, HURT.shake * power);
    this.crumbs.burst(p.pos, x, z, Math.round((HURT.crumbs + p.dmg.stage * 4) * power));
    ui.hurt(power);
    if (p.hp === 0) return;
    if (metal && ai.attack.hit) ai.attack.hit(ai, p);
    else p.launch(x * HURT.push * power, HURT.up * power, z * HURT.push * power);
  }
  hitSounds(ai, metal) {
    const o = { stage: this.player.dmg.stage, pan: pan(this.player.pos.x), metal };
    this.sound.play('hit', o);
    if (ai.attack.hit && metal) this.sound.play('launch', o);
  }
  // 逃げ切り。ここから先は被弾しない
  win() {
    this.state = 'clearing';
    this.guide(false);
    this.time = CFG.goal;
    this.won = this.freeze = this.slow = this.shake = this.player.safe = 0;
    for (const u of this.units) { u.spoon.warn(null); u.spoon.showWave(null, 0); }
    ui.warn('');
    ui.confetti();
    this.sound.cut();
    this.sound.play('clear');
  }
  // スプーンは退散し、プリンは跳ねて喜ぶ
  celebrate(dt) {
    this.won += dt;
    this.caramel.update(dt);
    this.crumbs.update(dt);
    for (const { spoon: { mesh } } of this.units) if (mesh.position.y < 30) mesh.position.y += 14 * dt;
    this.player.update(dt, { x: 0, z: 0, jump: this.won > 0.3 && this.won < CFG.win.hop });
    if (this.state === 'clear') return;
    this.playerSounds();
    if (this.won < CFG.win.end) return;
    this.state = 'clear';
    const { total, rank, link } = this.result(true);
    ui.show('クリア！', `プリンの尊厳は守られた\nスコア ${total}点\n残りHP ${this.player.hp}　回避 ${this.dodges}回\n称号「${rank}」`, 'もう一度', link);
  }
  // 一番上の称号は、逃げ切った時だけ
  result(won) {
    const total = this.score + (this.time >= 60 ? 3000 : 0);
    const rank = (won ? RANKS[0] : RANKS.slice(1).find(r => total >= r[0]))[1];
    const text = shareText({ won, time: this.time, hp: this.player.hp, dodges: this.dodges, total, rank });
    return { total, rank, link: shareUrl(text) };
  }
  // HP0：崩壊と捕食の演出。終わったら結果を出す
  collapse() {
    this.state = 'collapsing';
    this.guide(false);
    this.shake = 0.35;
    for (const u of this.units) { u.spoon.warn(null); u.spoon.showWave(null, 0); }
    this.finale.spoon = this.killer.spoon;
    ui.warn('');
    this.finale.start();
    this.sound.cut();
    this.sound.play('collapse', { pan: pan(this.player.pos.x) });
  }
  gameOver() {
    this.state = 'over';
    this.sound.play('over');
    this.shake = 0;
    const { total, rank, link } = this.result(false);
    ui.show('ゲームオーバー', `スコア ${total}点\n生存時間 ${this.time.toFixed(1)}秒　回避 ${this.dodges}回\n称号「${rank}」`, 'RETRY', link);
  }
  // 動作確認用（main.js の ?debug）
  debugHp(hp) {
    if (this.state !== 'playing') return;
    const p = this.player;
    if (hp >= p.hp) { p.dmg.reset(); p.physics.reset(); p.hp = CFG.maxHp; }
    const a = Math.random() * Math.PI * 2;
    while (p.hp > hp) p.damage(Math.min(CFG.spoon.damage, p.hp - hp), Math.sin(a), Math.cos(a));
  }
  resize(w, h) {
    this.quality.resize(w, h);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  render(dt) {
    this.player.physics.flush();
    this.caramel.flush();
    this.crumbs.flush();
    this.player.glow(dt);
    if (this.state !== 'title') {
      const { hp, dmg } = this.player, key = `${hp} ${dmg.stage} ${this.dodges} ${this.time.toFixed(1)}`;
      if (key !== this.hudKey) { // 文字の書き換えは画面全体の更新を招くので、変わった時だけ
        this.hudKey = key;
        ui.hud(hp, this.time, this.score, hp ? CFG.stages[dmg.stage].name : '崩壊');
      }
    }
    const p = this.player.pos, won = this.state === 'clearing' || this.state === 'clear';
    const final = won || this.state === 'collapsing', c = final && !won ? this.finale.center : p;
    this.zoom += ((final ? 0.75 : 1) - this.zoom) * (1 - Math.exp(-3 * dt));
    if (this.freeze <= 0) this.punch *= Math.exp(-4 * dt);
    // 縦長の画面では少し離れ、そのぶんプリンをしっかり追う
    const { aspect } = this.camera, wide = Math.min(K.far, Math.max(1, K.width / (HALF * aspect)));
    const base = Math.min(0.9, K.follow + Math.max(0, 9 - HALF * wide * aspect) * 0.06);
    const follow = final ? 0.9 : base + (1 - base) * 0.6 * this.punch;
    const d = wide * this.zoom * (1 - HURT.zoom * this.punch);
    this.focus.lerp(this.goal.set(c.x * follow, 0, c.z * follow + (this.state === 'clear' || this.state === 'title' ? 1.6 : 0)), 1 - Math.exp(-(6 + 10 * this.punch) * dt));
    const s = !CALM && (this.state === 'playing' || final) ? this.shake * 0.8 : 0;
    this.camera.position.set(this.focus.x + (Math.random() - 0.5) * s, K.y * d, this.focus.z + K.z * d + (Math.random() - 0.5) * s);
    this.camera.lookAt(this.focus);
    if (this.shade = !this.shade) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
}
