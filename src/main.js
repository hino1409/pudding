import * as THREE from 'three';
import { CFG } from './config.js';
import { Game } from './game.js';

// 背景が透けない設定にして、画面に重ねる手間を省く。CPUだけで描く環境（グラフィックの加速がオフ）では、輪郭の処理を省いた軽い設定にする
const view = document.createElement('canvas');
const open = o => view.getContext('webgl2', { alpha: false, stencil: false, powerPreference: 'high-performance', ...o });
const fast = open({ antialias: true, failIfMajorPerformanceCaveat: true }), slow = !fast;
const renderer = new THREE.WebGLRenderer({ canvas: view, context: fast || open({ antialias: false }) || undefined });
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const game = new Game(renderer, slow);

const keys = new Set();
// 開始直後の説明を、最後に使った操作の方法に合わせる
game.touch = matchMedia('(pointer: coarse)').matches;
addEventListener('pointerdown', e => { game.touch = e.pointerType !== 'mouse'; }, true);
addEventListener('keydown', () => { game.touch = false; }, true);
let jump = false, stick = null, touch = { x: 0, z: 0 };

const resetInput = () => { keys.clear(); jump = false; stick = null; touch = { x: 0, z: 0 }; };

addEventListener('keydown', e => {
  if (e.code === 'Escape' && !e.repeat) { resetInput(); game.state === 'paused' ? game.action() : game.pause(); }
  if (game.state !== 'playing') return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.code === 'Space' && !e.repeat) jump = true;
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));

const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse') return;
  if (e.clientX > innerWidth / 2) jump = true;
  else { stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); }
});
canvas.addEventListener('pointermove', e => {
  if (stick?.id !== e.pointerId) return;
  touch = { x: (e.clientX - stick.x) / 50, z: (e.clientY - stick.y) / 50 };
});
const release = e => { if (stick?.id === e.pointerId) { stick = null; touch = { x: 0, z: 0 }; } };
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

const button = (id, fn) => document.getElementById(id).addEventListener('click', e => {
  e.currentTarget.blur(); resetInput(); fn();
});
button('action', () => game.action());
button('pause', () => game.pause());
const showMute = () => {
  const b = document.getElementById('mute');
  b.textContent = game.sound.muted ? '音：オフ' : '音：オン';
  b.setAttribute('aria-pressed', game.sound.muted);
};
const toggleMute = () => { game.sound.setMuted(!game.sound.muted); showMute(); };
button('mute', toggleMute);
addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey) toggleMute(); });
showMute();
// 着信などで音だけ止まった時は、次に触れた時に戻す
addEventListener('pointerdown', () => { if (game.state === 'playing' && game.sound.ctx) game.sound.unlock(); });
const suspend = () => { resetInput(); game.pause(); };
addEventListener('blur', suspend);
document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });

const down = (a, b) => keys.has(a) || keys.has(b) ? 1 : 0;
const input = { x: 0, z: 0, jump: false };
function readInput() {
  let x = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + touch.x;
  let z = down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp') + touch.z;
  const len = Math.max(1, Math.hypot(x, z));
  input.x = x / len; input.z = z / len; input.jump = jump;
  return input;
}

const resize = () => game.resize(innerWidth, innerHeight);
addEventListener('resize', resize);
resize();
renderer.compile(game.scene, game.camera); // 予告などが初めて出る瞬間に止まらないよう、先に準備しておく

// 動作確認用：?debug を付けて開くと 1〜4 で各HP段階、0 で崩壊演出、5〜8 で次からの攻撃を固定（追尾・叩きつけ・すくい・フェイント）、9 で固定解除、P で2本目をすぐ登場させる、C でクリアの5秒前へ進める、window.game で状態を確認できる
if (new URLSearchParams(location.search).has('debug')) {
  window.game = game;
  const HP = { Digit1: 100, Digit2: 60, Digit3: 30, Digit4: 10, Digit0: 0 };
  const ATTACK = { Digit5: 'chase', Digit6: 'slam', Digit7: 'scoop', Digit8: 'feint', Digit9: '' };
  addEventListener('keydown', e => { if (e.code in ATTACK) for (const u of game.units) u.ai.force = ATTACK[e.code]; if (e.code === 'KeyP' && game.state === 'playing') game.callSecond(); if (e.code === 'KeyC' && game.state === 'playing') game.time = Math.max(game.time, CFG.goal - 5); });
  addEventListener('keydown', e => { if (e.code in HP && !e.repeat) game.debugHp(HP[e.code]); });
}

// 最初の画面が出てから音を準備する。失敗しても、STARTを押した時にもう一度試す
setTimeout(() => { try { game.sound.prepare(); } catch { /* 後で試す */ } }, 150);

// 動きのない画面では描画を止め、CPUを休ませる。数字は、その場面になってから描き続ける秒数
const REST = { title: 1.5, paused: 0.1, over: 8, clear: 8 };
let last = 0, acc = 0, shown = 0, still = 0, scene = '', awake = false;
const loop = now => {
  let dt = Math.min(0.1, Math.max(0, now - last) / 1000);
  last = now;
  // 約60Hzの画面では必ず1コマに1歩進める。わずかなずれがたまって、時々2歩進むかくつきを防ぐ
  if (Math.abs(dt - CFG.step) < 0.0005) dt = CFG.step;
  acc += dt;
  shown += dt;
  if (acc < CFG.step - 1e-9) return; // 120Hzなどの画面で、同じ場面を2度描かない
  while (acc >= CFG.step - 1e-9) {
    game.update(CFG.step, readInput());
    jump = false;
    acc -= CFG.step;
  }
  if (shown < 1 / game.quality.fps - 0.003) return;
  if (game.state === 'playing') game.quality.frame(shown);
  game.render(shown);
  if (game.state !== scene) { scene = game.state; still = 0; }
  still += shown;
  shown = 0;
  if (still > (REST[scene] ?? Infinity)) { awake = false; renderer.setAnimationLoop(null); }
};
const wake = () => {
  still = 0;
  if (awake) return;
  awake = true;
  last = performance.now();
  renderer.setAnimationLoop(loop);
};
game.wake = wake;
addEventListener('resize', wake);
document.addEventListener('visibilitychange', wake);
canvas.addEventListener('webglcontextrestored', wake);
wake();
