/*
 * GA worker: runs the genetic loop off the main thread so the UI stays smooth.
 *
 * The loop is time-sliced — it runs generations for a short budget, then yields
 * so the worker can process control messages (pause/resume/stop) and the main
 * thread can repaint. The computation stops automatically once the best
 * layout's fitness has not changed for `finishStableCount` generations (same
 * rule as the original Java engine).
 */

import { createEngine, Engine } from "../engines/engine";
import { Config, Container, Layout, Truck } from "../model/problem";
import { FromWorker, PlacementDTO, Stats, ToWorker } from "./messages";

const SLICE_MS = 20; // work budget per tick before yielding
const POST_MS = 60; // min interval between progress messages

let engine: Engine | null = null;
let truck: Truck | null = null;
let cfg: Config | null = null;
let total = 0;

let stableCount = 0;
let prevFitness = Number.NaN;
let startedAt = 0;
let lastPost = 0;

let running = false;
let paused = false;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function post(msg: FromWorker): void {
  (self as unknown as Worker).postMessage(msg);
}

function snapshot(): { placements: PlacementDTO[]; stats: Stats } {
  const best: Layout = engine!.best();
  best.recompute();
  const placements: PlacementDTO[] = best.placements.map((p) => ({
    sap: p.container.sap,
    name: p.container.name,
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    rotated: p.rotated,
    weight: p.container.weight,
  }));
  const w = best.totalWeight;
  const stats: Stats = {
    generation: engine!.generation,
    fillPct: best.fillPercent(),
    placed: best.placements.length,
    total,
    populationSize: engine!.populationSize,
    totalWeight: w,
    tonnage: truck!.tonnage,
    weightFrontPct: w > 0 ? (best.weightFront / w) * 100 : 0,
    weightLeftPct: w > 0 ? (best.weightLeft / w) * 100 : 0,
    stableCount,
    elapsedMs: now() - startedAt,
  };
  return { placements, stats };
}

function start(t: Truck, items: Container[], engineId: string, c: Config): void {
  truck = t;
  cfg = c;
  total = items.length;
  engine = createEngine(engineId);
  engine.init(t, items, c);

  stableCount = 0;
  prevFitness = Number.NaN;
  startedAt = now();
  lastPost = 0;
  running = true;
  paused = false;

  post({ type: "progress", ...snapshot() });
  setTimeout(loop, 0);
}

function loop(): void {
  if (!running || !engine || !cfg) return;
  if (paused) {
    setTimeout(loop, 100);
    return;
  }

  const deadline = now() + SLICE_MS;
  let stop = false;
  do {
    engine.nextGeneration();

    const fitness = engine.best().fitness();
    if (fitness === prevFitness) {
      stableCount++;
    } else {
      stableCount = 0;
      prevFitness = fitness;
    }
    if (stableCount >= cfg.finishStableCount) {
      stop = true;
      break;
    }
  } while (now() < deadline);

  const t = now();
  if (stop) {
    running = false;
    post({ type: "done", ...snapshot() });
    return;
  }
  if (t - lastPost >= POST_MS) {
    lastPost = t;
    post({ type: "progress", ...snapshot() });
  }
  setTimeout(loop, 0);
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  switch (msg.type) {
    case "start":
      start(msg.truck, msg.items, msg.engineId, msg.cfg);
      break;
    case "pause":
      paused = true;
      break;
    case "resume":
      paused = false;
      break;
    case "stop":
      if (running && engine) {
        running = false;
        post({ type: "done", ...snapshot() });
      }
      break;
  }
};
