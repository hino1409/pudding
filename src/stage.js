import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CFG } from './config.js';
import { flatPlate, flatTable } from './flat.js';

// slow：CPUだけで描く環境。画面の大半を占める机と皿を、光を計算しない軽い塗りにする
export function createStage(renderer, slow = false) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a2318);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const sun = new THREE.DirectionalLight(0xffd9a8, 2);
  sun.position.set(-6, 12, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); // 2048 と見分けがつかず、描画が速い
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
  scene.add(sun);
  scene.userData.sun = sun.position;

  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#6b3f22';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = i % 2 ? '#8a562f55' : '#3d211055';
    g.fillRect(Math.random() * 512, Math.random() * 512, 60 + Math.random() * 240, 1 + Math.random() * 3);
  }
  const wood = new THREE.CanvasTexture(c);
  if (!slow) wood.colorSpace = THREE.SRGBColorSpace;
  const table = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), slow ? flatTable(wood) : new THREE.MeshStandardMaterial({ map: wood, roughness: 0.6 }));
  table.rotation.x = -Math.PI / 2;
  table.position.y = -0.31;
  table.receiveShadow = true;

  const R = CFG.plateRadius;
  const profile = [[0, -0.3], [R - 1, -0.3], [R + 0.6, 0.1], [R + 0.8, 0.35], [R + 0.55, 0.4], [R + 0.1, 0.08], [R - 0.2, 0], [0, 0]];
  if (slow) for (let r = 1; r < R - 0.5; r++) profile.splice(-1, 0, [R - 0.2 - r, 0]); // つやを頂点の色で出すため、平らな面を細かく分ける
  const plate = new THREE.Mesh(
    new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 96),
    slow ? flatPlate() : new THREE.MeshPhysicalMaterial({ color: 0xf4f1ec, roughness: 0.25, clearcoat: 0.6 }));
  plate.receiveShadow = true;
  // 手前の物から先に描き、隠れて見えない机や皿を塗る手間を省く
  plate.renderOrder = 1;
  table.renderOrder = 2;
  scene.add(table, plate);
  return scene;
}
