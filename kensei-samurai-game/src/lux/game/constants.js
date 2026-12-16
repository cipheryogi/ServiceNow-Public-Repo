// Tuning values for Kensei. All times are in seconds of simulation time.
// The simulation runs at a fixed step so parry windows never depend on frame rate.

export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;

export const ARENA_RADIUS = 13;

export const PARRY = {
  // A guard press deflects any parryable hit that lands within this window after the press.
  perfectWindow: 0.16,
  // Pressing guard again within this interval after a press that did not deflect counts as spam.
  spamInterval: 0.5,
  // After this much time without pressing guard, the spam penalty resets.
  penaltyReset: 0.9,
  // Window multiplier per spam penalty level (0..3).
  penaltyScale: [1, 0.66, 0.4, 0.25],
  // Guard only works against attacks coming from the front (cosine of the half-angle).
  facingCos: Math.cos((80 * Math.PI) / 180),
  // Slow motion after a perfect parry.
  hitstopScale: 0.2,
  hitstopTime: 0.14,
  // How long the player has to land a riposte after a perfect parry.
  riposteWindow: 0.85
};

export const PLAYER = {
  hpMax: 100,
  postureMax: 100,
  walkSpeed: 4.2,
  sprintSpeed: 6.6,
  guardSpeed: 2.0,
  radius: 0.45,
  postureRegen: 18,
  postureRegenDelay: 1.0,
  dodge: {duration: 0.42, iStart: 0.03, iEnd: 0.3, speed: 9.5, cooldown: 0.18},
  inputBuffer: 0.22,
  hitstun: 0.38,
  guardBreakStun: 1.1,
  deflectedStun: 0.55,
  softLockRange: 5
};

// Attack definition fields:
// windup/active/recovery: phase lengths. range/arc: reach in metres and full arc in degrees.
// dmg: health damage on a clean hit. posture: posture damage when blocked or parried.
// unblockable: ignores guard and parry, must be dodged. pose: animation set.
// chain: next attack in a combo, started automatically by enemies or by player input.
export const PLAYER_ATTACKS = {
  light1: {windup: 0.12, active: 0.1, recovery: 0.3, range: 2.3, arc: 110, dmg: 12, posture: 12, pose: 'slashR', chainTo: 'light2'},
  light2: {windup: 0.1, active: 0.1, recovery: 0.3, range: 2.3, arc: 110, dmg: 12, posture: 12, pose: 'slashL', chainTo: 'light3'},
  light3: {windup: 0.16, active: 0.11, recovery: 0.42, range: 2.5, arc: 90, dmg: 18, posture: 18, pose: 'overhead'},
  heavy: {windup: 0.42, active: 0.12, recovery: 0.48, range: 2.6, arc: 100, dmg: 24, posture: 34, pose: 'overhead', guardBreaker: true},
  riposte: {windup: 0.07, active: 0.1, recovery: 0.34, range: 2.6, arc: 120, dmg: 36, posture: 45, pose: 'thrust', unparryable: true},
  finisher: {windup: 0.05, active: 0.15, recovery: 0.6, range: 2.8, arc: 140, dmg: 999, posture: 0, pose: 'thrust', unparryable: true}
};

// How far ahead of the active phase the weapon glint appears. Fixed so players can learn it.
export const GLINT_LEAD = 0.3;

export const ENEMY_TYPES = {
  swordsman: {
    hpMax: 60,
    postureMax: 70,
    speed: 3.3,
    engageRange: 2.0,
    waitRadius: 4.6,
    blockChance: 0.3,
    parryChance: 0,
    cooldown: [0.9, 1.7],
    attacks: [
      {weight: 3, seq: ['slash']},
      {weight: 2, seq: ['slash', 'slash2']}
    ],
    moves: {
      slash: {windup: 0.6, active: 0.12, recovery: 0.65, range: 2.3, arc: 100, dmg: 14, posture: 22, pose: 'slashR'},
      slash2: {windup: 0.38, active: 0.12, recovery: 0.7, range: 2.3, arc: 100, dmg: 14, posture: 22, pose: 'slashL'}
    }
  },
  spearman: {
    hpMax: 55,
    postureMax: 60,
    speed: 3.0,
    engageRange: 3.0,
    waitRadius: 5.6,
    blockChance: 0.18,
    parryChance: 0,
    cooldown: [1.1, 1.9],
    attacks: [
      {weight: 3, seq: ['thrust']},
      {weight: 2, seq: ['redThrust']}
    ],
    moves: {
      thrust: {windup: 0.72, active: 0.14, recovery: 0.75, range: 3.5, arc: 40, dmg: 16, posture: 26, pose: 'thrust'},
      redThrust: {windup: 0.9, active: 0.16, recovery: 0.85, range: 3.7, arc: 40, dmg: 22, posture: 30, pose: 'thrust', unblockable: true}
    }
  },
  boss: {
    hpMax: 260,
    postureMax: 150,
    speed: 3.8,
    engageRange: 2.2,
    waitRadius: 3.5,
    blockChance: 0.45,
    parryChance: 0.22,
    cooldown: [0.45, 1.1],
    attacks: [
      {weight: 3, seq: ['b1', 'b2', 'b3']},
      {weight: 2, seq: ['delayed']},
      {weight: 2, seq: ['sweep']},
      {weight: 2, seq: ['b1', 'delayed']}
    ],
    moves: {
      b1: {windup: 0.5, active: 0.11, recovery: 0.32, range: 2.4, arc: 110, dmg: 15, posture: 22, pose: 'slashR'},
      b2: {windup: 0.3, active: 0.11, recovery: 0.32, range: 2.4, arc: 110, dmg: 15, posture: 22, pose: 'slashL'},
      b3: {windup: 0.36, active: 0.12, recovery: 0.8, range: 2.6, arc: 90, dmg: 20, posture: 30, pose: 'overhead'},
      // Held wind-up that punishes guessing: read the glint, not the pose.
      delayed: {windup: 1.15, active: 0.12, recovery: 0.75, range: 2.6, arc: 90, dmg: 24, posture: 34, pose: 'overhead'},
      sweep: {windup: 0.82, active: 0.16, recovery: 0.85, range: 2.9, arc: 220, dmg: 26, posture: 30, pose: 'sweep', unblockable: true}
    },
    phase2: {threshold: 0.5, windupScale: 0.8, cooldownScale: 0.7}
  }
};

export const WAVES = [
  ['swordsman', 'swordsman'],
  ['swordsman', 'spearman', 'swordsman'],
  ['spearman', 'swordsman', 'spearman', 'swordsman'],
  ['boss']
];

export const ENEMY_POSTURE_REGEN = 12;
export const ENEMY_POSTURE_DELAY = 1.5;
export const BROKEN_TIME = 2.2;
export const WAVE_HEAL = 35;
export const WAVE_GAP = 3.2;
