// Procedural low-poly fighters. The weapon is posed directly (hilt position + blade
// direction in torso space) and both arms reach it with analytic two-bone IK, so every
// attack follows a clean, readable path without authored animation files.

import * as THREE from 'three';

const UP_NEG = new THREE.Vector3(0, -1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

const LOOKS = {
  player: {robe: 0x2b3866, under: 0x1a1b24, armor: 0x23252e, trim: 0xd9d2c0, skin: 0xd9a77e, head: 'kasa', hat: 0xc29d5f, scale: 1, weapon: 'katana'},
  swordsman: {robe: 0x5a1f1a, under: 0x1d1514, armor: 0x8c2a1f, trim: 0xc9a54a, skin: 0xc8956c, head: 'kabuto', hat: 0x241a18, scale: 1, weapon: 'katana'},
  spearman: {robe: 0x4a4b2c, under: 0x22211a, armor: 0x5b4630, trim: 0x8a7a54, skin: 0xc8956c, head: 'jingasa', hat: 0x2a2620, scale: 1, weapon: 'yari'},
  boss: {robe: 0xe4ddd0, under: 0x17161b, armor: 0x2a2a30, trim: 0x9c1c1c, skin: 0xd2a07a, head: 'ronin', hat: 0x15141a, scale: 1.08, weapon: 'katana'}
};

// Pose library. hilt: grip point in torso space (+Z forward, +Y up, -X is the fighter's right).
// dir: blade direction. spine: [x, y, z] torso rotation. lean: body pitch. crouch: hip drop.
const P = (hilt, dir, extra = {}) => ({hilt, dir, roll: 0, spine: [0, 0, 0], lean: 0, crouch: 0, ...extra});

export const POSES = {
  katana: {
    idle: P([-0.04, 0.2, 0.34], [0.04, 0.62, 0.78]),
    guard: P([0.02, 0.4, 0.36], [0.95, 0.28, 0.12], {roll: 1.57, crouch: 0.06}),
    slashR_wind: P([-0.3, 0.62, 0.06], [-0.32, 0.82, -0.47], {spine: [0, -0.35, 0], crouch: 0.05}),
    slashR_end: P([0.22, 0.06, 0.4], [0.62, -0.42, 0.66], {spine: [0.12, 0.35, 0], lean: 0.12, crouch: 0.1}),
    slashL_wind: P([0.28, 0.6, 0.1], [0.38, 0.84, -0.38], {spine: [0, 0.35, 0], crouch: 0.05}),
    slashL_end: P([-0.26, 0.08, 0.4], [-0.62, -0.38, 0.68], {spine: [0.12, -0.35, 0], lean: 0.12, crouch: 0.1}),
    overhead_wind: P([-0.02, 0.86, 0.06], [0, 0.5, -0.87], {spine: [-0.12, 0, 0], lean: -0.05}),
    overhead_end: P([0, 0.14, 0.46], [0, -0.38, 0.92], {spine: [0.25, 0, 0], lean: 0.2, crouch: 0.16}),
    thrust_wind: P([-0.18, 0.26, -0.04], [0.04, 0.08, 1], {spine: [0, -0.3, 0], crouch: 0.12}),
    thrust_end: P([-0.02, 0.32, 0.64], [0, 0.02, 1], {spine: [0.1, 0.1, 0], lean: 0.22, crouch: 0.14}),
    sweep_wind: P([-0.4, 0.14, -0.1], [-0.8, -0.12, -0.56], {spine: [0, -0.55, 0], crouch: 0.2}),
    sweep_end: P([0.36, 0.18, 0.3], [0.86, -0.06, 0.5], {spine: [0.05, 0.55, 0], crouch: 0.18}),
    deflected: P([-0.22, 0.72, 0.0], [-0.32, 0.9, -0.3], {spine: [-0.25, 0.2, 0], lean: -0.2}),
    hit: P([-0.08, 0.26, 0.26], [0.1, 0.7, 0.7], {spine: [-0.2, 0, 0.1], lean: -0.15}),
    broken: P([-0.1, -0.05, 0.28], [0.12, -0.82, 0.56], {spine: [0.45, 0, 0], lean: 0.3, crouch: 0.32}),
    dodge: P([-0.06, 0.18, 0.28], [0.1, 0.4, 0.9], {lean: 0.3, crouch: 0.3})
  },
  yari: {
    idle: P([-0.04, 0.16, 0.3], [0, 0.14, 0.99]),
    guard: P([0.0, 0.42, 0.34], [0.97, 0.22, 0.08], {crouch: 0.06}),
    thrust_wind: P([-0.12, 0.2, -0.08], [0, 0.1, 1], {spine: [0, -0.3, 0], crouch: 0.14}),
    thrust_end: P([0.0, 0.26, 0.72], [0, 0.02, 1], {spine: [0.12, 0.1, 0], lean: 0.25, crouch: 0.16}),
    slashR_wind: P([-0.3, 0.5, 0.06], [-0.4, 0.8, -0.4], {spine: [0, -0.3, 0]}),
    slashR_end: P([0.2, 0.1, 0.4], [0.7, -0.3, 0.6], {spine: [0, 0.3, 0], lean: 0.1}),
    deflected: P([-0.2, 0.66, 0.0], [-0.2, 0.9, -0.3], {spine: [-0.25, 0.2, 0], lean: -0.2}),
    hit: P([-0.06, 0.22, 0.24], [0, 0.3, 0.95], {spine: [-0.2, 0, 0.1], lean: -0.15}),
    broken: P([-0.1, -0.05, 0.3], [0.1, -0.6, 0.78], {spine: [0.45, 0, 0], lean: 0.3, crouch: 0.32}),
    dodge: P([-0.06, 0.16, 0.26], [0, 0.2, 0.98], {lean: 0.3, crouch: 0.3})
  }
};

function lerpArr(out, a, b, t) {
  for (let i = 0; i < a.length; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

// Blend two poses into `out` (allocation free).
export function blendPose(out, a, b, t) {
  lerpArr(out.hilt, a.hilt, b.hilt, t);
  lerpArr(out.dir, a.dir, b.dir, t);
  lerpArr(out.spine, a.spine, b.spine, t);
  out.roll = a.roll + (b.roll - a.roll) * t;
  out.lean = a.lean + (b.lean - a.lean) * t;
  out.crouch = a.crouch + (b.crouch - a.crouch) * t;
  return out;
}

export function clonePose(p) {
  return {hilt: [...p.hilt], dir: [...p.dir], spine: [...p.spine], roll: p.roll, lean: p.lean, crouch: p.crouch};
}

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({color, roughness: 0.85, metalness: 0, flatShading: true, ...opts});
}

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function buildHead(look, mats) {
  const head = new THREE.Group();
  const face = new THREE.Mesh(new THREE.IcosahedronGeometry(0.115, 1), mats.skin);
  face.position.y = 0.1;
  face.castShadow = true;
  head.add(face);
  if (look.head === 'kasa') {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.16, 14), mats.hat);
    hat.position.y = 0.24;
    hat.castShadow = true;
    head.add(hat);
  } else if (look.head === 'jingasa') {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.33, 0.1, 10), mats.hat);
    hat.position.y = 0.22;
    hat.castShadow = true;
    head.add(hat);
  } else if (look.head === 'kabuto') {
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mats.hat);
    bowl.position.y = 0.13;
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.12, 10, 1, true), mats.hat);
    guard.position.y = 0.09;
    guard.material = mats.hatSide;
    const crestL = box(0.02, 0.2, 0.02, mats.trim, 0.06, 0.34, 0.08);
    crestL.rotation.z = -0.5;
    const crestR = box(0.02, 0.2, 0.02, mats.trim, -0.06, 0.34, 0.08);
    crestR.rotation.z = 0.5;
    head.add(bowl, guard, crestL, crestR);
  } else if (look.head === 'ronin') {
    const hair = new THREE.Mesh(new THREE.IcosahedronGeometry(0.125, 1), mats.hat);
    hair.position.set(0, 0.13, -0.02);
    hair.scale.set(1, 0.9, 1.05);
    const knot = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), mats.hat);
    knot.position.set(0, 0.25, -0.08);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.014, 4, 14), mats.trim);
    band.position.y = 0.14;
    band.rotation.x = Math.PI / 2;
    // Headband tails that trail behind.
    const tail = box(0.03, 0.18, 0.01, mats.trim, 0.03, 0.06, -0.13);
    tail.rotation.x = 0.5;
    head.add(hair, knot, band, tail);
  }
  return head;
}

function buildWeapon(kind, mats) {
  const g = new THREE.Group();
  const tip = new THREE.Object3D();
  const base = new THREE.Object3D();
  if (kind === 'yari') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.3, 6), mats.shaft);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.2;
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.34, 4), mats.blade);
    blade.rotation.x = Math.PI / 2;
    blade.position.z = 1.52;
    shaft.castShadow = blade.castShadow = true;
    g.add(shaft, blade);
    base.position.z = 1.2;
    tip.position.z = 1.7;
  } else {
    const handle = box(0.032, 0.036, 0.27, mats.wrap, 0, 0, -0.04);
    const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 10), mats.trim);
    tsuba.rotation.x = Math.PI / 2;
    tsuba.position.z = 0.1;
    const bladeGeo = new THREE.BoxGeometry(0.016, 0.05, 0.82);
    // Slight curve (sori): bend the far end of the blade upward along its back edge.
    const pos = bladeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i) + 0.4;
      pos.setY(i, pos.getY(i) + 0.05 * (z / 0.8) * (z / 0.8));
    }
    bladeGeo.computeVertexNormals();
    const blade = new THREE.Mesh(bladeGeo, mats.blade);
    blade.position.z = 0.51;
    blade.castShadow = true;
    g.add(handle, tsuba, blade);
    base.position.z = 0.14;
    tip.position.set(0, 0.05, 0.9);
  }
  g.add(tip, base);
  return {group: g, tip, base};
}

export class Fighter3D {
  constructor(kind) {
    const look = LOOKS[kind];
    this.kind = kind;
    this.weaponKind = look.weapon;
    this.poses = POSES[look.weapon];
    const mats = {
      robe: mat(look.robe),
      under: mat(look.under),
      armor: mat(look.armor, {roughness: 0.55, metalness: 0.15}),
      trim: mat(look.trim, {roughness: 0.6}),
      skin: mat(look.skin),
      hat: mat(look.hat, {roughness: 0.9}),
      hatSide: mat(look.hat, {side: THREE.DoubleSide}),
      blade: mat(0xf2f5f8, {metalness: 0.55, roughness: 0.28, flatShading: false, emissive: 0x2a2e36}),
      wrap: mat(0x1c1a22),
      shaft: mat(0x3b2a1c)
    };
    this.mats = mats;
    this.flashables = [mats.robe, mats.armor, mats.skin, mats.under];

    const root = new THREE.Group();
    const body = new THREE.Group();
    const hips = new THREE.Group();
    hips.position.y = 0.95;
    root.add(body);
    body.add(hips);
    root.scale.setScalar(look.scale);

    // Hakama: flared trousers that hide most of the leg motion, like a real hakama.
    const hakama = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.36, 0.66, 10, 1, true), mats.under);
    hakama.material = mat(look.under, {side: THREE.DoubleSide});
    hakama.position.y = -0.3;
    hakama.castShadow = true;
    hips.add(hakama);
    if (kind === 'boss') {
      const haori = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 0.75, 10, 1, true), mat(look.robe, {side: THREE.DoubleSide}));
      haori.position.y = -0.05;
      haori.castShadow = true;
      hips.add(haori);
    }

    const legs = {};
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      const hip = new THREE.Group();
      hip.position.set(0.1 * s, -0.05, 0);
      hip.add(box(0.13, 0.44, 0.14, mats.under, 0, -0.22, 0));
      const knee = new THREE.Group();
      knee.position.y = -0.44;
      knee.add(box(0.11, 0.44, 0.12, mats.under, 0, -0.22, 0));
      knee.add(box(0.12, 0.06, 0.22, mats.wrap, 0, -0.47, 0.05));
      hip.add(knee);
      hips.add(hip);
      legs[side] = {hip, knee};
    }

    const spine = new THREE.Group();
    spine.position.y = 0.04;
    hips.add(spine);
    spine.add(box(0.42, 0.52, 0.26, mats.robe, 0, 0.27, 0));
    spine.add(box(0.44, 0.09, 0.28, mats.trim, 0, 0.04, 0));
    spine.add(box(0.38, 0.3, 0.06, mats.armor, 0, 0.32, 0.13));
    for (const s of [1, -1]) {
      const pad = box(0.16, 0.2, 0.22, mats.armor, 0.3 * s, 0.42, 0);
      pad.rotation.z = 0.35 * s;
      spine.add(pad);
    }
    const neck = new THREE.Group();
    neck.position.y = 0.54;
    neck.add(buildHead(look, mats));
    spine.add(neck);

    const arms = {};
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      const shoulder = new THREE.Group();
      shoulder.position.set(0.24 * s, 0.47, 0);
      shoulder.add(box(0.1, 0.3, 0.1, mats.robe, 0, -0.15, 0));
      const elbow = new THREE.Group();
      elbow.position.y = -0.3;
      elbow.add(box(0.085, 0.28, 0.085, mats.armor, 0, -0.14, 0));
      const hand = new THREE.Mesh(new THREE.IcosahedronGeometry(0.048, 0), mats.skin);
      hand.position.y = -0.29;
      elbow.add(hand);
      shoulder.add(elbow);
      spine.add(shoulder);
      arms[side] = {shoulder, elbow, upper: 0.3, fore: 0.29};
    }

    const weapon = buildWeapon(look.weapon, mats);
    spine.add(weapon.group);

    this.root = root;
    this.body = body;
    this.hips = hips;
    this.spine = spine;
    this.neck = neck;
    this.legs = legs;
    this.arms = arms;
    this.weapon = weapon;
    this.pose = clonePose(this.poses.idle);
    this.target = clonePose(this.poses.idle);
    this.gripOffset = look.weapon === 'yari' ? 0.45 : 0.13;
    this.flash = 0;
    this.walkPhase = 0;
    this._dir = new THREE.Vector3();
    this._hilt = new THREE.Vector3();
    this._grip = new THREE.Vector3();
  }

  // Two-bone IK in spine space: point the upper arm and forearm so the hand reaches `target`.
  _solveArm(arm, target, poleX) {
    const S = arm.shoulder.position;
    const a = arm.upper;
    const b = arm.fore;
    const toT = tmpV.copy(target).sub(S);
    let d = toT.length();
    d = Math.min(Math.max(d, 0.05), (a + b) * 0.999);
    toT.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    // Elbows point down and outward.
    const pole = tmpV2.set(poleX, -1, -0.35).normalize();
    pole.addScaledVector(toT, -pole.dot(toT)).normalize();
    const elbowPos = new THREE.Vector3().copy(S).addScaledVector(toT, a * cosA).addScaledVector(pole, a * sinA);
    const upperDir = elbowPos.clone().sub(S).normalize();
    arm.shoulder.quaternion.setFromUnitVectors(UP_NEG, upperDir);
    const handPos = new THREE.Vector3().copy(S).addScaledVector(toT, d);
    const foreDir = handPos.sub(elbowPos).normalize();
    tmpQ.copy(arm.shoulder.quaternion).invert();
    foreDir.applyQuaternion(tmpQ);
    arm.elbow.quaternion.setFromUnitVectors(UP_NEG, foreDir);
  }

  // Smoothly move the current pose toward the target pose, then apply it to the skeleton.
  update(dt, {rate = 22, speed = 0} = {}) {
    const k = 1 - Math.exp(-rate * dt);
    blendPose(this.pose, this.pose, this.target, k);
    const p = this.pose;

    this.body.rotation.x = p.lean;
    this.hips.position.y = 0.95 - p.crouch;
    this.spine.rotation.set(p.spine[0], p.spine[1], p.spine[2]);

    // Weapon orientation from direction + roll.
    const dir = this._dir.set(p.dir[0], p.dir[1], p.dir[2]).normalize();
    const wq = this.weapon.group.quaternion;
    wq.setFromUnitVectors(FWD, dir);
    tmpQ.setFromAxisAngle(dir, p.roll);
    wq.premultiply(tmpQ);
    const hilt = this._hilt.set(p.hilt[0], p.hilt[1], p.hilt[2]);
    this.weapon.group.position.copy(hilt);

    // Right hand on the grip, left hand lower on the handle (or further back on the spear shaft).
    this._solveArm(this.arms.R, hilt, -0.6);
    const leftGrip = this._grip.copy(hilt).addScaledVector(dir, -this.gripOffset);
    this._solveArm(this.arms.L, leftGrip, 0.6);

    // Legs: stance plus a walk cycle scaled by speed.
    this.walkPhase += dt * (4 + speed * 2.2);
    const swing = Math.min(1, speed / 4) * 0.55;
    const ph = this.walkPhase;
    const bend = p.crouch * 1.6;
    this.legs.L.hip.rotation.set(-bend * 0.6 + Math.sin(ph) * swing, 0, 0.05);
    this.legs.R.hip.rotation.set(-bend * 0.6 - Math.sin(ph) * swing, 0, -0.05);
    this.legs.L.knee.rotation.x = bend + Math.max(0, -Math.cos(ph)) * swing * 1.2;
    this.legs.R.knee.rotation.x = bend + Math.max(0, Math.cos(ph)) * swing * 1.2;
    this.hips.position.y += Math.abs(Math.sin(ph)) * swing * 0.05;

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4);
    }
    for (const m of this.flashables) m.emissive.setRGB(this.flash * 0.9, this.flash * 0.25, this.flash * 0.2);
  }

  setTarget(pose) {
    const t = this.target;
    t.hilt[0] = pose.hilt[0]; t.hilt[1] = pose.hilt[1]; t.hilt[2] = pose.hilt[2];
    t.dir[0] = pose.dir[0]; t.dir[1] = pose.dir[1]; t.dir[2] = pose.dir[2];
    t.spine[0] = pose.spine[0]; t.spine[1] = pose.spine[1]; t.spine[2] = pose.spine[2];
    t.roll = pose.roll; t.lean = pose.lean; t.crouch = pose.crouch;
  }

  tipWorld(out) {
    return this.weapon.tip.getWorldPosition(out);
  }

  baseWorld(out) {
    return this.weapon.base.getWorldPosition(out);
  }
}
