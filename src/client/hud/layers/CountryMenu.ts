/**
 * CountryMenu — the 1936 game's top-left country header and its seven tabs.
 *
 * One panel, two rows and a drawer: the country's emblem, name, ideology and
 * headline numbers on top, seven icon tabs beneath them, and the drawer of
 * whichever tab is open. It replaces the stock OpenFront corner for a scenario
 * game only; a normal game, a replay or the editor never mounts its content.
 *
 * Two tabs are live —
 *
 * - **Politics**: who the country is (scenario country, ideology, capital),
 *   its population, manpower, gold and industry, and every war it is in.
 * - **Diplomacy**: the whole world, searchable and filtered to wars,
 *   neighbours, majors or everyone, with the orders the region-panel offers —
 *   declare war, offer alliance, break an alliance. Both paths emit the same
 *   events, so the two panels can never disagree. A war is a state, not a
 *   button: OpenFront's intents have a target and no peace, so an ongoing war
 *   is shown and peace waits for the engine to have an order for it.
 *
 * — and five are honest placeholders naming the prompt that fills them. They
 * are styled like the live tabs so the shape of the finished HUD is visible,
 * and they say what they will be rather than pretending to work.
 *
 * The orders need a tile of the country they name: `DoTargetPlayerEvent` falls
 * back to the tile under the cursor, which is over this menu. So each row
 * takes the tile the engine already draws that player's name on.
 */

import type { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { renderNumber } from "@openfront/engine-lib/Format";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { EventBus } from "@openfront/shared/EventBus";
import { LitElement, html, nothing, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { ShowRegionPanelEvent } from "../../controllers/RegionController";
import {
  type CountryEntry,
  countryEntries,
  type CountrySource,
  DIPLOMACY_FILTERS,
  type DiplomacyFilter,
  FILTER_LABELS,
  filterDiplomacy,
  politicsSummary,
  warsOf,
} from "../../grandfront/CountryOverview";
import { isScenarioGame } from "../../grandfront/ScenarioMode";
import {
  DoBreakAllianceEvent,
  DoRequestAllianceEvent,
  DoTargetPlayerEvent,
} from "../../InputHandler";
import {
  type BaseMod,
  getBaseMod,
  onBaseModLoaded,
} from "../../regions/BaseMod";
import { flagUrl } from "../../scenario/FlagUrl";
import { GameView } from "../../view";
import type { PlayerView } from "../../view/PlayerView";
import { icon, type IconName } from "../grandfront/Icons";

/** The seven tabs, in the order the bar shows them. */
const TABS = [
  { id: "politics", label: "Politics", icon: "politics" },
  { id: "focus", label: "Focus Tree", icon: "focus" },
  { id: "production", label: "Production", icon: "production" },
  { id: "trade", label: "Trade & Resources", icon: "trade" },
  { id: "research", label: "Research", icon: "research" },
  { id: "army", label: "Army HQ", icon: "army" },
  { id: "diplomacy", label: "Diplomacy", icon: "diplomacy" },
] as const;

type TabID = (typeof TABS)[number]["id"];

/** The tables count their own rows' numbers; a country holds a lot of them. */
const MAX_WAR_ROWS = 6;

/** A tab that is not built yet, and the prompt that builds it. */
const STUBS: Partial<Record<TabID, { title: string; detail: string }>> = {
  focus: {
    title: "National Focus Tree",
    detail:
      "The tree of national focuses, their prerequisites and their rewards is coming in Prompt 7 — JSON National Focus Tree.",
  },
  production: {
    title: "Production",
    detail:
      "One production queue for every factory, and the five levels of economy, are coming in Prompt 3 — Unified Production & 5-Level Economy.",
  },
  trade: {
    title: "Trade & Resources",
    detail:
      "Steel, oil and tungsten, and the market that moves them between countries, are coming in Prompt 4 — Steel / Oil / Tungsten & Dynamic Market.",
  },
  research: {
    title: "Research",
    detail:
      "The technology tree, with tanks and anti-tank guns of their own, is coming in Prompt 5 — Deep Tech & Tank/Anti-Tank Research.",
  },
  army: {
    title: "Army HQ",
    detail:
      "The three columns of the army — Vanguard, Main and Support — and the doctrines that fill them are coming in Prompt 6 — 3-Column Vanguard / Main / Support Doctrine.",
  },
};

@customElement("country-menu")
export class CountryMenu extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;

  private mod: BaseMod | null = null;
  private stopWaiting: (() => void) | null = null;
  private entries: CountryEntry[] = [];

  @state() private open: TabID | null = "politics";
  @state() private filter: DiplomacyFilter = "all";
  @state() private query = "";
  @state() private scenario = false;
  @state() private ready = false;

  createRenderRoot() {
    // The panel places itself; the class carries the surface and the width.
    this.className = "gf-country-menu";
    return this;
  }

  init(): () => void {
    this.mod = getBaseMod();
    this.stopWaiting = onBaseModLoaded((mod) => {
      this.mod = mod;
      this.requestUpdate();
    });
    this.scenario = isScenarioGame();
    // Clicking a foreign state opens its region panel; the menu follows it to
    // that country's row, so the map and the menu never disagree about who
    // the orders are for.
    const stopFollowingRegions =
      this.eventBus?.on(ShowRegionPanelEvent, (event) => {
        this.followRegion(event.regionNumber);
      }) ?? (() => {});
    this.ready = true;
    return () => {
      stopFollowingRegions();
      this.stopWaiting?.();
      this.stopWaiting = null;
      this.mod = null;
      this.entries = [];
    };
  }

  /**
   * Show the country that holds a clicked state, unless it is the player's
   * own: the Diplomacy drawer with its search narrowed to that country.
   */
  private followRegion(regionNumber: number): void {
    const mod = this.mod;
    const me = this.me();
    if (mod === null || me === null) return;
    const country = mod.world.ownerOf(regionNumber);
    if (country === null) return;
    if (country.code === this.codeOf(me)) return;
    this.open = "diplomacy";
    this.filter = "all";
    this.query = country.name;
  }

  // Gold and troop counts move; a war can start under the open drawer.
  getTickIntervalMs(): number {
    return 500;
  }

  tick(): void {
    if (this.scenario) this.requestUpdate();
  }

  // ── Data ────────────────────────────────────────────────────────────────

  private me(): PlayerView | null {
    return this.game?.myPlayer() ?? null;
  }

  /**
   * The scenario country a player is playing. A player's shown name is not
   * a reliable identity in a scenario game: it can be an anonymized alias
   * ("Anon…") or carry a clan/staff prefix, while the country keeps its own
   * name. So resolve by the engine's real name first, then by the ground:
   * whoever holds a country's capital centroid, and failing that whoever
   * holds most of its states' centroids.
   */
  private countryOf(player: PlayerView) {
    const mod = this.mod;
    if (mod === null) return null;
    const countries = mod.scenario.countries;
    const names = [player.displayName(), player.name(), player.static.name];
    for (const name of names) {
      const byName = countries.find((candidate) => candidate.name === name);
      if (byName !== undefined) return byName;
    }
    const game = this.game;
    if (game === undefined) return null;
    const holdsCentroid = (regionId: string): boolean => {
      const region = mod.regions[mod.world.regionNumber(regionId) - 1];
      if (region === undefined) return false;
      const tile = game.ref(region.centroid.x, region.centroid.y);
      if (!game.isValidRef(tile)) return false;
      const owner = game.owner(tile);
      return owner.isPlayer() && owner.id() === player.id();
    };
    const capital = countries.find((candidate) =>
      holdsCentroid(candidate.capitalRegionId),
    );
    if (capital !== undefined) return capital;
    let best: (typeof countries)[number] | null = null;
    let bestScore = 0;
    for (const candidate of countries) {
      let score = 0;
      for (const id of candidate.ownedRegionIds) {
        if (holdsCentroid(id)) score++;
      }
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
  }

  /** The scenario code of a player's country, or "" if the mod lacks it. */
  private codeOf(player: PlayerView): string {
    return this.countryOf(player)?.code ?? "";
  }

  private tileOf(player: PlayerView): TileRef | null {
    const game = this.game;
    if (game === undefined) return null;
    const at = player.nameLocation();
    if (at === undefined) return null;
    if (!game.isValidCoord(at.x, at.y)) return null;
    const tile = game.ref(at.x, at.y);
    return game.isValidRef(tile) ? tile : null;
  }

  /** Every country's row, rebuilt when the drawer or a tab needs it. */
  private rows(): CountryEntry[] {
    const game = this.game;
    const me = this.me();
    if (game === undefined || me === null) return [];
    const myCountry = this.countryOf(me);
    const mod = this.mod;
    const neighbours = new Set<string>();
    if (mod !== null && myCountry !== null) {
      for (const id of myCountry.ownedRegionIds) {
        const number = mod.world.regionNumber(id);
        if (number === 0) continue;
        const region = mod.regions[number - 1];
        if (region === undefined) continue;
        for (const link of [...region.neighbors, ...region.seaCrossings]) {
          const other = mod.world.ownerOf(mod.world.regionNumber(link));
          if (other !== null && other.code !== myCountry.code) {
            neighbours.add(other.code);
          }
        }
      }
    }
    // War is OpenFront's own: a target is a country being attacked. Either
    // direction counts, so a war declared on me shows as one too.
    const myTargets = new Set(me.targets().map((target) => target.id()));

    const sources: CountrySource[] = game
      .players()
      .filter((player) => player.hasSpawned())
      .map((player) => {
        const country = this.countryOf(player);
        return {
          id: player.id(),
          name: player.displayName(),
          color: country?.color ?? player.territoryColor().toHex(),
          tiles: player.numTilesOwned(),
          me: player.id() === me.id(),
          allied: player.id() === me.id() || me.isAlliedWith(player),
          atWar:
            player.id() !== me.id() &&
            (myTargets.has(player.id()) ||
              player.targets().some((target) => target.id() === me.id())),
          country,
          neighbor:
            country !== null &&
            (neighbours.has(country.code) || player.id() === me.id()),
        };
      });
    return countryEntries(sources);
  }

  /** The player behind a diplomacy row, by id. */
  private playerOf(entry: CountryEntry): PlayerView | null {
    const game = this.game;
    if (game === undefined) return null;
    try {
      return game.player(entry.id);
    } catch {
      return null;
    }
  }

  /** Population of the ground the player holds now, from the mod's regions. */
  private population(): number {
    const mod = this.mod;
    const game = this.game;
    const me = this.me();
    if (mod === null || game === undefined || me === null) return 0;
    const myID = me.id();
    let population = 0;
    for (let number = 1; number <= mod.regions.length; number++) {
      const region = mod.regions[number - 1];
      const tile = game.ref(region.centroid.x, region.centroid.y);
      if (!game.isValidRef(tile)) continue;
      const owner = game.owner(tile);
      if (!owner.isPlayer()) continue;
      if (owner.id() !== myID) continue;
      population += region.basePopulation;
    }
    return population;
  }

  // ── Render: the header ─────────────────────────────────────────────────

  render() {
    if (!this.ready || !this.scenario) return nothing;
    const me = this.me();
    if (me === null) return nothing;
    const country = this.countryOf(me);
    const rows = this.rows();
    this.entries = rows;
    const wars = warsOf(rows);
    // The scenario's own name and colour: the picked country as the picker
    // showed it, not whatever alias the player wears in the stock HUD.
    const color = country?.color ?? me.territoryColor().toHex();
    // The mod's flag stem for the picked country; null keeps the crest
    // tile for a player the mod does not know.
    const flag = flagUrl(country?.flag ?? null);
    const atWar = wars.length > 0;

    return html`
      <div class="gf-hud pointer-events-auto w-[342px]">
        <div class="gf-panel overflow-hidden">
          <!-- The country strip -->
          <div class="flex items-center gap-2.5 px-2.5 py-2">
            <div
              class="relative flex h-11 ${
                flag === null ? "w-11" : "w-[60px]"
              } shrink-0 items-center justify-center overflow-hidden rounded-sm border border-gf-brass-dim/70 shadow-inner"
              style="background: linear-gradient(160deg, ${color} 0%, ${color}bb 55%, #00000066 100%)"
              title=${country?.name ?? me.displayName()}
            >
              ${
                flag === null
                  ? html`<img
                      class="gf-emblem absolute inset-0 h-full w-full object-contain p-0.5"
                      src=${assetUrl("images/grandfront/textures/emblem.png")}
                      alt=""
                      aria-hidden="true"
                    />`
                  : html`<img
                      class="gf-flag absolute inset-0 h-full w-full object-contain p-0.5"
                      src=${flag}
                      alt=""
                      aria-hidden="true"
                    />`
              }
              ${
                this.codeOf(me) === ""
                  ? nothing
                  : html`<span
                      class="absolute right-0 bottom-0 bg-black/70 px-1 text-[8px] font-bold tracking-wider text-gf-brass"
                      >${this.codeOf(me)}</span
                    >`
              }
            </div>
            <div class="min-w-0 flex-1">
              <div
                class="gf-serif truncate text-[14px] font-semibold tracking-wide text-gf-text"
              >
                ${country?.name ?? me.displayName()}
              </div>
              <div class="mt-0.5 flex items-center gap-1.5">
                <span class="gf-chip">${country?.ideology ?? "unaligned"}</span>
                <span
                  class="gf-chip ${atWar ? "gf-chip--war" : "gf-chip--peace"}"
                  title=${atWar ? `${wars.length} wars` : "at peace"}
                  >${atWar ? "at war" : "at peace"}</span
                >
              </div>
            </div>
            <div class="grid shrink-0 grid-cols-2 gap-x-2.5 gap-y-1 text-right">
              ${this.stat("gold", "gold", renderNumber(me.gold()))}
              ${this.stat("manpower", "men", renderNumber(me.troops()))}
              ${this.stat(
                "factory",
                "industry",
                String(me.units(UnitType.Factory).length),
              )}
              ${this.stat("war", "wars", String(wars.length))}
            </div>
          </div>

          <div class="gf-rule mx-2"></div>

          <!-- The seven tabs -->
          <div class="flex items-center gap-1 px-2 py-1.5">
            ${TABS.map(
              (tab) => html`
                <button
                  class="gf-tab ${this.open === tab.id ? "gf-tab--active" : ""}"
                  title=${tab.label}
                  aria-label=${tab.label}
                  @click=${() => this.select(tab.id)}
                >
                  ${icon(tab.icon as IconName, 17)}
                </button>
              `,
            )}
          </div>

          ${this.open === null ? nothing : this.drawer(this.open, rows, wars)}
        </div>
      </div>
    `;
  }

  private select(tab: TabID): void {
    this.open = this.open === tab ? null : tab;
  }

  private stat(glyph: IconName, label: string, value: string) {
    return html`
      <div class="gf-stat items-end">
        <span class="gf-stat-label flex items-center gap-1"
          >${icon(glyph, 10)}${label}</span
        >
        <span class="gf-stat-value">${value}</span>
      </div>
    `;
  }

  // ── Render: the drawer ─────────────────────────────────────────────────

  private drawer(tab: TabID, rows: CountryEntry[], wars: CountryEntry[]) {
    const tabSpec = TABS.find((candidate) => candidate.id === tab);
    const stub = STUBS[tab];
    return html`
      <div class="gf-drawer border-t border-black/60">
        <div class="flex items-center gap-1.5 px-2.5 py-1.5">
          <span class="text-gf-brass"
            >${icon(tabSpec?.icon ?? "politics", 13)}</span
          >
          <span class="gf-title">${tabSpec?.label ?? tab}</span>
          <button
            class="ms-auto text-gf-text-faint hover:text-gf-text"
            title="Close"
            aria-label="Close"
            @click=${() => (this.open = null)}
          >
            ${icon("close", 12)}
          </button>
        </div>
        <div
          class="gf-drawer-body max-h-[min(560px,calc(100vh-260px))] px-2 pb-2"
        >
          ${
            stub !== undefined
              ? this.stubDrawer(stub)
              : tab === "politics"
                ? this.politicsDrawer(rows, wars)
                : this.diplomacyDrawer(rows)
          }
        </div>
      </div>
    `;
  }

  private stubDrawer(stub: { title: string; detail: string }): TemplateResult {
    return html`
      <div class="gf-panel-inset mt-1 px-3 py-3">
        <div class="flex items-center gap-2 text-gf-brass">
          ${icon("focus", 14)}
          <span class="text-[11px] font-semibold uppercase tracking-[0.16em]">
            ${stub.title}
          </span>
        </div>
        <p class="mt-2 text-[11px] leading-relaxed text-gf-text-dim">
          ${stub.detail}
        </p>
        <p
          class="mt-2 text-[10px] uppercase tracking-[0.14em] text-gf-text-faint"
        >
          Not yet built
        </p>
      </div>
    `;
  }

  // ── Politics ───────────────────────────────────────────────────────────

  private politicsDrawer(
    rows: CountryEntry[],
    wars: CountryEntry[],
  ): TemplateResult {
    const me = this.me();
    if (me === null) return html``;
    const country = this.countryOf(me);
    const capital =
      this.mod !== null && country !== null
        ? (this.mod.regions[
            this.mod.world.regionNumber(country.capitalRegionId) - 1
          ]?.name ?? "—")
        : "—";
    const summary = politicsSummary({
      population: this.population(),
      manpower: me.troops(),
      gold: Number(me.gold()),
      factories: me.units(UnitType.Factory).length,
      cities: me.units(UnitType.City).length,
      entries: rows,
    });

    return html`
      <div
        class="gf-panel-inset mt-1 grid grid-cols-2 gap-x-3 gap-y-2 px-3 py-2.5"
      >
        ${this.cell("Population", renderNumber(summary.population))}
        ${this.cell("Manpower", renderNumber(summary.manpower))}
        ${this.cell("Treasury", renderNumber(summary.gold))}
        ${this.cell("Industry", `${summary.factories} factories`)}
        ${this.cell("Cities", String(summary.cities))}
        ${this.cell("Capital", capital)}
      </div>

      <div class="mt-2 flex items-baseline justify-between px-1">
        <span class="gf-title">Wars</span>
        <span class="text-[10px] text-gf-text-faint"
          >${summary.wars} at war · ${summary.allies} allied</span
        >
      </div>
      ${
        wars.length === 0
          ? html`<p class="mt-1 px-1 text-[11px] text-gf-text-dim">
              At peace with the world. Declare war in Diplomacy, or by clicking
              a neighbouring country's ground.
            </p>`
          : html`<div class="mt-1 space-y-0.5">
              ${wars.slice(0, MAX_WAR_ROWS).map((row) => this.warRow(row))}
            </div>`
      }

      <div class="gf-panel-inset mt-2 px-3 py-2">
        <div class="gf-title">Standing</div>
        <p class="mt-1 text-[11px] leading-relaxed text-gf-text-dim">
          ${country?.name ?? me.displayName()} held
          ${country === null ? "—" : `${country.ownedRegionIds.length} states`}
          in 1936. Every border is a state line drawn over the pixel map; the
          ground inside it changes tile by tile.
        </p>
      </div>
    `;
  }

  private warRow(row: CountryEntry): TemplateResult {
    const flag = flagUrl(row.flag);
    return html`
      <div class="gf-row">
        ${
          flag === null
            ? html`<span
                class="h-2.5 w-2.5 shrink-0 rounded-sm border border-black/60"
                style="background-color: ${row.color}"
              ></span>`
            : html`<img
                class="gf-flag h-4 w-6 shrink-0 rounded-[2px] border border-black/60 object-cover"
                src=${flag}
                alt=""
                title=${row.name}
                loading="lazy"
              />`
        }
        <span class="min-w-0 flex-1 truncate text-[11px]">${row.name}</span>
        <span class="text-[10px] tabular-nums text-gf-text-faint"
          >${renderNumber(row.tiles)} tiles</span
        >
        <span class="gf-chip gf-chip--war">${icon("war", 9)} war</span>
      </div>
    `;
  }

  private cell(label: string, value: string) {
    return html`
      <div class="gf-stat">
        <span class="gf-stat-label">${label}</span>
        <span class="gf-stat-value">${value}</span>
      </div>
    `;
  }

  // ── Diplomacy ──────────────────────────────────────────────────────────

  private diplomacyDrawer(rows: CountryEntry[]): TemplateResult {
    const visible = filterDiplomacy(rows, this.filter, this.query);
    const me = this.me();
    return html`
      <div class="mt-1 flex items-center gap-1.5">
        <div class="relative flex-1">
          <span
            class="pointer-events-none absolute top-1/2 left-1.5 -translate-y-1/2 text-gf-text-faint"
            >${icon("search", 11)}</span
          >
          <input
            class="gf-input ps-6"
            type="search"
            placeholder="Search countries…"
            .value=${this.query}
            @input=${(event: Event) => {
              this.query = (event.target as HTMLInputElement).value;
            }}
          />
        </div>
      </div>

      <div class="mt-1.5 flex flex-wrap gap-1">
        ${DIPLOMACY_FILTERS.map(
          (filter) => html`
            <button
              class="gf-btn text-[9px] ${
                this.filter === filter ? "gf-btn--active" : ""
              }"
              @click=${() => (this.filter = filter)}
            >
              ${FILTER_LABELS[filter]}
            </button>
          `,
        )}
        <span class="ms-auto self-center text-[10px] text-gf-text-faint"
          >${visible.length}</span
        >
      </div>

      <div class="mt-1.5 space-y-0.5">
        ${
          visible.length === 0
            ? html`<p class="px-1 py-2 text-[11px] text-gf-text-dim">
                Nothing matches.
              </p>`
            : visible.map((row) => this.countryRow(row, me))
        }
      </div>
    `;
  }

  private countryRow(row: CountryEntry, me: PlayerView | null): TemplateResult {
    const relationChip =
      row.relation === "war"
        ? html`<span class="gf-chip gf-chip--war">war</span>`
        : row.relation === "ally"
          ? html`<span class="gf-chip gf-chip--peace">ally</span>`
          : row.relation === "me"
            ? html`<span class="gf-chip gf-chip--brass">you</span>`
            : nothing;
    const flag = flagUrl(row.flag);
    return html`
      <div class="gf-row">
        ${
          flag === null
            ? html`<span
                class="flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border border-black/60 text-[8px] font-bold text-white/90"
                style="background-color: ${row.color}"
                >${row.code.slice(0, 3)}</span
              >`
            : html`<img
                class="gf-flag h-[18px] w-6 shrink-0 rounded-[2px] border border-black/60 object-cover"
                src=${flag}
                alt=""
                title=${row.name}
                loading="lazy"
              />`
        }
        <span class="min-w-0 flex-1 truncate text-[11px]">${row.name}</span>
        ${relationChip}
        ${
          row.major
            ? html`<span class="gf-chip" title="Major power">major</span>`
            : nothing
        }
        ${
          row.relation === "me" || me === null
            ? nothing
            : html`
                ${
                  row.relation === "war"
                    ? html`<span
                        class="gf-chip gf-chip--war"
                        title="GrandFront has no peace order: a target stays until the war is fought out."
                        >war</span
                      >`
                    : html`<button
                        class="gf-btn gf-btn--war text-[9px]"
                        title="Declare war"
                        @click=${() => this.orderrow(row, "war")}
                      >
                        ${icon("war", 11)}
                      </button>`
                }
                <button
                  class="gf-btn text-[9px]"
                  title=${
                    row.relation === "ally"
                      ? "Break alliance"
                      : "Offer alliance"
                  }
                  @click=${() => this.orderrow(row, "alliance")}
                >
                  ${icon("diplomacy", 11)}
                </button>
              `
        }
      </div>
    `;
  }

  /** One of the three orders, on the tile the target's name is drawn at. */
  private orderrow(row: CountryEntry, order: "war" | "alliance"): void {
    const player = this.playerOf(row);
    if (player === null) return;
    const tile = this.tileOf(player);
    if (tile === null) return;
    if (order === "war") {
      this.eventBus.emit(new DoTargetPlayerEvent(tile, player.id()));
      return;
    }
    this.eventBus.emit(
      row.relation === "ally"
        ? new DoBreakAllianceEvent(tile, player.id())
        : new DoRequestAllianceEvent(tile, player.id()),
    );
  }
}
