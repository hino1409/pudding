import * as THREE from 'three';
import { CFG } from './config.js';

const C = CFG.caramel, N = C.grid, HALF = CFG.plateRadius, CELL = HALF * 2 / N, EDGE = HALF - 0.25;
const G = CFG.player.gravity;

// 皿に落ちたカラメル。マス目に量を記録し、見た目と滑りの判定で同じデータを使う
export class CaramelField {
  constructor(scene) {
    this.amount = new Float32Array(N * N);
    this.half = new Uint16Array(N * N);
    this.tex = new THREE.DataTexture(this.half, N, N, THREE.RedFormat, THREE.HalfFloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;

    // プリンの上のカラメルと、飛び散る滴の材質
    this.material = new THREE.MeshPhysicalMaterial({ color: 0x501b03, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 });

    const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, depthWrite: false });
    mat.onBeforeCompile = s => {
      s.uniforms.field = { value: this.tex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vField;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvField = vec2(position.x, -position.y) / ${(HALF * 2).toFixed(1)} + 0.5;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D field; varying vec2 vField;
        float depthAt(vec2 p) { // 格子が見えないよう、周囲をならして読む
          const float t = ${(1 / N).toFixed(8)};
          return 0.25 * (texture2D(field, p + vec2(t, t) * 0.5).r + texture2D(field, p + vec2(-t, t) * 0.5).r
            + texture2D(field, p + vec2(t, -t) * 0.5).r + texture2D(field, p - vec2(t, t) * 0.5).r);
        }
        // 縁が丸く盛り上がった液面
        float surface(vec2 p) { return 0.09 * (1.0 - exp(-4.0 * max(0.0, depthAt(p) - ${C.visible.toFixed(3)}))); }`)
        // 薄い縁は琥珀色、厚い所は濃い色
        .replace('#include <color_fragment>', `#include <color_fragment>
          float d = depthAt(vField) - ${C.visible.toFixed(3)};
          if (d <= 0.0) discard;
          diffuseColor.rgb = mix(vec3(0.42, 0.11, 0.008), vec3(0.055, 0.008, 0.0008), smoothstep(0.0, 0.4, d));
          diffuseColor.a = smoothstep(0.0, 0.04, d) * 0.97;`)
        .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
          const float e = ${(1 / N).toFixed(8)};
          vec2 g = vec2(surface(vField + vec2(e, 0.0)) - surface(vField - vec2(e, 0.0)),
                        surface(vField + vec2(0.0, e)) - surface(vField - vec2(0.0, e))) / ${(2 * CELL).toFixed(6)};
          normal = normalize((viewMatrix * vec4(-g.x, 1.0, -g.y, 0.0)).xyz);
          #ifdef USE_CLEARCOAT
            clearcoatNormal = normal;
          #endif`);
    };
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(EDGE, 96), mat);
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.y = 0.012;
    this.pool.renderOrder = -1; // 予告の表示より先に描く
    this.pool.receiveShadow = true;

    this.drops = Array.from({ length: C.drops }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0 }));
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), this.material, C.drops);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.m = new THREE.Matrix4();
    scene.add(this.pool, this.mesh);
    this.onDrop = () => {}; // 滴が皿に落ちた時の通知
    this.reset();
  }
  reset() {
    this.amount.fill(0);
    for (const d of this.drops) d.on = false;
    this.next = this.wait = 0;
    this.any = false;
    this.dirty = true;
  }
  // (x,z) を中心に半径 r、中心の量 a のカラメルを足す
  pour(x, z, r, a) {
    const x0 = Math.max(0, Math.floor((x - r + HALF) / CELL)), x1 = Math.min(N - 1, Math.ceil((x + r + HALF) / CELL));
    const z0 = Math.max(0, Math.floor((z - r + HALF) / CELL)), z1 = Math.min(N - 1, Math.ceil((z + r + HALF) / CELL));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const cx = (i + 0.5) * CELL - HALF, cz = (j + 0.5) * CELL - HALF;
      const q = ((cx - x) ** 2 + (cz - z) ** 2) / (r * r);
      if (q >= 1 || cx * cx + cz * cz > EDGE * EDGE) continue;
      const k = j * N + i;
      this.amount[k] = Math.min(C.max, this.amount[k] + a * (1 - q) * (1 - q));
    }
    this.any = this.dirty = true;
  }
  at(x, z) {
    const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.amount[j * N + i];
  }
  // 0（普通）〜1（よく滑る）
  slick(x, z) { return Math.max(0, Math.min(1, (this.at(x, z) - C.visible) / 0.25)); }

  splash(pos, dx, dz, count) {
    for (let i = 0; i < count; i++) {
      const d = this.drops[this.next];
      this.next = (this.next + 1) % this.drops.length;
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2.2;
      d.on = true;
      d.x = pos.x + Math.sin(a) * 0.5; d.y = pos.y + 1.2 * CFG.player.size; d.z = pos.z + Math.cos(a) * 0.5;
      d.vx = Math.sin(a) * s + dx * 2.5; d.vz = Math.cos(a) * s + dz * 2.5; d.vy = 3 + Math.random() * 3.5;
      d.r = 0.05 + Math.random() * 0.09;
    }
  }
  update(dt) {
    for (const d of this.drops) {
      if (!d.on) continue;
      d.vy -= G * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y > 0) continue;
      d.on = false;
      this.pour(d.x, d.z, d.r * 3.5, 0.7);
      this.onDrop(d.x);
    }
    this.wait += dt;
    if (!this.any || this.wait < 0.05) return;
    const loss = C.dry * this.wait, a = this.amount;
    this.wait = 0;
    let any = false;
    for (let i = 0; i < a.length; i++) if (a[i] > 0) { a[i] = Math.max(0, a[i] - loss); any = true; }
    this.any = any;
    this.dirty = true;
  }
  flush() {
    if (this.dirty) {
      const { amount, half } = this;
      for (let i = 0; i < amount.length; i++) half[i] = amount[i] ? THREE.DataUtils.toHalfFloat(amount[i]) : 0;
      this.tex.needsUpdate = true;
      this.dirty = false;
    }
    this.pool.visible = this.any;
    let n = 0; // 飛んでいる滴だけを描く
    for (const { on, r, x, y, z, vy } of this.drops) {
      if (!on) continue;
      const k = 1 + Math.min(0.8, Math.abs(vy) * 0.06);
      this.mesh.setMatrixAt(n++, this.m.makeScale(r, r * k, r).setPosition(x, y, z));
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
