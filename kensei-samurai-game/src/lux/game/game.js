// Kensei game engine entry point. Loaded only in the browser (dynamic import from the page).

import * as THREE from 'three';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

import {
  ARENA_RADIUS, BROKEN_TIME, ENEMY_POSTURE_DELAY, ENEMY_POSTURE_REGEN, GLINT_LEAD,
  PARRY, PLAYER, PLAYER_ATTACKS, SIM_DT, WAVES, WAVE_GAP, WAVE_HEAL
} from './constants.js';
import {inReach, pressGuard, releaseGuard, resolveHit} from './combat.js';
import {createFighter, isFree, setState, startAttack, updatePose} from './fighter.js';
import {turnToward, updateEnemy} from './ai.js';
import {buildWorld} from './world.js';
import {createFx, Trail} from './fx.js';
import {createAudio} from './audio.js';
import {createInput} from './input.js';

const BUFFERABLE = new Set(['light', 'heavy', 'dodge', 'guardDown']);

export function createGame(container, {onSnapshot = () => {}, onEvent = () => {}, quality = 'high'} = {}) {
  // Renderer
  const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
  let pixelRatio = Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1 : 1.75);
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  Object.assign(canvas.style, {display: 'block', width: '100%', height: '100%', outline: 'none'});
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);

  const world = buildWorld(scene, {quality});
  const fx = createFx(scene);
  const audio = createAudio();
  const input = createInput(canvas);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.45, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Fighters
  const player = createFighter('player', true);
  scene.add(player.model.root);
  const playerTrail = new Trail(scene, 0xcfe2ff);
  let enemies = [];

  // Game state
  const G = {
    phase: 'title', // title | intro | playing | paused | defeat | victory
    wave: -1,
    waveTimer: 0,
    simTime: 0,
    realTime: 0,
    timeScale: 1,
    hitstopUntil: 0,
    riposteUntil: -1,
    lockTarget: null,
    tokenGap: 0,
    stats: {perfectParries: 0, blocks: 0, dodges: 0, hitsTaken: 0, kills: 0, startTime: 0, endTime: 0},
    buffered: null,
    endTimer: 0
  };
  const cam = {yaw: 0, pitch: 0.18, dist: 5.2, shake: 0, pos: new THREE.Vector3(), look: new THREE.Vector3()};

  function resetPlayer() {
    player.pos.set(0, 0, 6);
    player.facing = Math.PI;
    player.hp = player.hpMax;
    player.posture = 0;
    player.model.root.rotation.set(0, 0, 0);
    setState(player, 'idle');
    cam.yaw = Math.PI;
  }
  resetPlayer();

  function emit(type, data = {}) {
    onEvent({type, ...data});
  }

  function clearEnemies() {
    for (const e of enemies) {
      scene.remove(e.model.root);
      e.trail.dispose(scene);
    }
    enemies = [];
  }

  function spawnWave(i) {
    clearEnemies();
    const kinds = WAVES[i];
    const base = Math.atan2(-player.pos.x, -player.pos.z);
    kinds.forEach((kind, n) => {
      const e = createFighter(kind, false);
      const ang = base + (n - (kinds.length - 1) / 2) * 0.7;
      const r = kind === 'boss' ? 8 : 10;
      e.pos.set(Math.sin(ang) * r, 0, Math.cos(ang) * r);
      e.facing = Math.atan2(player.pos.x - e.pos.x, player.pos.z - e.pos.z);
      e.trail = new Trail(scene, kind === 'boss' ? 0xffd2d2 : 0xfff0d8);
      e.cooldown = 1.2 + n * 0.6;
      scene.add(e.model.root);
      enemies.push(e);
    });
    audio.play('wave');
    emit('waveStart', {wave: i + 1, total: WAVES.length, boss: kinds.includes('boss')});
  }

  function alive(list = enemies) {
    return list.filter(e => e.state !== 'dead');
  }

  function nearestEnemy(maxDist = Infinity, filter = () => true) {
    let best = null;
    let bd = maxDist;
    for (const e of alive()) {
      if (!filter(e)) continue;
      const d = e.pos.distanceTo(player.pos);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function angleTo(a, b) {
    return Math.atan2(b.pos.x - a.pos.x, b.pos.z - a.pos.z);
  }

  function hitstop(scale, duration) {
    G.timeScale = scale;
    G.hitstopUntil = G.realTime + duration;
  }

  // ---- Combat resolution ----------------------------------------------------

  function addPosture(f, amount) {
    f.posture = Math.min(f.postureMax, f.posture + amount);
    f.postureDelay = f.isPlayer ? PLAYER.postureRegenDelay : ENEMY_POSTURE_DELAY;
    return f.posture >= f.postureMax;
  }

  function contactPoint(a, b, out) {
    return out.copy(a.pos).lerp(b.pos, 0.55).setY(1.35);
  }
  const cp = new THREE.Vector3();

  function damage(target, amount, attacker) {
    target.hp = Math.max(0, target.hp - amount);
    target.model.flash = 1;
    if (target.hp <= 0) {
      setState(target, 'dead');
      target.deadTime = 0;
      if (target.isPlayer) {
        emit('playerDown');
      } else {
        G.stats.kills++;
        if (target.token) target.token = false;
        emit('kill', {kind: target.kind});
      }
      return true;
    }
    if (target.isPlayer) {
      setState(target, 'hitstun', PLAYER.hitstun);
    } else {
      const armored = target.kind === 'boss' && target.state === 'attack';
      if (!armored) setState(target, 'hitstun', 0.32);
      target.hitsTaken++;
      target.hitsTimer = 1.2;
    }
    if (attacker && !target.isPlayer && target.state === 'hitstun') {
      // Small knockback so combos read physically.
      target.pos.x += Math.sin(attacker.facing) * 0.25;
      target.pos.z += Math.cos(attacker.facing) * 0.25;
    }
    return false;
  }

  function breakPosture(f) {
    if (f.isPlayer) {
      setState(f, 'guardBroken', PLAYER.guardBreakStun);
      f.posture = f.postureMax * 0.4;
      audio.play('guardBreak');
      emit('guardBreak');
    } else {
      setState(f, 'broken', BROKEN_TIME);
      audio.play('guardBreak');
      emit('postureBroken', {kind: f.kind});
    }
    if (f.token) f.token = false;
  }

  // Enemy defence against the player's attacks is a dice roll made when the hit lands.
  function enemyDefends(e, def) {
    if (def.unparryable || e.state === 'broken') return null;
    const canReact = isFree(e) || e.state === 'guard' || (e.state === 'hitstun' && e.hitsTaken >= 2);
    if (!canReact) return null;
    const t = e.type;
    const comboBonus = e.hitsTaken >= 2 ? 0.35 : 0;
    if (Math.random() < t.parryChance * (e.phase2 ? 1.4 : 1)) return 'parry';
    if (Math.random() < t.blockChance + comboBonus) return 'block';
    return null;
  }

  function resolvePlayerAttack(def) {
    const targets = alive().filter(e => inReach(player, def, e));
    if (!targets.length) return;
    for (const e of targets) {
      if (player.attack.name === 'finisher') {
        if (e.state !== 'broken') continue;
        const amount = e.kind === 'boss' ? e.hpMax * 0.3 : 999;
        fx.finisher(contactPoint(player, e, cp));
        audio.play('finisher');
        hitstop(0.25, 0.45);
        cam.shake = 0.5;
        e.posture = 0;
        const dead = damage(e, amount, player);
        if (!dead) setState(e, 'hitstun', 0.8);
        emit('finisher', {kind: e.kind});
        continue;
      }
      const defence = enemyDefends(e, def);
      contactPoint(player, e, cp);
      if (defence === 'parry') {
        setState(e, 'guard', 0.3);
        setState(player, 'deflected', PLAYER.deflectedStun);
        fx.clash(cp, true);
        audio.play('parry');
        cam.shake = 0.25;
        emit('enemyParried');
        return;
      }
      if (defence === 'block') {
        setState(e, 'guard', 0.35);
        e.facing = angleTo(e, player);
        fx.clash(cp, false);
        audio.play('block');
        if (addPosture(e, def.posture * (def.guardBreaker ? 1.4 : 0.8))) breakPosture(e);
        continue;
      }
      fx.hit(cp);
      audio.play('hit');
      cam.shake = Math.max(cam.shake, 0.12);
      if (addPosture(e, def.posture) && e.hp - def.dmg > 0) {
        damage(e, def.dmg, player);
        breakPosture(e);
      } else {
        damage(e, def.dmg, player);
      }
    }
  }

  function resolveEnemyAttack(e, def) {
    if (player.state === 'dead' || !inReach(e, def, player, PLAYER.radius)) return false;
    const dodging = player.state === 'dodge' && player.stateTime >= PLAYER.dodge.iStart && player.stateTime <= PLAYER.dodge.iEnd;
    const canGuard = player.state === 'guard' || isFree(player);
    const outcome = resolveHit({
      attack: def,
      attackerPos: e.pos,
      defender: {pos: player.pos, facing: player.facing, guard: player.guard, invulnerable: dodging, canGuard},
      now: G.simTime
    });
    contactPoint(e, player, cp);
    if (outcome === 'dodged') {
      G.stats.dodges++;
      emit('dodged');
      return true;
    }
    if (outcome === 'perfectParry') {
      G.stats.perfectParries++;
      fx.clash(cp, true);
      audio.play('parry');
      hitstop(PARRY.hitstopScale, PARRY.hitstopTime);
      cam.shake = 0.3;
      G.riposteUntil = G.simTime + PARRY.riposteWindow;
      player.posture = Math.max(0, player.posture - 8);
      const broke = addPosture(e, def.posture * (e.kind === 'boss' ? 0.9 : 1.3));
      if (broke) breakPosture(e);
      // The boss presses on through a parried combo (posture damage only), so his strings
      // become a rhythm test. Everyone else staggers.
      else if (!(e.kind === 'boss' && e.attack?.queue.length)) setState(e, 'deflected', e.kind === 'boss' ? 0.5 : 0.7);
      if (e.token && e.state !== 'attack') e.token = false;
      emit('perfectParry');
      return true;
    }
    if (outcome === 'blocked') {
      G.stats.blocks++;
      fx.clash(cp, false);
      audio.play('block');
      cam.shake = Math.max(cam.shake, 0.1);
      if (addPosture(player, def.posture)) breakPosture(player);
      emit('blocked');
      return true;
    }
    G.stats.hitsTaken++;
    fx.hit(cp);
    audio.play('hurt');
    cam.shake = 0.35;
    addPosture(player, def.posture * 0.3);
    damage(player, def.dmg, e);
    emit('hurt', {unblockable: !!def.unblockable});
    return true;
  }

  // ---- Fighter stepping ------------------------------------------------------

  function stepAttack(f, dt) {
    const a = f.attack;
    a.t += dt;
    if (a.phase === 'windup') {
      if (!f.isPlayer && !a.glinted && a.def.windup - a.t <= GLINT_LEAD) {
        a.glinted = true;
        fx.glint(out => f.model.tipWorld(out), !!a.def.unblockable);
        audio.play(a.def.unblockable ? 'danger' : 'glint');
        if (a.def.unblockable) emit('danger');
      }
      if (a.t >= a.def.windup) {
        a.phase = 'active';
        a.t = 0;
        audio.play(a.def.posture >= 30 ? 'heavySwing' : 'swing');
      }
    } else if (a.phase === 'active') {
      if (!a.hitDone) {
        if (f.isPlayer) {
          // Player hits resolve once, at the start of the active phase, against everyone in reach.
          a.hitDone = true;
          resolvePlayerAttack(a.def);
        } else if (resolveEnemyAttack(f, a.def)) {
          a.hitDone = true;
        }
      }
      if (f.state !== 'attack') return;
      if (a.t >= a.def.active) {
        a.phase = 'recovery';
        a.t = 0;
      }
    } else if (a.t >= a.def.recovery) {
      if (!f.isPlayer && a.queue.length) {
        const [next, ...rest] = a.queue;
        startAttack(f, next, f.type.moves[next], rest);
      } else {
        setState(f, 'idle');
        if (!f.isPlayer) {
          f.token = false;
          f.waitSince = G.simTime;
          const [lo, hi] = f.type.cooldown;
          f.cooldown = (lo + Math.random() * (hi - lo)) * (f.phase2 ? f.type.phase2.cooldownScale : 1);
        }
      }
    }
  }

  function stepTimers(f, dt) {
    f.stateTime += dt;
    if (f.stateDur > 0 && f.stateTime >= f.stateDur && f.state !== 'attack' && f.state !== 'dead') {
      if (f.state === 'broken') f.posture = f.postureMax * 0.5;
      // Still holding guard after a stun: the guard comes back up, but no new parry window opens.
      setState(f, f.isPlayer && f.guard.held ? 'guard' : 'idle');
    }
    if (f.postureDelay > 0) f.postureDelay -= dt;
    else if (f.state !== 'guard' || !f.isPlayer) {
      const regen = f.isPlayer ? PLAYER.postureRegen : ENEMY_POSTURE_REGEN;
      f.posture = Math.max(0, f.posture - regen * dt);
    }
    if (!f.isPlayer) {
      f.hitsTimer -= dt;
      if (f.hitsTimer <= 0) f.hitsTaken = 0;
    }
  }

  function tryPlayerAction(type) {
    const st = player.state;
    const a = player.attack;
    const inRecovery = st === 'attack' && a.phase === 'recovery';
    const free = isFree(player) || st === 'guard';

    if (type === 'guardDown') {
      const cancellable = st === 'attack' && a.phase === 'windup';
      if (!(free || cancellable || (inRecovery && a.t > a.def.recovery * 0.5))) return false;
      pressGuard(player.guard, G.simTime);
      setState(player, 'guard');
      // Guard assist: turn toward the enemy about to strike, so a correct read is not lost to camera angle.
      if (!G.lockTarget) {
        const threat = nearestEnemy(6, e => e.state === 'attack') || nearestEnemy(4);
        if (threat) player.facing = angleTo(player, threat);
      }
      return true;
    }
    if (type === 'dodge') {
      if (!(free || (inRecovery && a.t > a.def.recovery * 0.4))) return false;
      const ax = input.axis();
      const dir = moveVector(ax);
      if (dir.lengthSq() < 0.01) dir.set(-Math.sin(player.facing), 0, -Math.cos(player.facing));
      player.dodgeDir.copy(dir.normalize());
      releaseGuard(player.guard);
      setState(player, 'dodge', PLAYER.dodge.duration);
      audio.play('dodge');
      return true;
    }
    if (type === 'light' || type === 'heavy') {
      const chain = st === 'attack' && a.def.chainTo && type === 'light' &&
        ((a.phase === 'recovery' && a.t > 0.04) || false);
      if (!(free || chain)) return false;
      releaseGuard(player.guard);
      let name;
      const broken = nearestEnemy(PLAYER_ATTACKS.finisher.range + 0.4, e => e.state === 'broken');
      if (type === 'light' && broken) name = 'finisher';
      else if (type === 'light' && G.simTime <= G.riposteUntil) name = 'riposte';
      else if (type === 'heavy') name = 'heavy';
      else name = chain ? a.def.chainTo : 'light1';
      const target = broken || G.lockTarget || nearestEnemy(PLAYER.softLockRange);
      if (target) player.facing = angleTo(player, target);
      if (name === 'riposte') G.riposteUntil = -1;
      startAttack(player, name, PLAYER_ATTACKS[name]);
      return true;
    }
    return false;
  }

  const mv = new THREE.Vector3();
  function moveVector(ax) {
    const fx_ = Math.sin(cam.yaw);
    const fz_ = Math.cos(cam.yaw);
    // Screen right is forward rotated -90 degrees about Y.
    return mv.set(fx_ * ax.z - fz_ * ax.x, 0, fz_ * ax.z + fx_ * ax.x);
  }

  const events = [];
  function handleInput(realT) {
    input.drain(realT, events);
    for (const ev of events) {
      if (ev.type === 'lock') {
        G.lockTarget = G.lockTarget ? null : nearestEnemy(15);
        continue;
      }
      if (ev.type === 'mute') {
        G.muted = !G.muted;
        audio.setMuted(G.muted);
        emit('mute', {muted: G.muted});
        continue;
      }
      if (ev.type === 'guardUp') {
        releaseGuard(player.guard);
        if (player.state === 'guard') setState(player, 'idle');
        if (G.buffered?.type === 'guardDown') G.buffered = null;
        continue;
      }
      if (player.state === 'dead') continue;
      if (!tryPlayerAction(ev.type) && BUFFERABLE.has(ev.type)) {
        G.buffered = {type: ev.type, until: G.simTime + PLAYER.inputBuffer};
      } else if (G.buffered && G.buffered.type === ev.type) {
        G.buffered = null;
      }
    }
    if (G.buffered) {
      if (G.simTime > G.buffered.until) G.buffered = null;
      else if (tryPlayerAction(G.buffered.type)) G.buffered = null;
    }
  }

  function stepPlayer(dt) {
    const ax = input.axis();
    const st = player.state;
    player.speed = 0;
    if (st === 'idle' || st === 'move' || st === 'guard') {
      const dir = moveVector(ax);
      const moving = dir.lengthSq() > 0.01;
      if (moving) {
        dir.normalize();
        const sp = st === 'guard' ? PLAYER.guardSpeed : ax.sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
        player.pos.addScaledVector(dir, sp * dt);
        player.speed = sp;
        if (!G.lockTarget && st !== 'guard') turnToward(player, Math.atan2(dir.x, dir.z), 12 * dt);
        if (st === 'idle') player.state = 'move';
      } else if (st === 'move') {
        player.state = 'idle';
      }
      if (G.lockTarget) turnToward(player, angleTo(player, G.lockTarget), 14 * dt);
    } else if (st === 'dodge') {
      const k = 1 - player.stateTime / PLAYER.dodge.duration;
      player.pos.addScaledVector(player.dodgeDir, PLAYER.dodge.speed * Math.max(0.15, k) * dt);
      player.speed = 6;
    } else if (st === 'attack') {
      const a = player.attack;
      if (a.phase === 'active') {
        const lunge = a.name === 'riposte' || a.name === 'finisher' ? 4 : 1.8;
        player.pos.x += Math.sin(player.facing) * lunge * dt;
        player.pos.z += Math.cos(player.facing) * lunge * dt;
      }
    }
  }

  function separate() {
    const all = [player, ...alive()];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i];
        const b = all[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        const min = 0.95;
        if (d > 0 && d < min) {
          const push = (min - d) / 2;
          a.pos.x -= (dx / d) * push; a.pos.z -= (dz / d) * push;
          b.pos.x += (dx / d) * push; b.pos.z += (dz / d) * push;
        }
      }
    }
    for (const f of all) {
      const r = Math.hypot(f.pos.x, f.pos.z);
      if (r > ARENA_RADIUS) f.pos.multiplyScalar(ARENA_RADIUS / r);
    }
  }

  function manageTokens(dt) {
    G.tokenGap -= dt;
    const living = alive().filter(e => e.kind !== 'boss');
    const holders = living.filter(e => e.token).length;
    const maxTokens = G.wave >= 2 ? 2 : 1;
    if (holders >= maxTokens || G.tokenGap > 0) return;
    const candidates = living.filter(e => !e.token && isFree(e) && e.cooldown <= 0);
    if (!candidates.length) return;
    candidates.sort((a, b) => a.waitSince - b.waitSince);
    candidates[0].token = true;
    G.tokenGap = 0.75;
  }

  function simStep(dt) {
    G.simTime += dt;
    stepTimers(player, dt);
    if (player.state === 'attack') stepAttack(player, dt);
    stepPlayer(dt);

    for (const e of enemies) {
      if (e.state === 'dead') {
        e.deadTime += dt;
        continue;
      }
      stepTimers(e, dt);
      if (e.kind === 'boss' && !e.phase2 && e.hp / e.hpMax <= e.type.phase2.threshold) {
        e.phase2 = true;
        emit('bossPhase2');
      }
      updateEnemy(e, player, dt);
      if (e.state === 'attack') stepAttack(e, dt);
    }
    if (G.phase === 'playing') manageTokens(dt);
    separate();
  }

  // ---- Flow -------------------------------------------------------------------

  function stepFlow(dt) {
    if (G.phase === 'intro') {
      G.waveTimer -= dt;
      if (G.waveTimer <= 0) {
        G.phase = 'playing';
        spawnWave(G.wave);
      }
      return;
    }
    if (G.phase !== 'playing') return;
    if (player.state === 'dead') {
      G.endTimer += dt;
      if (G.endTimer > 1.6) endGame('defeat');
      return;
    }
    if (G.lockTarget && G.lockTarget.state === 'dead') G.lockTarget = nearestEnemy(15);
    if (enemies.length && alive().length === 0) {
      G.endTimer += dt;
      if (G.endTimer < 1.4) return;
      G.endTimer = 0;
      if (G.wave >= WAVES.length - 1) {
        endGame('victory');
      } else {
        player.hp = Math.min(player.hpMax, player.hp + WAVE_HEAL);
        G.wave++;
        G.phase = 'intro';
        G.waveTimer = WAVE_GAP;
        emit('waveClear', {next: G.wave + 1, total: WAVES.length, boss: WAVES[G.wave].includes('boss'), heal: WAVE_HEAL});
      }
    }
  }

  function endGame(result) {
    G.phase = result;
    G.stats.endTime = G.simTime;
    input.releaseLock();
    if (result === 'victory') audio.play('victory');
    emit(result, {stats: {...G.stats, time: G.stats.endTime - G.stats.startTime}});
    pushSnapshot(true);
  }

  // ---- Rendering --------------------------------------------------------------

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();

  function renderFighter(f, dt) {
    const rate = updatePose(f);
    const m = f.model;
    m.update(dt, {rate, speed: f.speed});
    m.root.position.set(f.pos.x, world.terrainHeight(f.pos.x, f.pos.z), f.pos.z);
    m.root.rotation.y = f.facing;
    if (f.state === 'dead') {
      const k = Math.min(1, f.deadTime / 0.7);
      m.root.rotation.x = -1.45 * k * k;
      if (f.deadTime > 2.6) m.root.position.y -= (f.deadTime - 2.6) * 0.6;
    }
    const trail = f.isPlayer ? playerTrail : f.trail;
    if (trail) {
      const active = f.state === 'attack' && f.attack.phase === 'active';
      if (active && !f.isPlayer) trail.setColor(f.attack.def.unblockable ? 0xff5040 : 0xfff0d8);
      trail.push(m.baseWorld(tmpA), m.tipWorld(tmpB), active);
    }
  }

  function updateCamera(dt) {
    const look = input.look;
    if (G.phase === 'playing' || G.phase === 'intro') {
      cam.yaw -= look.dx * 0.0026;
      cam.pitch = Math.max(-0.2, Math.min(0.75, cam.pitch + look.dy * 0.002));
    }
    look.dx = look.dy = 0;
    const lt = G.lockTarget;
    if (lt) {
      const want = Math.atan2(lt.pos.x - player.pos.x, lt.pos.z - player.pos.z);
      let d = want - cam.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      cam.yaw += d * (1 - Math.exp(-5 * dt));
    }
    if (G.phase === 'title') cam.yaw += dt * 0.12;
    const fy = Math.sin(cam.yaw);
    const fz = Math.cos(cam.yaw);
    const h = world.terrainHeight(player.pos.x, player.pos.z);
    const dist = G.phase === 'title' ? 7 : cam.dist;
    const target = tmpA.set(player.pos.x, h + 1.45, player.pos.z);
    if (lt) target.lerp(tmpB.set(lt.pos.x, h + 1.2, lt.pos.z), 0.3);
    const want = tmpB.set(
      player.pos.x - fy * dist * Math.cos(cam.pitch),
      h + 1.6 + Math.sin(cam.pitch) * dist,
      player.pos.z - fz * dist * Math.cos(cam.pitch)
    );
    const k = 1 - Math.exp(-10 * dt);
    cam.pos.lerp(want, k);
    cam.look.lerp(target, k);
    camera.position.copy(cam.pos);
    if (cam.shake > 0) {
      const s = cam.shake * cam.shake * 0.25;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s;
      cam.shake = Math.max(0, cam.shake - dt * 1.8);
    }
    camera.lookAt(cam.look);
  }

  let lastSnap = 0;
  function pushSnapshot(force = false) {
    if (!force && G.realTime - lastSnap < 0.066) return;
    lastSnap = G.realTime;
    const boss = enemies.find(e => e.kind === 'boss');
    const lt = G.lockTarget;
    onSnapshot({
      phase: G.phase,
      wave: G.wave + 1,
      totalWaves: WAVES.length,
      hp: Math.ceil(player.hp),
      hpMax: player.hpMax,
      posture: Math.round(player.posture),
      postureMax: player.postureMax,
      enemiesLeft: alive().length,
      riposte: G.simTime <= G.riposteUntil,
      finisherReady: !!nearestEnemy(PLAYER_ATTACKS.finisher.range + 0.4, e => e.state === 'broken'),
      boss: boss ? {hp: Math.ceil(boss.hp), hpMax: boss.hpMax, posture: Math.round(boss.posture), postureMax: boss.postureMax} : null,
      target: lt && lt.kind !== 'boss' ? {kind: lt.kind, hp: Math.ceil(lt.hp), hpMax: lt.hpMax, posture: Math.round(lt.posture), postureMax: lt.postureMax} : null,
      locked: input.locked,
      muted: !!G.muted
    });
  }

  // Adaptive quality: drop resolution, then bloom, if frames are slow.
  const perf = {acc: 0, frames: 0, level: 0};
  function adaptQuality(dt) {
    perf.acc += dt;
    perf.frames++;
    if (perf.acc < 2) return;
    const avg = perf.acc / perf.frames;
    perf.acc = 0;
    perf.frames = 0;
    if (avg > 0.024 && perf.level < 3) {
      perf.level++;
      if (perf.level === 1) pixelRatio = Math.max(1, pixelRatio * 0.8);
      if (perf.level === 2) pixelRatio = 1;
      if (perf.level === 3) bloom.enabled = false;
      renderer.setPixelRatio(pixelRatio);
      composer.setPixelRatio(pixelRatio);
      resize();
    }
  }

  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let running = true;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const realDt = Math.min(0.1, (now - last) / 1000);
    const frameStart = last;
    last = now;
    G.realTime += realDt;
    if (G.hitstopUntil && G.realTime >= G.hitstopUntil) {
      G.timeScale = 1;
      G.hitstopUntil = 0;
    }
    const paused = G.phase === 'paused';
    if (!paused) {
      acc += realDt * G.timeScale;
      const steps = Math.min(30, Math.floor(acc / SIM_DT));
      for (let i = 0; i < steps; i++) {
        // Apply each input at the sub-step that matches when it happened.
        handleInput(frameStart + ((i + 1) / steps) * (now - frameStart));
        simStep(SIM_DT);
        stepFlow(SIM_DT);
      }
      acc -= steps * SIM_DT;
      if (steps === 0) handleInput(frameStart);
    } else {
      input.clear();
    }
    const visDt = paused ? 0 : realDt * G.timeScale;
    renderFighter(player, visDt);
    for (const e of enemies) renderFighter(e, visDt);
    fx.update(visDt);
    world.update(realDt, G.realTime, player.pos);
    updateCamera(realDt);
    composer.render();
    adaptQuality(realDt);
    pushSnapshot();
  }
  raf = requestAnimationFrame(frame);

  input.onLockChange = locked => {
    if (!locked && (G.phase === 'playing' || G.phase === 'intro')) {
      G.resumePhase = G.phase;
      G.phase = 'paused';
    }
    pushSnapshot(true);
  };

  return {
    start() {
      audio.unlock();
      clearEnemies();
      resetPlayer();
      G.wave = 0;
      G.phase = 'intro';
      G.waveTimer = 1.6;
      G.riposteUntil = -1;
      G.lockTarget = null;
      G.endTimer = 0;
      G.buffered = null;
      G.stats = {perfectParries: 0, blocks: 0, dodges: 0, hitsTaken: 0, kills: 0, startTime: G.simTime, endTime: 0};
      input.clear();
      input.requestLock();
      canvas.focus();
      emit('start');
    },
    resume() {
      audio.unlock();
      if (G.phase === 'paused') G.phase = G.resumePhase || 'playing';
      input.clear();
      input.requestLock();
      canvas.focus();
      pushSnapshot(true);
    },
    pause() {
      if (G.phase === 'playing') G.phase = 'paused';
      input.releaseLock();
      pushSnapshot(true);
    },
    setMuted(v) {
      G.muted = v;
      audio.setMuted(v);
    },
    // Debug hooks for automated checks (not used by the UI).
    _debug: {G, player, get enemies() { return enemies; }, spawnWave, simStep, tryPlayerAction},
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      input.dispose();
      audio.dispose();
      composer.dispose();
      renderer.dispose();
      pmrem.dispose();
      canvas.remove();
      return running;
    }
  };
}
