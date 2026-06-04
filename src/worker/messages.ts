/* Message protocol between the main thread and the GA worker. */

import { Config, Container, Truck } from "../model/problem";

export type ToWorker =
  | { type: "start"; truck: Truck; items: Container[]; engineId: string; cfg: Config }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "stop" };

/** A placed box, in millimetres relative to the truck's front-left corner. */
export interface PlacementDTO {
  sap: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotated: boolean;
  weight: number;
}

export interface Stats {
  generation: number;
  /** floor-area utilisation, 0..100 % */
  fillPct: number;
  /** boxes placed / boxes requested */
  placed: number;
  total: number;
  populationSize: number;
  /** total weight of placed boxes, kg */
  totalWeight: number;
  /** truck capacity, kg */
  tonnage: number;
  /** share of the weight moment towards the front, 0..100 % */
  weightFrontPct: number;
  /** share of the weight moment towards one side, 0..100 % (50 % = balanced) */
  weightLeftPct: number;
  /** generations since the fitness last changed */
  stableCount: number;
  elapsedMs: number;
}

export type FromWorker =
  | { type: "progress"; placements: PlacementDTO[]; stats: Stats }
  | { type: "done"; placements: PlacementDTO[]; stats: Stats };
