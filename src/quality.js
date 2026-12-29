import { CFG } from './config.js';

const Q = CFG.quality;

// 動きが間に合わない時だけ、描く細かさを自動で下げる。ゲームの速さや判定は変えない
export class Quality {
  // slow：CPUだけで描いている。描く点の上限を低くし、影の計算なし、1秒30回にする
  constructor(renderer, slow = false) {
    this.renderer = renderer;
    this.slow = slow;
    this.fps = slow ? 30 : Number(new URLSearchParams(location.search).get('fps')) === 30 ? 30 : Q.fps;
    this.cap = slow ? Q.softRatio : matchMedia('(pointer: coarse)').matches ? Q.touchRatio : Q.maxRatio;
    this.level = 0; this.done = false;
    if (slow) renderer.shadowMap.enabled = false;
    this.clear(Q.warm);
  }
  clear(skip = 10) { this.skip = skip; this.n = this.sum = this.late = 0; }
  // 画面が広いほど1点あたりを粗くし、描く点の数に上限を設ける。ただし等倍より粗くはしない（slow の時だけは、大きな画面で等倍より粗くなる）
  ratio(w, h) {
    const base = Math.min(devicePixelRatio, this.cap), fit = Math.sqrt((this.slow ? Q.softPixels : Q.maxPixels) / (w * h));
    return Math.min(base, Math.max(this.slow ? 0.5 : 1, fit)) * Q.levels[this.level];
  }
  resize(w, h) {
    this.w = w; this.h = h;
    this.renderer.setPixelRatio(this.ratio(w, h));
    this.clear();
  }
  setLevel(i) { this.level = i; this.resize(this.w, this.h); }
  // 新しく遊び始める時。前に下げていたら1段だけ戻して試す（一時的に重かっただけなら、元の画質へ戻っていく）
  begin() {
    if (this.level) { this.done = false; this.setLevel(this.level - 1); }
    this.clear(Q.warm);
  }
  // プレイ中の1コマごとに、前のコマからの秒数を渡す
  frame(dt) {
    if (this.done || dt >= 0.1) return; // 別の画面から戻った直後などは数えない
    if (this.skip > 0) { this.skip--; return; }
    this.sum += dt;
    if (++this.n < Q.frames) return;
    const mean = this.sum / this.n;
    this.n = this.sum = 0;
    if (mean < Q.slow * 60 / this.fps) { this.late = 0; return; }
    if (++this.late < 2) return; // 一瞬の遅れでは下げない。続けて遅い時だけ
    this.late = 0;
    this.worst = Math.max(this.worst ?? 0, mean);
    if (this.level < Q.levels.length - 1) this.setLevel(this.level + 1);
    else {
      // 一番粗くしても速くならないなら、原因は描画ではない（省電力の30fpsなど）。画質を戻す
      this.done = true;
      if (mean > this.worst * 0.9) this.setLevel(0);
    }
  }
}
