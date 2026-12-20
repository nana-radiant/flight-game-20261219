// The archipelago: a deterministic heightfield of islands in a dawn sea,
// plus the home airstrip, harbour town, lighthouse, trees and clouds.
// World units are metres. x = east, z = south, y = up. Heading 0 = north (-z).
import { clamp, lerp, mulberry32, cellHash } from "./util.js";

export const ISLANDS = [
  { x: 0, z: 450, r: 900, h: 74, name: "Home Isle" },
  { x: -1550, z: -650, r: 680, h: 118, name: "Kestrel Peak" },
  { x: 1550, z: -950, r: 780, h: 96, name: "Brinewood" },
  { x: 250, z: -2200, r: 850, h: 138, name: "Mount Sorrow" },
  { x: 2500, z: 650, r: 620, h: 82, name: "Gull Rock" },
  { x: -1850, z: 1350, r: 720, h: 88, name: "Saffron Isle" },
  { x: 950, z: 1900, r: 680, h: 78, name: "Lowwater" },
  { x: -750, z: -1650, r: 420, h: 62, name: "Pebble Cay" },
  { x: 1750, z: 250, r: 380, h: 48, name: "Tern Spit" },
  { x: -2600, z: 150, r: 460, h: 70, name: "Far Post" },
];

export const RUNWAY = { x: -60, z: 700, len: 560, wid: 48, elev: 17, heading: 0 };
export const TOWN = { x: 380, z: 330, elev: 21 };
export const LIGHTHOUSE = { x: 690, z: -60 };

function islandMask(x, z) {
  let m = 0;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d2 = dx * dx + dz * dz;
    const s = isl.r * 0.58;
    m += Math.exp(-d2 / (s * s));
  }
  return m;
}

export function terrainHeight(x, z) {
  let h = -14;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const s = isl.r * 0.58;
    h += isl.h * Math.exp(-(dx * dx + dz * dz) / (s * s));
  }
  // Rolling detail, only where land rises, so beaches stay smooth.
  const mask = clamp(islandMask(x, z), 0, 1);
  const detail =
    Math.sin(x * 0.0041 + z * 0.0017) * 7 +
    Math.sin(x * 0.0113 - z * 0.0071) * 3.4 +
    Math.sin((x + z) * 0.021) * 1.4;
  h += detail * mask * clamp(h / 60, 0, 1);
  // Flatten the airstrip plateau and the town bench.
  const rdx = Math.abs(x - RUNWAY.x), rdz = Math.abs(z - RUNWAY.z);
  const rBlend = clamp(1 - Math.max(rdx - 90, rdz - 340) / 190, 0, 1);
  if (rBlend > 0) h = lerp(h, RUNWAY.elev, rBlend * rBlend);
  const tdx = x - TOWN.x, tdz = z - TOWN.z;
  const tBlend = clamp(1 - Math.sqrt(tdx * tdx + tdz * tdz) / 330, 0, 1);
  if (tBlend > 0) h = lerp(h, TOWN.elev, tBlend * tBlend * 0.9);
  return h;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) < RUNWAY.wid / 2 + 6 &&
         Math.abs(z - RUNWAY.z) < RUNWAY.len / 2;
}

// --- Decorations, generated once per seed -------------------------------
export function buildDecor(seed) {
  const rnd = mulberry32(seed * 7919 + 13);
  const trees = [], houses = [], clouds = [], boats = [], rocks = [];
  for (let i = 0; i < 2600; i++) {
    const isl = ISLANDS[Math.floor(rnd() * ISLANDS.length)];
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * isl.r * 0.92;
    const x = isl.x + Math.cos(a) * rr, z = isl.z + Math.sin(a) * rr;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 78) continue;
    if (Math.abs(x - RUNWAY.x) < 120 && Math.abs(z - RUNWAY.z) < 380) continue;
    const td = Math.hypot(x - TOWN.x, z - TOWN.z);
    if (td < 240) continue;
    trees.push({ x, z, y: h, s: 0.75 + rnd() * 0.9, hue: rnd() });
  }
  // Harbour town: rows of little houses with pitched roofs around the bench.
  const roofCols = ["#c65b3f", "#a34a38", "#d98a4b", "#7d8b74", "#b5674a"];
  const wallCols = ["#f2e3c6", "#e8d3ae", "#f6ecd8", "#dfc9a4", "#e9e0cc"];
  for (let i = 0; i < 130; i++) {
    const a = rnd() * Math.PI * 2, rr = 30 + Math.sqrt(rnd()) * 215;
    const x = TOWN.x + Math.cos(a) * rr, z = TOWN.z + Math.sin(a) * rr * 0.8;
    if (terrainHeight(x, z) < 4) continue;
    houses.push({
      x, z, y: terrainHeight(x, z), w: 13 + rnd() * 12, d: 11 + rnd() * 9,
      h: 8 + rnd() * 9, rot: Math.round(rnd() * 3) * Math.PI / 2 + (rnd() - 0.5) * 0.3,
      roof: roofCols[Math.floor(rnd() * roofCols.length)],
      wall: wallCols[Math.floor(rnd() * wallCols.length)],
      lit: rnd() < 0.55,
    });
  }
  // A church tower at the town heart.
  houses.push({ x: TOWN.x, z: TOWN.z - 40, y: terrainHeight(TOWN.x, TOWN.z - 40),
    w: 16, d: 16, h: 34, rot: 0, roof: "#5d7268", wall: "#f4ead2", lit: true, tower: true });
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 9000, z: (rnd() - 0.5) * 9000,
      y: 330 + rnd() * 260, s: 90 + rnd() * 190, puffs: 4 + Math.floor(rnd() * 4),
      seed: rnd() * 100,
    });
  }
  for (let i = 0; i < 26; i++) {
    const x = (rnd() - 0.5) * 5600, z = (rnd() - 0.5) * 5600;
    if (terrainHeight(x, z) > -3) continue;
    boats.push({ x, z, rot: rnd() * Math.PI * 2, s: 0.8 + rnd() * 0.7 });
  }
  for (let i = 0; i < 160; i++) {
    const isl = ISLANDS[Math.floor(rnd() * ISLANDS.length)];
    const a = rnd() * Math.PI * 2, rr = isl.r * (0.55 + rnd() * 0.4);
    const x = isl.x + Math.cos(a) * rr, z = isl.z + Math.sin(a) * rr;
    const h = terrainHeight(x, z);
    if (h < -4 || h > 9) continue;
    rocks.push({ x, z, y: Math.max(h, -1), s: 3 + rnd() * 8, rot: rnd() * 6 });
  }
  return { trees, houses, clouds, boats, rocks };
}

// --- Courses -------------------------------------------------------------
// Each ring: x, z, altitude. The run ends with a landing on the home strip.
export const COURSES = [
  {
    id: "first-light", name: "First Light Run", sub: "Home Isle & Kestrel Peak",
    par: 150, fuel: 100, wind: 0.25, ringR: 34,
    start: { x: 60, z: 1750, y: 185, heading: -0.06, speed: 52 },
    rings: [
      [40, 1050, 170], [-260, 260, 195], [-820, -260, 225],
      [-1420, -640, 245], [-760, -1180, 230], [60, -820, 205],
      [420, -60, 185],
    ],
  },
  {
    id: "brinewood", name: "Brinewood Circuit", sub: "East islands, harbour return",
    par: 210, fuel: 100, wind: 0.55, ringR: 31,
    start: { x: 60, z: 1750, y: 195, heading: 0.1, speed: 54 },
    rings: [
      [520, 900, 180], [1350, 420, 200], [1780, -260, 225],
      [1500, -980, 240], [760, -1420, 250], [60, -1050, 215],
      [300, -180, 190], [560, 420, 175],
    ],
  },
  {
    id: "long-post", name: "The Long Post", sub: "Every island before breakfast",
    par: 300, fuel: 100, wind: 0.9, ringR: 28,
    start: { x: 60, z: 1850, y: 205, heading: -0.05, speed: 56 },
    rings: [
      [-500, 1100, 185], [-1680, 1250, 215], [-2350, 250, 235],
      [-1500, -700, 255], [-720, -1620, 260], [280, -2180, 275],
      [1520, -980, 245], [2420, 620, 220], [1500, 1350, 200],
      [900, 1850, 190], [420, 900, 180],
    ],
  },
];

export function fieldColor(ix, iz, h, slope) {
  // Returns an [r,g,b] for a terrain cell, by altitude band + patchwork.
  const n = cellHash(ix, iz, 3);
  if (h < 1.6) { // sea, deepening away from shore handled by caller blend
    const t = clamp(-h / 34, 0, 1);
    return [Math.round(lerp(64, 18, t)), Math.round(lerp(150, 84, t)), Math.round(lerp(148, 104, t))];
  }
  if (h < 4.5) return [232, 205, 155]; // wet sand
  if (h < 7) return [240, 219, 168];   // dry sand
  if (slope > 0.62) return [128, 116, 102]; // rock face
  if (h > 105) return [196, 190, 178]; // pale summit scree
  if (h > 82) return [110, 124, 96];
  // Patchwork meadows and fields on the gentle lowlands.
  if (h < 34 && slope < 0.3) {
    const patches = [
      [126, 168, 92], [150, 178, 96], [196, 186, 110], [104, 152, 88],
      [172, 170, 102], [118, 160, 104],
    ];
    return patches[Math.floor(n * patches.length)];
  }
  const t = clamp((h - 30) / 60, 0, 1);
  return [
    Math.round(lerp(96, 84, t) + n * 14),
    Math.round(lerp(148, 118, t) + n * 12),
    Math.round(lerp(86, 84, t)),
  ];
}
