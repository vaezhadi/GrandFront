import { GameMapType } from "@openfront/engine-api/game/GameTypes";
import { terrainMapFileLoader } from "../../TerrainMapFileLoader";
import {
  buildPreviewMap,
  cropPreviewTerrain,
  type PreviewMapData,
} from "./PreviewMap";

let pending: Promise<PreviewMapData> | undefined;

/** Fetch the preview map's terrain (once per page) from the map assets. */
export function loadPreviewMap(): Promise<PreviewMapData> {
  pending ??= (async () => {
    const data = terrainMapFileLoader.getMapData(GameMapType.GiantWorldMap);
    const [manifest, bin] = await Promise.all([data.manifest(), data.mapBin()]);
    return buildPreviewMap(cropPreviewTerrain(bin, manifest.map.width));
  })();
  pending.catch(() => {
    pending = undefined; // let a later open retry
  });
  return pending;
}
