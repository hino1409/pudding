import { CFG } from './config.js';

// X に載せる文。r：{ won, time, hp, dodges, total, rank }
export function shareText(r) {
  const head = r.won
    ? `プリンの尊厳、守り抜きました🍮\n${CFG.goal}秒逃げ切りクリア！（残りHP ${r.hp}）`
    : `スプーンに食べられました🍮\n${CFG.goal}秒中、${r.time.toFixed(1)}秒で崩壊…`;
  return `${head}\n回避 ${r.dodges}回／スコア ${r.total}点\n称号「${r.rank}」\n#${CFG.share.tag}`;
}
// 投稿文に付けるアドレス。手元で動かしている時と、他のサイトに埋め込まれている時は付けない
export function pageUrl(page = location, embedded = window.top !== window) {
  if (CFG.share.url) return CFG.share.url;
  return page.protocol === 'https:' && page.hostname !== 'localhost' && !embedded ? page.origin + page.pathname : '';
}
// 文を入れた投稿画面のアドレス。開くだけで、投稿はされない
export function shareUrl(text, url = pageUrl()) {
  const q = [`text=${encodeURIComponent(text)}`];
  if (url) q.push(`url=${encodeURIComponent(url)}`);
  return `https://x.com/intent/post?${q.join('&')}`;
}
