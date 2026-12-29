import { CFG } from './config.js';

const Q = CFG.quality;

// 動きが間に合わない時だけ、描く細かさを自動で下げる。ゲームの速さや判定は変えない
export class Quality {
  // slow：CPUだけで描いている。最初から一番粗く、影なし、1秒30回にする
  constructor(renderer, slow = false) {
    this.renderer = renderer;
    this.fps = slow ? 30 : Number(new URLSearchParams(location.search).get('fps')) === 30 ? 30 : Q.fps;
    this.cap = matchMedia('(pointer: coarse)').matches ? Q.touchRatio : Q.maxRatio;
    this.level = slow ? Q.levels.length - 1 : 0; this.done = slow;
    if (slow) renderer.shadowMap.enabled = false;
    this.clear(Q.warm);
  }
  clear(skip = 10) { this.skip = skip; this.n = this.sum = 0; }
  // 画面が広いほど1点あたりを粗くし、描く点の数に上限を設ける。ただし等倍より粗くはしない
  ratio(w, h) {
    const base = Math.min(devicePixelRatio, this.cap), fit = Math.sqrt(Q.maxPixels / (w * h));
    return Math.min(base, Math.max(1, fit)) * Q.levels[this.level];
  }
  resize(w, h) {
    this.w = w; this.h = h;
    this.renderer.setPixelRatio(this.ratio(w, h));
    this.clear();
  }
  setLevel(i) { this.level = i; this.resize(this.w, this.h); }
  // プレイ中の1コマごとに、前のコマからの秒数を渡す
  frame(dt) {
    if (this.done || dt >= 0.1) return; // 別の画面から戻った直後などは数えない
    if (this.skip > 0) { this.skip--; return; }
    this.sum += dt;
    if (++this.n < Q.frames) return;
    const mean = this.sum / this.n;
    this.clear(0);
    if (mean < Q.slow * 60 / this.fps) return;
    this.first ??= mean;
    if (this.level < Q.levels.length - 1) this.setLevel(this.level + 1);
    else {
      // 一番粗くしても速くならないなら、原因は描画ではない（省電力の30fpsなど）。画質を戻す
      this.done = true;
      if (mean > this.first * 0.9) this.setLevel(0);
    }
  }
}
