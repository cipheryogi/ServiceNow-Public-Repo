// Pure combat rules: guard, parry and hit resolution. No rendering, no Three.js,
// so the parry logic can be unit tested in Node (see __tests__/combat.test.js).

import {PARRY} from './constants.js';

export function createGuard() {
  return {
    held: false,
    pressTime: -Infinity,
    window: 0,
    penalty: 0,
    lastPress: -Infinity,
    lastPressParried: true
  };
}

// Called when the guard button goes down. Opens the perfect-parry window.
// Repeated presses that did not deflect anything shrink the window (anti-spam).
export function pressGuard(guard, now) {
  const sinceLast = now - guard.lastPress;
  if (sinceLast > PARRY.penaltyReset) {
    guard.penalty = 0;
  } else if (sinceLast < PARRY.spamInterval && !guard.lastPressParried) {
    guard.penalty = Math.min(PARRY.penaltyScale.length - 1, guard.penalty + 1);
  }
  guard.held = true;
  guard.pressTime = now;
  guard.lastPress = now;
  guard.lastPressParried = false;
  guard.window = PARRY.perfectWindow * PARRY.penaltyScale[guard.penalty];
  return guard.window;
}

export function releaseGuard(guard) {
  guard.held = false;
}

// True while the most recent press can still deflect a hit.
export function inParryWindow(guard, now) {
  const age = now - guard.pressTime;
  return age >= 0 && age <= guard.window;
}

function facingAttacker(defender, attackerPos) {
  const dx = attackerPos.x - defender.pos.x;
  const dz = attackerPos.z - defender.pos.z;
  const len = Math.hypot(dx, dz) || 1;
  const fx = Math.sin(defender.facing);
  const fz = Math.cos(defender.facing);
  return (fx * dx + fz * dz) / len >= PARRY.facingCos;
}

// Is the target inside the attack's reach and arc?
export function inReach(attacker, attack, target, targetRadius = 0.45) {
  const dx = target.pos.x - attacker.pos.x;
  const dz = target.pos.z - attacker.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist > attack.range + targetRadius) return false;
  if (dist < 0.0001) return true;
  const fx = Math.sin(attacker.facing);
  const fz = Math.cos(attacker.facing);
  const cos = (fx * dx + fz * dz) / dist;
  return cos >= Math.cos(((attack.arc / 2) * Math.PI) / 180);
}

/**
 * Decide what happens when an attack connects with a defender.
 * defender: {pos, facing, guard, invulnerable, canGuard}
 * Returns one of: 'dodged' | 'perfectParry' | 'blocked' | 'hit'
 * Posture and health changes are applied by the caller so this stays side-effect free,
 * except that a successful parry marks the guard press as used.
 */
export function resolveHit({attack, attackerPos, defender, now}) {
  if (defender.invulnerable) return 'dodged';

  const canDefend = defender.canGuard && !attack.unblockable && facingAttacker(defender, attackerPos);
  if (!canDefend) return 'hit';

  if (!attack.unparryable && inParryWindow(defender.guard, now)) {
    defender.guard.lastPressParried = true;
    defender.guard.penalty = 0;
    return 'perfectParry';
  }
  if (defender.guard.held) return 'blocked';
  return 'hit';
}
