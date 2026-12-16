// Enemy behaviour: approach, circle, attack only when holding an attack token.
// Tokens keep the fight readable: only one or two enemies commit to an attack at a time.

import {GLINT_LEAD} from './constants.js';
import {isFree, startAttack} from './fighter.js';

function angleTo(from, to) {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

export function turnToward(f, target, maxStep) {
  let d = target - f.facing;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  f.facing += Math.max(-maxStep, Math.min(maxStep, d));
}

function pickSequence(type) {
  const total = type.attacks.reduce((s, a) => s + a.weight, 0);
  let r = Math.random() * total;
  for (const a of type.attacks) {
    r -= a.weight;
    if (r <= 0) return a.seq;
  }
  return type.attacks[0].seq;
}

export function startSequence(f, seq) {
  const [first, ...rest] = seq;
  startAttack(f, first, f.type.moves[first], rest);
}

export function updateEnemy(f, player, dt) {
  const type = f.type;
  const toPlayer = angleTo(f.pos, player.pos);
  const dist = Math.hypot(player.pos.x - f.pos.x, player.pos.z - f.pos.z);
  f.speed = 0;

  if (f.state === 'attack') {
    const a = f.attack;
    // Track the player during the wind-up, then commit once the glint shows.
    if (a.phase === 'windup' && a.def.windup - a.t > GLINT_LEAD) turnToward(f, toPlayer, 3.0 * dt);
    if (a.phase === 'active' && dist > 1.2) {
      f.pos.x += Math.sin(f.facing) * 2.2 * dt;
      f.pos.z += Math.cos(f.facing) * 2.2 * dt;
    }
    return;
  }
  if (!isFree(f) || player.state === 'dead') return;

  f.cooldown -= dt;
  turnToward(f, toPlayer, 6 * dt);
  const hasToken = f.kind === 'boss' || f.token;

  if (hasToken) {
    if (dist > type.engageRange) {
      const sp = dist > 6 ? type.speed * 1.3 : type.speed;
      f.pos.x += Math.sin(toPlayer) * sp * dt;
      f.pos.z += Math.cos(toPlayer) * sp * dt;
      f.speed = sp;
      f.state = 'move';
    } else if (f.cooldown <= 0) {
      startSequence(f, pickSequence(type));
    } else {
      f.state = 'idle';
    }
    return;
  }

  // No token: hold a ring around the player and circle.
  f.strafeTimer -= dt;
  if (f.strafeTimer <= 0) {
    f.strafeDir = -f.strafeDir;
    f.strafeTimer = 1.8 + Math.random() * 2.2;
  }
  const radial = (dist - type.waitRadius) * 1.2;
  const tang = f.strafeDir * type.speed * 0.45;
  const rx = Math.sin(toPlayer);
  const rz = Math.cos(toPlayer);
  const vx = rx * radial + rz * tang;
  const vz = rz * radial - rx * tang;
  const sp = Math.min(type.speed, Math.hypot(vx, vz));
  const len = Math.hypot(vx, vz) || 1;
  f.pos.x += (vx / len) * sp * dt;
  f.pos.z += (vz / len) * sp * dt;
  f.speed = sp;
  f.state = sp > 0.2 ? 'move' : 'idle';
}
