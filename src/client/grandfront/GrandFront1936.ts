/**
 * <grandfront-1936> — the 1936 country picker.
 *
 * A choosing screen, not a game: the scenario's map painted in its countries'
 * colours, and the 83 countries of `mods/base/scenario_1936.json` to pick
 * from. Beginning hands the choice to the real game — it dispatches the
 * `join-lobby` a singleplayer start does, carrying the scenario's starting
 * position, so the pixel engine builds the 1936 world and plays from there.
 *
 * Main opens it for `#grandfront`; the menu's Play button goes there.
 */

import { GameMapSize, GameMapType } from "@openfront/engine-api/game/GameTypes";
import type { ScenarioCountry } from "@openfront/engine-api/regions/RegionSchemas";
import { LitElement, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { GameStartingModal } from "../GameStartingModal";
import { on } from "../Lifecycle";
import { fallbackPlayerName } from "../PlayerName";
import { loadBaseMod, type BaseMod } from "../regions/BaseMod";
import { loadCachedTerrainMap } from "../TerrainMapFileLoader";
import type { UsernameInput } from "../UsernameInput";
import { homeHref } from "../Utils";
import "./GrandFrontPicker";
import type { GrandFrontPicker } from "./GrandFrontPicker";
import { ScenarioPreview } from "./ScenarioPreview";
import { scenarioLaunch } from "./ScenarioSetup";

type Phase = "loading" | "pick" | "error";

@customElement("grandfront-1936")
export class GrandFront1936 extends LitElement {
  @state() private phase: Phase = "loading";
  @state() private failure: string | null = null;
  /** The country the player is about to take command of. */
  @state() private picked: string | null = null;
  /** The country under the pointer, for the picker's preview. */
  @state() private hovered = 0;

  private mod: BaseMod | null = null;
  private preview: ScenarioPreview | null = null;
  private unbind: (() => void)[] = [];
  private disposed = false;

  createRenderRoot() {
    this.style.position = "fixed";
    this.style.inset = "0";
    // Above the in-game HUD (top HUD is z-1000): the picker owns the screen
    // until "Begin as …" removes it and the game starts cleanly at tick 0.
    this.style.zIndex = "3000";
    this.style.background = "#07090c";
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    void this.boot();
  }

  disconnectedCallback(): void {
    this.disposed = true;
    // Safety net for every removal path (join teardown included): the
    // gf-picker HUD hiding goes with the picker element.
    document.body.classList.remove("gf-picker");
    for (const fn of this.unbind.splice(0)) fn();
    this.preview?.dispose();
    this.preview = null;
    super.disconnectedCallback();
  }

  // ── Boot ─────────────────────────────────────────────────────────────────

  private async boot(): Promise<void> {
    try {
      const [mod, terrain] = await Promise.all([
        loadBaseMod(),
        loadCachedTerrainMap(GameMapType.GiantWorldMap, GameMapSize.Normal),
      ]);
      if (this.disposed) return;
      this.mod = mod;

      // The map's canvas goes into the host the template renders behind the
      // panels. It is a plain div with nothing dynamic inside, so Lit never
      // touches what the painter appends to it.
      await this.updateComplete;
      const host = this.querySelector<HTMLDivElement>("#grandfront-map");
      if (host === null) throw new Error("the map host is missing");
      const preview = new ScenarioPreview(host, terrain.gameMap, mod);
      this.preview = preview;

      this.unbind.push(
        on(preview.canvas, "pointermove", (event) => {
          const country = preview.countryAt(
            preview.regionAt(event.clientX, event.clientY),
          );
          if (country === this.hovered) return;
          preview.setHovered(country);
          this.hovered = country;
        }),
        on(preview.canvas, "pointerleave", () => {
          preview.setHovered(0);
          this.hovered = 0;
        }),
        on(preview.canvas, "click", (event) => {
          const region = preview.regionAt(event.clientX, event.clientY);
          const country = mod.world.country(preview.countryAt(region));
          if (country !== null) this.pick(country.code);
        }),
      );

      this.phase = "pick";
      const start = mod.world.countryWithCode("GER") ?? mod.world.country(1);
      if (start !== null) this.pick(start.code);
    } catch (err) {
      console.error("[grandfront] could not open the 1936 map", err);
      this.failure =
        err instanceof Error ? err.message : "The 1936 map could not load.";
      this.phase = "error";
    }
  }

  // ── Picking ──────────────────────────────────────────────────────────────

  private get countries(): readonly ScenarioCountry[] {
    return this.mod?.scenario.countries ?? [];
  }

  private get pickedCountry(): ScenarioCountry | null {
    if (this.picked === null) return null;
    return (
      this.countries.find((country) => country.code === this.picked) ?? null
    );
  }

  private get previewCountry(): ScenarioCountry | null {
    if (this.hovered !== 0 && this.mod !== null) {
      const under = this.mod.world.country(this.hovered);
      if (under !== null) return under;
    }
    return this.pickedCountry;
  }

  private pick(code: string): void {
    this.picked = code;
    const country = this.pickedCountry;
    const preview = this.preview;
    if (country === null || preview === null || this.mod === null) return;
    // Country numbers are the scenario's order, 1-based, as the grid reads.
    preview.setSelected(this.mod.scenario.countries.indexOf(country) + 1);
  }

  /** Hand the picked country to the game: the join a singleplayer start does. */
  private begin(): void {
    const country = this.pickedCountry;
    const mod = this.mod;
    if (country === null || mod === null) return;
    const usernameInput = document.querySelector(
      "username-input",
    ) as UsernameInput | null;
    const name = usernameInput?.resolvedName() ?? fallbackPlayerName();
    let launch;
    try {
      launch = scenarioLaunch(mod, country.code, {
        username: name.name,
        // Country colours are the scenario's, so a player look is not used.
        cosmetics: {},
      });
    } catch (err) {
      console.error("[grandfront] could not start the 1936 game", err);
      this.failure =
        err instanceof Error ? err.message : "The game could not start.";
      this.phase = "error";
      return;
    }
    const startingModal = document.querySelector("game-starting-modal");
    if (startingModal instanceof GameStartingModal) startingModal.show();
    this.dispatchEvent(
      new CustomEvent("join-lobby", {
        detail: {
          gameID: launch.gameStartInfo.gameID,
          gameStartInfo: launch.gameStartInfo,
          scenarioStart: launch.scenarioStart,
          source: "singleplayer",
        },
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
  }

  // ── Render ───────────────────────────────────────────────────────────────

  protected updated(): void {
    const picker = this.querySelector<GrandFrontPicker>("grandfront-picker");
    if (picker !== null) {
      picker.onPick = (code) => this.pick(code);
      picker.onBegin = () => this.begin();
    }
  }

  render() {
    return html`
      <div id="grandfront-map" class="absolute inset-0 overflow-hidden"></div>
      ${this.phase === "pick" ? this.renderPicker() : nothing}
      ${this.phase === "loading" ? this.renderLoading() : nothing}
      ${this.phase === "error" ? this.renderError() : nothing}
    `;
  }

  private renderPicker() {
    return html`
      <div
        class="pointer-events-none absolute inset-y-0 right-0 z-10 flex items-center p-6"
      >
        <grandfront-picker
          class="pointer-events-auto"
          .countries=${this.countries}
          .preview=${this.previewCountry}
          .scenarioName=${this.mod?.name ?? ""}
        ></grandfront-picker>
      </div>
      <div
        class="pointer-events-none absolute bottom-4 left-4 z-10 max-w-sm text-[11px] leading-snug text-white/45"
      >
        Click a country on the map or in the list. The game starts in 1936 on
        this map, and its borders are those of the scenario.
      </div>
    `;
  }

  private renderLoading() {
    return html`
      <div
        class="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center gap-3 text-white"
      >
        <span
          class="size-14 animate-spin rounded-full border-4 border-blue-500/30 border-t-blue-500"
        ></span>
        <span class="text-sm tracking-wide text-white/60"
          >Unrolling the 1936 map…</span
        >
      </div>
    `;
  }

  private renderError() {
    return html`
      <div
        class="fixed inset-0 z-20 flex flex-col items-center justify-center gap-4 px-8 text-center text-white"
      >
        <div class="text-lg font-semibold">The 1936 map could not load</div>
        <div class="max-w-xl text-sm text-white/60">
          ${this.failure ?? "Something went wrong."}
        </div>
        <a
          class="rounded-md bg-malibu-blue px-4 py-2 text-sm font-semibold uppercase tracking-wider text-white hover:bg-aquarius"
          href=${homeHref()}
          >Back to the menu</a
        >
      </div>
    `;
  }
}
