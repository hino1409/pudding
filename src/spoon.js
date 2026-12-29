import { CFG } from './config.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WAVE_LIMIT } from './collision.js';

const BLUE = 0x1a9dff, ORANGE = 0xff9500, RIM = CFG.plateRadius - 0.25, ROWS = 24;
// 皿の外にはみ出す部分を描かない
const clipToPlate = mat => {
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlate;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlate = (modelMatrix * vec4(position, 1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPlate;')
      .replace('#include <color_fragment>', `#include <color_fragment>\nif (length(vPlate) > ${RIM.toFixed(2)}) discard;`);
  };
};

// around,down：ボウルの細かさ　tube：縁の太さ方向　side：柄の周り。3つの部品を1つの形にまとめ、描く回数を減らす
export function spoonGeometry(around, down, tube, side) {
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(1, around, down, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2));
  bowl.scale.set(1.15, 0.5, 1.5);
  bowl.position.y = 0.5;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, tube, around * 1.2));
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1.15, 1.5, 1);
  rim.position.y = 0.5;
  const from = new THREE.Vector3(0, 0.5, -1.45), to = new THREE.Vector3(0, 3, -6.5);
  const dir = to.clone().sub(from);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.14, dir.length(), side));
  handle.position.copy(from).add(to).multiplyScalar(0.5);
  handle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mergeGeometries([bowl, rim, handle].map(m => { m.updateMatrix(); return m.geometry.applyMatrix4(m.matrix); }));
}

export class Spoon {
  // lift：2本の予告が重なってもちらつかないよう、表示の高さを少し変える
  constructor(scene, color = 0xe8e8ee, lift = 0) {
    this.floor = 0.03 + lift;
    const silver = new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: 0.14, side: THREE.DoubleSide });
    this.mesh = new THREE.Group();
    this.body = new THREE.Mesh(spoonGeometry(40, 16, 8, 16), silver);
    this.body.castShadow = true;
    this.mesh.add(this.body);
    this.tilt(0);

    // 予告：プリンの中心がこの範囲にあると被弾。赤＝すくう部分、橙＝柄
    const H = CFG.hit, R = CFG.player.hitRadius;
    this.marker = new THREE.Group();
    const add = (geo, color, opacity, lift) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
      m.position.z = lift;
      this.marker.add(m);
      return m;
    };
    const near = H.handleStart, far = near + H.handleLen * H.handleReach, r = H.handleR + R;
    const capsule = (radius, path) => {
      path.absarc(0, near, radius, Math.PI, Math.PI * 2);
      path.absarc(0, far, radius, 0, Math.PI);
      path.closePath();
      return path;
    };
    const edge = capsule(r, new THREE.Shape());
    edge.holes.push(capsule(r - 0.12, new THREE.Path()));
    this.handleArea = add(new THREE.ShapeGeometry(capsule(r, new THREE.Shape()), 24), 0xff9500, 0.3, 0);
    add(new THREE.ShapeGeometry(edge, 24), 0xff9500, 1, 0.005);
    this.rx = H.bowlRx + R; this.rz = H.bowlRz + R;
    this.fill = add(new THREE.CircleGeometry(1, 64), 0xff2a1a, 0.4, 0.01);
    add(new THREE.RingGeometry(0.94, 1, 64), 0xff2a1a, 1, 0.015).scale.set(this.rx, this.rz, 1);
    this.marker.rotation.x = -Math.PI / 2;
    // 叩きつけだけに出す、衝撃波が届く範囲
    this.reach = add(new THREE.RingGeometry(WAVE_LIMIT - 0.14, WAVE_LIMIT, 96), BLUE, 0.9, 0.005);
    clipToPlate(this.reach.material);
    this.marker.visible = false;

    // すくいの軌道。青＝ボウル（跳べる）、橙＝柄（跳べない）、濃い青が進む向きに満ちたら来る
    this.lane = new THREE.Group();
    this.lane.position.y = this.floor;
    const strip = (color, opacity, y) => {
      const geo = new THREE.BufferGeometry(), index = [];
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ROWS + 1) * 6), 3));
      for (let i = 0; i < ROWS; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
      geo.setIndex(index);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
      m.position.y = y;
      m.frustumCulled = false;
      this.lane.add(m);
      return m;
    };
    this.laneHandle = strip(ORANGE, 0.35, 0);
    this.laneBowl = strip(BLUE, 0.25, 0);
    this.laneFill = strip(BLUE, 0.4, 0.005);
    this.laneEdges = [strip(BLUE, 1, 0.01), strip(BLUE, 1, 0.01), strip(ORANGE, 1, 0.01)];
    this.laneBack = far + r;
    this.lane.visible = false;

    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 10, 96),
      new THREE.MeshStandardMaterial({ color: BLUE, emissive: BLUE, emissiveIntensity: 0.7, roughness: 0.2, transparent: true }));
    clipToPlate(this.ring.material);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    scene.add(this.mesh, this.marker, this.lane, this.ring);
  }
  // 皿からはみ出さない帯。z0〜z1 の範囲を、進む向き dir に割合 k だけ塗る
  setStrip(mesh, z0, z1, dir = 1, k = 1) {
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i <= ROWS; i++) {
      const z = Math.max(-RIM, Math.min(RIM, z0 + (z1 - z0) * i / ROWS)), h = Math.sqrt(RIM * RIM - z * z);
      pos.setXYZ(i * 2, -dir * h, 0, z);
      pos.setXYZ(i * 2 + 1, dir * h * (2 * k - 1), 0, z);
    }
    pos.needsUpdate = true;
  }
  // 予告の濃さ。2本ぶん重なった時、後から来る方を薄くする
  focus(k) {
    for (const g of [this.marker, this.lane]) for (const { material: m } of g.children) {
      m.userData.full ??= m.opacity;
      m.opacity = m.userData.full * k;
    }
  }
  // 横に傾ける。底が皿や予告に沈まないよう、見た目だけ少し浮かせる（当たり判定は mesh の位置で決まる）
  tilt(a) {
    this.mesh.rotation.z = a;
    this.body.position.y = 0.05 + Math.abs(a) * 0.4;
  }
  showWave(center, r) {
    this.ring.visible = r > 0;
    if (!r) return;
    this.ring.position.set(center.x, 0.05, center.z);
    this.ring.scale.set(r, r, 5);
    this.ring.material.opacity = Math.min(1, (CFG.attacks.slam.waveTo - r) * 0.8 + 0.25);
  }
  // kind：drop＝その場、slam＝その場＋衝撃波、lane＝横一列（dir は進む向き ±1）
  warn(center, k = 0, kind = 'drop', dir = 1) {
    const lane = kind === 'lane';
    this.marker.visible = !!center && !lane;
    this.lane.visible = !!center && lane;
    if (!center) return;
    if (lane) {
      const z = center.z, a = z - this.rz, b = z + this.rz, back = z - this.laneBack;
      this.setStrip(this.laneBowl, a, b);
      this.setStrip(this.laneFill, a, b, dir, k);
      this.setStrip(this.laneHandle, back, a);
      this.setStrip(this.laneEdges[0], a, a + 0.12);
      this.setStrip(this.laneEdges[1], b - 0.12, b);
      this.setStrip(this.laneEdges[2], back, back + 0.12);
      return;
    }
    this.marker.position.set(center.x, this.floor, center.z);
    const s = Math.max(0.05, k);
    this.fill.scale.set(this.rx * s, this.rz * s, 1);
    this.reach.visible = kind === 'slam';
  }
}
