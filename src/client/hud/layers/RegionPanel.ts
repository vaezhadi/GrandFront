/**
 * RegionPanel — what the player clicked: one of the mod's regions, the state
 * metadata the scenario gives it, and who holds its ground in the game.
 *
 * The regions are the 1936 scenario's states, so the panel names the state and
 * its scenario country. The ground itself belongs to whoever the pixel engine
 * says owns it, which at tick 0 is that country and, after a battle, may be
 * someone else.
 *
 * The panel is also the diplomacy: its buttons take the tile the state stands
 * on and ask the game for its owner, then issue the same orders clicking a
 * player's territory does (target them, ally, or break the alliance). That
 * keeps 1936 a normal OpenFront war: attacks are made by clicking, and these
 * orders set who the war is with. A war is shown, not declared off: OpenFront
 * has a target intent and no peace intent, so peace is not offered here.
 *
 * Opened by RegionController's ShowRegionPanelEvent, closed by its close
 * button, Escape (CloseViewEvent) or a click outside every region.
 */

import { renderNumber } from "@openfront/engine-lib/Format";
import { assetUrl } from "@openfront/shared/AssetUrls";
import { EventBus } from "@openfront/shared/EventBus";
import { LitElement, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import {
  ClearRegionSelectionEvent,
  ShowRegionPanelEvent,
} from "../../controllers/RegionController";
import {
  CloseViewEvent,
  DoBreakAllianceEvent,
  DoRequestAllianceEvent,
  DoTargetPlayerEvent,
} from "../../InputHandler";
import {
  type BaseMod,
  getBaseMod,
  onBaseModLoaded,
} from "../../regions/BaseMod";
import { GameView } from "../../view";
import type { PlayerView } from "../../view/PlayerView";
import { icon } from "../grandfront/Icons";

@customElement("region-panel")
export class RegionPanel extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;

  private mod: BaseMod | null = null;
  private stopWaiting: (() => void) | null = null;

  @state() private regionNumber = 0;

  createRenderRoot() {
    // Right-hand side, clear of the top HUD and the bottom control panel.
    this.style.position = "fixed";
    this.style.right = "1rem";
    this.style.top = "50%";
    this.style.transform = "translateY(-50%)";
    this.style.zIndex = "1000";
    return this;
  }

  init(): () => void {
    this.mod = getBaseMod();
    this.stopWaiting = onBaseModLoaded((mod) => {
      this.mod = mod;
      this.requestUpdate();
    });
    this.eventBus.on(ShowRegionPanelEvent, (e) => {
      this.regionNumber = e.regionNumber;
      this.requestUpdate();
    });
    this.eventBus.on(CloseViewEvent, () => this.close());
    return () => {
      this.stopWaiting?.();
      this.stopWaiting = null;
      this.regionNumber = 0;
    };
  }

  // The HUD ticks; the owner of a state changes as the front moves.
  getTickIntervalMs(): number {
    return 500;
  }

  tick(): void {
    if (this.regionNumber !== 0) this.requestUpdate();
  }

  private close(): void {
    if (this.regionNumber === 0) return;
    this.regionNumber = 0;
    this.eventBus.emit(new ClearRegionSelectionEvent());
  }

  /** The player holding the state's ground, from the tile at its middle. */
  private holder(region: { centroid: { x: number; y: number } }): {
    tile: number;
    player: PlayerView | null;
  } {
    const game = this.game;
    if (game === undefined) return { tile: 0, player: null };
    const tile = game.ref(region.centroid.x, region.centroid.y);
    if (!game.isValidRef(tile)) return { tile: 0, player: null };
    const owner = game.owner(tile);
    return { tile, player: owner.isPlayer() ? (owner as PlayerView) : null };
  }

  render() {
    const world = this.mod?.world ?? null;
    const region = world?.region(this.regionNumber) ?? null;
    if (region === null || this.mod === null) return html``;

    const scenarioCountry = world?.ownerOf(this.regionNumber) ?? null;
    const { tile, player } = this.holder(region);
    const me = this.game?.myPlayer() ?? null;
    const mine = player !== null && me !== null && player.id() === me.id();
    const allied = me !== null && player !== null && me.isAlliedWith(player);
    // OpenFront has a "target" intent and no "peace" one, so a war shows as a
    // state here; the buttons are the two orders the engine does have.
    const atWar =
      me !== null &&
      player !== null &&
      (me.targets().some((target) => target.id() === player.id()) ||
        player.targets().some((target) => target.id() === me.id()));
    const isCapital =
      scenarioCountry !== null && scenarioCountry.capitalRegionId === region.id;
    const links = region.neighbors.length + region.seaCrossings.length;
    // The holder's flag, as the game itself resolved it from the mod's
    // flag stem (`nationFlag` → cosmetics). No flag on the holder keeps
    // the territory-colour chip below.
    const holderFlag =
      player !== null && player.cosmetics.flag
        ? assetUrl(player.cosmetics.flag)
        : null;

    return html`
      <div class="gf-panel pointer-events-auto w-68 overflow-hidden">
        <div class="flex items-start gap-2 px-3 pt-2.5 pb-2">
          <div class="min-w-0 flex-1">
            <div class="gf-title">State</div>
            <div class="truncate text-[15px] font-semibold leading-tight">
              ${region.name}
            </div>
          </div>
          <button
            class="pointer-events-auto -mr-1 p-1 text-gf-text-faint hover:text-gf-text"
            title="Close"
            aria-label="Close"
            @click=${() => this.close()}
          >
            ${icon("close", 12)}
          </button>
        </div>

        <div class="gf-rule mx-3"></div>

        <div class="flex items-center gap-2 px-3 py-2">
          ${
            holderFlag === null
              ? html`<span
                  class="size-3 shrink-0 rounded-[2px] border border-black/60"
                  style="background-color: ${
                    player !== null
                      ? player.territoryColor().toHex()
                      : (scenarioCountry?.color ?? "#666")
                  }"
                ></span>`
              : html`<img
                  class="gf-flag h-4 w-6 shrink-0 rounded-[2px] border border-black/60 object-cover"
                  src=${holderFlag}
                  alt=""
                  title=${player?.displayName() ?? ""}
                  loading="lazy"
                />`
          }
          <span class="min-w-0 flex-1 truncate text-[13px] font-medium">
            ${player?.displayName() ?? "Unclaimed"}
          </span>
          ${
            scenarioCountry === null
              ? nothing
              : html`<span class="gf-chip">${scenarioCountry.code}</span>`
          }
        </div>

        <dl class="grid grid-cols-2 gap-x-3 gap-y-1.5 px-3 text-xs">
          ${this.row("Capital", isCapital ? "yes" : "no")}
          ${this.row("Continent", region.continent.replace(/_/g, " "))}
          ${this.row("Terrain", region.terrain)}
          ${this.row("Tiles", renderNumber(region.tileCount))}
          ${this.row("Population", renderNumber(region.basePopulation))}
          ${this.row("Borders", String(links))}
        </dl>

        ${this.renderDiplomacy(tile, player, mine, allied, atWar)}

        <div
          class="border-t border-black/50 px-3 pb-2.5 pt-1.5 text-[10px] leading-tight text-gf-text-faint"
        >
          The state's borders are the scenario's; the ground inside them is
          taken tile by tile.
        </div>
      </div>
    `;
  }

  /** What the player can do about whoever holds the state. */
  private renderDiplomacy(
    tile: number,
    player: PlayerView | null,
    mine: boolean,
    allied: boolean,
    atWar: boolean,
  ) {
    if (player === null || tile === 0) return nothing;
    if (mine) {
      return html`
        <div
          class="border-t border-black/50 px-3 py-2 text-[11px] text-gf-text-dim"
        >
          Your own ground.
        </div>
      `;
    }
    return html`
      <div class="flex flex-col gap-1.5 border-t border-black/50 px-3 py-2">
        ${
          atWar
            ? html`<div
                class="gf-chip gf-chip--war w-full justify-center py-1"
                title="GrandFront has no peace order: a target stays until the war is fought out."
              >
                ${icon("war", 11)} At War
              </div>`
            : html`<button
                class="gf-btn gf-btn--war pointer-events-auto w-full"
                @click=${() =>
                  this.order(new DoTargetPlayerEvent(tile, player.id()))}
              >
                ${icon("war", 12)} Declare War
              </button>`
        }
        <button
          class="gf-btn pointer-events-auto w-full"
          @click=${() =>
            this.order(
              allied
                ? new DoBreakAllianceEvent(tile, player.id())
                : new DoRequestAllianceEvent(tile, player.id()),
            )}
        >
          ${icon(allied ? "peace" : "diplomacy", 12)}
          ${allied ? "Break Alliance" : "Offer Alliance"}
        </button>
      </div>
    `;
  }

  private order(
    event: DoTargetPlayerEvent | DoRequestAllianceEvent | DoBreakAllianceEvent,
  ): void {
    this.eventBus.emit(event);
  }

  private row(label: string, value: string) {
    return html`
      <div class="flex flex-col">
        <dt class="gf-stat-label">${label}</dt>
        <dd class="truncate capitalize text-gf-text">${value}</dd>
      </div>
    `;
  }
}
