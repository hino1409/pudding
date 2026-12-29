import { CFG } from './config.js';

const $ = id => document.getElementById(id);

const put = (id, text) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };

export const ui = {
  hud(hp, time, score, state = '') {
    $('hp').style.width = `${hp / CFG.maxHp * 100}%`;
    $('hp').classList.toggle('low', hp <= 39);
    put('hpText', state ? `HP ${hp}　${state}` : `HP ${hp}`);
    put('time', `${time.toFixed(1)}／${CFG.goal}秒`);
    put('score', `${score}点`);
  },
  warn(text) { if ($('warn').textContent !== text) $('warn').textContent = text; },
  // share：Xの投稿画面のアドレス。結果画面でだけ渡す
  show(title, text, button, share = '') {
    $('title').textContent = title;
    $('text').textContent = text;
    $('action').textContent = button;
    this.link(share);
    $('overlay').hidden = false;
    this.warn('');
  },
  // 被弾：画面の縁が光り、カラメルがカメラに飛ぶ。中央は見えるよう縁だけに出す
  hurt(power) {
    const fx = $('fx');
    if (!fx) return;
    const add = (cls, style = {}) => {
      const e = document.createElement('i');
      e.className = cls;
      for (const k in style) e.style.setProperty(k, style[k]);
      e.addEventListener('animationend', () => e.remove());
      fx.append(e);
    };
    while (fx.childElementCount > 12) fx.firstChild.remove();
    add('flash', { '--p': power });
    for (let i = 0; i < Math.round(5 * power); i++) {
      const side = Math.random() < 0.5 ? Math.random() * 14 - 4 : 86 + Math.random() * 14;
      add('splat', { left: side + '%', top: 5 + Math.random() * 75 + '%', '--s': 5 + Math.random() * 11 + 'vmin', '--r': Math.random() * 360 + 'deg', 'animation-duration': 0.9 + Math.random() * 0.6 + 's' });
    }
  },
  // クリア：紙吹雪
  confetti() {
    const fx = $('fx');
    if (!fx) return;
    for (let i = 0; i < 60; i++) {
      const e = document.createElement('i');
      e.className = 'paper';
      e.style.cssText = `left:${Math.random() * 100}%;background:hsl(${[45, 28, 350, 195][i % 4]} 95% 62%);animation-duration:${2.2 + Math.random() * 2}s;animation-delay:${Math.random() * 1.2}s;--r:${Math.random() * 1400 - 700}deg;--x:${Math.random() * 20 - 10}vw`;
      e.addEventListener('animationend', () => e.remove());
      fx.append(e);
    }
  },
  clearFx() { $('fx')?.replaceChildren(); },
  // 操作の説明。touch：指で遊んでいるか
  guide(on, touch = false) {
    if (on) {
      const text = touch ? ['左側をドラッグ\n移動', '右側をタップ\nジャンプ'] : ['WASD／矢印キー\n移動', 'Space\nジャンプ'];
      $('guide').replaceChildren(...text.map(t => { const e = document.createElement('span'); e.textContent = t; return e; }));
      $('guide').classList.toggle('touch', touch);
    }
    $('guide').classList.toggle('on', on);
  },
  link(url) {
    const a = $('share');
    a.hidden = !url;
    if (url) a.href = url; else a.removeAttribute('href');
  },
  hide() { $('overlay').hidden = true; this.link(''); },
  showHud(v) { $('hud').style.visibility = v ? 'visible' : 'hidden'; },
};
