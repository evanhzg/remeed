// The app's 3D objects (welcome tour, empty screens, glucose, finished goals), drawn
// with three.js. Loaded on demand (components/Stage3D.web.tsx) and left out of the
// offline precache: every place that shows one has a flat stand-in. Everything is built here in code, there are no model files.
import {
  AmbientLight,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  type Object3D,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Shape,
  SphereGeometry,
  SplineCurve,
  TorusGeometry,
  Vector2,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BRAND, BRAND_CREAM } from './brand';

export type SceneId = 'tablet' | 'drop' | 'blister' | 'bell' | 'circle' | 'party' | 'flag' | 'dumbbell';
export type StageColors = { dark: boolean; accent: string; warm: string; surface: string; line: string; people: readonly string[] };
export type Stage = {
  show: (id: SceneId) => void;
  /** What the scene counts: tablets left, people around the list. */
  setCount: (n: number) => void;
  setTint: (color: string) => void;
  /** A tap on the object, or on the button that stands for it. */
  poke: () => void;
  dispose: () => void;
};

/** A value that overshoots a little on its way to `to`. */
class Spring {
  v = 0;
  constructor(public x: number, public to = x, private k = 120, private c = 11) {}
  step(dt: number) {
    // Two half steps: stable on slow frames.
    for (let i = 0; i < 2; i++) {
      this.v += (this.k * (this.to - this.x) - this.c * this.v) * (dt / 2);
      this.x += this.v * (dt / 2);
    }
    return this.x;
  }
  settle() {
    this.x = this.to;
    this.v = 0;
  }
}

type Prop = {
  root: Group;
  tick: (t: number, dt: number) => void;
  poke?: () => void;
  count?: (n: number) => void;
  tint?: (color: string) => void;
  enter?: () => void;
  settle?: () => void;
};

const paint = (color: string, o: { rough?: number; coat?: number; metal?: number; opacity?: number } = {}) =>
  new MeshPhysicalMaterial({
    color,
    roughness: o.rough ?? 0.4,
    clearcoat: o.coat ?? 0.5,
    clearcoatRoughness: 0.25,
    metalness: o.metal ?? 0,
    transparent: o.opacity !== undefined,
    opacity: o.opacity ?? 1,
    depthWrite: o.opacity === undefined,
  });

/* ---------- The tablet, from the outlines of the mark ---------- */

const CX = 271;
const CY = 270;
const R = 235;

/** An outline of lib/brand.ts as a shape of radius about 1; a second loop is a hole. */
function toShape(d: string): Shape {
  const loops = d.split('M').filter(Boolean);
  const draw = (path: Path, body: string) => {
    const p = (n: number[], i: number) => [(n[i] - CX) / R, (CY - n[i + 1]) / R] as const;
    for (const [, cmd, args] of `M${body}`.matchAll(/([MLC])([^MLCZ]*)/g)) {
      const n = args.trim().split(/[\s,]+/).map(Number);
      if (cmd === 'M') path.moveTo(...p(n, 0));
      else if (cmd === 'L') path.lineTo(...p(n, 0));
      else path.bezierCurveTo(...p(n, 0), ...p(n, 2), ...p(n, 4));
    }
    return path;
  };
  const shape = draw(new Shape(), loops[0]) as Shape;
  for (const hole of loops.slice(1)) shape.holes.push(draw(new Path(), hole));
  return shape;
}

const slab = (shape: Shape, depth: number, bevel: number, segments = 6) =>
  new ExtrudeGeometry(shape, { depth, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: segments, curveSegments: 14 });

function tablet(dark: boolean) {
  const ink = paint(dark ? '#3c3e4c' : '#2a2a32', { rough: 0.46, coat: 0.35 });
  const cream = paint(BRAND_CREAM, { rough: 0.5, coat: 0.2 });
  const root = new Group();
  const body = new Mesh(slab(toShape(BRAND.pill), 0.17, 0.07), ink);
  body.position.z = -0.085;
  root.add(body);
  for (const d of [BRAND.barTop, BRAND.barBottom, BRAND.plus]) {
    const mark = new Mesh(slab(toShape(d), 0.1, 0.006, 2), cream);
    mark.position.z = 0.055;
    root.add(mark);
  }
  const piece = new Group();
  const bit = new Mesh(slab(toShape(BRAND.piece), 0.17, 0.07), ink);
  bit.position.z = -0.085;
  piece.add(bit);
  root.add(piece);
  // 0 = back in its place, 1 = broken off as on the icon, more = flying away.
  const gap = new Spring(1, 1, 90, 9);
  const place = () => {
    const g = gap.x - 1;
    piece.position.set(-0.12 * g, 0.12 * g, 0.1 * Math.max(0, g));
    piece.rotation.set(0.25 * Math.max(0, g), 0.25 * Math.max(0, g), 0.08 * g);
  };
  place();
  return { root, gap, place };
}

function tabletProp(dark: boolean): Prop {
  const { root, gap, place } = tablet(dark);
  const turn = new Spring(0, 0, 26, 5);
  let back = 0;
  return {
    root,
    enter() {
      turn.x = -Math.PI * 1.6;
      gap.x = 5;
      gap.to = 1;
    },
    // The piece snaps back in, then breaks off again.
    poke() {
      gap.to = 0;
      turn.to += Math.PI * 2;
      back = 1.1;
    },
    tick(t, dt) {
      if (back > 0 && (back -= dt) <= 0) gap.to = 1;
      gap.step(dt);
      place();
      turn.step(dt);
      root.rotation.set(0.1 * Math.sin(t * 0.9), turn.x + 0.38 * Math.sin(t * 0.7), 0.03 * Math.sin(t * 1.1));
    },
    settle() {
      gap.to = 1;
      gap.settle();
      turn.settle();
      place();
      root.rotation.set(0.08, -0.3, 0);
    },
  };
}

/* ---------- Glucose: a drop that takes the colour of the range ---------- */

function dropProp(): Prop {
  const root = new Group();
  const profile: Vector2[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI;
    profile.push(new Vector2(0.92 * Math.sin(a) * Math.sin(a / 2) ** 1.5, 1.02 * Math.cos(a)));
  }
  const skin = paint('#00754a', { rough: 0.16, coat: 1 });
  // From the bottom up, so that the faces look outwards.
  const big = new Mesh(new LatheGeometry(profile.reverse(), 64), skin);
  root.add(big);
  const bead = new SphereGeometry(1, 24, 16);
  const beads = [0.13, 0.09, 0.065].map((r) => {
    const m = new Mesh(bead, skin);
    m.scale.setScalar(r);
    root.add(m);
    return m;
  });
  const target = new Color('#00754a');
  const jelly = new Spring(0, 0, 160, 6);
  return {
    root,
    tint(color) {
      target.set(color);
      jelly.v += 2.2;
    },
    poke() {
      jelly.v += 4;
    },
    tick(t, dt) {
      skin.color.lerp(target, Math.min(1, dt * 7));
      const j = jelly.step(dt);
      big.scale.set(1 + j * 0.5, 1 - j * 0.5, 1 + j * 0.5);
      big.position.y = 0.04 * Math.sin(t * 1.5);
      root.rotation.z = 0.05 * Math.sin(t * 0.8);
      beads.forEach((m, i) => {
        const a = t * (0.5 + i * 0.13) + i * 2.1;
        m.position.set(Math.cos(a) * 1.02, -0.2 + 0.45 * Math.sin(a * 0.7 + i), Math.sin(a) * 0.8);
      });
    },
    settle() {
      skin.color.copy(target);
      jelly.settle();
    },
  };
}

/* ---------- Stock: a blister whose tablets pop out ---------- */

function roundRect(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = w / 2;
  const y = h / 2;
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** A small round tablet, lying flat (its axis towards the viewer). */
function smallTablet(r: number, h: number) {
  const p = [new Vector2(0, -h / 2)];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    p.push(new Vector2(r - h * 0.35 + Math.cos(a) * h * 0.35, (Math.sin(a) * h) / 2));
  }
  p.push(new Vector2(0, h / 2));
  return new LatheGeometry(p, 32).rotateX(Math.PI / 2);
}

function blisterProp(colors: StageColors): Prop {
  const root = new Group();
  const tilt = new Group();
  tilt.rotation.set(-0.5, 0.35, 0.12);
  root.add(tilt);
  const foil = new Mesh(slab(roundRect(2.3, 1.3, 0.16), 0.03, 0.02, 3), paint(colors.dark ? '#aab0c8' : '#d4d8e4', { rough: 0.28, metal: 0.75, coat: 0.6 }));
  tilt.add(foil);
  const pill = smallTablet(0.185, 0.14);
  const inks = [paint(BRAND_CREAM, { rough: 0.45 }), paint(colors.accent, { rough: 0.35 })];
  const dome = new SphereGeometry(0.24, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2);
  const glass = paint('#ffffff', { rough: 0.06, coat: 1, opacity: 0.14 });
  const slots = Array.from({ length: 8 }, (_, i) => {
    const x = -0.81 + (i % 4) * 0.54;
    const y = i < 4 ? 0.29 : -0.29;
    const tab = new Mesh(pill, inks[(i + (i >> 2)) % 2]);
    tab.position.set(x, y, 0.15);
    const cover = new Mesh(dome, glass);
    cover.position.set(x, y, 0.05);
    tilt.add(tab, cover);
    return { tab, cover, x, y, out: new Spring(0, 0, 60, 10), dent: new Spring(1, 1, 200, 12) };
  });
  const kick = new Spring(0, 0, 130, 8);
  const draw = () => {
    for (const s of slots) {
      const o = s.out.x;
      s.tab.position.set(s.x * (1 - o * 0.4), s.y + o * 1.25 - o * o * 0.25, 0.15 + o * 1.5);
      s.tab.rotation.set(o * 5, o * 3, 0);
      const k = Math.max(0.0001, 1 - Math.max(0, o - 0.55) * 2.3);
      s.tab.scale.setScalar(k);
      s.tab.visible = k > 0.01;
      s.cover.scale.z = Math.max(0.12, s.dent.x);
    }
  };
  return {
    root,
    count(n) {
      slots.forEach((s, i) => {
        const gone = i >= n;
        if (gone && s.out.to === 0) kick.v += 1.6;
        s.out.to = gone ? 1 : 0;
        s.dent.to = gone ? 0.22 : 1;
      });
    },
    poke() {
      kick.v += 1.2;
    },
    tick(t, dt) {
      for (const s of slots) {
        s.out.step(dt);
        s.dent.step(dt);
      }
      draw();
      root.position.y = 0.05 * Math.sin(t * 1.2);
      root.rotation.set(kick.step(dt) * 0.5, 0.16 * Math.sin(t * 0.7), 0);
    },
    settle() {
      for (const s of slots) {
        s.out.settle();
        s.dent.settle();
      }
      draw();
    },
  };
}

/* ---------- Reminders: a bell ---------- */

function bellProp(): Prop {
  const root = new Group();
  const swing = new Group();
  swing.scale.setScalar(0.9);
  swing.position.y = 0.95;
  root.add(swing);
  const brass = paint('#f0a63a', { rough: 0.24, metal: 0.35, coat: 1 });
  const outline = new SplineCurve([
    [0.02, 0.98], [0.16, 0.96], [0.3, 0.86], [0.4, 0.68], [0.45, 0.4], [0.49, 0.08], [0.56, -0.2], [0.7, -0.42], [0.8, -0.54], [0.82, -0.62], [0.77, -0.66], [0.66, -0.62], [0.5, -0.58], [0.02, -0.56],
  ].map(([x, y]) => new Vector2(x, y))).getPoints(72);
  const body = new Mesh(new LatheGeometry(outline.reverse(), 64), brass);
  body.position.y = -0.95;
  const knob = new Mesh(new TorusGeometry(0.12, 0.045, 16, 32), brass);
  knob.position.y = 0.08;
  const clapper = new Mesh(new SphereGeometry(0.17, 28, 20), paint('#26262d', { rough: 0.3 }));
  const hang = new Group();
  clapper.position.y = -1.64;
  hang.add(clapper);
  swing.add(body, knob, hang);
  const waves = [0, 1, 2].map(() => {
    const m = new Mesh(new TorusGeometry(1, 0.012, 8, 72), new MeshBasicMaterial({ color: '#f0a63a', transparent: true, opacity: 0, depthWrite: false }));
    m.position.z = -0.4;
    m.visible = false;
    root.add(m);
    return m;
  });
  const angle = new Spring(0, 0, 70, 1.7);
  const late = new Spring(0, 0, 42, 2);
  let rung = 9;
  return {
    root,
    enter() {
      angle.v = 2.6;
      rung = 0;
    },
    poke() {
      angle.v += angle.v >= 0 ? 4.2 : -4.2;
      rung = 0;
    },
    tick(t, dt) {
      swing.rotation.z = angle.step(dt) + 0.03 * Math.sin(t * 1.4);
      late.to = -angle.x * 0.7;
      hang.rotation.z = late.step(dt);
      root.rotation.y = 0.22 * Math.sin(t * 0.6);
      rung += dt;
      waves.forEach((m, i) => {
        const p = (rung - i * 0.28) / 1.3;
        m.visible = p > 0 && p < 1;
        m.scale.setScalar(0.75 + p * 0.75);
        (m.material as MeshBasicMaterial).opacity = Math.max(0, 0.5 * (1 - p));
      });
    },
    settle() {
      angle.settle();
      late.settle();
      for (const m of waves) m.visible = false;
    },
  };
}

/* ---------- The circle: people around a shared list ---------- */

function circleProp(colors: StageColors): Prop {
  const root = new Group();
  const card = new Group();
  card.position.set(0, 0.34, -0.25);
  card.add(new Mesh(slab(roundRect(1.5, 1.35, 0.18), 0.06, 0.03, 4), paint(colors.dark ? '#262d57' : '#cfd6fa', { rough: 0.7, coat: 0.1 })));
  const idle = colors.dark ? '#5a639a' : '#fffefb';
  const rowMat = paint(idle, { rough: 0.6, coat: 0 });
  const bead = new SphereGeometry(0.1, 24, 16);
  const checks = [0, 1, 2, 3].map((i) => {
    const y = 0.45 - i * 0.3;
    const bar = new Mesh(new CapsuleGeometry(0.035, [0.72, 0.5, 0.62, 0.42][i], 6, 12).rotateZ(Math.PI / 2), rowMat);
    bar.position.set(0.14 - [0, 0.11, 0.05, 0.15][i], y, 0.1);
    const ink = paint(colors.people[i], { rough: 0.3 });
    const dot = new Mesh(bead, ink);
    dot.position.set(-0.5, y, 0.1);
    card.add(bar, dot);
    return { dot, on: new Spring(0.35, 0.35, 170, 9), ink };
  });
  root.add(card);
  const bust = new CapsuleGeometry(0.19, 0.2, 10, 28);
  const head = new SphereGeometry(0.165, 28, 20);
  const people = [0, 1, 2, 3].map((i) => {
    const g = new Group();
    const ink = paint(colors.people[i], { rough: 0.32 });
    const torso = new Mesh(bust, ink);
    const face = new Mesh(head, ink);
    face.position.y = 0.46;
    g.add(torso, face);
    root.add(g);
    return { g, size: new Spring(0, 0, 150, 10), x: new Spring(0, 0, 90, 12) };
  });
  let here = 0;
  const count = (n: number) => {
    here = n;
    people.forEach((p, i) => {
      const on = i < n;
      if (on && p.size.to === 0) p.x.x = (i - (n - 1) / 2) * 0.62;
      p.size.to = on ? 1 : 0;
      p.x.to = (Math.min(i, n - 1) - (n - 1) / 2) * 0.62;
      checks[i].on.to = on ? 1 : 0.35;
    });
  };
  count(1);
  const hop = new Spring(0, 0, 140, 8);
  return {
    root,
    count,
    poke() {
      hop.v += 2.4;
    },
    tick(t, dt) {
      const h = hop.step(dt);
      people.forEach((p, i) => {
        p.g.scale.setScalar(Math.max(0.0001, p.size.step(dt)));
        p.g.position.set(p.x.step(dt), -0.72 + Math.max(0, h) * (0.6 + 0.2 * i) + 0.025 * Math.sin(t * 2 + i * 1.3), 0.5);
      });
      checks.forEach((k, i) => {
        k.dot.scale.setScalar(Math.max(0.01, k.on.step(dt)));
        k.ink.color.set(i < here ? colors.people[i] : idle);
      });
      card.rotation.set(-0.08, 0.16 * Math.sin(t * 0.6), 0);
      card.position.y = 0.36 + 0.03 * Math.sin(t * 1.1);
    },
    settle() {
      hop.settle();
      for (const p of people) {
        p.size.settle();
        p.x.settle();
      }
      for (const k of checks) k.on.settle();
    },
  };
}

/* ---------- The end: the tablet, whole, in a shower of small ones ---------- */

function partyProp(colors: StageColors): Prop {
  const root = new Group();
  const { root: mark, gap, place } = tablet(colors.dark);
  mark.scale.setScalar(0.78);
  root.add(mark);
  const shape = smallTablet(0.07, 0.055);
  const inks = [colors.accent, colors.warm, BRAND_CREAM, ...colors.people].map((c) => paint(c, { rough: 0.35 }));
  // Fixed pseudo-random numbers: the same shower every time.
  const rand = (i: number) => {
    const x = Math.sin(i * 127.1 + 11.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const bits = Array.from({ length: 34 }, (_, i) => {
    const m = new Mesh(shape, inks[i % inks.length]);
    root.add(m);
    return { m, a: rand(i) * Math.PI * 2, up: 1.6 + rand(i + 50) * 1.9, out: 0.5 + rand(i + 90) * 1.1, spin: 2 + rand(i + 130) * 5 };
  });
  let age = 0;
  const turn = new Spring(0, 0, 30, 6);
  const draw = () => {
    for (const b of bits) {
      const y = b.up * age - 1.5 * age * age;
      b.m.position.set(Math.cos(b.a) * b.out * Math.min(age, 2.2), y, Math.sin(b.a) * b.out * 0.7 * Math.min(age, 2.2));
      b.m.rotation.set(age * b.spin, age * b.spin * 0.7, 0);
      b.m.visible = y > -2;
    }
  };
  const burst = () => {
    age = 0;
    turn.to += Math.PI * 2;
  };
  return {
    root,
    enter() {
      gap.x = 3;
      gap.to = 0;
      burst();
    },
    poke: burst,
    tick(t, dt) {
      age += dt;
      gap.step(dt);
      place();
      turn.step(dt);
      mark.rotation.set(0.1 * Math.sin(t), turn.x + 0.3 * Math.sin(t * 0.8), 0);
      draw();
    },
    settle() {
      gap.to = 0;
      gap.settle();
      place();
      turn.settle();
      mark.rotation.set(0.08, -0.25, 0);
      age = 0.55;
      draw();
    },
  };
}

/* ---------- Goals: a flag on its hill ---------- */

function flagProp(colors: StageColors): Prop {
  const root = new Group();
  const hill = new Mesh(new SphereGeometry(0.9, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), paint(colors.dark ? '#2f7d5c' : '#57a583', { rough: 0.75, coat: 0.1 }));
  hill.scale.set(1, 0.36, 0.8);
  hill.position.y = -1.14;
  const pole = new Mesh(new CapsuleGeometry(0.035, 1.85, 8, 16), paint(BRAND_CREAM, { rough: 0.35 }));
  pole.position.set(-0.42, 0.05, 0);
  const knob = new Mesh(new SphereGeometry(0.075, 20, 14), paint('#f0a63a', { rough: 0.25, metal: 0.3, coat: 1 }));
  knob.position.set(-0.42, 1.05, 0);
  const cloth = new PlaneGeometry(1.2, 0.74, 28, 10).translate(0.6, 0, 0);
  const rest = Float32Array.from(cloth.attributes.position.array);
  const ink = paint(colors.accent, { rough: 0.45, coat: 0.3 });
  ink.side = DoubleSide;
  const flag = new Mesh(cloth, ink);
  flag.position.set(-0.39, 0.6, 0);
  root.add(hill, pole, knob, flag);
  const up = new Spring(1, 1, 60, 8);
  const gust = new Spring(0, 0, 30, 3);
  const wave = (t: number) => {
    const p = cloth.attributes.position;
    const force = 1 + Math.min(1.4, Math.abs(gust.x));
    for (let i = 0; i < p.count; i++) {
      const x = rest[i * 3];
      p.setZ(i, Math.sin(x * 4.6 - t * 4.2) * 0.11 * x * force);
      p.setY(i, rest[i * 3 + 1] + Math.sin(x * 3.1 - t * 2.6) * 0.03 * x * force);
    }
    p.needsUpdate = true;
    cloth.computeVertexNormals();
  };
  return {
    root,
    enter() {
      up.x = 0;
      gust.v = 5;
    },
    poke() {
      gust.v += 7;
    },
    tick(t, dt) {
      flag.position.y = -0.55 + 1.15 * up.step(dt);
      gust.step(dt);
      wave(t);
      root.rotation.y = -0.2 + 0.14 * Math.sin(t * 0.6);
    },
    settle() {
      up.settle();
      gust.settle();
      flag.position.y = 0.6;
      wave(0.6);
    },
  };
}

/* ---------- Workouts: a dumbbell to lift ---------- */

function dumbbellProp(colors: StageColors): Prop {
  const root = new Group();
  const bar = new Group();
  root.add(bar);
  const steel = paint(colors.dark ? '#aab0c8' : '#c9cedd', { rough: 0.25, metal: 0.8, coat: 0.6 });
  bar.add(new Mesh(new CapsuleGeometry(0.075, 1.9, 8, 24).rotateZ(Math.PI / 2), steel));
  // A plate with rounded edges, its axis along the bar.
  const plate = (r: number, w: number) => {
    const p = [new Vector2(0, -w / 2)];
    for (let i = 0; i <= 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI;
      p.push(new Vector2(r - w * 0.3 + Math.cos(a) * w * 0.3, (Math.sin(a) * w) / 2));
    }
    p.push(new Vector2(0, w / 2));
    return new LatheGeometry(p, 48).rotateZ(Math.PI / 2);
  };
  const big = plate(0.56, 0.2);
  const small = plate(0.4, 0.16);
  const inks = [paint(colors.accent, { rough: 0.35 }), paint(colors.warm, { rough: 0.35 })];
  for (const side of [-1, 1]) {
    const a = new Mesh(big, inks[0]);
    a.position.x = side * 0.6;
    const b = new Mesh(small, inks[1]);
    b.position.x = side * 0.8;
    bar.add(a, b);
  }
  bar.rotation.z = 0.35;
  const lift = new Spring(0, 0, 70, 5);
  const roll = new Spring(0, 0, 30, 5);
  return {
    root,
    enter() {
      lift.x = -1.2;
      roll.x = -Math.PI;
    },
    poke() {
      lift.v += 4.5;
      roll.to += Math.PI;
    },
    tick(t, dt) {
      root.position.y = 0.03 * Math.sin(t * 1.4) + lift.step(dt) * 0.6;
      bar.rotation.x = roll.step(dt);
      root.rotation.set(0.18, 0.5 + 0.18 * Math.sin(t * 0.7), 0);
    },
    settle() {
      lift.settle();
      roll.settle();
      root.position.y = 0;
      root.rotation.set(0.18, 0.5, 0);
    },
  };
}

/* ---------- The stage ---------- */

/** How long an object in a screen keeps moving once nobody touches it. */
const REST_S = 6;

function softShadow(dark: boolean) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, dark ? 'rgba(0,0,0,0.6)' : 'rgba(23,26,44,0.26)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const m = new Mesh(new PlaneGeometry(2.5, 0.42), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
  m.position.set(0, -1.34, -0.3);
  return m;
}

/**
 * Throws when the browser has no WebGL: the caller then shows the flat mark.
 * `rest`: stop drawing after a few quiet seconds, so an object left on a screen costs no battery.
 */
export function createStage(canvas: HTMLCanvasElement, colors: StageColors, reduced: boolean, rest = false): Stage {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  // Neutral keeps the app's own colours (the glucose ranges above all).
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.95;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = colors.dark ? 0.55 : 0.6;
  room.dispose();
  pmrem.dispose();
  scene.add(new AmbientLight('#ffffff', 0.35));
  const key = new DirectionalLight('#fff4e4', colors.dark ? 1.9 : 2.3);
  key.position.set(-2.5, 3.5, 4);
  const rim = new DirectionalLight('#8f9bff', colors.dark ? 2.4 : 0.8);
  rim.position.set(3, 1, -2.5);
  scene.add(key, rim);
  const camera = new PerspectiveCamera(28, 1, 0.1, 40);
  const floor = softShadow(colors.dark);
  scene.add(floor);
  const hand = new Group();
  scene.add(hand);

  const make: Record<SceneId, () => Prop> = {
    tablet: () => tabletProp(colors.dark),
    drop: dropProp,
    blister: () => blisterProp(colors),
    bell: bellProp,
    circle: () => circleProp(colors),
    party: () => partyProp(colors),
    flag: () => flagProp(colors),
    dumbbell: () => dumbbellProp(colors),
  };
  const made = new Map<SceneId, { prop: Prop; size: Spring }>();
  let calm = reduced;
  let current: { prop: Prop; size: Spring } | undefined;
  let frame = 0;
  let before = 0;
  let time = 0;
  let width = 0;
  let height = 0;

  // Dragging turns the object; let go and it swings back.
  const yaw = new Spring(0, 0, 30, 5);
  const pitch = new Spring(0, 0, 40, 7);
  let drag: { x: number; y: number; yaw: number; pitch: number; at: number; moved: boolean } | undefined;

  const render = () => {
    if (width && height) renderer.render(scene, camera);
  };
  /** Reduced motion: no animation, one still picture per change. */
  const still = () => {
    for (const s of made.values()) {
      s.size.settle();
      s.prop.root.visible = s === current;
      s.prop.root.scale.setScalar(1);
    }
    current?.prop.tick(0, 0);
    current?.prop.settle?.();
    hand.rotation.set(pitch.x, yaw.x, 0);
    render();
  };
  // A phone that can't keep up gets a lighter picture, then a still one.
  let slow = 0;
  const keepUp = (ms: number) => {
    slow = ms > 70 ? slow + 1 : 0;
    if (slow < 6) return;
    slow = 0;
    if (renderer.getPixelRatio() > 1) {
      renderer.setPixelRatio(1);
      return;
    }
    cancelAnimationFrame(frame);
    frame = 0;
    calm = true;
    still();
  };
  let awake = REST_S;
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    // A long pause is a tab in the background, not a slow phone.
    if (before && now - before < 1000) keepUp(now - before);
    if (calm) return;
    const dt = Math.min(0.04, (now - before) / 1000 || 0.016);
    before = now;
    if (rest && !drag) awake -= dt;
    // Slows to a stop instead of freezing mid-swing.
    const pace = rest ? Math.min(1, Math.max(0, awake / 1.5)) : 1;
    time += dt * pace;
    if (!drag) {
      yaw.step(dt);
      pitch.step(dt);
    }
    hand.rotation.set(pitch.x, yaw.x, 0);
    for (const s of made.values()) {
      const size = s.size.step(dt);
      s.prop.root.visible = size > 0.02;
      if (!s.prop.root.visible) continue;
      s.prop.root.scale.setScalar(size);
      s.prop.tick(time, dt);
    }
    render();
    if (rest && awake <= 0) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  const wake = () => {
    awake = REST_S;
    if (calm || frame) return;
    before = 0;
    frame = requestAnimationFrame(loop);
  };

  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Everything stays in view: 3 units high, 2.9 wide.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    camera.position.z = Math.max(1.5 / half, 1.45 / (half * camera.aspect));
    camera.updateProjectionMatrix();
    if (calm) still();
    else render();
  };
  const watch = new ResizeObserver(resize);
  watch.observe(canvas);

  const poke = () => {
    if (calm) return;
    current?.prop.poke?.();
    wake();
  };
  const down = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY, yaw: yaw.x, pitch: pitch.x, at: e.timeStamp, moved: false };
    canvas.setPointerCapture(e.pointerId);
    wake();
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 6) drag.moved = true;
    yaw.x = drag.yaw + dx * 0.012;
    pitch.x = Math.max(-0.9, Math.min(0.9, drag.pitch + dy * 0.008));
    if (calm) still();
  };
  const up = (e: PointerEvent) => {
    if (!drag) return;
    if (!drag.moved && e.type === 'pointerup' && e.timeStamp - drag.at < 400) poke();
    // Full turns don't have to be undone.
    yaw.to = Math.round(yaw.x / (Math.PI * 2)) * Math.PI * 2;
    drag = undefined;
  };
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  // iOS drops the picture of an app left in the background for long.
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    if (calm) still();
    else wake();
  };
  canvas.addEventListener('webglcontextrestored', back);
  document.addEventListener('visibilitychange', back);

  if (!calm) frame = requestAnimationFrame(loop);

  return {
    show(id) {
      let next = made.get(id);
      if (!next) {
        next = { prop: make[id](), size: new Spring(0, 0, 110, 12) };
        hand.add(next.prop.root);
        made.set(id, next);
      }
      if (current === next) return;
      if (current) current.size.to = 0;
      current = next;
      next.size.to = 1;
      if (calm) still();
      else {
        next.prop.enter?.();
        wake();
      }
    },
    setCount(n) {
      current?.prop.count?.(n);
      if (calm) still();
      else wake();
    },
    setTint(color) {
      current?.prop.tint?.(color);
      if (calm) still();
      else wake();
    },
    poke,
    dispose() {
      cancelAnimationFrame(frame);
      watch.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('webglcontextrestored', back);
      document.removeEventListener('visibilitychange', back);
      scene.traverse((o: Object3D) => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as Material[]) m.dispose();
      });
      (floor.material as MeshBasicMaterial).map?.dispose();
      env.dispose();
      renderer.dispose();
    },
  };
}
