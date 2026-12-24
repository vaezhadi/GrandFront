/**
 * Every 1936 scenario country is painted in the fixed colour Hearts of
 * Iron IV assigns it (`color` in HOI4's common/countries/colors.txt). The
 * values live in mod data (ScenarioCountry.color); the provenance record —
 * colour, HOI4 tag, source, and the two documented exceptions — is
 * tools/grandfront-colors/manifest.json. This guard fails if the scenario
 * data and the manifest drift apart.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface ScenarioCountry {
  code: string;
  color?: string;
}

const scenario = JSON.parse(
  readFileSync(
    new URL("../../mods/base/scenario_1936.json", import.meta.url),
    "utf8",
  ),
) as { countries: ScenarioCountry[] };

interface ManifestEntry {
  color: string;
  hoi4Tag: string | null;
  source: string;
}

const manifest = JSON.parse(
  readFileSync(
    new URL("../../tools/grandfront-colors/manifest.json", import.meta.url),
    "utf8",
  ),
) as { countries: Record<string, ManifestEntry> };

const colorOf = (code: string): string => {
  const country = scenario.countries.find((c) => c.code === code);
  if (country?.color === undefined) {
    throw new Error(`no colour for ${code}`);
  }
  return country.color;
};

describe("1936 scenario colours", () => {
  it("has a colour for every country, and only for countries", () => {
    expect(scenario.countries).toHaveLength(83);
    expect(Object.keys(manifest.countries).sort()).toEqual(
      scenario.countries.map((c) => c.code).sort(),
    );
    for (const country of scenario.countries) {
      expect(country.color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("matches the HOI4 manifest exactly", () => {
    for (const country of scenario.countries) {
      expect(colorOf(country.code)).toBe(
        manifest.countries[country.code].color,
      );
    }
  });

  it("carries the canonical HOI4 colours for the great powers", () => {
    // Vanilla HOI4 `color` values (HSV entries converted to sRGB).
    expect(colorOf("GER")).toBe("#666057");
    expect(colorOf("GBR")).toBe("#c9385d");
    expect(colorOf("FRA")).toBe("#3971e4");
    expect(colorOf("SOV")).toBe("#7d0d18");
    expect(colorOf("ITA")).toBe("#437f3f");
    expect(colorOf("USA")).toBe("#1485ed");
    expect(colorOf("JPN")).toBe("#ffc9b2");
    expect(colorOf("CHN")).toBe("#dae65c");
    expect(colorOf("POL")).toBe("#c55c6a");
  });

  it("documents its exceptions instead of hiding them", () => {
    // Danzig has no HOI4 tag; the mod colour is a deliberate retention.
    expect(manifest.countries.DNZ.hoi4Tag).toBeNull();
    expect(manifest.countries.DNZ.source).toBe("mod-retained");
    // The Dutch East Indies has no entry in the vanilla mirrors; the
    // Kaiserreich value is used and labelled as such.
    expect(manifest.countries.DEI.source).toBe("kaiserreich");
    expect(colorOf("DEI")).toBe("#ff8000");
  });
});
