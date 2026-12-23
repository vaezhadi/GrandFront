// Works out which 1936 territory every land tile of the map belongs to:
//
//   npm run gen-territories
//   npm run gen-territories -- --source ne_10m_admin_1_states_provinces.geojson
//
// Only needed after editing mods/base/source/territories.json. It reads 40 MB
// of province outlines (downloaded, unless --source has them), so its result,
// territory-grid.json, is committed and generate-regions.ts starts from that.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { isLand, readMapTerrain } from "./files";
import {
  type LonLat,
  readTerritoryRules,
  type TerritoryRules,
  writeTerritoryGrid,
} from "./territories";

interface Feature {
  properties: { adm0_a3: string; iso_3166_2: string };
  geometry:
    | { type: "Polygon"; coordinates: LonLat[][] }
    | { type: "MultiPolygon"; coordinates: LonLat[][][] };
}

const { values: args } = parseArgs({ options: { source: { type: "string" } } });

const rules = readTerritoryRules();
const { width, height, bytes: terrain } = readMapTerrain(rules.map);
const names = Object.keys(rules.territories);
const numberOf = new Map(names.map((name, i) => [name, i + 1]));
const territoryNumber = (name: string): number => {
  const number = numberOf.get(name);
  if (number === undefined) throw new Error(`no territory called ${name}`);
  return number;
};

const { x0, xPerDegree, y0, yPerDegree } = rules.projection;
const cells = new Uint16Array(width * height);

fillProvinces(await readProvinces(rules));
for (const patch of rules.patches) {
  const to = territoryNumber(patch.to);
  const over = new Set(patch.over.map(territoryNumber));
  fillPolygon([patch.polygon], 0, (tile) => {
    if (over.has(cells[tile])) cells[tile] = to;
  });
}
fitToCoast();

const counts = new Map<string, number>();
for (const cell of cells) {
  if (cell !== 0) {
    counts.set(names[cell - 1], (counts.get(names[cell - 1]) ?? 0) + 1);
  }
}
const path = writeTerritoryGrid({ width, height, names, cells });
console.log(
  [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([name, tiles]) => `${name} ${tiles}`)
    .join(", "),
);
const absent = names.filter((name) => !counts.has(name));
if (absent.length > 0) {
  console.log(`too small for this map: ${absent.join(", ")}`);
}
console.log(`wrote ${path}`);

async function readProvinces(rules: TerritoryRules): Promise<Feature[]> {
  const { url, gitBlobSha1 } = rules.source;
  let file: Buffer;
  if (args.source !== undefined) {
    file = readFileSync(args.source);
  } else {
    const repo = new URL(url).pathname.slice(1);
    const blob = `https://api.github.com/repos/${repo}/git/blobs/${gitBlobSha1}`;
    console.log(`downloading ${blob}`);
    const response = await fetch(blob, {
      headers: { Accept: "application/vnd.github.raw+json" },
    });
    if (!response.ok) throw new Error(`${blob}: HTTP ${response.status}`);
    file = Buffer.from(await response.arrayBuffer());
  }
  const sha1 = createHash("sha1")
    .update(`blob ${file.length}\0`)
    .update(file)
    .digest("hex");
  if (sha1 !== gitBlobSha1) {
    throw new Error(
      `the province outlines are ${sha1}, expected ${gitBlobSha1}`,
    );
  }
  return (JSON.parse(file.toString("utf8")) as { features: Feature[] })
    .features;
}

function fillProvinces(features: Feature[]): void {
  const territoryOfUnit = new Map<string, number>();
  for (const [name, units] of Object.entries(rules.territories)) {
    for (const unit of units) {
      if (territoryOfUnit.has(unit)) {
        throw new Error(`${unit} is in two territories`);
      }
      territoryOfUnit.set(unit, territoryNumber(name));
    }
  }
  const used = new Set<string>();
  for (const { properties, geometry } of features) {
    const unit = territoryOfUnit.has(properties.iso_3166_2)
      ? properties.iso_3166_2
      : properties.adm0_a3;
    const territory = territoryOfUnit.get(unit);
    if (territory === undefined) continue;
    used.add(unit);
    const polygons =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.coordinates;
    for (const rings of polygons) {
      // The map runs on past 180 degrees east, to Alaska's longitude.
      for (const turn of [0, 360]) {
        fillPolygon(rings, turn, (tile) => (cells[tile] = territory));
      }
    }
  }
  for (const unit of territoryOfUnit.keys()) {
    if (!used.has(unit)) throw new Error(`no outline for ${unit}`);
  }
}

/** Visits every tile whose center is inside the rings (even-odd). */
function fillPolygon(
  rings: LonLat[][],
  turn: number,
  visit: (tile: number) => void,
): void {
  const crossings = new Map<number, number[]>();
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [lonA, latA] = ring[i];
      const [lonB, latB] = ring[(i + 1) % ring.length];
      let ax = x0 + xPerDegree * (lonA + turn);
      let ay = y0 - yPerDegree * latA;
      let bx = x0 + xPerDegree * (lonB + turn);
      let by = y0 - yPerDegree * latB;
      if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
      const first = Math.max(0, Math.ceil(ay - 0.5));
      const last = Math.min(height - 1, Math.ceil(by - 0.5) - 1);
      for (let y = first; y <= last; y++) {
        const x = ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax);
        const row = crossings.get(y);
        if (row === undefined) crossings.set(y, [x]);
        else row.push(x);
      }
    }
  }
  for (const [y, row] of crossings) {
    row.sort((a, b) => a - b);
    for (let i = 0; i + 1 < row.length; i += 2) {
      const from = Math.max(0, Math.ceil(row[i] - 0.5));
      const to = Math.min(width - 1, Math.ceil(row[i + 1] - 0.5) - 1);
      for (let x = from; x <= to; x++) visit(y * width + x);
    }
  }
}

/**
 * The map's coast is coarser than the outlines: drops what they claim of the
 * sea, and gives land they miss to the closest territory, along the land
 * first and then over water.
 */
function fitToCoast(): void {
  for (let i = 0; i < cells.length; i++) {
    if (!isLand(terrain[i])) cells[i] = 0;
  }
  spread((tile) => isLand(terrain[tile]));
  const overWater = Uint16Array.from(cells);
  spread(() => true, overWater);
  for (let i = 0; i < cells.length; i++) {
    if (isLand(terrain[i])) cells[i] = overWater[i];
  }
}

/** Grows the territories in `into` evenly over the unclaimed allowed tiles. */
function spread(allowed: (tile: number) => boolean, into = cells): void {
  let edge: number[] = [];
  for (let i = 0; i < into.length; i++) if (into[i] !== 0) edge.push(i);
  while (edge.length > 0) {
    const next: number[] = [];
    for (const tile of edge) {
      const x = tile % width;
      const near = [
        x > 0 ? tile - 1 : -1,
        x < width - 1 ? tile + 1 : -1,
        tile - width,
        tile + width,
      ];
      for (const other of near) {
        if (other < 0 || other >= into.length) continue;
        if (into[other] !== 0 || !allowed(other)) continue;
        into[other] = into[tile];
        next.push(other);
      }
    }
    edge = next;
  }
}
