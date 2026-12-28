// Grey 3D view of a table. Built from the same layout data as the physics,
// so what you see is what the ball hits.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALL_R, layerBit, type Collider, type Shape } from '../engine/physics';
import type { Flipper, LiveBall, RampSpec, Sim } from '../engine/sim';
import { FLOOR, LANE } from '../tables/bootsektor/layout';
import type { Lamps } from '../tables/bootsektor/rules';

const W = 540;
const H = 960;
const X = (x: number) => x - W / 2;
const Z = (y: number) => y - H / 2;

/** Splits a shape into straight pieces for drawing. */
function pieces(s: Shape): [number, number, number, number][] {
  if (s.kind === 'segment') return [[s.a.x, s.a.y, s.b.x, s.b.y]];
  const n = Math.ceil(((s.a1 - s.a0) * s.radius) / 12);
  const at = (i: number) => {
    const a = s.a0 + ((s.a1 - s.a0) * i) / n;
    return [s.c.x + Math.cos(a) * s.radius, s.c.y + Math.sin(a) * s.radius] as const;
  };
  return Array.from({ length: n }, (_, i) => [...at(i), ...at(i + 1)] as [number, number, number, number]);
}

function solid(s: Shape, height: number, base = 0): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const [ax, ay, bx, by] of pieces(s)) {
    const len = Math.hypot(bx - ax, by - ay);
    const sides = s.r > 10 ? 40 : 10;
    for (const [x, y] of len ? [[ax, ay], [bx, by]] : [[ax, ay]]) {
      parts.push(new THREE.CylinderGeometry(s.r, s.r, height, sides).translate(X(x), base + height / 2, Z(y)));
    }
    if (!len) continue;
    parts.push(new THREE.BoxGeometry(len, height, s.r * 2)
      .rotateY(-Math.atan2(by - ay, bx - ax))
      .translate(X((ax + bx) / 2), base + height / 2, Z((ay + by) / 2)));
  }
  return mergeGeometries(parts);
}

const grey = (color: number) => new THREE.MeshLambertMaterial({ color });

function floorTexture(sim: Sim): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = W * 2;
  c.height = H * 2;
  const g = c.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = '#4b4f52';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#565b5e';
  for (let i = 60; i < H; i += 60) { g.beginPath(); g.moveTo(0, i); g.lineTo(W, i); g.stroke(); }
  g.fillStyle = '#b9bfc2';
  g.textAlign = 'center';
  g.font = '600 17px "IBM Plex Mono"';
  for (const [t, x, y] of [['B', 201, 97], ['I', 252, 97], ['T', 303, 97], ['VIRUS', 240, 482], ['CD', 322, 490],
    ['DISKETTEN', 252, 590], ['RAUMFLUG', 205, 702], ['RENNEN', 299, 702],
    ['T', 460, 512], ['U', 455, 541], ['R', 450, 570], ['B', 446, 599], ['O', 441, 628]] as const) g.fillText(t, x, y);
  for (const h of sim.layout.holes) {
    g.fillStyle = '#0c0d0e';
    g.beginPath();
    g.arc(h.at.x, h.at.y, 17, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Lamps in the playfield: arrows at the shots, discs under the letters, discs for floppies and games. */
const LAMPS: Record<string, readonly [kind: 'arrow' | 'disc', x: number, y: number]> = {
  rampL: ['arrow', 152, 530], rampR: ['arrow', 353, 530], orbitL: ['arrow', 33, 462], orbitR: ['arrow', 472, 462],
  virus: ['arrow', 240, 512], cd: ['arrow', 322, 520],
  laneB: ['disc', 201, 91], laneI: ['disc', 252, 91], laneT: ['disc', 303, 91],
  turboT: ['disc', 460, 506], turboU: ['disc', 455, 535], turboR: ['disc', 450, 564], turboB: ['disc', 446, 593], turboO: ['disc', 441, 622],
  floppy0: ['disc', 212, 610], floppy1: ['disc', 252, 610], floppy2: ['disc', 292, 610],
  game0: ['disc', 205, 672], game1: ['disc', 299, 672],
};
const LAMP_OFF = 0x33373a;
const LAMP_ON = 0xffb52e;

function lampMesh(kind: 'arrow' | 'disc', x: number, y: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const arrow = new THREE.Shape([[0, 17], [13, 0], [5, 0], [5, -15], [-5, -15], [-5, 0], [-13, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
  const g = kind === 'arrow' ? new THREE.ShapeGeometry(arrow) : new THREE.CircleGeometry(12, 28);
  // Below the printed letters would be hidden by the floor, so the lamp shines through them.
  const m = new THREE.Mesh(g.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: LAMP_OFF, transparent: true, opacity: 0.6 }));
  m.position.set(X(x), 0.8, Z(y));
  return m;
}

function rampMeshes(r: RampSpec, color: number): THREE.Object3D[] {
  const pos: number[] = [];
  const index: number[] = [];
  const rails: THREE.Vector3[][] = [[], []];
  r.path.forEach((p, i) => {
    const a = r.path[Math.max(0, i - 1)];
    const b = r.path[Math.min(r.path.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    [-1, 1].forEach((sign, k) => {
      const x = p.x - (sign * p.half * (b.y - a.y)) / len;
      const y = p.y + (sign * p.half * (b.x - a.x)) / len;
      pos.push(X(x), p.h + 1, Z(y));
      rails[k].push(new THREE.Vector3(X(x), p.h + 9, Z(y)));
    });
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // See-through, so a ball below stays visible at the crossing.
  const surface = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }));
  surface.renderOrder = r.path[10].h;
  const rail = new THREE.Mesh(
    mergeGeometries(rails.map((l) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l), 160, 2, 6))), grey(0xd6dadc));
  return [surface, rail];
}

function flipperMesh(f: Flipper): THREE.Mesh {
  const { length, r0, r1 } = f.spec;
  // Tangent points of the round cone.
  const a = Math.acos((r0 - r1) / length);
  const s = new THREE.Shape();
  s.absarc(0, 0, r0, a, Math.PI * 2 - a, false);
  s.absarc(length, 0, r1, -a, a, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: 16, bevelEnabled: false, curveSegments: 16 }).rotateX(-Math.PI / 2).translate(0, 4, 0);
  const m = new THREE.Mesh(g, grey(0xf4f6f7));
  m.position.set(X(f.spec.pivot.x), 0, Z(f.spec.pivot.y));
  return m;
}

const FLASH_MS = 130;

export class TableView {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1080 / 1920, 200, 6000);
  private flippers: THREE.Mesh[];
  private balls: { ball: THREE.Mesh; shadow: THREE.Mesh; h: number }[] = [];
  private flashing = new Map<string, { material: THREE.MeshLambertMaterial; until: number }>();
  private magnets: Record<'L' | 'R', THREE.MeshBasicMaterial>;
  private lampMeshes = Object.entries(LAMPS).map(([id, [kind, x, y]]) => ({ id, mesh: lampMesh(kind, x, y) }));
  lamps: Lamps = {};
  lessFlash = false;
  private plunger: THREE.Mesh;
  private home = 0;
  private bump = { dir: 0, at: -1000 };

  constructor(private sim: Sim) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.scene.background = new THREE.Color(0x1d1f21);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-300, 900, 200);
    this.scene.add(sun);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: floorTexture(sim) }));
    this.scene.add(floor);
    this.bodies(sim.layout.colliders);
    sim.layout.ramps.forEach((r, i) => this.scene.add(...rampMeshes(r, i ? 0x9aa0a4 : 0xc9ced1)));

    this.magnets = { L: new THREE.MeshBasicMaterial(), R: new THREE.MeshBasicMaterial() };
    for (const m of sim.layout.magnets) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(8, 12, 24).rotateX(-Math.PI / 2), this.magnets[m.side]);
      ring.position.set(X(m.at.x), 1, Z(m.at.y));
      this.scene.add(ring);
    }
    this.scene.add(...this.lampMeshes.map((l) => l.mesh));
    this.flippers = sim.flippers.map(flipperMesh);
    this.scene.add(...this.flippers);
    this.plunger = new THREE.Mesh(new THREE.BoxGeometry(20, 14, 60), grey(0xf4f6f7));
    this.scene.add(this.plunger);
    this.fitCamera();
  }

  private bodies(colliders: readonly Collider[]) {
    const plain = { wall: [] as THREE.BufferGeometry[], rubber: [] as THREE.BufferGeometry[] };
    for (const c of colliders) {
      const floor = (c.layers & layerBit(FLOOR)) !== 0;
      if (!floor && !(c.layers & layerBit(LANE))) continue; // Ramp walls are drawn with the ramp.
      const low = c.shape.r === 2;
      // The inner curve of the launch lane passes above the right orbit.
      const over = !floor && c.shape.kind === 'arc' && c.shape.radius < 120;
      const g = solid(c.shape, over ? 6 : low ? 8 : c.shape.r > 10 ? 30 : c.material === 'wall' ? 24 : 18, over ? 30 : 0);
      if (!c.id) { plain[c.material === 'wall' ? 'wall' : 'rubber'].push(g); continue; }
      const material = grey(c.material === 'target' ? 0xe3e6e8 : 0xa9afb3);
      this.flashing.set(c.id, { material, until: 0 });
      this.scene.add(new THREE.Mesh(g, material));
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(plain.wall), grey(0x8d9397)));
    this.scene.add(new THREE.Mesh(mergeGeometries(plain.rubber), grey(0xc4c9cc)));
  }

  /** Slightly tilted camera, as close as possible with all four corners in view. */
  private fitCamera() {
    const tilt = 0.13;
    const aim = (d: number, z: number) => {
      this.camera.position.set(0, Math.cos(tilt) * d, z + Math.sin(tilt) * d);
      this.camera.lookAt(0, 0, z);
      this.camera.updateMatrixWorld();
    };
    const edge = (z: number) => new THREE.Vector3(0, 0, z).project(this.camera).y;
    const place = (d: number) => {
      // Same distance to the upper and lower edge of the picture.
      let up = -200;
      let down = 200;
      for (let i = 0; i < 20; i++) { const z = (up + down) / 2; aim(d, z); if (edge(-H / 2) + edge(H / 2) > 0) down = z; else up = z; }
      return [[-W / 2, -H / 2], [W / 2, -H / 2], [-W / 2, H / 2], [W / 2, H / 2]].every(([x, z]) => {
        const p = new THREE.Vector3(x, 0, z).project(this.camera);
        return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1;
      });
    };
    let near = 800;
    let far = 5000;
    for (let i = 0; i < 24; i++) { const mid = (near + far) / 2; if (place(mid)) far = mid; else near = mid; }
    place(far);
    this.home = this.camera.position.x;
  }

  /** Draws as many real pixels as the stage covers on the screen. */
  resize(scale: number) {
    this.renderer.setPixelRatio(Math.min(1.5, scale * devicePixelRatio));
    this.renderer.setSize(1080, 1920, false);
  }

  flash(id: string, now: number) {
    const f = this.flashing.get(id);
    if (f) f.until = now + FLASH_MS;
  }

  shake(dir: number, now: number) { this.bump = { dir, at: now }; }

  private height(b: LiveBall): number {
    if (b.layer === LANE) return 32 * Math.max(0, Math.min(1, (240 - b.y) / 90));
    const ramp = this.sim.layout.ramps.find((r) => r.layer === b.layer);
    if (!ramp) return 0;
    let best = Infinity;
    let h = 0;
    for (const p of ramp.path) {
      const d = (p.x - b.x) ** 2 + (p.y - b.y) ** 2;
      if (d < best) { best = d; h = p.h; }
    }
    return h;
  }

  render(now: number) {
    const { sim } = this;
    while (this.balls.length < sim.balls.length) {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 24, 16), new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xffffff, shininess: 60 }));
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R + 2, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45 }));
      this.scene.add(ball, shadow);
      this.balls.push({ ball, shadow, h: 0 });
    }
    this.balls.forEach((m, i) => {
      const b = sim.balls[i];
      m.ball.visible = m.shadow.visible = b !== undefined;
      if (!b) return;
      m.h += (this.height(b) - m.h) * 0.35;
      m.ball.position.set(X(b.x), m.h + BALL_R, Z(b.y));
      m.shadow.position.set(X(b.x) + 4, m.h + 1.5, Z(b.y) + 5);
    });
    sim.flippers.forEach((f, i) => { this.flippers[i].rotation.y = -f.angle; });
    for (const f of this.flashing.values()) f.material.emissive.setHex(now < f.until ? 0xffb52e : 0);
    for (const side of ['L', 'R'] as const) {
      this.magnets[side].color.setHex(sim.magnetOn[side] > sim.time ? 0xffb52e : sim.charges[side] > 0 ? 0xf4f6f7 : 0x2c2f31);
    }
    // Less flashing: the lamps fade slowly instead of switching.
    const wave = 0.5 + 0.5 * Math.sin((now / 1000) * Math.PI * 2 * (this.lessFlash ? 0.7 : 2.5));
    const glow = this.lessFlash ? 0.35 + 0.65 * wave : wave > 0.5 ? 1 : 0.15;
    for (const { id, mesh } of this.lampMeshes) {
      const state = this.lamps[id] ?? 0;
      mesh.material.color.setHex(state ? LAMP_ON : LAMP_OFF);
      mesh.material.opacity = state === 2 ? glow : state ? 0.75 : 0.6;
    }
    const p = sim.layout.plunger;
    this.plunger.position.set(X(p.x), 9, Z(p.y + 34 + sim.pull * 26));
    const t = (now - this.bump.at) / 140;
    this.camera.position.x = this.home + (t < 1 ? Math.sin(t * Math.PI) * 9 * -this.bump.dir : 0);
    this.renderer.render(this.scene, this.camera);
  }
}
