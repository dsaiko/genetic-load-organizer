/*
 * Genetic engine for the truck-load problem, ported from the original Java
 * `GeneticEngine`. The multi-threaded population building of the original is
 * dropped — the engine is single-threaded and driven one generation at a time
 * by the worker, which time-slices it so the UI stays responsive.
 *
 * Two engines are exposed for comparison:
 *   1. random  — random placement + elitism only (baseline)
 *   2. genetic — the full original: new randoms + mate + optimize + randomize
 *
 * The core of both is the greedy decoder `placeContainer`: a box enters from
 * one of 8 corner/direction strategies and is slid along the bed until it
 * fits without overlapping anything already placed.
 */

import { Config, Container, Layout, Placement, placement, Truck } from "../model/problem";

/* ----------------------------- helpers ----------------------------------- */

const randInt = (n: number): number => (Math.random() * n) | 0;

/** Fisher–Yates shuffle in place. */
function shuffle<T>(a: T[]): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
}

/**
 * Greedy placement: try to slide `c` into `layout` from one of 8 entry
 * strategies (4 corners × scan-along-x / scan-along-y). Returns true and adds
 * the box on success. Faithful port of `GeneticEngine.placeContainer`.
 */
function placeContainer(layout: Layout, c: Container, rotated: boolean, step: number): boolean {
  const t = layout.truck;
  const p = placement(c, 0, 0, rotated);
  const rw = p.w;
  const rh = p.h;

  const method = randInt(8);
  let x = 0;
  let y = 0;
  let signx = 1;
  let signy = 1;
  let startx = true;
  let x0 = 0;
  let y0 = 0;

  switch (method) {
    case 0: x0 = x = 0;            y0 = y = 0;             signx = 1;  signy = 1;  startx = true;  break;
    case 1: x0 = x = 0;            y0 = y = 0;             signx = 1;  signy = 1;  startx = false; break;
    case 2: x0 = x = 0;            y0 = y = t.sizeY - rh + 1; signx = 1;  signy = -1; startx = false; break;
    case 3: x0 = x = 0;            y0 = y = t.sizeY - rh + 1; signx = 1;  signy = -1; startx = true;  break;
    case 4: x0 = x = t.sizeX - rw; y0 = y = 0;             signx = -1; signy = 1;  startx = true;  break;
    case 5: x0 = x = t.sizeX - rw; y0 = y = 0;             signx = -1; signy = 1;  startx = false; break;
    case 6: x0 = x = t.sizeX - rw; y0 = y = t.sizeY - rh;  signx = -1; signy = -1; startx = false; break;
    case 7: x0 = x = t.sizeX - rw; y0 = y = t.sizeY - rh;  signx = -1; signy = -1; startx = true;  break;
  }

  for (;;) {
    p.x = x;
    p.y = y;
    const hit = layout.collide(p);
    if (hit === null) {
      layout.add(p);
      return true;
    }
    if (startx) {
      x = signx > 0 ? hit.x + hit.w + 1 : hit.x - rw - 1;
      if (x > t.sizeX || x < 0) {
        x = signx > 0 ? 0 : x0;
        y += step * signy;
      }
      if (y > t.sizeY || y < 0) return false;
    } else {
      y = signy > 0 ? hit.y + hit.h + 1 : hit.y - rh - 1;
      if (y > t.sizeY || y < 0) {
        y = signy > 0 ? 0 : y0;
        x += step * signx;
      }
      if (x > t.sizeX || x < 0) return false;
    }
  }
}

/* ------------------------------ engine ----------------------------------- */

export interface Engine {
  populationSize: number;
  generation: number;
  init(truck: Truck, items: Container[], cfg: Config): void;
  /** best layout found so far */
  best(): Layout;
  /** advance the population by one generation */
  nextGeneration(): void;
}

abstract class BaseEngine implements Engine {
  populationSize = 0;
  generation = 0;
  protected truck!: Truck;
  protected items: Container[] = [];
  protected cfg!: Config;
  protected pop: Layout[] = [];
  protected baseSize = 0;

  init(truck: Truck, items: Container[], cfg: Config): void {
    this.truck = truck;
    this.items = items;
    this.cfg = cfg;
    this.populationSize = Math.max(2, cfg.populationSize);
    this.baseSize = this.populationSize;
    this.generation = 0;
    this.pop = [];
    while (this.pop.length < this.populationSize) this.pop.push(this.createRandom());
    this.sort();
  }

  best(): Layout {
    return this.pop[0];
  }

  abstract nextGeneration(): void;

  /** sort best-first (descending fitness) */
  protected sort(): void {
    this.pop.sort((a, b) => b.fitness() - a.fitness());
  }

  /** grow the target population by the configured percentage and trim losers */
  protected grow(): void {
    this.generation++;
    this.populationSize = Math.max(
      this.baseSize,
      Math.floor(this.baseSize * Math.pow(1 + this.cfg.growth / 100, this.generation)),
    );
    while (this.pop.length > this.populationSize) this.pop.pop(); // worst is last
  }

  /** index of one of the best `populationSize` individuals */
  protected pick(): number {
    return randInt(Math.min(this.populationSize, this.pop.length));
  }

  protected createRandom(): Layout {
    return this.randomLayout(null, null);
  }

  /**
   * Build a layout: keep `fixed` boxes in place (inherited from a parent),
   * then place the remaining pool greedily. With `poolOverride` the layout is
   * rebuilt from exactly that set of containers (the optimize "reorganise all"
   * path). Port of `createRandomChromosome`.
   */
  protected randomLayout(fixed: Placement[] | null, poolOverride: Placement[] | null): Layout {
    const step = this.cfg.boxMovementStep;
    const layout = new Layout(this.truck);

    let pool: Container[];
    if (poolOverride !== null) {
      pool = poolOverride.map((p) => p.container);
    } else {
      const used = new Set<Container>(fixed ? fixed.map((p) => p.container) : []);
      pool = this.items.filter((c) => !used.has(c));
    }
    if (fixed) layout.addAll(fixed);

    shuffle(pool);

    // several randomized attempts per box
    const loops = this.cfg.randomizeLoop * pool.length;
    for (let i = 0; i < loops && pool.length > 0; i++) {
      const index = randInt(pool.length);
      if (placeContainer(layout, pool[index], Math.random() < 0.5, step)) {
        pool.splice(index, 1);
      }
    }
    // forced attempt (both orientations) for whatever is left
    for (let i = pool.length - 1; i >= 0; i--) {
      let placed = placeContainer(layout, pool[i], false, step);
      if (!placed) placed = placeContainer(layout, pool[i], true, step);
      if (placed) pool.splice(i, 1);
    }

    layout.recompute();
    return layout;
  }

  /** Breed two parents: keep the better half (front/back and left/right). */
  protected mate(c1: Layout, c2: Layout): Layout[] {
    const out: Layout[] = [];
    const front = c1.frontHalfArea > c2.frontHalfArea ? c1.frontHalf : c2.frontHalf;
    const back = c1.backHalfArea > c2.backHalfArea ? c1.backHalf : c2.backHalf;
    out.push(this.randomLayout(front, null));
    out.push(this.randomLayout(back, null));

    const left = c1.leftHalfArea > c2.leftHalfArea ? c1.leftHalf : c2.leftHalf;
    const right = c1.rightHalfArea > c2.rightHalfArea ? c1.rightHalf : c2.rightHalf;
    out.push(this.randomLayout(left, null));
    out.push(this.randomLayout(right, null));

    out.push(...this.optimize(c1, this.cfg.optimizationDepth));
    out.push(...this.optimize(c2, this.cfg.optimizationDepth));
    return out;
  }

  /** Keep the denser half, regenerate the rest; recurse to `depth`. */
  protected optimize(c1: Layout, depth: number): Layout[] {
    const out: Layout[] = [];
    const k1 =
      c1.frontHalfArea > c1.backHalfArea
        ? this.randomLayout(c1.frontHalf, null)
        : this.randomLayout(c1.backHalf, null);
    const k2 =
      c1.leftHalfArea > c1.rightHalfArea
        ? this.randomLayout(c1.leftHalf, null)
        : this.randomLayout(c1.rightHalf, null);
    const k3 = this.randomLayout(null, c1.placements);

    out.push(k1, k2);
    if (depth > 0) {
      out.push(...this.optimize(k1, depth - 1));
      out.push(...this.optimize(k2, depth - 1));
      out.push(...this.optimize(k3, depth - 1));
    }
    return out;
  }

  /** Drop up to a third of the boxes at random, then refill. */
  protected randomize(c1: Layout): Layout[] {
    const remaining = c1.placements.slice();
    let size = Math.floor(remaining.length / 3);
    if (size === 0) size = 1;
    size = randInt(size) + 1;
    for (let i = 0; i < size && remaining.length > 0; i++) {
      remaining.splice(randInt(remaining.length), 1);
    }
    return [this.randomLayout(remaining, null)];
  }
}

/** 1. Random placement + elitism (baseline). */
class RandomEngine extends BaseEngine {
  nextGeneration(): void {
    const keep = Math.max(1, this.populationSize >> 1);
    if (this.pop.length > keep) this.pop.length = keep;
    while (this.pop.length < this.populationSize) this.pop.push(this.createRandom());
    this.sort();
    this.grow();
  }
}

/** 2. Full genetic algorithm: new randoms + mate + optimize + randomize. */
class GeneticEngine extends BaseEngine {
  nextGeneration(): void {
    const ps = this.populationSize;

    // 1. inject a few fresh random individuals
    const fresh = Math.max(1, Math.floor(ps / 10));
    for (let i = 0; i < fresh; i++) this.pop.push(this.createRandom());
    this.sort();

    // 2. mate
    for (let i = 0, n = Math.max(1, Math.floor((ps * 4) / 3)); i < n; i++) {
      const a = this.pick();
      let b = this.pick();
      if (b === a) b = (b + 1) % this.pop.length;
      this.pop.push(...this.mate(this.pop[a], this.pop[b]));
    }
    this.sort();

    // 3. optimize
    for (let i = 0, n = Math.max(1, Math.floor((ps * 4) / 3)); i < n; i++) {
      this.pop.push(...this.optimize(this.pop[this.pick()], this.cfg.optimizationDepth));
    }
    this.sort();

    // 4. randomize
    for (let i = 0, n = Math.max(1, Math.floor((ps * 4) / 3)); i < n; i++) {
      this.pop.push(...this.randomize(this.pop[this.pick()]));
    }
    this.sort();

    this.grow();
  }
}

/* ------------------------------ registry --------------------------------- */

export interface EngineInfo {
  id: string;
  label: string;
  create: () => BaseEngine;
}

export const ENGINES: EngineInfo[] = [
  { id: "genetic", label: "Genetický (mate + optimize + randomize)", create: () => new GeneticEngine() },
  { id: "random", label: "Náhodný + elitismus (baseline)", create: () => new RandomEngine() },
];

export function createEngine(id: string): BaseEngine {
  const info = ENGINES.find((e) => e.id === id) ?? ENGINES[0];
  return info.create();
}
