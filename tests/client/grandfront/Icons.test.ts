import { render } from "lit";
import { afterEach, describe, expect, it } from "vitest";
import { setScenarioGame } from "../../../src/client/grandfront/ScenarioMode";
import { ICON_NAMES, icon } from "../../../src/client/hud/grandfront/Icons";
import { CountryMenu } from "../../../src/client/hud/layers/CountryMenu";

const SVG_NS = "http://www.w3.org/2000/svg";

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

function renderIcon(name: (typeof TAB_ICONS)[number] | string, size = 17) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  render(icon(name as never, size), host);
  return host;
}

describe("grandfront icons", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    setScenarioGame(false);
  });

  it.each([...TAB_ICONS])("renders %s as non-empty SVG markup", (name) => {
    const host = renderIcon(name);
    const svg = host.querySelector("svg");
    expect(svg, `${name}: an <svg> element`).not.toBeNull();
    expect(svg!.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg!.getAttribute("width")).toBe("17");
    expect(svg!.getAttribute("height")).toBe("17");
    const paths = svg!.querySelectorAll("path");
    expect(paths.length, `${name}: at least one <path>`).toBeGreaterThan(0);
    // The paths must be SVG elements, not HTML elements that happen to sit
    // inside an <svg>: an HTML-namespace <path> draws nothing. This is the
    // regression guard for building the glyphs with html`` instead of svg``.
    for (const path of paths) {
      expect(path.namespaceURI, `${name}: <path> in the SVG namespace`).toBe(
        SVG_NS,
      );
      expect(path.getAttribute("d")?.length ?? 0).toBeGreaterThan(0);
    }
  });

  it("renders every named glyph with at least one path", () => {
    for (const name of ICON_NAMES) {
      const host = renderIcon(name, 16);
      const svg = host.querySelector("svg");
      expect(svg, `${name}: an <svg> element`).not.toBeNull();
      expect(svg!.querySelectorAll("path").length).toBeGreaterThan(0);
      host.remove();
    }
  });

  it("shows all seven tab buttons with visible icons and tooltips", async () => {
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
      const svg = tab.querySelector("svg");
      expect(svg, "each tab carries its glyph").not.toBeNull();
      expect(svg!.querySelectorAll("path").length).toBeGreaterThan(0);
      for (const path of svg!.querySelectorAll("path")) {
        expect(path.namespaceURI).toBe(SVG_NS);
      }
    }
  });
});
