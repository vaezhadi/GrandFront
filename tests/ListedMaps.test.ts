import {
  GameMapType,
  listedMaps,
  maps,
} from "@openfront/engine-api/game/GameTypes";
import { describe, expect, test } from "vitest";

describe("listedMaps", () => {
  test("lists the world map", () => {
    expect(listedMaps.map((m) => m.type)).toContain(GameMapType.GiantWorldMap);
  });

  test("keeps every map that isn't hidden", () => {
    expect(listedMaps).toEqual(maps.filter((m) => m.hidden !== true));
  });
});
