// Run with: npm test   (node --test, no extra dependencies)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGuard, pressGuard, releaseGuard, resolveHit, inReach} from '../combat.js';
import {PARRY} from '../constants.js';

const attack = {range: 2.3, arc: 100, dmg: 10, posture: 20};
const attackerPos = {x: 0, z: 2};

function defender(overrides = {}) {
  // Standing at the origin, facing +Z, toward the attacker.
  return {pos: {x: 0, z: 0}, facing: 0, guard: createGuard(), invulnerable: false, canGuard: true, ...overrides};
}

test('press inside the window gives a perfect parry', () => {
  const d = defender();
  pressGuard(d.guard, 10);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 10 + PARRY.perfectWindow - 0.01}), 'perfectParry');
});

test('a tap parry still counts after the button is released', () => {
  const d = defender();
  pressGuard(d.guard, 10);
  releaseGuard(d.guard);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 10.05}), 'perfectParry');
});

test('holding guard past the window only blocks', () => {
  const d = defender();
  pressGuard(d.guard, 10);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 10 + PARRY.perfectWindow + 0.05}), 'blocked');
});

test('a press after the hit landed does not parry it', () => {
  const d = defender();
  pressGuard(d.guard, 10);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 9.99}), 'blocked');
});

test('no guard means a clean hit', () => {
  assert.equal(resolveHit({attack, attackerPos, defender: defender(), now: 5}), 'hit');
});

test('guard does not work when facing away from the attacker', () => {
  const d = defender({facing: Math.PI});
  pressGuard(d.guard, 10);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 10.05}), 'hit');
});

test('unblockable attacks ignore parry and guard', () => {
  const d = defender();
  pressGuard(d.guard, 10);
  assert.equal(resolveHit({attack: {...attack, unblockable: true}, attackerPos, defender: d, now: 10.05}), 'hit');
});

test('dodge invulnerability beats every attack', () => {
  const d = defender({invulnerable: true});
  assert.equal(resolveHit({attack: {...attack, unblockable: true}, attackerPos, defender: d, now: 1}), 'dodged');
});

test('a defender who cannot guard (attacking, stunned) is hit even with a fresh press', () => {
  const d = defender({canGuard: false});
  pressGuard(d.guard, 10);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 10.05}), 'hit');
});

test('spamming guard shrinks the window, and it recovers after a pause', () => {
  const g = createGuard();
  const w0 = pressGuard(g, 0);
  const w1 = pressGuard(g, 0.3);
  const w2 = pressGuard(g, 0.6);
  assert.equal(w0, PARRY.perfectWindow);
  assert.ok(w1 < w0 && w2 < w1, `expected shrinking windows, got ${w0}, ${w1}, ${w2}`);
  const wReset = pressGuard(g, 0.6 + PARRY.penaltyReset + 0.1);
  assert.equal(wReset, PARRY.perfectWindow);
});

test('chained parries against a combo are not penalised', () => {
  const d = defender();
  pressGuard(d.guard, 10);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 10.08}), 'perfectParry');
  // Second hit of the combo 0.35 s later, player presses again just before it.
  const w = pressGuard(d.guard, 10.4);
  assert.equal(w, PARRY.perfectWindow);
  assert.equal(resolveHit({attack, attackerPos, defender: d, now: 10.45}), 'perfectParry');
});

test('reach and arc checks', () => {
  const attacker = {pos: {x: 0, z: 0}, facing: 0};
  assert.equal(inReach(attacker, attack, {pos: {x: 0, z: 2}}), true);
  assert.equal(inReach(attacker, attack, {pos: {x: 0, z: 3}}), false);
  assert.equal(inReach(attacker, attack, {pos: {x: 0, z: -2}}), false);
});
