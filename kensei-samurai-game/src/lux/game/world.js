// Procedural environment: dusk sky, fog, wind-swept pampas grass, maple trees with
// falling leaves, a shrine gate, stone lanterns and distant mountains. No asset files.

import * as THREE from 'three';
import {ARENA_RADIUS} from './constants.js';

const SKY_TOP = new THREE.Color(0x2c2f5e);
const SKY_HORIZON = new THREE.Color(0xf2a46b);
const FOG = 0xd8956e;
export const SUN_DIR = new THREE.Vector3(-0.55, 0.22, -0.8).normalize();

// Small deterministic PRNG so the layout is identical on every load.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const flat = THREE.MathUtils.smoothstep(r, ARENA_RADIUS + 4, ARENA_RADIUS + 26);
  const n = Math.sin(x * 0.07) * Math.cos(z * 0.06) * 2.2 + Math.sin(x * 0.17 + z * 0.11) * 0.6;
  return n * flat + flat * 1.5;
}

function buildSky() {
  const geo = new THREE.SphereGeometry(400, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: {value: SKY_TOP},
      horizon: {value: SKY_HORIZON},
      sunDir: {value: SUN_DIR}
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 col = mix(horizon, top, pow(max(h, 0.0), 0.55));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.62, 0.32) * pow(s, 12.0) * 0.55;
        col += vec3(1.0, 0.85, 0.6) * pow(s, 900.0) * 6.0;
        gl_FragColor = vec4(col, 1.0);
      }`
  });
  return new THREE.Mesh(geo, m);
}

function buildGround() {
  const geo = new THREE.PlaneGeometry(240, 240, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const dirt = new THREE.Color(0x9a7a55);
  const dirtDark = new THREE.Color(0x6e5038);
  const grass = new THREE.Color(0x8a7a35);
  const deep = new THREE.Color(0x4f5a2a);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    const r = Math.hypot(x, z);
    const wobble = Math.sin(x * 0.9 + z * 0.3) * 0.6 + Math.sin(z * 1.3 - x * 0.4) * 0.6;
    const t = THREE.MathUtils.smoothstep(r + wobble, ARENA_RADIUS - 5, ARENA_RADIUS - 1);
    const patch = Math.max(0, Math.sin(x * 0.55) * Math.sin(z * 0.6 + 1.3)) * 0.55 + Math.max(0, Math.sin(x * 2.1 + z * 1.7)) * 0.15;
    c.copy(dirt).lerp(dirtDark, patch).lerp(grass, t).lerp(deep, Math.max(0, Math.sin(x * 0.21) * Math.cos(z * 0.19)) * 0.4 * t);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({vertexColors: true, roughness: 1, flatShading: true}));
  mesh.receiveShadow = true;
  return mesh;
}

// Instanced grass blades with wind sway done in the vertex shader.
function buildGrass(count, uniforms) {
  const blade = new THREE.PlaneGeometry(0.07, 0.9, 1, 4);
  blade.translate(0, 0.45, 0);
  const p = blade.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.9;
    p.setX(i, p.getX(i) * (1 - y * 0.85));
  }
  const m = new THREE.MeshLambertMaterial({side: THREE.DoubleSide});
  m.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vH;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vH = position.y / 0.9;
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float gust = sin(wp.x * 0.15 + uTime * 1.3) * 0.5 + 0.5;
        float sway = (sin(uTime * 2.1 + wp.x * 0.9 + wp.z * 0.7) * 0.25 + gust * 0.55) * vH * vH;
        transformed.x += sway * 0.55;
        transformed.z += sway * 0.25;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vH;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.45, 1.25, vH);');
  };
  const mesh = new THREE.InstancedMesh(blade, m, count);
  const r = rng(7);
  const d = new THREE.Object3D();
  const palette = [0xd4b04a, 0xc79b3e, 0xa9a447, 0xe0c46a, 0x8f8f3c].map(h => new THREE.Color(h));
  let n = 0;
  while (n < count) {
    const ang = r() * Math.PI * 2;
    const inner = r() < 0.025;
    const rad = inner ? 2 + r() * (ARENA_RADIUS - 3) : ARENA_RADIUS - 2 + Math.pow(r(), 0.7) * 70;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    d.position.set(x, terrainHeight(x, z) - 0.05, z);
    d.rotation.set((r() - 0.5) * 0.3, r() * Math.PI, (r() - 0.5) * 0.3);
    const s = inner ? 0.35 + r() * 0.3 : 0.7 + r() * 0.8;
    d.scale.set(s, s * (0.8 + r() * 0.6), s);
    d.updateMatrix();
    mesh.setMatrixAt(n, d.matrix);
    mesh.setColorAt(n, palette[Math.floor(r() * palette.length)]);
    n++;
  }
  mesh.frustumCulled = false;
  return mesh;
}

function buildTree(r, mats) {
  const g = new THREE.Group();
  const h = 3.2 + r() * 1.6;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.28, h, 6), mats.bark);
  trunk.position.y = h / 2;
  trunk.rotation.z = (r() - 0.5) * 0.2;
  trunk.castShadow = true;
  g.add(trunk);
  const leafMats = [mats.leafA, mats.leafB, mats.leafC];
  for (let i = 0; i < 7; i++) {
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + r() * 0.7, 0), leafMats[i % 3]);
    blob.position.set((r() - 0.5) * 2.6, h + (r() - 0.3) * 1.2, (r() - 0.5) * 2.6);
    blob.scale.y = 0.7;
    blob.castShadow = true;
    g.add(blob);
  }
  return g;
}

function buildTorii(mats) {
  const g = new THREE.Group();
  const pillarGeo = new THREE.CylinderGeometry(0.17, 0.2, 4.2, 10);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, mats.vermilion);
    p.position.set(1.9 * s, 2.1, 0);
    p.castShadow = true;
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.35, 10), mats.black);
    foot.position.set(1.9 * s, 0.17, 0);
    g.add(p, foot);
  }
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 0.2), mats.vermilion);
  nuki.position.y = 3.35;
  const kasagiGeo = new THREE.BoxGeometry(5.6, 0.26, 0.42, 12, 1, 1);
  const kp = kasagiGeo.attributes.position;
  for (let i = 0; i < kp.count; i++) {
    const x = kp.getX(i) / 2.8;
    kp.setY(i, kp.getY(i) + x * x * 0.28);
  }
  kasagiGeo.computeVertexNormals();
  const kasagi = new THREE.Mesh(kasagiGeo, mats.black);
  kasagi.position.y = 4.25;
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.2, 0.34), mats.vermilion);
  shimaki.position.y = 4.05;
  for (const m of [nuki, kasagi, shimaki]) m.castShadow = true;
  g.add(nuki, kasagi, shimaki);
  return g;
}

function buildLantern(mats, glowMat) {
  const g = new THREE.Group();
  const parts = [
    [new THREE.CylinderGeometry(0.32, 0.38, 0.18, 6), 0.09],
    [new THREE.CylinderGeometry(0.1, 0.12, 0.8, 6), 0.58],
    [new THREE.CylinderGeometry(0.3, 0.22, 0.14, 6), 1.03],
    [new THREE.BoxGeometry(0.34, 0.32, 0.34), 1.26],
    [new THREE.ConeGeometry(0.42, 0.3, 6), 1.57]
  ];
  for (const [geo, y] of parts) {
    const m = new THREE.Mesh(geo, mats.stone);
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
  }
  const fire = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.36), glowMat);
  fire.position.y = 1.26;
  g.add(fire);
  return g;
}

export function buildWorld(scene, {quality = 'high'} = {}) {
  const uniforms = {uTime: {value: 0}};
  scene.background = SKY_HORIZON.clone();
  scene.fog = new THREE.FogExp2(FOG, 0.013);
  scene.add(buildSky());

  const hemi = new THREE.HemisphereLight(0xffd9b0, 0x3d3a28, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb070, 3.2);
  sun.position.copy(SUN_DIR).multiplyScalar(40);
  sun.castShadow = true;
  const sm = quality === 'low' ? 1024 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  const sc = sun.shadow.camera;
  sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 100;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0x8fa6ff, 0.6);
  rim.position.set(6, 8, 10);
  scene.add(rim);

  scene.add(buildGround());
  scene.add(buildGrass(quality === 'low' ? 9000 : 26000, uniforms));

  const mats = {
    bark: new THREE.MeshStandardMaterial({color: 0x3a2a22, roughness: 1, flatShading: true}),
    leafA: new THREE.MeshStandardMaterial({color: 0xb3261e, roughness: 0.9, flatShading: true}),
    leafB: new THREE.MeshStandardMaterial({color: 0xd9481c, roughness: 0.9, flatShading: true}),
    leafC: new THREE.MeshStandardMaterial({color: 0xe8862a, roughness: 0.9, flatShading: true}),
    vermilion: new THREE.MeshStandardMaterial({color: 0xc0302a, roughness: 0.7, flatShading: true}),
    black: new THREE.MeshStandardMaterial({color: 0x1b1a1e, roughness: 0.7, flatShading: true}),
    stone: new THREE.MeshStandardMaterial({color: 0x8d8a84, roughness: 1, flatShading: true}),
    mountain: new THREE.MeshStandardMaterial({color: 0x3c3f5c, roughness: 1, flatShading: true})
  };
  const glowMat = new THREE.MeshBasicMaterial({color: new THREE.Color(1.0, 0.62, 0.25).multiplyScalar(2.2), toneMapped: false});

  const r = rng(42);
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + r() * 0.4;
    const rad = ARENA_RADIUS + 4 + r() * 10;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    // Keep the shrine gate view (north, -Z) clear.
    if (z < -10 && Math.abs(x) < 6) continue;
    const t = buildTree(r, mats);
    t.position.set(x, terrainHeight(x, z), z);
    t.rotation.y = r() * Math.PI;
    scene.add(t);
  }

  const torii = buildTorii(mats);
  torii.position.set(0, terrainHeight(0, -ARENA_RADIUS - 3), -ARENA_RADIUS - 3);
  scene.add(torii);

  for (const [x, z] of [[-3.5, -ARENA_RADIUS - 1.5], [3.5, -ARENA_RADIUS - 1.5], [-ARENA_RADIUS - 1, 4], [ARENA_RADIUS + 1, -3]]) {
    const l = buildLantern(mats, glowMat);
    l.position.set(x, terrainHeight(x, z), z);
    scene.add(l);
    const light = new THREE.PointLight(0xff9a4a, 6, 7, 2);
    light.position.set(x, l.position.y + 1.3, z);
    scene.add(light);
  }

  for (let i = 0; i < 14; i++) {
    const ang = r() * Math.PI * 2;
    const rad = ARENA_RADIUS + 0.5 + r() * 8;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + r() * 0.7, 0), mats.stone);
    rock.position.set(x, terrainHeight(x, z) + 0.1, z);
    rock.rotation.set(r() * 3, r() * 3, r() * 3);
    rock.scale.y = 0.6;
    rock.castShadow = rock.receiveShadow = true;
    scene.add(rock);
  }

  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + r() * 0.3;
    const rad = 120 + r() * 90;
    const h = 10 + r() * 18;
    const m = new THREE.Mesh(new THREE.ConeGeometry(28 + r() * 30, h, 5 + Math.floor(r() * 3)), mats.mountain);
    m.position.set(Math.cos(ang) * rad, h / 2 - 2, Math.sin(ang) * rad);
    m.rotation.y = r() * Math.PI;
    scene.add(m);
  }

  // Falling maple leaves.
  const leafCount = quality === 'low' ? 160 : 420;
  const leafGeo = new THREE.PlaneGeometry(0.12, 0.09);
  const leafMat = new THREE.MeshLambertMaterial({side: THREE.DoubleSide});
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  const leafData = [];
  const leafPalette = [0xc22a1c, 0xe0521f, 0xf08a2c, 0xa81f1a].map(h => new THREE.Color(h));
  for (let i = 0; i < leafCount; i++) {
    leafData.push({
      p: new THREE.Vector3((r() - 0.5) * 50, r() * 9, (r() - 0.5) * 50),
      spin: new THREE.Vector3(r() * 6, r() * 6, r() * 6),
      rot: new THREE.Euler(r() * 6, r() * 6, r() * 6),
      fall: 0.4 + r() * 0.5,
      phase: r() * 10
    });
    leaves.setColorAt(i, leafPalette[i % leafPalette.length]);
  }
  leaves.frustumCulled = false;
  scene.add(leaves);
  const dummy = new THREE.Object3D();

  return {
    sun,
    uniforms,
    terrainHeight,
    update(dt, time, focus) {
      uniforms.uTime.value = time;
      // Keep the shadow frustum centred on the action.
      sun.position.copy(focus).addScaledVector(SUN_DIR, 40);
      sun.target.position.copy(focus);
      for (let i = 0; i < leafCount; i++) {
        const L = leafData[i];
        L.p.y -= L.fall * dt;
        L.p.x += (1.1 + Math.sin(time * 0.7 + L.phase) * 0.8) * dt;
        L.p.z += Math.cos(time * 0.9 + L.phase) * 0.4 * dt;
        L.rot.x += L.spin.x * dt;
        L.rot.y += L.spin.y * dt;
        if (L.p.y < 0.05 || L.p.x > focus.x + 25) {
          L.p.set(focus.x - 25 + r() * 30, 6 + r() * 4, focus.z + (r() - 0.5) * 50);
        }
        dummy.position.copy(L.p);
        dummy.rotation.copy(L.rot);
        dummy.updateMatrix();
        leaves.setMatrixAt(i, dummy.matrix);
      }
      leaves.instanceMatrix.needsUpdate = true;
    }
  };
}
