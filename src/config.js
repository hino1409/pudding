export const CFG = {
  step: 1 / 60,
  plateRadius: 8,
  maxHp: 100,
  goal: 120,        // 逃げ切ればクリアになる秒数
  guide: 4,         // 開始直後に操作の説明を出す秒数
  // size：見た目の大きさの倍率。当たり判定（中心の位置と hitRadius）は変わらない
  player: { size: 1.2, radius: 1, hitRadius: 0.85, accel: 38, drag: 5, maxSpeed: 7, jumpV: 8, gravity: 22, invincible: 1 },
  // スプーンの当たり形状（予告表示と判定で共用）
  hit: { bowlRx: 1.15, bowlRz: 1.5, handleStart: 1.45, handleLen: 5.05, handleReach: 0.44, handleR: 0.22 },
  // k:硬さ c:減衰 max:変形の上限
  physics: {
    lean: { k: 150, c: 6, vel: 0.012, impulse: 0.45, max: 0.24 },
    bounce: { k: 200, c: 6.5, jump: 1.4, land: 0.3, air: 0.012, max: 0.2 },
    turn: { k: 140, c: 9, gain: 0.025, max: 0.12 },
    dent: { k: 220, c: 10, kick: 4, max: 0.22 },
  },
  // 1回の被弾は18。HPが 82→64→46→28→10→0 と、4つの状態をすべて通る
  spoon: { speed: 3.5, speedUp: 0.04, maxSpeed: 5.8, range: 0.8, chaseLimit: 4,
    telegraph: 0.8, attack: 0.3, recovery: 0.9, back: 0.9, hover: 3.5, damage: 18 },

  // 追尾以外の攻撃。追尾の値は上の spoon
  attacks: {
    order: ['chase', 'scoop', 'slam', 'feint'],               // 最初の4回はこの順で見せる
    weight: { chase: 3, scoop: 3, slam: 2, feint: 2 },        // 以後の出やすさ（同じ攻撃は2回まで連続）
    // rise:構える高さ　track:予告のうち狙い続ける割合　wave:衝撃波の半径 from→to、速さ、高さ、幅
    slam: { telegraph: 1.05, recovery: 0.9, rise: 7, track: 0.55, fall: 0.16,
      waveFrom: 1.5, waveTo: 6, waveSpeed: 9, waveHeight: 0.35, waveWidth: 0.3, waveDamage: 10 },
    // x:振り始めと終わりの位置　lift:振り抜いて当たらなくなる位置　up,push:当たったプリンを跳ね上げる速さ
    scoop: { telegraph: 0.95, recovery: 0.4, x: 9.6, speed: 11, track: 0.65, lift: 7.6, up: 8, push: 10 },
    // 1回目は途中で止まる。again:狙い直してからの予告
    feint: { telegraph: 0.6, fake: 0.36, again: 0.85 },
  },

  // 2本目のスプーン。at：登場する秒数　gap：片方の攻撃が終わってから、もう片方が当たり始めるまでの最短の秒数
  // recovery：2本いる間の、攻撃後の隙の倍率　apart：近づく時に互いに空ける距離
  // enter：登場の動きの秒数　dim：後から来る方の予告の濃さ
  second: { at: 30, enter: 1.3, dim: 0.3, gap: 0.8, recovery: 0.5, apart: 3.2, home: [5, 5, -7], color: 0xffc04a },

  // HPがmin以上のとき、その段階になる（上から順に判定）
  // k,c:硬さと減衰の倍率　amp:揺れ幅の上限の倍率　melt:形崩れ 0〜1　tilt:傾き
  // flow:カラメルが側面を流れる速さ　reach:流れ落ちる長さ 0〜1（1で皿に届く）　drops:皿に落ちる滴 個/秒
  // control:加速の倍率　sway:勝手にふらつく加速度（accelより十分小さくして操作不能を防ぐ）
  stages: [
    { min: 70, name: '',           k: 1,    c: 1,    amp: 1,    melt: 0,    tilt: 0,    flow: 0,    reach: 0.12, drops: 0, control: 1,    sway: 0 },
    { min: 40, name: 'ぷるぷる',   k: 0.62, c: 0.6,  amp: 1.35, melt: 0.22, tilt: 0.04, flow: 0.04, reach: 0.5,  drops: 0, control: 1,    sway: 0 },
    { min: 20, name: 'くずれかけ', k: 0.48, c: 0.5,  amp: 1.5,  melt: 0.6,  tilt: 0.18, flow: 0.16, reach: 1,    drops: 3, control: 0.92, sway: 0 },
    { min: 0,  name: '崩壊寸前',   k: 0.38, c: 0.42, amp: 1.6,  melt: 0.9,  tilt: 0.4,  flow: 0.3,  reach: 1,    drops: 6, control: 0.82, sway: 4 },
  ],
  damage: {
    dent: 0.34,       // 1回の被弾で残るへこみ
    dentMax: 0.55,    // へこみの上限（半径に対する割合。1未満ならメッシュは裏返らない）
    merge: 0.72,      // 向きの近さ(cos)がこれ以上なら、同じへこみに蓄積
    tiltPerHit: 0.06, tiltMax: 0.55,
  },
  caramel: {
    grid: 192,        // 皿のカラメルを記録するマス目
    max: 1.5,         // 1マスにたまる上限
    dry: 0.1,         // 1秒に減る量。1滴(0.7〜0.8)は約6〜7秒、上限までたまると約14秒残る
    visible: 0.12,    // これ以上の量で、見えて滑る
    accel: 0.5, drag: 0.7, speed: 0.2, // 滑り：加速と抵抗の低下率、最高速の上昇率
    drops: 120,       // 飛び散る滴の最大数
  },
  // y,z：注目点からのカメラの高さと距離　follow：プリンを追う割合（0で皿の中心に固定）
  // width：縦長の画面でも左右にこれだけは映す（中心から片側）。far：そのために離れてよい上限の倍率
  camera: { y: 9.2, z: 9.8, follow: 0.6, width: 6.2, far: 1.75 },
  // 被弾の演出。stop：止まる秒数　slow：直後のスローの秒数、rate：その速さ
  // push,up：吹き飛ぶ速さ　zoom：寄る割合　shake：揺れ　crumbs,drops：かけらと滴の数
  hurt: { stop: 0.1, slow: 0.3, rate: 0.4, push: 9, up: 6.5, zoom: 0.2, shake: 0.45, crumbs: 16, drops: 18 },
  sound: {
    volume: 0.8,      // 全体の音量 0〜1
    reverb: 0.25,
    voices: 90,       // 同時に鳴らす部品の上限
    gap: { drip: 0.09, wobble: 0.3, land: 0.05 }, // 同じ音を続けて鳴らす最短の間隔（秒）
    // 音ごとの音量の倍率（書かなければ 1）。名前は tests/sounds.html の括弧の中
    gain: { hit: 1.3, slam: 1.2, collapse: 1.2,
      warn_chase: 1.4, warn_scoop: 1.4, warn_slam: 1.4, warn_feint: 1.4, warn_feintHit: 1.2,
      strike_scoop: 2, strike_feint: 1.6, strike_slam: 0.8, dodge: 1.7, start: 1.3, over: 1.6, clear: 1.3, wobble: 0.8 },
  },
  // 描画の軽さ。maxRatio,touchRatio：高精細な画面で描く細かさの上限（PC、スマホ）　maxPixels：描く点の数の目安
  // fps：1秒に描く回数（動きと判定は常に60回。30にするとCPUの負荷が下がり、動きは粗くなる。?fps=30 でも試せる）
  // slow：60回描く時、1コマの平均がこの秒数を2回続けて超えたら、levels の次の細かさへ下げる　frames：平均をとるコマ数　warm：開始直後に数えないコマ数
  // softRatio,softPixels：グラフィックの加速がオフの時の、細かさと点の数の上限（下げるとCPUの負荷が減り、粗くなる）
  quality: { maxRatio: 2, touchRatio: 1.5, maxPixels: 2.3e6, softRatio: 1.25, softPixels: 1.75e6, levels: [1, 0.85, 0.7], fps: 60, slow: 0.0215, frames: 60, warm: 30 },
  // X共有。url：投稿文に付けるアドレス。空なら、ネットに公開している時だけそのページのアドレスが付く　tag：ハッシュタグ
  share: { url: '', tag: 'プリンの尊厳' },
  win: { hop: 2, end: 2.8 }, // クリアの演出。hop：跳ねて喜ぶ秒数　end：結果を出す秒数
  finale: { crush: 0.6, away: 1.1, low: 1.4, scoop: 1.85, hold: 2.05, end: 3 },
};
