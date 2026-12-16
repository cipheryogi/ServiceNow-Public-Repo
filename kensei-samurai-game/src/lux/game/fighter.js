// Fighter state machine shared by the player and enemies, plus pose selection.

import * as THREE from 'three';
import {Fighter3D, blendPose, clonePose} from './rig.js';
import {createGuard} from './combat.js';
import {ENEMY_TYPES, PLAYER} from './constants.js';

let nextId = 1;

export function createFighter(kind, isPlayer) {
  const model = new Fighter3D(kind);
  const type = isPlayer ? null : ENEMY_TYPES[kind];
  return {
    id: nextId++,
    kind,
    isPlayer,
    type,
    model,
    pos: new THREE.Vector3(),
    facing: 0,
    speed: 0,
    hp: isPlayer ? PLAYER.hpMax : type.hpMax,
    hpMax: isPlayer ? PLAYER.hpMax : type.hpMax,
    posture: 0,
    postureMax: isPlayer ? PLAYER.postureMax : type.postureMax,
    postureDelay: 0,
    state: 'idle',
    stateTime: 0,
    stateDur: 0,
    attack: null,
    guard: createGuard(),
    dodgeDir: new THREE.Vector3(),
    deadTime: 0,
    phase2: false,
    // AI fields
    token: false,
    cooldown: 0.8 + Math.random(),
    strafeDir: Math.random() < 0.5 ? 1 : -1,
    strafeTimer: 2,
    waitSince: 0,
    hitsTaken: 0,
    hitsTimer: 0
  };
}

export function setState(f, state, dur = 0) {
  f.state = state;
  f.stateTime = 0;
  f.stateDur = dur;
  if (state !== 'attack') f.attack = null;
}

export function isFree(f) {
  return f.state === 'idle' || f.state === 'move';
}

export function startAttack(f, name, def, queue = []) {
  const d = {...def};
  if (f.phase2 && f.type?.phase2) d.windup *= f.type.phase2.windupScale;
  setState(f, 'attack');
  f.attack = {name, def: d, phase: 'windup', t: 0, hitDone: false, glinted: false, queue};
}

const easeOut = t => 1 - Math.pow(1 - t, 3);
const smooth = t => t * t * (3 - 2 * t);
const scratch = clonePose({hilt: [0, 0, 0], dir: [0, 0, 1], spine: [0, 0, 0], roll: 0, lean: 0, crouch: 0});

function poseFor(model, name, part) {
  return model.poses[`${name}_${part}`] || model.poses[`thrust_${part}`] || model.poses[`slashR_${part}`];
}

// Choose this frame's target pose from the simulation state.
export function updatePose(f) {
  const m = f.model;
  const P = m.poses;
  let rate = 20;
  switch (f.state) {
    case 'attack': {
      const a = f.attack;
      const wind = poseFor(m, a.def.pose, 'wind');
      const end = poseFor(m, a.def.pose, 'end');
      if (a.phase === 'windup') {
        // Long wind-ups (the delayed strike) reach the pose early and hold it.
        const k = Math.min(1, a.t / Math.min(a.def.windup, 0.45));
        blendPose(scratch, P.idle, wind, easeOut(k));
        if (a.def.windup > 0.8 && k >= 1) scratch.hilt[1] += Math.sin(a.t * 40) * 0.004;
        rate = 18;
      } else if (a.phase === 'active') {
        const k = easeOut(Math.min(1, a.t / a.def.active));
        blendPose(scratch, wind, end, k);
        scratch.hilt[2] += Math.sin(k * Math.PI) * 0.22;
        rate = 70;
      } else {
        blendPose(scratch, end, P.idle, smooth(Math.min(1, a.t / a.def.recovery)));
        rate = 14;
      }
      m.setTarget(scratch);
      break;
    }
    case 'guard':
      m.setTarget(P.guard);
      rate = 32;
      break;
    case 'dodge':
      m.setTarget(P.dodge);
      rate = 26;
      break;
    case 'hitstun':
      m.setTarget(P.hit);
      rate = 28;
      break;
    case 'deflected':
      m.setTarget(P.deflected);
      rate = 30;
      break;
    case 'guardBroken':
    case 'broken':
    case 'dead':
      m.setTarget(P.broken);
      rate = 12;
      break;
    default:
      m.setTarget(P.idle);
      rate = 12;
  }
  return rate;
}
