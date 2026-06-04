/*
 * App entry point: wires the controls, the GA worker, and the canvas renderer.
 *
 * The worker runs the genetic algorithm and posts back the current best layout
 * (placed boxes + statistics); a requestAnimationFrame loop repaints whenever a
 * fresh snapshot has arrived.
 */

import "./style.css";
import { ENGINES } from "./engines/engine";
import { Config, Container, Truck } from "./model/problem";
import { LIBRARY, SCENARIOS, TRUCKS } from "./presets";
import { boxColor, Renderer } from "./render/renderer";
import { FromWorker, PlacementDTO, Stats, ToWorker } from "./worker/messages";

type State = "idle" | "running" | "paused" | "done";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} not found`);
  return el as T;
};

const els = {
  canvas: $<HTMLCanvasElement>("truck"),
  truckSelect: $<HTMLSelectElement>("truck-select"),
  sizeX: $<HTMLInputElement>("sizeX"),
  sizeY: $<HTMLInputElement>("sizeY"),
  tonnage: $<HTMLInputElement>("tonnage"),
  engineSelect: $<HTMLSelectElement>("engine-select"),
  scenarioSelect: $<HTMLSelectElement>("scenario-select"),
  population: $<HTMLInputElement>("population"),
  growth: $<HTMLInputElement>("growth"),
  stable: $<HTMLInputElement>("stable"),
  step: $<HTMLInputElement>("step"),
  depth: $<HTMLInputElement>("depth"),
  randloop: $<HTMLInputElement>("randloop"),
  boxListCount: $<HTMLSpanElement>("boxlist-count"),
  boxList: $<HTMLDivElement>("box-list"),
  selectAll: $<HTMLButtonElement>("select-all"),
  selectNone: $<HTMLButtonElement>("select-none"),
  start: $<HTMLButtonElement>("start"),
  pause: $<HTMLButtonElement>("pause"),
  exportPng: $<HTMLButtonElement>("export-png"),
  exportJson: $<HTMLButtonElement>("export-json"),
  status: $<HTMLDivElement>("status"),
};

const renderer = new Renderer(els.canvas);
const numberFmt = new Intl.NumberFormat("cs-CZ");

let worker: Worker | null = null;
let state: State = "idle";
let latestPlacements: PlacementDTO[] = [];
let latestStats: Stats | null = null;
let needsRedraw = true;

/** SAP id → its checkbox in the box list. */
const checks = new Map<string, HTMLInputElement>();

/* --------------------------- UI initialisation --------------------------- */

function buildSelects(): void {
  for (const t of TRUCKS) {
    const opt = document.createElement("option");
    opt.value = t.id;
    opt.textContent = t.label;
    els.truckSelect.appendChild(opt);
  }
  for (const e of ENGINES) {
    const opt = document.createElement("option");
    opt.value = e.id;
    opt.textContent = e.label;
    els.engineSelect.appendChild(opt);
  }
  for (const s of SCENARIOS) {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.label;
    els.scenarioSelect.appendChild(opt);
  }
}

function buildBoxList(): void {
  for (const c of LIBRARY) {
    const row = document.createElement("label");
    row.className = "box-row";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.value = c.sap;
    cb.addEventListener("change", onSelectionChanged);
    checks.set(c.sap, cb);

    const swatch = document.createElement("span");
    swatch.className = "box-swatch";
    swatch.style.background = boxColor(c.sap);

    const name = document.createElement("span");
    name.className = "box-name";
    name.textContent = c.name;
    name.title = `${c.name} (SAP ${c.sap})`;

    const dim = document.createElement("span");
    dim.className = "box-dim";
    dim.textContent = `${c.size1}×${c.size2} · ${c.weight} kg`;

    row.append(cb, swatch, name, dim);
    els.boxList.appendChild(row);
  }
}

function applyScenario(id: string): void {
  const scenario = SCENARIOS.find((s) => s.id === id);
  if (!scenario) return;
  const wanted = new Set(scenario.saps);
  for (const [sap, cb] of checks) cb.checked = wanted.has(sap);
  onSelectionChanged();
}

function onSelectionChanged(): void {
  reset();
  const n = selectedItems().length;
  els.boxListCount.textContent = `Bedny: ${n} / ${LIBRARY.length}`;
}

function selectedItems(): Container[] {
  return LIBRARY.filter((c) => checks.get(c.sap)?.checked);
}

/* ------------------------------ truck / config --------------------------- */

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function readTruck(): Truck {
  return {
    sizeX: clamp(parseInt(els.sizeX.value, 10) || 13450, 1000, 100000),
    sizeY: clamp(parseInt(els.sizeY.value, 10) || 2450, 1000, 100000),
    tonnage: clamp(parseInt(els.tonnage.value, 10) || 24000, 100, 1000000),
  };
}

function readConfig(): Config {
  return {
    populationSize: clamp(parseInt(els.population.value, 10) || 10, 2, 200),
    growth: clamp(parseFloat(els.growth.value) || 0, 0, 50),
    finishStableCount: clamp(parseInt(els.stable.value, 10) || 15, 1, 1000),
    boxMovementStep: clamp(parseInt(els.step.value, 10) || 150, 10, 2000),
    optimizationDepth: clamp(parseInt(els.depth.value, 10) || 0, 0, 3),
    randomizeLoop: clamp(parseInt(els.randloop.value, 10) || 2, 1, 10),
  };
}

function applyTruckPreset(id: string): void {
  const t = TRUCKS.find((p) => p.id === id);
  if (!t) return;
  els.sizeX.value = String(t.sizeX);
  els.sizeY.value = String(t.sizeY);
  els.tonnage.value = String(t.tonnage);
  onTruckChanged();
}

function onTruckChanged(): void {
  renderer.setTruck(readTruck());
  reset();
}

/* ------------------------------- controls -------------------------------- */

function start(): void {
  const items = selectedItems();
  if (items.length === 0) {
    setStatus("Vyber aspoň jednu bednu.");
    return;
  }
  stopWorker();
  worker = new Worker(new URL("./worker/ga.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = (ev: MessageEvent<FromWorker>) => onWorkerMessage(ev.data);
  const msg: ToWorker = {
    type: "start",
    truck: readTruck(),
    items,
    engineId: els.engineSelect.value,
    cfg: readConfig(),
  };
  worker.postMessage(msg);
  setState("running");
}

function stop(): void {
  if (worker && (state === "running" || state === "paused")) {
    worker.postMessage({ type: "stop" } satisfies ToWorker);
  }
  setState("idle");
}

function stopWorker(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
}

/** Stop any run and clear the bed (called when the configuration changes). */
function reset(): void {
  stopWorker();
  latestPlacements = [];
  latestStats = null;
  needsRedraw = true;
  setState("idle");
  setStatus("Připraveno");
}

function togglePause(): void {
  if (!worker) return;
  if (state === "running") {
    worker.postMessage({ type: "pause" } satisfies ToWorker);
    setState("paused");
  } else if (state === "paused") {
    worker.postMessage({ type: "resume" } satisfies ToWorker);
    setState("running");
  }
}

function onWorkerMessage(msg: FromWorker): void {
  latestPlacements = msg.placements;
  latestStats = msg.stats;
  needsRedraw = true;
  if (msg.type === "done") setState("done");
}

/* ------------------------------- rendering ------------------------------- */

function setState(s: State): void {
  state = s;
  const running = s === "running" || s === "paused";
  els.start.textContent = running ? "Stop" : "Start";
  els.start.classList.toggle("running", running);
  els.pause.disabled = !running;
  els.pause.textContent = s === "paused" ? "Pokračovat" : "Pauza";
  // lock configuration while a run is in progress
  const locked: (HTMLInputElement | HTMLSelectElement | HTMLButtonElement)[] = [
    els.truckSelect, els.sizeX, els.sizeY, els.tonnage, els.engineSelect,
    els.scenarioSelect, els.population, els.growth, els.stable, els.step,
    els.depth, els.randloop, els.selectAll, els.selectNone,
  ];
  for (const el of locked) el.disabled = running;
  for (const cb of checks.values()) cb.disabled = running;
}

function setStatus(text: string): void {
  els.status.textContent = text;
}

function statusFromStats(s: Stats, finished: boolean): string {
  const fill = s.fillPct.toFixed(1);
  const weight = numberFmt.format(Math.round(s.totalWeight));
  const tonnage = numberFmt.format(s.tonnage);
  const front = s.weightFrontPct.toFixed(0);
  const side = s.weightLeftPct.toFixed(0);
  const t = (s.elapsedMs / 1000).toFixed(1);
  const over = s.totalWeight > s.tonnage ? " ⚠ přetíženo" : "";
  return (
    `${finished ? "Hotovo" : "Běží"} · zaplnění ${fill} % · ${s.placed}/${s.total} beden · ` +
    `váha ${weight}/${tonnage} kg${over} · předek ${front} % · boční ${side} % (50 = vyváženo) · ` +
    `gen ${numberFmt.format(s.generation)} · pop ${numberFmt.format(s.populationSize)} · ` +
    `stab. ${s.stableCount} · ${t} s`
  );
}

function frame(): void {
  if (needsRedraw) {
    needsRedraw = false;
    renderer.draw(latestPlacements);
    if (latestStats) setStatus(statusFromStats(latestStats, state === "done"));
  }
  requestAnimationFrame(frame);
}

/* -------------------------------- exports -------------------------------- */

function exportPng(): void {
  els.canvas.toBlob((blob) => {
    if (blob) download(blob, "load-organizer.png");
  });
}

function exportJson(): void {
  const data = {
    truck: readTruck(),
    engine: els.engineSelect.value,
    stats: latestStats,
    placements: latestPlacements,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  download(blob, "load-organizer.json");
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* --------------------------------- wiring -------------------------------- */

els.start.addEventListener("click", () => {
  if (state === "running" || state === "paused") stop();
  else start();
});
els.pause.addEventListener("click", togglePause);
els.truckSelect.addEventListener("change", () => applyTruckPreset(els.truckSelect.value));
for (const input of [els.sizeX, els.sizeY, els.tonnage]) {
  input.addEventListener("change", onTruckChanged);
}
els.engineSelect.addEventListener("change", reset);
els.scenarioSelect.addEventListener("change", () => applyScenario(els.scenarioSelect.value));
els.selectAll.addEventListener("click", () => {
  for (const cb of checks.values()) cb.checked = true;
  onSelectionChanged();
});
els.selectNone.addEventListener("click", () => {
  for (const cb of checks.values()) cb.checked = false;
  onSelectionChanged();
});
els.exportPng.addEventListener("click", exportPng);
els.exportJson.addEventListener("click", exportJson);

const onResize = () => {
  renderer.resize();
  needsRedraw = true;
};
window.addEventListener("resize", onResize);

buildSelects();
buildBoxList();
renderer.setTruck(readTruck());
renderer.resize();
applyScenario(SCENARIOS[0].id);
els.scenarioSelect.value = SCENARIOS[0].id;
requestAnimationFrame(frame);
setStatus(`Připraveno · ${selectedItems().length} beden vybráno`);
