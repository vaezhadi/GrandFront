/**
 * Every 1936 scenario country flies the flag in use on the start date
 * (1936-01-01). The scenario JSON may only point at flag artwork whose
 * validity covers that date; wrong-era files that share a convenient
 * stem (modern Canada, post-1994 South Africa, the German Empire
 * tricolour, ...) must not creep back in. Replacement artwork and its
 * provenance live in tools/grandfront-flags/.
 */

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface ScenarioCountry {
  code: string;
  flag?: string;
}

const scenario = JSON.parse(
  readFileSync(
    new URL("../../mods/base/scenario_1936.json", import.meta.url),
    "utf8",
  ),
) as { startDate: string; countries: ScenarioCountry[] };

const flagOf = (code: string): string => {
  const country = scenario.countries.find((c) => c.code === code);
  if (country?.flag === undefined) throw new Error(`no flag for ${code}`);
  return country.flag;
};

const flagPath = (stem: string) =>
  new URL(`../../resources/flags/${stem}.svg`, import.meta.url);

describe("1936 scenario flags", () => {
  it("starts in 1936, the date the flags are checked against", () => {
    expect(scenario.startDate).toBe("1936-01-01");
    expect(scenario.countries).toHaveLength(83);
  });

  it("every country resolves to an existing flag file", () => {
    for (const country of scenario.countries) {
      expect(country.flag, country.code).toBeTruthy();
      expect(existsSync(flagPath(country.flag ?? "")), country.code).toBe(true);
    }
  });

  it("countries corrected for 1936 use their period stems", () => {
    const expected: Record<string, string> = {
      GER: "Germany_(1935-1945)",
      JPN: "Japan_(1870-1999)",
      CHN: "Republic_of_China_(1928-1949)",
      SHX: "Republic_of_China_(1928-1949)",
      GXC: "Republic_of_China_(1928-1949)",
      YUN: "Republic_of_China_(1928-1949)",
      SIN: "Republic_of_China_(1928-1949)",
      YUG: "Yugoslavia_(1918-1941)",
      IRQ: "Kingdom_of_Iraq_(1924-1959)",
      ZAF: "South_Africa_(1928-1994)",
      RAJ: "British_Raj_(1880-1947)",
      CAN: "Canada_(1921-1957)",
      USA: "United_States_(1912-1959)",
      MNG: "Mongolia_(1924-1940)",
      MEN: "Mengjiang_(1939-1945)",
      OMN: "Muscat_and_Oman_(1856-1970)",
      VEN: "Venezuela_(1930-1954)",
      BRA: "Brazil_(1889-1960)",
      MEX: "Mexico_(1934-1968)",
      TUV: "Tannu_Tuva_(1930-1933)",
    };
    for (const [code, stem] of Object.entries(expected)) {
      expect(flagOf(code), code).toBe(stem);
    }
  });

  it("wrong-era stems are not used by the 1936 scenario", () => {
    const wrongEra = [
      "German Empire",
      "Empire of Japan",
      "Republic of China",
      "yugoslavia",
      "Kingdom_of_Iraq",
      "za",
      "in",
      "ca",
      "us",
      "mn",
      "om",
      "ve",
      "br",
      "mx",
      "tannutuva",
    ];
    for (const country of scenario.countries) {
      expect(wrongEra, country.code).not.toContain(country.flag);
    }
  });

  it("downloaded replacements are SVG documents embedding their artwork", () => {
    for (const stem of [
      "Germany_(1935-1945)",
      "Japan_(1870-1999)",
      "Republic_of_China_(1928-1949)",
      "Yugoslavia_(1918-1941)",
      "Kingdom_of_Iraq_(1924-1959)",
      "South_Africa_(1928-1994)",
      "British_Raj_(1880-1947)",
      "Canada_(1921-1957)",
      "United_States_(1912-1959)",
      "Mongolia_(1924-1940)",
      "Mengjiang_(1939-1945)",
      "Muscat_and_Oman_(1856-1970)",
      "Venezuela_(1930-1954)",
      "Brazil_(1889-1960)",
      "Mexico_(1934-1968)",
      "Tannu_Tuva_(1930-1933)",
    ]) {
      const svg = readFileSync(flagPath(stem), "utf8");
      expect(svg.startsWith('<?xml version="1.0"'), stem).toBe(true);
      expect(svg, stem).toContain("<image");
      expect(svg, stem).toContain("data:image/png;base64,");
      expect(svg, stem).toContain("Source:");
    }
  });

  it("provenance manifest covers every replacement stem", () => {
    const manifest = JSON.parse(
      readFileSync(
        new URL("../../tools/grandfront-flags/manifest.json", import.meta.url),
        "utf8",
      ),
    ) as { flags: { stem: string; source: string; countries: string[] }[] };
    const stems = new Set(manifest.flags.map((f) => f.stem));
    const scenarioStems = new Set(scenario.countries.map((c) => c.flag));
    for (const stem of stems) {
      expect(scenarioStems.has(stem), stem).toBe(true);
    }
    for (const entry of manifest.flags) {
      expect(entry.source.length, entry.stem).toBeGreaterThan(10);
      for (const code of entry.countries) {
        expect(flagOf(code), `${entry.stem} -> ${code}`).toBe(entry.stem);
      }
    }
    expect(stems.size).toBe(16);
  });
});
