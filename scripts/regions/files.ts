// Where the region generator reads and writes, and the map it works on.
import { type MapManifest } from "@openfront/engine-api/game/MapManifest";
import { LAND_BIT } from "@openfront/engine-lib/mapgen/TerrainBytes";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const repoRoot = resolve(import.meta.dirname, "../..");
export const baseModDir = join(repoRoot, "mods", "base");
export const sourceDir = join(baseModDir, "source");

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

export function writeJson(path: string, value: unknown): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * Text as the repo's formatter writes it (npm run format:check covers the
 * generated files too), so `--check` compares against what is on disk and a
 * regeneration never leaves the tree unformatted. The file name picks the
 * parser. `gen-map-schema` formats its output the same way.
 */
export function formatJson(text: string, name: string): Uint8Array {
  const result = spawnSync(
    "npx",
    ["--no-install", "oxfmt", `--stdin-filepath=${name}`],
    { cwd: repoRoot, input: text, encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(`oxfmt failed on ${name}: ${result.stderr}`);
  }
  return new TextEncoder().encode(result.stdout);
}

/** A map's full-size terrain, one byte per tile (engine-lib TerrainBytes). */
export interface MapTerrain {
  name: string;
  width: number;
  height: number;
  bytes: Uint8Array;
}

export function readMapTerrain(name: string): MapTerrain {
  const dir = join(repoRoot, "resources", "maps", name);
  const manifest = readJson(join(dir, "manifest.json")) as MapManifest;
  const { width, height } = manifest.map;
  const bytes = new Uint8Array(readFileSync(join(dir, "map.bin")));
  if (bytes.length !== width * height) {
    throw new Error(
      `${name}/map.bin has ${bytes.length} tiles, the manifest says ${width}x${height}`,
    );
  }
  return { name, width, height, bytes };
}

export const isLand = (byte: number): boolean => (byte & LAND_BIT) !== 0;
