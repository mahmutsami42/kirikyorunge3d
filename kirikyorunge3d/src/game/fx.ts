import * as THREE from 'three';

// Parçacık sistemi (tek draw-call), halka dalgaları ve ışın efektleri.
class Particles {
  points: THREE.Points;
  cap: number;
  pos: Float32Array; col: Float32Array; size: Float32Array;
  vel: Float32Array; life: Float32Array; maxLife: Float32Array; drag: Float32Array; grav: Float32Array; grow: Float32Array; base: Float32Array; baseA: Float32Array;
  head = 0;
  mat: THREE.ShaderMaterial;
  constructor(scene: THREE.Object3D, cap: number, additive: boolean) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3); this.life = new Float32Array(cap); this.maxLife = new Float32Array(cap).fill(1);
    this.drag = new Float32Array(cap); this.grav = new Float32Array(cap); this.grow = new Float32Array(cap); this.base = new Float32Array(cap); this.baseA = new Float32Array(cap);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC;
        void main(){ vC = aColor; vec4 mv = modelViewMatrix*vec4(position,1.); gl_PointSize = clamp(aSize*uScale/max(0.1,-mv.z), 0., 220.); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec4 vC; void main(){ float d = length(gl_PointCoord-0.5)*2.; float a = smoothstep(1.,0.15,d); if(a<0.01) discard; gl_FragColor = vec4(vC.rgb, vC.a*a); }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, a = 1, drag = 0, grav = 0, grow = 0) {
    const i = this.head; this.head = (this.head + 1) % this.cap;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.base[i] = size; this.baseA[i] = a; this.size[i] = size;
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
    this.drag[i] = drag; this.grav[i] = grav; this.grow[i] = grow;
  }
  update(dt: number) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) { if (this.size[i] !== 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; } continue; }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr - this.grav[i] * dt; this.vel[i * 3 + 2] *= dr;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.base[i] * (1 + this.grow[i] * (1 - k)) * (this.grow[i] >= 0 ? 1 : k);
      this.col[i * 4 + 3] = this.baseA[i] * k;
    }
    const g = this.points.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }
}

interface Ring { mesh: THREE.Mesh; t: number; dur: number; max: number; flat: boolean }
interface Beam { line: THREE.Line; t: number; dur: number; mat: THREE.LineBasicMaterial }

export class Fx {
  add: Particles; smoke: Particles;
  rings: Ring[] = [];
  beams: Beam[] = [];
  ringGeo = new THREE.RingGeometry(0.85, 1, 48);
  constructor(public scene: THREE.Object3D) {
    this.add = new Particles(scene, 5000, true);
    this.smoke = new Particles(scene, 1800, false);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; scene.add(m); this.rings.push({ mesh: m, t: 1, dur: 1, max: 1, flat: true });
    }
    for (let i = 0; i < 28; i++) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(10 * 3), 3));
      const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geo, mat); line.frustumCulled = false; line.visible = false; scene.add(line);
      this.beams.push({ line, t: 1, dur: 1, mat });
    }
  }
  setScale(h: number, fov: number) { const s = h / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2)); this.add.mat.uniforms.uScale.value = s; this.smoke.mat.uniforms.uScale.value = s; }

  spark(p: THREE.Vector3, n: number, color: number, speed = 25, life = 0.5) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2; const b = Math.random() * 2 - 1; const s = speed * (0.3 + Math.random());
      this.add.emit(p.x, p.y, p.z, Math.cos(a) * Math.sqrt(1 - b * b) * s, b * s, Math.sin(a) * Math.sqrt(1 - b * b) * s, life * (0.5 + Math.random()), 0.7 + Math.random() * 0.8, c.r, c.g, c.b, 1, 1.5, 12);
    }
  }
  puff(p: THREE.Vector3, n: number, size = 5, color = 0x555555, speed = 6) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) this.smoke.emit(p.x + (Math.random() - 0.5) * size * 0.4, p.y, p.z + (Math.random() - 0.5) * size * 0.4, (Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed, 1.2 + Math.random() * 1.2, size * (0.6 + Math.random() * 0.8), c.r, c.g, c.b, 0.45, 0.8, -1, 1.2);
  }
  explosion(p: THREE.Vector3, scale = 1, color = 0xff8a30) {
    const c = new THREE.Color(color);
    this.add.emit(p.x, p.y, p.z, 0, 0, 0, 0.25, 14 * scale, 1, 0.9, 0.6, 0.9, 0, 0, 1.5);
    for (let i = 0; i < 18 * scale; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar((10 + Math.random() * 30) * scale);
      this.add.emit(p.x, p.y, p.z, v.x, v.y, v.z, 0.5 + Math.random() * 0.5, (3 + Math.random() * 4) * scale, c.r, c.g * (0.5 + Math.random() * 0.5), c.b, 0.9, 2.5, 0, 0.5);
    }
    for (let i = 0; i < 8 * scale; i++) this.smoke.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 14 * scale, Math.random() * 10 * scale, (Math.random() - 0.5) * 14 * scale, 1.4 + Math.random(), (5 + Math.random() * 6) * scale, 0.2, 0.2, 0.22, 0.6, 1.2, -2, 1.5);
    this.spark(p, Math.floor(10 * scale), 0xffc060, 40 * scale, 0.8);
    this.ring(p, color, 12 * scale, 0.45, false);
  }
  ring(p: THREE.Vector3, color: number, max: number, dur: number, flat = true) {
    const r = this.rings.find((x) => x.t >= 1); if (!r) return;
    r.t = 0; r.dur = dur; r.max = max; r.flat = flat; r.mesh.visible = true; r.mesh.position.copy(p);
    (r.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    if (flat) r.mesh.rotation.set(-Math.PI / 2, 0, 0);
  }
  beam(a: THREE.Vector3, b: THREE.Vector3, color: number, dur = 0.12, jag = 0) {
    const bm = this.beams.find((x) => x.t >= 1); if (!bm) return;
    bm.t = 0; bm.dur = dur; bm.line.visible = true; bm.mat.color.setHex(color);
    const pa = bm.line.geometry.attributes.position as THREE.BufferAttribute;
    const d = new THREE.Vector3().subVectors(b, a); const len = d.length();
    const up = new THREE.Vector3(0, 1, 0).cross(d).normalize(); const up2 = d.clone().cross(up).normalize();
    for (let i = 0; i < 10; i++) {
      const t = i / 9; const j = jag * Math.sin(t * Math.PI) * (i === 0 || i === 9 ? 0 : 1);
      pa.setXYZ(i, a.x + d.x * t + (up.x * (Math.random() - 0.5) + up2.x * (Math.random() - 0.5)) * j * len * 0.05,
        a.y + d.y * t + (up.y * (Math.random() - 0.5) + up2.y * (Math.random() - 0.5)) * j * len * 0.05,
        a.z + d.z * t + (up.z * (Math.random() - 0.5) + up2.z * (Math.random() - 0.5)) * j * len * 0.05);
    }
    pa.needsUpdate = true;
  }
  update(dt: number, camQuat: THREE.Quaternion) {
    this.add.update(dt); this.smoke.update(dt);
    for (const r of this.rings) {
      if (r.t >= 1) { r.mesh.visible = false; continue; }
      r.t = Math.min(1, r.t + dt / r.dur);
      const e = 1 - Math.pow(1 - r.t, 2);
      r.mesh.scale.setScalar(Math.max(0.01, e * r.max));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - r.t) * 0.9;
      if (!r.flat) r.mesh.quaternion.copy(camQuat);
    }
    for (const b of this.beams) {
      if (b.t >= 1) { b.line.visible = false; continue; }
      b.t = Math.min(1, b.t + dt / b.dur); b.mat.opacity = (1 - b.t);
    }
  }
}
