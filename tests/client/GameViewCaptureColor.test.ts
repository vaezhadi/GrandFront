/**
 * Captured territory takes the capturer's colour: when a packed tile
 * update flips a tile's owner, GameView reports the attacker as owner,
 * the tile enters the frame's changed-tile delta for the territory pass,
 * and the attacker's own territory colour is its fixed scenario colour —
 * so freshly taken land renders in the capturing country's colour, never
 * the previous owner's. Also guards the scenario naming rule: the local
 * player is shown under its country's name, not the account username.
 */

import { PlayerType } from "@openfront/engine-api/game/GameTypes";
import {
  GameUpdateType,
  type PlayerUpdate,
} from "@openfront/engine-api/game/GameUpdates";
import { describe, expect, it } from "vitest";
import { makeEmptyGu, makeGameView, makePlayerUpdate } from "../util/viewStubs";

describe("captured territory adopts the capturer's colour", () => {
  it("flips tile ownership to the attacker with its fixed country colour", () => {
    const gv = makeGameView({
      width: 10,
      height: 10,
      myClientID: "me-client",
      myUsername: "SomeUser",
    });

    const germany = makePlayerUpdate({
      id: "GER-nation",
      clientID: "me-client",
      name: "Germany",
      displayName: "Germany",
      clanTag: null,
      smallID: 1,
      playerType: PlayerType.Human,
      nationFlag: "Germany_(1935-1945)",
      nationColor: "#666057",
    });
    const france = makePlayerUpdate({
      id: "FRA-nation",
      clientID: null,
      name: "France",
      displayName: "France",
      smallID: 2,
      playerType: PlayerType.Nation,
      nationFlag: "fr",
      nationColor: "#3971e4",
    });

    const tile = gv.ref(3, 3);
    const terrain = gv.terrainByte(tile);
    const packedFor = (ownerSmallID: number) =>
      new Uint32Array([tile, (terrain << 16) | ownerSmallID]);

    // Tick 1: both countries exist; the tile is France's.
    const gu1 = makeEmptyGu(1, { packedTileUpdates: packedFor(2) });
    (gu1.updates[GameUpdateType.Player] as PlayerUpdate[]).push(
      germany,
      france,
    );
    gv.update(gu1);
    expect(gv.owner(tile).id()).toBe("FRA-nation");

    // The local player is Germany, under Germany's name and colour —
    // no account username, no theme colour.
    const germanyView = gv.players().find((p) => p.id() === "GER-nation");
    expect(germanyView?.name()).toBe("Germany");
    expect(germanyView?.territoryColor().toHex()).toBe("#666057");

    // Tick 2: Germany captures the tile in battle.
    gv.update(makeEmptyGu(2, { packedTileUpdates: packedFor(1) }));

    // Ownership (and therefore the colour the territory pass looks up
    // for this tile) is now the capturer's, and the tile is in the
    // frame delta the pass uploads this frame.
    expect(gv.owner(tile).id()).toBe("GER-nation");
    expect(gv.recentlyUpdatedTiles()).toContain(tile);
    expect(gv.frameData().changedTiles).toContain(tile);
  });
});
