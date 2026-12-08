import * as THREE from 'three';

/** Halka / iniş bölgesi / kapı işaretleri: rota ve görev hedeflerini 3B uzayda gösterir */
export class Markers {
  points: THREE.Vector3[] = [];
  idx = 0;
  radius = 50;
  kind: 'ring' | 'land' | 'interact' | 'gate' = 'ring';
  group = new THREE.Group();
  rings: THREE.Mesh[] = [];
  beam: THREE.Mesh;
  disc: THREE.Mesh;
  mats: THREE.MeshBasicMaterial[] = [];
  private geo = new THREE.TorusGeometry(1, 0.035, 8, 48);

  constructor(scene: THREE.Object3D, color = 0x4fe8ff) {
    for (let i = 0; i < 16; i++) {
      const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      const r = new THREE.Mesh(this.geo, m); r.visible = false; this.group.add(r); this.rings.push(r); this.mats.push(m);
    }
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 400, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.beam.visible = false; this.group.add(this.beam);
    this.disc = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.disc.rotation.x = -Math.PI / 2; this.disc.visible = false; this.group.add(this.disc);
    scene.add(this.group);
  }

  set(points: THREE.Vector3[], radius: number, kind: 'ring' | 'land' | 'interact' | 'gate' = 'ring') {
    this.points = points; this.idx = 0; this.radius = radius; this.kind = kind;
    this.rings.forEach((r) => (r.visible = false)); this.beam.visible = false; this.disc.visible = false;
    if (kind === 'ring') {
      points.slice(0, 16).forEach((p, i) => {
        const r = this.rings[i]; r.position.copy(p); r.scale.setScalar(radius * 0.9);
        const next = points[i + 1] ?? null; const prev = points[i - 1] ?? null;
        const target = next ?? (prev ? p.clone().add(p.clone().sub(prev)) : p.clone().add(new THREE.Vector3(0, 0, -10)));
        r.lookAt(target); r.visible = true;
      });
    }
  }
  clear() { this.points = []; this.idx = 0; this.rings.forEach((r) => (r.visible = false)); this.beam.visible = false; this.disc.visible = false; }
  advance() { this.idx++; }

  update(t: number) {
    if (!this.points.length) return;
    if (this.kind === 'ring') {
      this.points.slice(0, 16).forEach((_, i) => {
        const r = this.rings[i]; r.visible = i >= this.idx;
        const act = i === this.idx; const m = this.mats[i];
        m.opacity = act ? 0.95 : 0.3; m.color.setHex(act ? 0xffc040 : 0x4fe8ff);
        const s = this.radius * 0.9 * (act ? 1 + Math.sin(t * 6) * 0.03 : 1); r.scale.setScalar(s);
      });
      const p = this.points[this.idx];
      if (p) { this.beam.visible = true; this.beam.position.set(p.x, p.y + 200, p.z); this.beam.scale.set(3, 1, 3); }
      else this.beam.visible = false;
    } else {
      const p = this.points[0];
      this.beam.visible = true; this.beam.position.set(p.x, p.y + (this.kind === 'gate' ? 0 : 200), p.z);
      this.beam.scale.set(this.kind === 'gate' ? 1 : this.radius * 0.35, 1, this.kind === 'gate' ? 1 : this.radius * 0.35);
      if (this.kind === 'gate') this.beam.visible = false;
      this.disc.visible = this.kind !== 'gate'; this.disc.position.set(p.x, p.y + 0.6, p.z); this.disc.scale.setScalar(this.radius * (1 + Math.sin(t * 3) * 0.02));
    }
  }
}
