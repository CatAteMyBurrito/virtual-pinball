// 3D view of a table. Built from the same layout data as the physics,
// so what you see is what the ball hits.
import { language } from '../engine/i18n';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BALL_R, layerBit, type Collider, type Shape } from '../engine/physics';
import type { Flipper, LiveBall, RampSpec, Sim } from '../engine/sim';
import { FLOOR, LANE } from '../tables/bootsektor/layout';
import { H, paintCap, paintFloor, paintLetter, paintVirus, staged, tint, W, type Stage } from '../tables/bootsektor/art';
import type { Lamps } from '../tables/bootsektor/rules';
import { Effects } from './effects';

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

const paint = (color: number) => new THREE.MeshLambertMaterial({ color });

function textures(canvases: HTMLCanvasElement[]): THREE.CanvasTexture[] {
  return canvases.map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
}

/** Lamps in the playfield: arrows at the shots, discs under the letters, discs for floppies and games. */
const LAMPS: Record<string, readonly [kind: 'arrow' | 'disc' | 'floppy', x: number, y: number]> = {
  rampL: ['arrow', 152, 525], rampR: ['arrow', 353, 525], orbitL: ['arrow', 33, 462], orbitR: ['arrow', 472, 462],
  virus: ['arrow', 240, 512], cd: ['arrow', 322, 520],
  laneB: ['disc', 201, 91], laneI: ['disc', 252, 91], laneT: ['disc', 303, 91],
  turboT: ['disc', 460, 506], turboU: ['disc', 455, 535], turboR: ['disc', 450, 564], turboB: ['disc', 446, 593], turboO: ['disc', 441, 622],
  floppy0: ['floppy', 212, 610], floppy1: ['floppy', 252, 610], floppy2: ['floppy', 292, 610],
  game0: ['disc', 205, 668], game1: ['disc', 299, 668],
};
const LAMP_OFF = 0x33373a;
const LAMP_ON = 0xffb52e;

function lampMesh(kind: 'arrow' | 'disc' | 'floppy', x: number, y: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const arrow = new THREE.Shape([[0, 17], [13, 0], [5, 0], [5, -15], [-5, -15], [-5, 0], [-13, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
  const floppy = new THREE.Shape([[-13, 13], [9, 13], [13, 9], [13, -13], [-13, -13]].map(([a, b]) => new THREE.Vector2(a, b)));
  const g = kind === 'disc' ? new THREE.CircleGeometry(12, 28) : new THREE.ShapeGeometry(kind === 'arrow' ? arrow : floppy);
  // Below the printed letters would be hidden by the floor, so the lamp shines through them.
  const m = new THREE.Mesh(g.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: LAMP_OFF, transparent: true, opacity: 0.6 }));
  m.position.set(X(x), 0.8, Z(y));
  return m;
}

type Ramp = { meshes: THREE.Object3D[]; setStage: (stage: Stage) => void };

/** See-through ramp with a colour gradient, dashed centre line and metal rails. */
function rampMeshes(r: RampSpec, from: number, mid: number, to: number): Ramp {
  const pos: number[] = [];
  const index: number[] = [];
  const rails: THREE.Vector3[][] = [[], []];
  const centre: THREE.Vector3[] = [];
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
    centre.push(new THREE.Vector3(X(p.x), p.h + 2, Z(p.y)));
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const colors = new Float32Array(pos.length);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // See-through, so a ball below stays visible at the crossing.
  const surface = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }));
  surface.renderOrder = r.path[10].h;
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(centre),
    new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 14, gapSize: 16, transparent: true, opacity: 0.55 }));
  line.computeLineDistances();
  line.renderOrder = surface.renderOrder + 1;
  const metal = paint(0xc3c7c4);
  const rail = new THREE.Mesh(
    mergeGeometries(rails.map((l) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l), 160, 2.5, 6))), metal);
  const setStage = (stage: Stage) => {
    const [a, b, c] = [from, mid, to].map((v) => tint(v, stage));
    const color = new THREE.Color();
    r.path.forEach((_, i) => {
      const t = (i / (r.path.length - 1)) * 2;
      color.setHex(t < 1 ? a : b).lerp(new THREE.Color(t < 1 ? b : c), t % 1 || (t === 2 ? 1 : 0));
      color.toArray(colors, i * 6);
      color.toArray(colors, i * 6 + 3);
    });
    g.attributes.color.needsUpdate = true;
    metal.color.setHex(tint(0xc3c7c4, stage));
    line.material.color.setHex(tint(0xffffff, stage));
  };
  return { meshes: [surface, line, rail], setStage };
}

function flipperMesh(f: Flipper): { mesh: THREE.Group; setStage: (stage: Stage) => void } {
  const { length, r0, r1 } = f.spec;
  // Tangent points of the round cone.
  const outline = (inset: number) => {
    const a = Math.acos((r0 - r1) / length);
    const s = new THREE.Shape();
    s.absarc(0, 0, r0 - inset, a, Math.PI * 2 - a, false);
    s.absarc(length, 0, r1 - inset, -a, a, false);
    return s;
  };
  const body = (inset: number, depth: number, lift: number, material: THREE.Material) =>
    new THREE.Mesh(new THREE.ExtrudeGeometry(outline(inset), { depth, bevelEnabled: false, curveSegments: 16 }).rotateX(-Math.PI / 2).translate(0, lift, 0), material);
  const rim = paint(0xe9ebe6);
  const top = paint(0xffb52e);
  const mesh = new THREE.Group();
  mesh.add(body(0, 14, 4, rim), body(3.5, 3, 18, top));
  mesh.position.set(X(f.spec.pivot.x), 0, Z(f.spec.pivot.y));
  // Amber belongs to the flippers only in the full colour stage.
  return { mesh, setStage: (stage) => { rim.color.setHex(tint(0xe9ebe6, stage)); top.color.setHex(tint(stage === 2 ? 0xffb52e : 0xc3c7c4, stage)); } };
}

const FLASH_MS = 130;

export class TableView {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(24, 1080 / 1920, 200, 6000);
  private flippers: THREE.Group[];
  private stageShown: Stage | null = null;
  /** Colour stage of the game. */
  stage: Stage = 2;
  /** Everything that changes its colours with the stage. */
  private stagers: ((stage: Stage) => void)[] = [];
  /** Repaints the printed words. */
  private repaint: () => void = () => {};
  private painted = language();
  private balls: { ball: THREE.Mesh; shadow: THREE.Mesh; h: number }[] = [];
  private flashing = new Map<string, { material: THREE.MeshLambertMaterial; until: number }>();
  private magnets: Record<'L' | 'R', THREE.MeshBasicMaterial>;
  private lampMeshes = Object.entries(LAMPS).map(([id, [kind, x, y]]) => ({ id, mesh: lampMesh(kind, x, y) }));
  lamps: Lamps = {};
  private letters = new Map<string, THREE.MeshBasicMaterial>();
  lessFlash = false;
  private effects = new Effects(this.scene);
  private plunger: THREE.Mesh;
  private home = 0;
  private bump = { dir: 0, at: -1000 };

  constructor(private sim: Sim) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.scene.background = new THREE.Color(0x000000);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-300, 900, 200);
    this.scene.add(sun);

    const floor = () => staged(W, H, 2, (g) => paintFloor(g, sim.layout.holes));
    this.repaint = this.picture(floor(), new THREE.PlaneGeometry(W, H).rotateX(-Math.PI / 2), 0, 0, 0, floor);
    // The roof of the virus box and the caps of the bumpers.
    this.picture(staged(103, 90, 3, paintVirus), new THREE.PlaneGeometry(103, 90).rotateX(-Math.PI / 2), X(240.5), 25, Z(408));
    for (const c of sim.layout.colliders) {
      if (!c.id || c.kick !== 'bumperKick' || c.shape.kind !== 'segment') continue;
      const name = c.id === 'cpu' ? 'CPU' : 'RAM';
      this.picture(staged(64, 64, 3, paintCap(name)), new THREE.CircleGeometry(c.shape.r - 1, 40).rotateX(-Math.PI / 2), X(c.shape.a.x), 31, Z(c.shape.a.y));
    }
    this.bodies(sim.layout.colliders);
    const RAMPS: [number, number, number][] = [[0x7d1238, 0xd6303a, 0xff8a3c], [0x1b2f9e, 0x2f7be0, 0x58d6e8]];
    sim.layout.ramps.forEach((r, i) => {
      const ramp = rampMeshes(r, ...RAMPS[i ? 1 : 0]);
      this.scene.add(...ramp.meshes);
      this.stagers.push(ramp.setStage);
    });

    this.magnets = { L: new THREE.MeshBasicMaterial(), R: new THREE.MeshBasicMaterial() };
    for (const m of sim.layout.magnets) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(8, 12, 24).rotateX(-Math.PI / 2), this.magnets[m.side]);
      ring.position.set(X(m.at.x), 1, Z(m.at.y));
      this.scene.add(ring);
    }
    this.scene.add(...this.lampMeshes.map((l) => l.mesh));
    // The TURBO lamps lie where the right ramp comes down, so they sit just above it and carry their letter.
    const right = sim.layout.ramps[1].path;
    for (const { id, mesh } of this.lampMeshes) {
      if (!id.startsWith('turbo')) continue;
      const [, x, y] = LAMPS[id];
      const under = right.filter((p) => Math.hypot(p.x - x, p.y - y) < p.half + 8);
      mesh.position.y = Math.max(0, ...under.map((p) => p.h)) + 8;
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      g.scale(2, 2);
      paintLetter(id.slice(5))(g);
      const letter = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: textures([c])[0], transparent: true, depthWrite: false }));
      letter.position.y = 1;
      letter.renderOrder = 200;
      mesh.renderOrder = 199;
      mesh.add(letter);
      this.letters.set(id, letter.material);
    }
    const flippers = sim.flippers.map(flipperMesh);
    this.flippers = flippers.map((f) => f.mesh);
    this.stagers.push(...flippers.map((f) => f.setStage));
    this.scene.add(...this.flippers);
    this.plunger = new THREE.Mesh(new THREE.BoxGeometry(20, 14, 60), this.colored(0xc3c7c4));
    this.scene.add(this.plunger);
    this.fitCamera();
  }

  private colored(color: number) {
    const m = paint(color);
    this.stagers.push((stage) => m.color.setHex(tint(color, stage)));
    return m;
  }

  /** A flat painted surface with one picture per colour stage. */
  private picture(canvases: HTMLCanvasElement[], geometry: THREE.BufferGeometry, x: number, y: number, z: number, again?: () => HTMLCanvasElement[]) {
    let maps = textures(canvases);
    const material = new THREE.MeshBasicMaterial({ map: maps[2] });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.stagers.push((stage) => { material.map = maps[stage]; material.needsUpdate = true; });
    return () => {
      for (const m of maps) m.dispose();
      maps = textures(again!());
    };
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
      const sling = c.kick === 'slingKick';
      const material = this.colored(sling ? 0x2439b5 : c.material === 'target' ? 0xffd27a : 0xc3c7c4);
      this.flashing.set(c.id, { material, until: 0 });
      this.scene.add(new THREE.Mesh(g, material));
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(plain.wall), this.colored(0xc3c7c4)));
    this.scene.add(new THREE.Mesh(mergeGeometries(plain.rubber), this.colored(0xe9ebe6)));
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

  /** Sparks and a ring where the ball hit something. */
  burst(x: number, y: number, now: number) { this.effects.burst(X(x), Z(y), now, this.lessFlash); }
  popup(x: number, y: number, text: string, now: number) { this.effects.popup(X(x), Z(y), text, now); }
  /** Big moments: rings from the middle and, unless switched off, a short shake. */
  celebrate(now: number) {
    for (let i = 0; i < 3; i++) this.effects.burst(0, -60, now + i * 120, this.lessFlash, 3);
    if (!this.lessFlash) this.shake(1, now);
  }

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
    if (this.painted !== language()) {
      this.painted = language();
      this.repaint();
      this.stageShown = null;
    }
    if (this.stage !== this.stageShown) {
      this.stageShown = this.stage;
      for (const set of this.stagers) set(this.stage);
    }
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
      mesh.material.opacity = state === 2 ? glow : state ? 0.8 : 0.35;
      this.letters.get(id)?.color.setHex(state ? 0x062425 : 0xd7ece8);
    }
    const p = sim.layout.plunger;
    this.plunger.position.set(X(p.x), 9, Z(p.y + 34 + sim.pull * 26));
    const t = (now - this.bump.at) / 140;
    this.camera.position.x = this.home + (t < 1 ? Math.sin(t * Math.PI) * 9 * -this.bump.dir : 0);
    this.effects.update(now);
    this.renderer.render(this.scene, this.camera);
  }
}
