/**
 * A scenario country's flag and fixed colour travel from the mod data into
 * the engine's PlayerInfo (and through snapshots), so every client paints
 * the country its own colour. Stock nations carry neither and keep the
 * theme colour.
 */

import { PlayerInfo, PlayerType } from "@openfront/engine-api/game/GameTypes";
import type { ScenarioStart } from "@openfront/engine-api/game/ScenarioStart";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { createScenarioNations } from "@openfront/engine/game/ScenarioStart";
import {
  newPlayerInfo,
  PlayerInfoSchema,
  playerInfoData,
} from "@openfront/engine/snapshot/CommonSchemas";
import { describe, expect, it } from "vitest";

function startWith(nation: ScenarioStart["nations"][number]): ScenarioStart {
  return {
    playAs: 0,
    nations: [nation],
    tiles: { width: 1, height: 1, owners: new Uint16Array([1]) },
  };
}

describe("scenario nation flag and colour threading", () => {
  it("puts the scenario's flag and colour on the nation's PlayerInfo", () => {
    const nations = createScenarioNations(
      startWith({
        code: "FRA",
        name: "France",
        flag: "fr",
        color: "#3971e4",
        capital: { x: 0, y: 0 },
        cities: [],
        troops: 0,
      }),
      new PseudoRandom(9),
    );
    expect(nations).toHaveLength(1);
    expect(nations[0].playerInfo.nationFlag).toBe("fr");
    expect(nations[0].playerInfo.nationColor).toBe("#3971e4");
  });

  it("leaves both null when the scenario does not carry them", () => {
    const nations = createScenarioNations(
      startWith({
        code: "FRA",
        name: "France",
        capital: { x: 0, y: 0 },
        cities: [],
        troops: 0,
      }),
      new PseudoRandom(9),
    );
    expect(nations[0].playerInfo.nationFlag).toBeNull();
    expect(nations[0].playerInfo.nationColor).toBeNull();
  });

  it("round-trips the colour through snapshot player info", () => {
    const info = new PlayerInfo(
      "France",
      PlayerType.Nation,
      null,
      "p1",
      false,
      null,
      [],
      null,
      "fr",
      "#3971e4",
    );
    const restored = newPlayerInfo(playerInfoData(info));
    expect(restored.nationFlag).toBe("fr");
    expect(restored.nationColor).toBe("#3971e4");
  });

  it("parses pre-colour snapshots, restoring a null colour", () => {
    const legacy = PlayerInfoSchema.parse({
      name: "France",
      playerType: PlayerType.Nation,
      clientID: null,
      id: "p1",
      isLobbyCreator: false,
      clanTag: null,
      friends: [],
      teamIndex: null,
      nationFlag: "fr",
    });
    expect(legacy.nationColor).toBeNull();
    expect(newPlayerInfo(legacy).nationColor).toBeNull();
  });
});
