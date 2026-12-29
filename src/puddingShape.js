import * as THREE from 'three';

// プリンの断面の輪郭。s=0 が皿に接する縁、s=1 が上面の中心
export const HEIGHT = 1.43;
const N = 256;

function buildOutline() {
  let pts = [[0.92, 0], [1, 0.03], [1, 0.1], [0.7, 1.16], [0.63, 1.31], [0.4, 1.385], [0.2, 1.4], [0, 1.4]];
  for (let k = 0; k < 3; k++) { // 角を丸める
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const r = new Float32Array(N + 1), y = new Float32Array(N + 1);
  for (let i = 0, j = 1; i <= N; i++) {
    const d = len[len.length - 1] * i / N;
    while (j < pts.length - 1 && len[j] < d) j++;
    const k = Math.min(1, (d - len[j - 1]) / (len[j] - len[j - 1]));
    r[i] = pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * k;
    y[i] = pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * k;
  }
  return { r, y };
}
const line = buildOutline();
const sample = (a, s) => {
  const f = Math.max(0, Math.min(1, s)) * N, i = Math.min(N - 1, f | 0);
  return a[i] + (a[i + 1] - a[i]) * (f - i);
};
export const outlineR = s => sample(line.r, s);
export const outlineY = s => sample(line.y, s);

// 輪郭から外へ t だけ離れた点
const D = 0.012;
export function offsetPoint(s, t, out) {
  const a = Math.max(0, s - D), b = Math.min(1, s + D);
  const dr = outlineR(b) - outlineR(a), dy = outlineY(b) - outlineY(a), l = Math.hypot(dr, dy) || 1;
  out.r = Math.max(0, outlineR(s) + dy / l * t);
  out.y = outlineY(s) - dr / l * t;
  return out;
}

const SEG = 96, ROWS = 40;
export function custardGeometry() {
  const pts = [new THREE.Vector2(0, 0)];
  for (let i = 0; i < ROWS; i++) pts.push(new THREE.Vector2(outlineR(i / (ROWS - 1)), outlineY(i / (ROWS - 1))));
  pts[pts.length - 1].x = 0;
  const geo = new THREE.LatheGeometry(pts, SEG);
  // 下は明るい卵色、上はカラメルが染みた色
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const low = new THREE.Color(0xffa416), mid = new THREE.Color(0xffb52c), top = new THREE.Color(0xa8500a), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / HEIGHT;
    c.copy(low).lerp(mid, Math.min(1, h * 2)).lerp(top, Math.max(0, (h - 0.62) / 0.38) ** 2 * 0.8);
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export const CARAMEL_SEG = 160, SIDE = 20, TOP = 12;
export function caramelGeometry() { // 形は puddingDamage が毎回決める
  const pts = Array.from({ length: SIDE + TOP }, (_, i) => new THREE.Vector2(1 - i / (SIDE + TOP - 1), i * 0.01));
  return new THREE.LatheGeometry(pts, CARAMEL_SEG);
}

// 法線を作り直す。結果は Three.js の computeVertexNormals と同じで、格子状の並びを直接たどるぶん速い（毎コマ呼ぶ）
export function smoothNormals(geo) {
  const n = geo.parameters.points.length, seg = geo.parameters.segments, col = n * 3;
  const p = geo.attributes.position.array, a = geo.attributes.normal.array;
  a.fill(0);
  for (let i = 0; i < seg; i++) for (let j = 0; j < n - 1; j++) {
    const A = i * col + j * 3, B = A + col, C = B + 3, D = A + 3; // 四角1つ＝三角形 ABD と CDB
    const bx = p[B], by = p[B + 1], bz = p[B + 2], dx = p[D], dy = p[D + 1], dz = p[D + 2];
    const ex = dx - bx, ey = dy - by, ez = dz - bz;
    let ux = p[A] - bx, uy = p[A + 1] - by, uz = p[A + 2] - bz;
    const x = ey * uz - ez * uy, y = ez * ux - ex * uz, z = ex * uy - ey * ux;
    ux = p[C] - dx; uy = p[C + 1] - dy; uz = p[C + 2] - dz;
    const X = ez * uy - ey * uz, Y = ex * uz - ez * ux, Z = ey * ux - ex * uy;
    a[A] += x; a[A + 1] += y; a[A + 2] += z;
    a[C] += X; a[C + 1] += Y; a[C + 2] += Z;
    a[B] += x + X; a[B + 1] += y + Y; a[B + 2] += z + Z;
    a[D] += x + X; a[D + 1] += y + Y; a[D + 2] += z + Z;
  }
  for (let k = 0; k < a.length; k += 3) {
    const l = Math.sqrt(a[k] * a[k] + a[k + 1] * a[k + 1] + a[k + 2] * a[k + 2]) || 1;
    a[k] /= l; a[k + 1] /= l; a[k + 2] /= l;
  }
  // 継ぎ目と、上面の中心の点をなめらかにする
  const last = seg * n * 3;
  for (let i = 0; i < n * 3; i++) a[i] = a[last + i] = (a[i] + a[last + i]) / 2;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < seg; i++) { const k = (i * n + n - 1) * 3; x += a[k]; y += a[k + 1]; z += a[k + 2]; }
  const l = Math.hypot(x, y, z) || 1;
  for (let i = 0; i <= seg; i++) { const k = (i * n + n - 1) * 3; a[k] = x / l; a[k + 1] = y / l; a[k + 2] = z / l; }
  geo.attributes.normal.needsUpdate = true;
}
