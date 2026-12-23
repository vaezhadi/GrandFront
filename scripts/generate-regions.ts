// Generates the world of the base mod from its map and mods/base/source:
//
//   npm run gen-regions              writes the files below
//   npm run gen-regions -- --check   fails if they aren't up to date
//
//   mods/base/regions.json         the regions
//   mods/base/region-grid.bin      which region every tile is in
//   mods/base/scenario_1936.json   who owns them on 1936-01-01
//
// The same inputs always give the same files. See mods/README.md.
import {
  DivisionsFileSchema,
  type Region,
  RegionsFileSchema,
  type RegionTerrain,
} from "@openfront/engine-api/regions/RegionSchemas";
import { MAGNITUDE_MASK } from "@openfront/engine-lib/mapgen/TerrainBytes";
import { encodeRegionGrid } from "@openfront/engine-lib/regions/RegionGrid";
import { worldProblems } from "@openfront/engine-lib/regions/RegionWorld";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import {
  baseModDir,
  formatJson,
  isLand,
  type MapTerrain,
  readMapTerrain,
  repoRoot,
} from "./regions/files";
import { growRegions, type RegionSeed } from "./regions/growRegions";
import { linkRegions } from "./regions/links";
import { buildScenario } from "./regions/scenario";
import { readRegionSeeds, readSeaCrossings, regionIdOf } from "./regions/seeds";
import { readTerritoryGrid, readTerritoryRules } from "./regions/territories";

const SCENARIO = "scenario_1936";

/** Land this small on the wrong side of a border is only its ragged edge. */
const MAX_SCRAP_TILES = 5;

const { values: args } = parseArgs({
  options: { check: { type: "boolean", default: false } },
});

const rules = readTerritoryRules();
const terrain = readMapTerrain(rules.map);
const territoryGrid = readTerritoryGrid();
if (
  territoryGrid.width !== terrain.width ||
  territoryGrid.height !== terrain.height
) {
  throw new Error("territory-grid.json is for another map: gen-territories");
}
const seeds = readRegionSeeds();
const unplayable = new Set(rules.unplayable);

type Draft = Pick<Region, "id" | "name" | "continent" | "basePopulation"> &
  RegionSeed;
const drafts: Draft[] = [];
const regionsOf = new Map<string, string[]>();
territoryGrid.names.forEach((territory, i) => {
  if (unplayable.has(territory)) return;
  const entry = seeds.territories[territory];
  if (entry === undefined) throw new Error(`${territory} has no regions`);
  const { x0, xPerDegree, y0, yPerDegree } = rules.projection;
  const added = entry.regions.map((region) => ({
    id: region.id ?? regionIdOf(region.name),
    name: region.name,
    continent: region.continent ?? entry.continent,
    basePopulation: region.population,
    territory: i + 1,
    x: x0 + xPerDegree * region.at[0],
    y: y0 - yPerDegree * region.at[1],
  }));
  drafts.push(...added);
  regionsOf.set(
    territory,
    added.map((region) => region.id),
  );
});
for (const territory of Object.keys(seeds.territories)) {
  if (!regionsOf.has(territory)) throw new Error(`no territory ${territory}`);
}

const territories = territoryGrid.cells.map((cell) =>
  cell === 0 || unplayable.has(territoryGrid.names[cell - 1]) ? 0 : cell,
);
const { regions: cells, exclaves } = growRegions(
  terrain,
  territories,
  drafts,
  seeds.seed,
);
for (const { territory, tiles, region } of exclaves) {
  if (tiles <= MAX_SCRAP_TILES) continue;
  console.log(
    `${tiles} tiles of ${territoryGrid.names[territory - 1]} are too few for a region: now in ${drafts[region - 1].id}`,
  );
}
const links = linkRegions(
  terrain,
  cells,
  drafts.map((draft) => draft.id),
  readSeaCrossings(),
);
const land = describeLand(terrain, cells, drafts.length);
const idsOf = (numbers: Set<number>) =>
  [...numbers].map((number) => drafts[number - 1].id).sort();

const regions = RegionsFileSchema.parse(
  drafts.map((draft, i): Region => ({
    id: draft.id,
    name: draft.name,
    continent: draft.continent,
    terrain: land[i + 1].terrain,
    tileCount: land[i + 1].tileCount,
    centroid: land[i + 1].centroid,
    neighbors: idsOf(links.neighbors[i + 1]),
    seaCrossings: idsOf(links.seaCrossings[i + 1]),
    basePopulation: draft.basePopulation,
  })),
);
const scenario = buildScenario(
  SCENARIO,
  regionsOf,
  new Map(regions.map((region) => [region.id, region])),
);
if (scenario.map !== rules.map) {
  throw new Error(`${SCENARIO} is for the map ${scenario.map}`);
}
const grid = {
  width: terrain.width,
  height: terrain.height,
  regionCount: regions.length,
  cells,
};
// The scenario deploys divisions by template id, so the mod's army list has to
// have them: a typo here would silently field an army of nothing.
const divisions = DivisionsFileSchema.parse(
  JSON.parse(readFileSync(join(baseModDir, "divisions.json"), "utf8")),
);
const templateIds = new Set(divisions.templates.map((template) => template.id));
const unknownTemplates = scenario.countries.flatMap((country) =>
  country.divisions
    .map((deployment) => deployment.template)
    .filter((template) => !templateIds.has(template))
    .map((template) => `country ${country.code}: unknown template ${template}`),
);
const problems = [
  ...worldProblems(regions, scenario, grid),
  ...unknownTemplates,
  ...orphanLand(terrain, territories, cells),
];
if (problems.length > 0) throw new Error(problems.join("\n"));

const outputs: [string, Uint8Array][] = [
  ["regions.json", json(regions, "regions.json")],
  ["region-grid.bin", encodeRegionGrid(grid)],
  [`${SCENARIO}.json`, json(scenario, `${SCENARIO}.json`)],
];
let stale = false;
for (const [name, bytes] of outputs) {
  const path = join(baseModDir, name);
  const shown = relative(repoRoot, path);
  if (!args.check) {
    writeFileSync(path, bytes);
    console.log(`wrote ${shown} (${Math.ceil(bytes.length / 1024)} kB)`);
  } else if (!existsSync(path) || !readFileSync(path).equals(bytes)) {
    console.error(`${shown} is out of date: npm run gen-regions`);
    stale = true;
  }
}
if (stale) process.exitCode = 1;

const tiles = regions.map((region) => region.tileCount).sort((a, b) => a - b);
const total = (list: number[]) => list.reduce((sum, n) => sum + n, 0);
console.log(
  `${regions.length} regions in ${scenario.countries.length} countries, ` +
    `${scenario.countries.reduce((sum, country) => sum + country.divisions.reduce((n, deployment) => n + deployment.count, 0), 0)} divisions, ` +
    `${total(tiles)} land tiles: ${tiles[0]} to ${tiles[tiles.length - 1]} each, ` +
    `median ${tiles[tiles.length >> 1]}; ` +
    `${total(regions.map((r) => r.neighbors.length)) / 2} land borders, ` +
    `${total(regions.map((r) => r.seaCrossings.length)) / 2} sea crossings`,
);

/** The JSON as the repo's formatter writes it, so format:check covers it. */
function json(value: unknown, name: string): Uint8Array {
  return formatJson(`${JSON.stringify(value, null, 2)}\n`, name);
}

interface RegionLand {
  tileCount: number;
  terrain: RegionTerrain;
  centroid: Region["centroid"];
}

function describeLand(
  { width, bytes }: MapTerrain,
  cells: Uint16Array,
  count: number,
): RegionLand[] {
  const tilesOf: number[][] = Array.from({ length: count + 1 }, () => []);
  cells.forEach((region, tile) => {
    if (region !== 0 && isLand(bytes[tile])) tilesOf[region].push(tile);
  });
  return tilesOf.map((tiles) => {
    const classes = { plains: 0, highland: 0, mountain: 0 };
    let sumX = 0;
    let sumY = 0;
    for (const tile of tiles) {
      const magnitude = bytes[tile] & MAGNITUDE_MASK;
      if (magnitude < 10) classes.plains++;
      else if (magnitude < 20) classes.highland++;
      else classes.mountain++;
      sumX += tile % width;
      sumY += Math.floor(tile / width);
    }
    const middleX = sumX / tiles.length;
    const middleY = sumY / tiles.length;
    let centroid = { x: 0, y: 0 };
    let closest = Infinity;
    for (const tile of tiles) {
      const x = tile % width;
      const y = Math.floor(tile / width);
      const distance = (x - middleX) ** 2 + (y - middleY) ** 2;
      if (distance < closest) {
        closest = distance;
        centroid = { x, y };
      }
    }
    const [terrain] = (["plains", "highland", "mountain"] as const)
      .slice()
      .sort((a, b) => classes[b] - classes[a]);
    return { tileCount: tiles.length, terrain, centroid };
  });
}

/** Playable land without a region, or a region on land that isn't playable. */
function orphanLand(
  { width, bytes }: MapTerrain,
  territories: Uint16Array,
  cells: Uint16Array,
): string[] {
  const orphans: string[] = [];
  bytes.forEach((byte, tile) => {
    if (!isLand(byte)) return;
    if ((territories[tile] === 0) === (cells[tile] === 0)) return;
    orphans.push(
      `land at ${tile % width},${Math.floor(tile / width)}: ` +
        `territory ${territories[tile]}, region ${cells[tile]}`,
    );
  });
  return orphans.slice(0, 20);
}
