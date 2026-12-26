/**
 * The GrandFront surfaces that show a country also show its flag,
 * resolved from the scenario country's own `flag` stem (mod data —
 * assets in resources/flags), never from a code-side country table.
 * The picker is the surface reachable before a game starts; the
 * country menu plaque/diplomacy rows and the region panel holder line
 * share the same stem plumbing (`flagUrl` / `nationFlag`), covered for
 * the data join in tests/grandfront/CountryOverview.test.ts.
 */

import type { ScenarioCountry } from "@openfront/engine-api/regions/RegionSchemas";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GrandFrontPicker } from "../../../src/client/grandfront/GrandFrontPicker";

const FLAGS_DIR = path.join(__dirname, "../../../resources/flags");

function country(partial: Partial<ScenarioCountry>): ScenarioCountry {
  return {
    code: "GER",
    name: "Germany",
    flag: "Germany_(1935-1945)",
    color: "#5d6066",
    ideology: "fascist",
    capitalRegionId: "brandenburg",
    ownedRegionIds: ["brandenburg"],
    ...partial,
  } as ScenarioCountry;
}

const germany = country({});
const france = country({
  code: "FRA",
  name: "France",
  flag: "fr",
  color: "#4a6fd4",
  ideology: "democratic",
  major: true,
  capitalRegionId: "ile_de_france",
});

describe("GrandFrontPicker flags", () => {
  it("renders each row's flag from the country's mod stem", async () => {
    const picker = new GrandFrontPicker();
    picker.countries = [germany, france];
    document.body.appendChild(picker);
    await picker.updateComplete;

    const srcs = [...picker.querySelectorAll("img")].map((img) =>
      img.getAttribute("src"),
    );
    expect(srcs.some((s) => s?.includes("flags/Germany_(1935-1945).svg"))).toBe(
      true,
    );
    expect(srcs.some((s) => s?.includes("flags/fr.svg"))).toBe(true);
    for (const stem of ["Germany_(1935-1945)", "fr"]) {
      expect(fs.existsSync(path.join(FLAGS_DIR, `${stem}.svg`)), stem).toBe(
        true,
      );
    }
  });

  it("shows the previewed country's flag beside the Begin button", async () => {
    const picker = new GrandFrontPicker();
    picker.countries = [germany, france];
    picker.preview = germany;
    document.body.appendChild(picker);
    await picker.updateComplete;

    const begin = [...picker.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Begin as Germany"),
    );
    expect(begin, "Begin button for the previewed country").toBeTruthy();
    const imgs = [...picker.querySelectorAll("img")];
    // Row flag + preview flag, both resolved from the same mod stem.
    expect(
      imgs.filter((img) =>
        img.getAttribute("src")?.includes("Germany_(1935-1945)"),
      ).length,
    ).toBeGreaterThanOrEqual(2);
  });
});
