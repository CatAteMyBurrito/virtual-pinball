// Light effects above the table: sparks, rings and points that float up. All times in milliseconds.
import * as THREE from 'three';

const BURST_MS = 380;
const POPUP_MS = 900;
const SPARKS = 10;
const HEIGHT = 45;

interface Live { object: THREE.Object3D; material: THREE.Material; at: number; ms: number; move(t: number): void }

export class Effects {
  private live: Live[] = [];
  private ringShape = new THREE.RingGeometry(14, 19, 32).rotateX(-Math.PI / 2);
  /** One picture per number: the same ones come back again and again. */
  private labels = new Map<string, THREE.Texture>();

  constructor(private scene: THREE.Scene) {}

  /** `calm` leaves out the sparks. */
  burst(x: number, z: number, now: number, calm: boolean, size = 1) {
    const ring = this.material(0xffd27a);
    const mesh = new THREE.Mesh(this.ringShape, ring);
    mesh.position.set(x, HEIGHT, z);
    this.add(mesh, ring, now, BURST_MS, (t) => { mesh.scale.setScalar(size * (1 + t * 1.6)); ring.opacity = 0.9 * (1 - t); });
    if (calm) return;
    const spark = new THREE.PointsMaterial({ color: 0xffffff, size: 7, sizeAttenuation: false, transparent: true, depthWrite: false });
    const points = new THREE.Points(new THREE.BufferGeometry(), spark);
    const ways = Array.from({ length: SPARKS }, (_, i) => {
      const a = (i / SPARKS) * Math.PI * 2 + now % 7;
      const far = size * (32 + (i % 3) * 14);
      return [Math.cos(a) * far, Math.sin(a) * far];
    });
    points.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    points.position.set(x, HEIGHT, z);
    points.frustumCulled = false;
    this.add(points, spark, now, BURST_MS, (t) => {
      const p = points.geometry.getAttribute('position') as THREE.BufferAttribute;
      ways.forEach(([dx, dz], i) => p.setXYZ(i, dx * t, Math.sin(t * Math.PI) * 18, dz * t));
      p.needsUpdate = true;
      spark.opacity = 1 - t;
    });
  }

  popup(x: number, z: number, text: string, now: number) {
    const material = new THREE.SpriteMaterial({ map: this.label(text), transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(128, 32, 1);
    this.add(sprite, material, now, POPUP_MS, (t) => {
      sprite.position.set(x, HEIGHT + t * 40, z - t * 45);
      material.opacity = Math.min(1, (1 - t) * 2.5);
    });
  }

  update(now: number) {
    this.live = this.live.filter((e) => {
      const t = (now - e.at) / e.ms;
      e.object.visible = t >= 0;
      if (t < 1) { if (t >= 0) e.move(t); return true; }
      this.scene.remove(e.object);
      e.material.dispose();
      if (e.object instanceof THREE.Points) e.object.geometry.dispose();
      return false;
    });
  }

  private material(color: number) {
    return new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  }

  private add(object: THREE.Object3D, material: THREE.Material, at: number, ms: number, move: (t: number) => void) {
    object.renderOrder = 300;
    object.visible = false;
    this.scene.add(object);
    this.live.push({ object, material, at, ms, move });
  }

  private label(text: string): THREE.Texture {
    let map = this.labels.get(text);
    if (map) return map;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.font = '56px VT323';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#06282a';
    g.strokeText(text, 128, 34);
    g.fillStyle = '#ffe14a';
    g.fillText(text, 128, 34);
    map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    if (this.labels.size > 40) { for (const old of this.labels.values()) old.dispose(); this.labels.clear(); }
    this.labels.set(text, map);
    return map;
  }
}
