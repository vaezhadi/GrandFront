import fs from "fs";
import { render } from "lit";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { setScenarioGame } from "../../../src/client/grandfront/ScenarioMode";
import { ICON_NAMES, icon } from "../../../src/client/hud/grandfront/Icons";
import { CountryMenu } from "../../../src/client/hud/layers/CountryMenu";

const ICONS_DIR = path.join(
  __dirname,
  "../../../resources/images/grandfront/icons",
);
const TEXTURES_DIR = path.join(
  __dirname,
  "../../../resources/images/grandfront/textures",
);

/** The seven tab glyphs of the country menu, in tab order. */
const TAB_ICONS = [
  "politics",
  "focus",
  "production",
  "trade",
  "research",
  "army",
  "diplomacy",
] as const;

function renderIcon(name: string, size = 17) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  render(icon(name as never, size), host);
  return host;
}

/** The vendored file stem an icon's mask points at. */
function iconStem(el: HTMLElement): string {
  const style = el.getAttribute("style") ?? "";
  const match = /grandfront\/icons\/([a-z0-9-]+)\.svg/.exec(style);
  expect(match, `mask url in "${style}"`).not.toBeNull();
  return match![1];
}

describe("grandfront icons", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    setScenarioGame(false);
  });

  it.each([...TAB_ICONS])("renders %s from its vendored file", (name) => {
    const host = renderIcon(name);
    const glyph = host.querySelector("span.gf-icon");
    expect(glyph, `${name}: a masked glyph span`).not.toBeNull();
    expect(glyph!.getAttribute("style")).toContain("width:17px");
    expect(glyph!.getAttribute("style")).toContain("height:17px");
    const stem = iconStem(glyph as HTMLElement);
    expect(
      fs.existsSync(path.join(ICONS_DIR, `${stem}.svg`)),
      `${name}: ${stem}.svg is vendored`,
    ).toBe(true);
  });

  it("points every named glyph at a vendored file", () => {
    for (const name of ICON_NAMES) {
      const host = renderIcon(name, 16);
      const stem = iconStem(host.querySelector("span.gf-icon") as HTMLElement);
      expect(
        fs.existsSync(path.join(ICONS_DIR, `${stem}.svg`)),
        `${name} -> ${stem}.svg`,
      ).toBe(true);
      host.remove();
    }
  });

  it("vendors the Lucide licence beside the icons", () => {
    expect(fs.existsSync(path.join(ICONS_DIR, "LICENSE-lucide.txt"))).toBe(
      true,
    );
  });

  it("ships the produced textures and a true-alpha emblem", () => {
    for (const tex of ["gunmetal", "olive", "parchment"]) {
      const file = path.join(TEXTURES_DIR, `${tex}.webp`);
      expect(fs.existsSync(file), `${tex}.webp`).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(1024);
    }
    const emblem = fs.readFileSync(path.join(TEXTURES_DIR, "emblem.png"));
    expect(emblem.length).toBeGreaterThan(1024);
    // PNG IHDR colour type (byte 25): 6 = RGBA, i.e. real transparency,
    // not a baked checkerboard or magenta backdrop.
    expect(emblem.readUInt8(25)).toBe(6);
  });

  it("shows all seven tab buttons with glyphs and tooltips", async () => {
    setScenarioGame(true);
    const me = {
      displayName: () => "Germany",
      name: () => "Germany",
      static: { name: "Germany" },
      territoryColor: () => ({ toHex: () => "#5d6066" }),
      gold: () => 0n,
      troops: () => 0,
      units: () => [],
      targets: () => [],
    };
    const game = {
      myPlayer: () => me,
      players: () => [],
    };
    const menu = new CountryMenu();
    expect(menu instanceof CountryMenu).toBe(true);
    // The pieces render() reads, stubbed at the PlayerView/GameView seams.
    (menu as unknown as { game: unknown }).game = game;
    (menu as unknown as { eventBus: unknown }).eventBus = {
      on: () => () => {},
    };
    document.body.appendChild(menu);
    menu.init();
    await menu.updateComplete;

    const tabs = menu.querySelectorAll("button.gf-tab");
    expect(tabs.length).toBe(TAB_ICONS.length);
    for (const tab of tabs) {
      expect(tab.getAttribute("title")?.length ?? 0).toBeGreaterThan(0);
      const glyph = tab.querySelector("span.gf-icon");
      expect(glyph, "each tab carries its glyph").not.toBeNull();
      const stem = iconStem(glyph as HTMLElement);
      expect(fs.existsSync(path.join(ICONS_DIR, `${stem}.svg`))).toBe(true);
    }
    const emblem = menu.querySelector("img.gf-emblem");
    expect(emblem, "the header plaque carries the crest").not.toBeNull();
    expect(emblem!.getAttribute("src")).toContain(
      "images/grandfront/textures/emblem.png",
    );
  });
});
