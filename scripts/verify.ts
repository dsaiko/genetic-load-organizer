/*
 * Headless correctness check for the ported engine.
 *
 * Verifies the invariants the genetic algorithm must never violate:
 *   - no two placed boxes overlap
 *   - every placed box lies fully within the truck bed
 *   - the best fitness never decreases across generations (elitism holds)
 *   - rotation preserves the footprint area
 * and reports the fill achieved by each engine for comparison.
 */
import { createEngine, ENGINES } from "../src/engines/engine";
import { Config, Layout } from "../src/model/problem";
import { LIBRARY, SCENARIOS, TRUCKS } from "../src/presets";

const truck = TRUCKS[0]; // 13.45 × 2.45 m trailer
const scenario = SCENARIOS.find((s) => s.id === "pallets")!;
const items = LIBRARY.filter((c) => scenario.saps.includes(c.sap));

const cfg: Config = {
  populationSize: 10,
  growth: 0,
  finishStableCount: 15,
  boxMovementStep: 150,
  optimizationDepth: 1,
  randomizeLoop: 2,
};

const GENERATIONS = 30;
const EPS = 1e-6;

function overlapping(layout: Layout): boolean {
  const p = layout.placements;
  for (let i = 0; i < p.length; i++) {
    for (let j = i + 1; j < p.length; j++) {
      const a = p[i];
      const b = p[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) {
        return true;
      }
    }
  }
  return false;
}

function outOfBounds(layout: Layout): boolean {
  return layout.placements.some(
    (p) => p.x < 0 || p.y < 0 || p.x + p.w > truck.sizeX || p.y + p.h > truck.sizeY,
  );
}

function areaPreserved(layout: Layout): boolean {
  return layout.placements.every((p) => p.w * p.h === p.container.size1 * p.container.size2);
}

let failures = 0;
const fills: Record<string, number> = {};

console.log(
  `Scenario "${scenario.label}" — ${items.length} boxes on ${truck.sizeX}×${truck.sizeY} mm\n`,
);

for (const info of ENGINES) {
  const e = createEngine(info.id);
  e.init(truck, items, cfg);

  let prev = Number.NEGATIVE_INFINITY;
  let monotonic = true;
  for (let g = 0; g < GENERATIONS; g++) {
    e.nextGeneration();
    const f = e.best().fitness();
    if (f < prev - EPS) monotonic = false;
    prev = f;
  }

  const best = e.best();
  best.recompute();
  const checks = {
    "no overlap": !overlapping(best),
    "in bounds": !outOfBounds(best),
    "fitness monotonic": monotonic,
    "area preserved": areaPreserved(best),
    "placed > 0": best.placements.length > 0,
  };

  fills[info.id] = best.fillPercent();
  const ok = Object.values(checks).every(Boolean);
  if (!ok) failures++;

  console.log(`  ${ok ? "PASS" : "FAIL"}  ${info.label}`);
  console.log(
    `        placed ${best.placements.length}/${items.length} · fill ${best.fillPercent().toFixed(1)} % · fitness ${best.fitness().toFixed(0)}`,
  );
  for (const [name, pass] of Object.entries(checks)) {
    if (!pass) console.log(`        ✗ ${name}`);
  }
}

// informational: the genetic engine should not do worse than the baseline
console.log(
  `\n  fill: genetic ${fills["genetic"].toFixed(1)} % vs random ${fills["random"].toFixed(1)} %`,
);

console.log(`\n${failures === 0 ? "ALL OK" : failures + " FAILURE(S)"}`);
process.exit(failures === 0 ? 0 : 1);
