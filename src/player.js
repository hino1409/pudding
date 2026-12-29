import * as THREE from 'three';
import { CFG } from './config.js';
import { PuddingPhysics } from './puddingPhysics.js';
import { PuddingDamage } from './puddingDamage.js';
import { custardGeometry, caramelGeometry } from './puddingShape.js';

const P = CFG.player, C = CFG.caramel;

export class Player {
  constructor(scene, caramel) {
    this.caramel = caramel;
    this.mesh = new THREE.Group();
    const custard = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.12, emissive: 0x5a3200, emissiveIntensity: 0.35 });
    const body = new THREE.Mesh(custardGeometry(), custard), sauce = new THREE.Mesh(caramelGeometry(), caramel.material);
    for (const m of [body, sauce]) { m.castShadow = true; m.frustumCulled = false; }
    this.mesh.add(body, sauce);
    this.custard = custard;
    this.motion = {};
    scene.add(this.mesh);
    this.dmg = new PuddingDamage(body.geometry, sauce.geometry);
    this.physics = new PuddingPhysics(this.dmg);
    this.drip = phi => this.dripFrom(phi);
    this.pos = this.mesh.position;
    this.vel = new THREE.Vector3();
    this.reset();
  }
  reset() {
    this.pos.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.dmg.reset();
    this.physics.reset();
    this.hp = CFG.maxHp;
    this.safe = this.slick = this.fling = this.flash = 0;
    this.away = { x: 0, z: 1 };
    this.mesh.visible = true;
    this.mesh.scale.setScalar(P.size);
  }
  update(dt, input) {
    const v = this.vel, p = this.pos;
    const vx = v.x, vz = v.z, prevY = p.y;
    const jumped = input.jump && p.y === 0;
    let impact = 0;
    // カラメルの上では加速も減速も鈍り、少し速く滑る。空中では踏み切った時の滑りを保つ
    if (p.y === 0) this.slick += (this.caramel.slick(p.x, p.z) - this.slick) * (1 - Math.exp(-10 * dt));
    const { control, sway } = this.dmg.now;
    const accel = P.accel * control * (1 - C.accel * this.slick), top = this.fling > 0 ? 14 : P.maxSpeed * (1 + C.speed * this.slick);
    v.x += (input.x * accel + this.dmg.sway.x * sway) * dt;
    v.z += (input.z * accel + this.dmg.sway.z * sway) * dt;
    const damp = Math.exp(-P.drag * (1 - C.drag * this.slick) * (this.fling > 0 ? 0.3 : 1) * dt);
    this.fling = Math.max(0, this.fling - dt);
    v.x *= damp; v.z *= damp;
    const s = Math.hypot(v.x, v.z);
    if (s > top) { v.x *= top / s; v.z *= top / s; }
    if (jumped) v.y = P.jumpV;
    v.y -= P.gravity * dt;
    p.addScaledVector(v, dt);
    if (p.y <= 0) { if (prevY > 0) impact = -v.y; p.y = 0; v.y = 0; }

    // 皿の縁で止め、外向きの速度を打ち消す
    const limit = CFG.plateRadius - P.radius, d = Math.hypot(p.x, p.z);
    if (d > limit) {
      const nx = p.x / d, nz = p.z / d, out = v.x * nx + v.z * nz;
      p.x = nx * limit; p.z = nz * limit;
      if (out > 0) { v.x -= out * nx; v.z -= out * nz; }
    }
    const m = this.motion;
    m.vx = v.x; m.vz = v.z; m.vy = v.y; m.ax = (v.x - vx) / dt; m.az = (v.z - vz) / dt;
    m.air = p.y > 0; m.jumped = jumped; m.impact = impact;
    this.physics.update(dt, m);
    if (impact > 4) this.dmg.shock(impact * 0.06);
    this.updateDamage(dt);
    this.safe = Math.max(0, this.safe - dt);
    // 被弾の直後は変形を見せ、そのあと無敵の点滅を始める
    this.mesh.visible = this.safe === 0 || this.safe > P.invincible - 0.45 || Math.floor(this.safe * 12) % 2 === 0;
  }
  updateDamage(dt) {
    this.dmg.update(dt, this.physics.x.p, this.physics.z.p, this.pos.y === 0, this.drip);
  }
  // 側面を伝ったカラメルが、裾から皿へ落ちる
  dripFrom(phi) {
    const { x, z } = this.pos, r = (1.05 + Math.random() * 0.3) * P.size;
    this.caramel.pour(x + Math.sin(phi) * r, z + Math.cos(phi) * r, 0.28 + Math.random() * 0.2, 0.8);
    this.caramel.onDrop(x);
  }
  // dx,dz：当たった部位の方向。ほぼ真上なら向きは決められないので、上面のランダムな側をつぶす
  damage(amount, dx = 0, dz = 0) {
    const l = Math.hypot(dx, dz), top = l < 0.2, a = Math.random() * Math.PI * 2;
    const nx = top ? Math.sin(a) : dx / l, nz = top ? Math.cos(a) : dz / l;
    this.hp = Math.max(0, this.hp - amount);
    this.dmg.setHp(this.hp);
    this.dmg.hit(nx, nz, top);
    this.physics.hit(nx, nz);
    this.caramel.splash(this.pos, -nx, -nz, CFG.hurt.drops + this.dmg.stage * 6);
    this.away.x = -nx; this.away.z = -nz;
    this.flash = 1;
    this.safe = P.invincible;
  }
  // 吹き飛ばされて宙に浮く。短い間だけ空気抵抗と最高速の制限をゆるめる
  launch(vx, vy, vz) { this.vel.set(vx, vy, vz); this.fling = 0.4; }
  // 被弾の瞬間に明るく光る
  glow(dt) {
    this.flash = Math.max(0, this.flash - dt * 3);
    this.custard.emissiveIntensity = 0.35 + 2.4 * this.flash * this.flash;
  }
  // 崩壊中の1ステップ。k：つぶれ具合 0〜1
  collapse(dt, k) {
    this.mesh.visible = true;
    this.vel.set(0, 0, 0);
    const m = this.motion;
    m.vx = m.vz = m.vy = m.ax = m.az = m.impact = 0; m.air = m.jumped = false;
    this.physics.update(dt, m);
    this.dmg.setCrush(k);
    this.updateDamage(dt);
  }
}
