// Visual effects: clash sparks, hit particles, sword trails and attack glints.

import * as THREE from 'three';

function starTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.15, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  // Four-point star rays.
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath();
  g.moveTo(size / 2, 0); g.lineTo(size / 2 + 4, size / 2); g.lineTo(size / 2, size); g.lineTo(size / 2 - 4, size / 2);
  g.closePath(); g.fill();
  g.beginPath();
  g.moveTo(0, size / 2); g.lineTo(size / 2, size / 2 - 4); g.lineTo(size, size / 2); g.lineTo(size / 2, size / 2 + 4);
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Particles {
  constructor(scene, max, {size, blending, gravity, drag}) {
    this.max = max;
    this.gravity = gravity;
    this.drag = drag;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.base = new Float32Array(max * 3);
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo = geo;
    const m = new THREE.PointsMaterial({size, vertexColors: true, blending, depthWrite: false, transparent: true, toneMapped: false, map: starTexture(), sizeAttenuation: true});
    this.points = new THREE.Points(geo, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(at, count, color, speed, spread = 1, up = 1.5, life = 0.45) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      this.pos[i * 3] = at.x; this.pos[i * 3 + 1] = at.y; this.pos[i * 3 + 2] = at.z;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.vel[i * 3] = Math.cos(a) * s * spread;
      this.vel[i * 3 + 1] = (Math.random() * 0.8 + 0.2) * s * up;
      this.vel[i * 3 + 2] = Math.sin(a) * s * spread;
      this.base[i * 3] = color.r; this.base[i * 3 + 1] = color.g; this.base[i * 3 + 2] = color.b;
      this.maxLife[i] = this.life[i] = life * (0.6 + Math.random() * 0.6);
    }
  }

  update(dt) {
    const k = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
        this.pos[i * 3 + 1] = -100;
        continue;
      }
      this.life[i] -= dt;
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.gravity * dt; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      this.col[i * 3] = this.base[i * 3] * f;
      this.col[i * 3 + 1] = this.base[i * 3 + 1] * f;
      this.col[i * 3 + 2] = this.base[i * 3 + 2] * f;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

// Ribbon that follows a blade between its base and tip while the attack is active.
export class Trail {
  constructor(scene, color, segments = 14) {
    this.n = segments;
    this.base = [];
    this.tip = [];
    const verts = new Float32Array(segments * 2 * 3);
    const alpha = new Float32Array(segments * 2);
    const idx = [];
    for (let i = 0; i < segments - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    geo.setIndex(idx);
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {color: {value: new THREE.Color(color)}, strength: {value: 0}},
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 color; uniform float strength; varying float vA; void main(){ gl_FragColor = vec4(color * strength * vA, 1.0); }'
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.strength = 0;
    scene.add(this.mesh);
  }

  setColor(hex) {
    this.mat.uniforms.color.value.set(hex);
  }

  push(base, tip, active) {
    this.base.unshift(base.clone());
    this.tip.unshift(tip.clone());
    if (this.base.length > this.n) { this.base.pop(); this.tip.pop(); }
    this.strength = active ? 1 : Math.max(0, this.strength - 0.12);
    const p = this.geo.attributes.position.array;
    const a = this.geo.attributes.alpha.array;
    for (let i = 0; i < this.n; i++) {
      const b = this.base[Math.min(i, this.base.length - 1)];
      const t = this.tip[Math.min(i, this.tip.length - 1)];
      p.set([b.x, b.y, b.z], i * 6);
      p.set([t.x, t.y, t.z], i * 6 + 3);
      const f = 1 - i / (this.n - 1);
      a[i * 2] = 0;
      a[i * 2 + 1] = f * f;
    }
    this.mat.uniforms.strength.value = this.strength * 1.6;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }

  dispose(scene) {
    scene.remove(this.mesh);
    this.geo.dispose();
    this.mat.dispose();
  }
}

export function createFx(scene) {
  const tex = starTexture();
  const sparks = new Particles(scene, 500, {size: 0.16, blending: THREE.AdditiveBlending, gravity: 9, drag: 3});
  const blood = new Particles(scene, 300, {size: 0.11, blending: THREE.NormalBlending, gravity: 7, drag: 2});
  const glints = [];
  const spark = new THREE.Color(3.0, 2.2, 1.2);
  const white = new THREE.Color(2.5, 2.6, 3.0);
  const red = new THREE.Color(0.55, 0.04, 0.04);

  return {
    clash(at, perfect) {
      sparks.emit(at, perfect ? 70 : 28, perfect ? white : spark, perfect ? 7 : 5, 1, 1.4, perfect ? 0.6 : 0.4);
    },
    hit(at) {
      blood.emit(at, 22, red, 3.2, 1, 1.0, 0.7);
    },
    finisher(at) {
      blood.emit(at, 60, red, 4.5, 1.2, 1.3, 0.9);
      sparks.emit(at, 40, white, 6, 1, 1, 0.5);
    },
    // Weapon glint: white for parryable attacks, red for unblockable ones.
    glint(getPos, unblockable) {
      const m = new THREE.SpriteMaterial({
        map: tex,
        color: unblockable ? new THREE.Color(4, 0.25, 0.15) : new THREE.Color(3, 3, 3.4),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false
      });
      const s = new THREE.Sprite(m);
      s.renderOrder = 10;
      scene.add(s);
      glints.push({s, getPos, t: 0, life: 0.42});
    },
    update(dt) {
      sparks.update(dt);
      blood.update(dt);
      for (let i = glints.length - 1; i >= 0; i--) {
        const g = glints[i];
        g.t += dt;
        const k = g.t / g.life;
        if (k >= 1) {
          scene.remove(g.s);
          g.s.material.dispose();
          glints.splice(i, 1);
          continue;
        }
        g.getPos(g.s.position);
        const pulse = Math.sin(Math.min(1, k * 1.6) * Math.PI);
        g.s.scale.setScalar(0.25 + pulse * 0.85);
        g.s.material.rotation = k * 1.5;
        g.s.material.opacity = pulse;
      }
    }
  };
}
