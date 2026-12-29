import * as THREE from 'three';
import { CFG } from './config.js';

const SIZE = CFG.player.size, N = 60, G = CFG.player.gravity, LIFE = 2.4;

// 被弾で飛び散るプリンのかけら。見た目だけで、当たり判定はない
export class Crumbs {
  constructor(scene) {
    this.items = Array.from({ length: N }, () => ({ t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, spin: 0, a: 0, flat: 1 }));
    const geo = new THREE.SphereGeometry(1, 14, 10), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { // 角ばりすぎない、ちぎれた形
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + 0.13 * Math.sin(x * 3 + y * 2) + 0.1 * Math.sin(z * 3 - x * 2);
      pos.setXYZ(i, x * k, y * k * 0.8, z * k);
    }
    geo.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xffb52c, roughness: 0.3, clearcoat: 0.7, emissive: 0x5a3200, emissiveIntensity: 0.4 }), N);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.o = new THREE.Object3D();
    this.next = 0;
    scene.add(this.mesh);
    this.reset();
  }
  reset() { for (const c of this.items) c.t = 0; }
  burst(p, dx, dz, count) {
    for (let i = 0; i < count; i++) {
      const c = this.items[this.next], a = Math.random() * Math.PI * 2, s = 1.5 + Math.random() * 3.5;
      this.next = (this.next + 1) % N;
      c.t = LIFE * (0.7 + Math.random() * 0.3);
      c.x = p.x + Math.sin(a) * 0.6 * SIZE; c.y = p.y + (0.4 + Math.random() * 0.8) * SIZE; c.z = p.z + Math.cos(a) * 0.6 * SIZE;
      c.vx = Math.sin(a) * s + dx * 3; c.vz = Math.cos(a) * s + dz * 3; c.vy = 3.5 + Math.random() * 5;
      c.r = (0.1 + Math.random() ** 2 * 0.24) * SIZE; c.a = a; c.spin = (Math.random() - 0.5) * 18; c.flat = 1;
    }
  }
  update(dt) {
    for (const c of this.items) {
      if (c.t <= 0) continue;
      c.t -= dt;
      c.vy -= G * dt;
      c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.spin * dt;
      const floor = Math.hypot(c.x, c.z) < CFG.plateRadius ? c.r * 0.6 : c.r * 0.6 - 0.3;
      if (c.y < floor && c.vy < 0) { // 一度だけ弾んで、つぶれて止まる
        c.y = floor;
        const soft = c.vy > -3;
        c.vy = soft ? 0 : -c.vy * 0.3; c.vx *= soft ? 0 : 0.4; c.vz *= soft ? 0 : 0.4; c.spin *= soft ? 0 : 0.4;
        c.flat = 0.7;
      }
    }
  }
  flush() {
    const { o } = this;
    let n = 0; // 見えているかけらだけを描く
    for (const c of this.items) {
      if (c.t <= 0) continue;
      const r = c.r * Math.min(1, c.t / 0.5);
      o.position.set(c.x, c.y, c.z);
      o.rotation.set(c.flat < 1 ? 0 : c.a, c.a, 0);
      o.scale.set(r, r * c.flat, r);
      o.updateMatrix();
      this.mesh.setMatrixAt(n++, o.matrix);
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
