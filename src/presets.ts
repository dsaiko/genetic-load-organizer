/*
 * Warehouse container library + truck and scenario presets.
 *
 * The library is ported verbatim from the original
 * `org/saiko/loadorganizer/library.xml` (34 containers, dimensions in mm,
 * weight in kg). It is embedded rather than fetched so the engine can be
 * exercised headless (scripts/verify.ts) without a server.
 */

import { Container, Truck } from "./model/problem";

export const LIBRARY: Container[] = [
  { sap: "10001", name: "Wanne W1", size1: 1284, size2: 759, weight: 487 },
  { sap: "10002", name: "2GST K RAL", size1: 1350, size2: 850, weight: 573 },
  { sap: "10003", name: "2GST KS VZ", size1: 1400, size2: 960, weight: 672 },
  { sap: "10004", name: "2P2 F vz 3ks", size1: 1400, size2: 960, weight: 672 },
  { sap: "10005", name: "2P2 F vz 8 ks", size1: 1400, size2: 960, weight: 672 },
  { sap: "10006", name: "2P2 P", size1: 1350, size2: 900, weight: 607 },
  { sap: "10007", name: "Basis A FSR", size1: 1200, size2: 850, weight: 510 },
  { sap: "10008", name: "Basis C PAL", size1: 1220, size2: 1250, weight: 762 },
  { sap: "10009", name: "Basis E", size1: 1220, size2: 820, weight: 500 },
  { sap: "10010", name: "Basis E pal. RAL", size1: 1280, size2: 820, weight: 524 },
  { sap: "10011", name: "Basis E Wanne. VZ", size1: 1220, size2: 820, weight: 500 },
  { sap: "10012", name: "Basis K", size1: 1280, size2: 800, weight: 512 },
  { sap: "10013", name: "Basis K Wanne 5010", size1: 1220, size2: 820, weight: 500 },
  { sap: "10014", name: "BMC tTürrahmen", size1: 2000, size2: 2000, weight: 2000 },
  { sap: "10015", name: "Bodengruppe GF 17.9 5ks", size1: 700, size2: 1500, weight: 525 },
  { sap: "10016", name: "Bodengruppe GF 17.9 Rampe", size1: 1500, size2: 700, weight: 525 },
  { sap: "10017", name: "Depot 4P2-S", size1: 1400, size2: 1300, weight: 910 },
  { sap: "10018", name: "Fahrbare A-FSR vz 4 ks", size1: 1200, size2: 800, weight: 480 },
  { sap: "10019", name: "FS 8,16", size1: 1800, size2: 760, weight: 684 },
  { sap: "10020", name: "FS 8,8", size1: 800, size2: 1200, weight: 480 },
  { sap: "10021", name: "Gasflash.TR.PAL.", size1: 1320, size2: 900, weight: 594 },
  { sap: "10022", name: "Grobsieb", size1: 800, size2: 650, weight: 260 },
  { sap: "10023", name: "GS 305", size1: 2400, size2: 1550, weight: 1860 },
  { sap: "10024", name: "GS 155", size1: 2400, size2: 1550, weight: 1860 },
  { sap: "10025", name: "MC 3320", size1: 3300, size2: 2300, weight: 3795 },
  { sap: "10026", name: "SH I MODUL", size1: 1220, size2: 820, weight: 5002 },
  { sap: "10027", name: "Tankovací plošina", size1: 1300, size2: 2500, weight: 1625 },
  { sap: "10028", name: "TC-2A", size1: 2700, size2: 1660, weight: 2241 },
  { sap: "10029", name: "TC-2F", size1: 1300, size2: 2700, weight: 1755 },
  { sap: "10030", name: "TC-A", size1: 1700, size2: 1400, weight: 1190 },
  { sap: "10031", name: "Türelement GF17/33", size1: 2000, size2: 1600, weight: 1600 },
  { sap: "10032", name: "W 2", size1: 1220, size2: 1250, weight: 762 },
  { sap: "10033", name: "Wanne P210", size1: 1700, size2: 2540, weight: 2159 },
  { sap: "10034", name: "WHG 210", size1: 2100, size2: 950, weight: 997 },
];

export interface TruckPreset extends Truck {
  id: string;
  label: string;
}

export const TRUCKS: TruckPreset[] = [
  { id: "trailer", label: "Návěs · 13,45 × 2,45 m · 24 t", sizeX: 13450, sizeY: 2450, tonnage: 24000 },
  { id: "solo", label: "Sólo · 7,2 × 2,45 m · 12 t", sizeX: 7200, sizeY: 2450, tonnage: 12000 },
  { id: "container", label: "Kontejner · 6,06 × 2,35 m · 28 t", sizeX: 6058, sizeY: 2350, tonnage: 28000 },
  { id: "van", label: "Dodávka · 4,3 × 2,1 m · 3,5 t", sizeX: 4300, sizeY: 2100, tonnage: 3500 },
];

export interface Scenario {
  id: string;
  label: string;
  saps: string[];
}

const PALLETS = [
  "10001", "10002", "10003", "10004", "10005", "10006", "10007", "10008",
  "10009", "10010", "10011", "10012", "10013", "10018", "10020", "10021",
  "10022", "10032",
];

export const SCENARIOS: Scenario[] = [
  { id: "pallets", label: "Palety a bedny (18)", saps: PALLETS },
  {
    id: "mixed",
    label: "Smíšený náklad (24)",
    saps: [...PALLETS, "10015", "10016", "10017", "10019", "10030", "10034"],
  },
  {
    id: "large",
    label: "Velké kusy (8)",
    saps: ["10017", "10023", "10024", "10025", "10028", "10030", "10031", "10034"],
  },
  { id: "all", label: "Celý sklad (34)", saps: LIBRARY.map((c) => c.sap) },
];
