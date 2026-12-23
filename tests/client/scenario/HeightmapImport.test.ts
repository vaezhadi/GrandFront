// @vitest-environment node
/**
 * Heightmap import (docs/ScenarioEditor.md, "Terrain"): the size limits,
 * and a stock map's image read with the map generator's pixel rules
 * (tests/core/mapgen tests the rules themselves).
 */

import { authoredTerrain } from "@openfront/engine-api/EditorCommands";
import fs from "node:fs";
import path from "node:path";
import { decodePNG } from "../../../scripts/gen-maps/png";
import {
  heightmapDocument,
  heightmapSize,
} from "../../../src/client/scenario/HeightmapImport";
import { newScenarioDocument } from "../../../src/client/scenario/ScenarioDocument";

const ROOT = path.join(__dirname, "../../..");

describe("heightmapSize", () => {
  test("crops each side down to a multiple of 4 and at most 5000", () => {
    expect(heightmapSize(100, 5000)).toEqual({ width: 100, height: 5000 });
    expect(heightmapSize(103, 1002)).toEqual({ width: 100, height: 1000 });
    expect(heightmapSize(5003, 8000)).toEqual({ width: 5000, height: 5000 });
  });

  test("rejects a side under 100 once cropped", () => {
    expect(heightmapSize(99, 1000)).toBeNull();
    expect(heightmapSize(1000, 98)).toBeNull();
    expect(heightmapSize(16, 16)).toBeNull();
  });
});

test("a map's source image starts a scenario with that map's terrain", () => {
  // The World test map's own image: the generator's parity test checks it
  // against the shipped files (tests/core/mapgen), so here the importer only
  // has to reproduce them. It stands in for one of the stock maps, whose
  // images small enough to import went with the other maps (see
  // tests/core/editor/TerrainEdit.test.ts).
  const image = decodePNG(
    fs.readFileSync(
      path.join(ROOT, "map-generator/assets/test_maps/world/image.png"),
    ),
  );
  if (image.kind !== "nrgba8") throw new Error("not an 8-bit image");
  const mapBin = fs.readFileSync(
    path.join(ROOT, "tests/testdata/maps/world/map.bin"),
  );
  const size = heightmapSize(image.width, image.height)!;
  expect(size).toEqual({ width: 2000, height: 1000 });
  const doc = heightmapDocument("World", size.width, size.height, image.pix);
  expect(doc.terrain).toEqual(Uint8Array.from(mapBin, authoredTerrain));
  // It has water, land at several elevations and no impassable tiles.
  expect(new Set(doc.terrain).size).toBeGreaterThan(3);
  // Otherwise a new scenario.
  expect({ ...doc, terrain: null }).toEqual({
    ...newScenarioDocument("World", size.width, size.height),
    terrain: null,
  });
}, 60_000);
