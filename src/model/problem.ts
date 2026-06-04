/*
 * Load-organizer problem model.
 *
 * The problem is a 2D top-down truck-bed packing: rectangular containers
 * (boxes) must be placed, axis-aligned and optionally rotated 90°, onto a
 * rectangular truck bed without overlap. A solution (Layout) is scored by a
 * fitness that rewards used floor area and a good weight distribution, ported
 * 1:1 from the original Java `Chromosome.getFittnessValue()`.
 *
 * Coordinate system (millimetres, origin at the truck's front-left corner):
 *   x — along the truck length; x = 0 is the front (cab) side
 *   y — across the truck width
 */

/** A container as defined in the warehouse library (no positioning). */
export interface Container {
  /** SAP identifier (unique key) */
  sap: string;
  name: string;
  /** size along the first axis, mm */
  size1: number;
  /** size along the second axis, mm */
  size2: number;
  /** weight, kg */
  weight: number;
}

/** Truck bed dimensions. */
export interface Truck {
  /** bed length, mm (x axis) */
  sizeX: number;
  /** bed width, mm (y axis) */
  sizeY: number;
  /** load capacity, kg */
  tonnage: number;
}

/** A container placed at a position on the truck bed. */
export interface Placement {
  container: Container;
  /** front-left corner, mm */
  x: number;
  y: number;
  rotated: boolean;
  /** footprint extent along x (rotation already applied), mm */
  w: number;
  /** footprint extent along y (rotation already applied), mm */
  h: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Build a placement, applying rotation to the footprint (mirrors ContainerPosition). */
export function placement(c: Container, x: number, y: number, rotated: boolean): Placement {
  return {
    container: c,
    x,
    y,
    rotated,
    w: rotated ? c.size2 : c.size1,
    h: rotated ? c.size1 : c.size2,
  };
}

/** Strict rectangle overlap (touching edges do not count — like java.awt.Rectangle). */
function intersects(a: Placement, b: Placement): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** GA tuning, mirroring the original Preferences.engine* fields. */
export interface Config {
  /** initial population size */
  populationSize: number;
  /** population growth per generation, in percent */
  growth: number;
  /** stop after this many generations without a fitness change */
  finishStableCount: number;
  /** vertical scan step when sliding a box into place, mm */
  boxMovementStep: number;
  /** recursion depth of the optimize() operator */
  optimizationDepth: number;
  /** how many placement attempts per box (× box count) */
  randomizeLoop: number;
}

/**
 * One candidate solution: a list of placed containers on a truck bed.
 *
 * Port of the Java `Chromosome`. Placement collision is tested incrementally
 * while boxes are slid into place; the aggregate statistics (areas, weight
 * distribution, the four half-splits used by the genetic operators) and the
 * fitness are computed once, lazily, via `recompute()`.
 */
export class Layout {
  readonly truck: Truck;
  readonly placements: Placement[] = [];

  totalWeight = 0;
  usedArea = 0;
  /** weighted moment towards the front (x = 0) */
  weightFront = 0;
  /** weighted moment towards one side (y axis) */
  weightLeft = 0;

  // halves split at the truck centre, used by mate()/optimize()
  readonly frontHalf: Placement[] = [];
  readonly backHalf: Placement[] = [];
  frontHalfArea = 0;
  backHalfArea = 0;
  readonly leftHalf: Placement[] = [];
  readonly rightHalf: Placement[] = [];
  leftHalfArea = 0;
  rightHalfArea = 0;

  private fitnessValue = 0;
  private dirty = true;

  constructor(truck: Truck) {
    this.truck = truck;
  }

  /**
   * Does `p` fit at its current position? Returns null if it fits, otherwise
   * the blocking rectangle (an existing box, or the truck bounds when `p`
   * sticks out) so the caller can slide past it. Mirrors `addContainer`.
   */
  collide(p: Placement): Rect | null {
    const t = this.truck;
    if (p.x < 0 || p.y < 0 || p.x + p.w > t.sizeX || p.y + p.h > t.sizeY) {
      return { x: 0, y: 0, w: t.sizeX, h: t.sizeY };
    }
    for (const o of this.placements) {
      if (intersects(p, o)) return { x: o.x, y: o.y, w: o.w, h: o.h };
    }
    return null;
  }

  /** Append a placement (assumed already collision-checked). */
  add(p: Placement): void {
    this.placements.push(p);
    this.dirty = true;
  }

  /** Append several trusted placements (e.g. an inherited parent half). */
  addAll(ps: Placement[]): void {
    for (const p of ps) this.placements.push(p);
    this.dirty = true;
  }

  /** Higher is better. Recomputes statistics on demand. */
  fitness(): number {
    if (this.dirty) this.recompute();
    return this.fitnessValue;
  }

  /** Recompute aggregate statistics + the four half-splits + fitness. */
  recompute(): void {
    const t = this.truck;
    this.totalWeight = 0;
    this.usedArea = 0;
    this.weightFront = 0;
    this.weightLeft = 0;
    this.frontHalf.length = 0;
    this.backHalf.length = 0;
    this.leftHalf.length = 0;
    this.rightHalf.length = 0;
    this.frontHalfArea = 0;
    this.backHalfArea = 0;
    this.leftHalfArea = 0;
    this.rightHalfArea = 0;

    for (const p of this.placements) {
      const area = p.w * p.h;
      const weight = p.container.weight;
      this.usedArea += area;
      this.totalWeight += weight;

      const cx = p.x + p.w / 2;
      const cy = p.y + p.h / 2;
      this.weightFront += (weight * (t.sizeX - cx)) / t.sizeX;
      this.weightLeft += (weight * cy) / t.sizeY;

      if (cx < t.sizeX / 2) {
        this.frontHalf.push(p);
        this.frontHalfArea += area;
      } else {
        this.backHalf.push(p);
        this.backHalfArea += area;
      }
      if (cy < t.sizeY / 2) {
        this.leftHalf.push(p);
        this.leftHalfArea += area;
      } else {
        this.rightHalf.push(p);
        this.rightHalfArea += area;
      }
    }

    this.fitnessValue =
      this.totalWeight === 0
        ? 0
        : this.usedArea +
          (this.weightFront / this.totalWeight) * 100 +
          (1 - Math.abs(0.5 - this.weightLeft / this.totalWeight)) * 100;
    this.dirty = false;
  }

  /** Floor-area utilisation, 0..100 %. */
  fillPercent(): number {
    if (this.dirty) this.recompute();
    return (this.usedArea * 100) / (this.truck.sizeX * this.truck.sizeY);
  }
}
