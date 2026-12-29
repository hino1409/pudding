import * as THREE from 'three';
import { CFG } from './config.js';

// CPUだけで描く環境（グラフィックの加速がオフ）用の軽い塗り。
// 画面の大半を占める皿と机は、光を計算せずに決めた色をそのまま塗り、浮いた分をきめ細かさに回す。色は通常の表示を測って合わせた
const flat = (vertex, fragment, uniforms = {}) => new THREE.ShaderMaterial({
  uniforms,
  vertexShader: `varying vec3 v;\n${vertex}`,
  fragmentShader: `varying vec3 v;\n${fragment}`,
});

export const flatTable = map => flat(
  'void main() { v = vec3(uv, 0.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  'uniform sampler2D map;\nvoid main() { gl_FragColor = vec4(texture2D(map, v.xy).rgb * vec3(1.36, 1.31, 1.48), 1.0); }',
  { map: { value: map } });

// 縁の明暗と、右寄りの淡いつやを、頂点ごとに計算する
export const flatPlate = () => flat(`void main() {
    float rim = 1.0 + 0.06 * normal.z - 0.25 * (1.0 - smoothstep(0.0, 0.5, normal.y));
    vec2 d = position.xz - vec2(1.9, 1.3);
    v = vec3(0.910, 0.894, 0.875) * rim + vec3(0.022, 0.030, 0.038) * exp(-dot(d, d) / 5.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`, 'void main() { gl_FragColor = vec4(v, 1.0); }');

// 回転体の形を間引いて描く。頂点の位置は元の形と共有するので、揺れや崩れもそのまま付いてくる　seg,row：何個おきに使うか
export function thin(geo, seg, row) {
  const n = geo.parameters.points.length, index = [], rows = [];
  for (let j = 0; j < n - 1; j += row) rows.push(j);
  rows.push(n - 1);
  for (let i = 0; i < geo.parameters.segments; i += seg) for (let k = 0; k < rows.length - 1; k++) {
    const a = i * n + rows[k], d = i * n + rows[k + 1], b = a + seg * n, c = d + seg * n;
    index.push(a, b, d, c, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setIndex(index);
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  return g;
}

// 形を光の向きに皿へ押しつぶして、影として塗る。皿の外にはみ出す部分は描かない
const LIFT = 0.006;
let shade;
export function dropShadow(mesh, sun, geometry) {
  shade ??= flat(`uniform vec3 sun;
    void main() {
      vec4 p = modelMatrix * vec4(position, 1.0);
      p.xz -= sun.xz / sun.y * max(0.0, p.y);
      p.y = ${LIFT};
      v = p.xyz;
      gl_Position = projectionMatrix * viewMatrix * p;
    }`, `void main() { if (length(v.xz) > ${CFG.plateRadius.toFixed(1)}) discard; gl_FragColor = vec4(0.865, 0.861, 0.858, 1.0); }`,
  { sun: { value: sun } });
  shade.side = THREE.DoubleSide;
  const s = new THREE.Mesh(geometry, shade);
  s.frustumCulled = false;
  s.renderOrder = 0.5; // 物の後、皿の前
  mesh.add(s);
}
