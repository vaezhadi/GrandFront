/**
 * DivisionsOverlay — the 1936 map's armies and battles, drawn on the world.
 *
 * Two things live here, both positioned from the camera every frame:
 *
 * - **Division badges.** A clean counter per group: the country's colour, the
 *   template's letter, how many divisions are in the stack, and — when the
 *   fatigue meter has climbed past its first stage — one skull, white, yellow
 *   or red. There are deliberately no organisation or strength bars: the skull
 *   is the whole fatigue readout, and the badge stays a badge.
 * - **Battle bubbles.** A circle on the middle of a contested border with the
 *   player's own side of the score in it, green while their side is winning
 *   and red while it is being pushed back. Clicking one opens the breakdown:
 *   the same modifier list the combat calculation multiplied into the score,
 *   green for what helps, red for what hurts.
 *
 * Left-click a badge to select it (shift-click to add another), right-click
 * the map to send the selected groups there, and the deploy buttons raise a
 * new division from the nearest city of yours.
 */

import type {
  BattleModifier,
  BattleView,
  DivisionView,
  SkullStage,
} from "@openfront/engine-api/game/Divisions";
import { SKULL_STAGE_NAMES } from "@openfront/engine-api/game/Divisions";
import type { TileRef } from "@openfront/engine-api/game/GameMap";
import { UnitType } from "@openfront/engine-api/game/GameTypes";
import { EventBus } from "@openfront/shared/EventBus";
import { LitElement, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import {
  DivisionOrderEvent,
  hasDivisionSelection,
  RecruitDivisionEvent,
  setSelectedDivisions,
} from "../../grandfront/DivisionOrders";
import { CloseViewEvent, ContextMenuEvent } from "../../InputHandler";
import { type BaseMod, onBaseModLoaded } from "../../regions/BaseMod";
import { TransformHandler } from "../../TransformHandler";
import { GameView } from "../../view";
import type { PlayerView } from "../../view/PlayerView";

/** What a badge shows, already projected to the screen. */
interface Badge {
  id: number;
  x: number;
  y: number;
  color: string;
  letter: string;
  count: number;
  skull: SkullStage;
  selected: boolean;
  fat: boolean;
  title: string;
}

interface Bubble {
  id: number;
  x: number;
  y: number;
  /** The watching player's side of the score, 0–100. */
  score: number;
  /** Green while their side is ahead, red while it is being pushed. */
  winning: boolean;
  pushing: boolean;
}

/** More badges than this on screen at once, and the largest stacks win. */
const MAX_BADGES = 260;

/** The one letter that stands for a template on a counter. */
function templateLetter(template: string): string {
  const known: Record<string, string> = {
    infantry: "I",
    armor: "A",
    mountaineer: "M",
  };
  return known[template] ?? template.slice(0, 1).toUpperCase();
}

/** The one icon a tired division wears, whatever its stage. */
const SKULL_GLYPH = "☠";

const SKULL_TONE: Record<SkullStage, string> = {
  0: "",
  1: "text-white",
  2: "text-amber-300",
  3: "text-red-400",
};

@customElement("divisions-overlay")
export class DivisionsOverlay extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;
  public transformHandler: TransformHandler;

  private mod: BaseMod | null = null;
  private stopWaiting: (() => void) | null = null;
  private selected = new Set<number>();
  @state() private badges: Badge[] = [];
  @state() private bubbles: Bubble[] = [];
  @state() private openBattle: number | null = null;

  createRenderRoot() {
    // Full-screen and transparent: only the badges, bubbles and panel take
    // pointer events, so the map underneath keeps its own clicks.
    this.style.position = "fixed";
    this.style.inset = "0";
    this.style.pointerEvents = "none";
    this.style.zIndex = "900";
    return this;
  }

  init(): () => void {
    this.stopWaiting = onBaseModLoaded((mod) => {
      this.mod = mod;
      this.requestUpdate();
    });
    if (this.eventBus !== undefined) {
      this.eventBus.on(ContextMenuEvent, (event) =>
        this.order(event.x, event.y),
      );
      this.eventBus.on(CloseViewEvent, () => this.clear());
    }
    return () => {
      this.stopWaiting?.();
      this.stopWaiting = null;
      this.selected.clear();
      setSelectedDivisions(this.selected);
    };
  }

  // The camera moves every frame, so the overlay does too; 20 Hz is enough for
  // counters that are already gliding with the map.
  getTickIntervalMs(): number {
    return 50;
  }

  tick(): void {
    const game = this.game;
    const transform = this.transformHandler;
    if (game === undefined || transform === undefined) return;
    const me = game.myPlayer();
    const myID = me?.id() ?? null;

    // Badges: the stacks on screen, the largest of them when the whole world
    // is in view.
    const onScreen: Badge[] = [];
    for (const division of game.divisions()) {
      const point = transform.worldToScreenCoordinates(
        game.cell(division.tile),
      );
      if (!this.onScreen(point)) continue;
      const player = this.playerOf(division.owner);
      onScreen.push({
        id: division.id,
        x: point.x,
        y: point.y,
        color: player?.territoryColor().toHex() ?? "#666",
        letter: templateLetter(division.template),
        count: division.count,
        skull: division.skull,
        selected: this.selected.has(division.id),
        fat: division.fatigue > 0,
        title: this.badgeTitle(division, player),
      });
    }
    if (onScreen.length > MAX_BADGES) {
      onScreen.sort((a, b) => b.count - a.count);
      onScreen.length = MAX_BADGES;
    }

    // Bubbles: the battles on screen, with the watching player's side.
    const bubbles: Bubble[] = [];
    for (const battle of game.battles()) {
      const point = transform.worldToScreenCoordinates(game.cell(battle.tile));
      if (!this.onScreen(point)) continue;
      // An onlooker sees the attacker's side of it; a defender sees their own.
      const score =
        battle.defender === myID ? 100 - battle.score : battle.score;
      bubbles.push({
        id: battle.id,
        x: point.x,
        y: point.y,
        score,
        winning: score >= 50,
        pushing: battle.pushing !== "neither",
      });
    }

    if (this.sameBadges(onScreen) && this.sameBubbles(bubbles)) return;
    this.badges = onScreen;
    this.bubbles = bubbles;
    this.requestUpdate();
  }

  /** A player by id, or null when the view has not seen them yet. */
  private playerOf(id: string): PlayerView | null {
    const game = this.game;
    if (game === undefined) return null;
    try {
      return game.player(id);
    } catch {
      return null;
    }
  }

  private badgeTitle(
    division: DivisionView,
    player: PlayerView | null,
  ): string {
    const template =
      this.mod?.templates.find((entry) => entry.id === division.template) ??
      null;
    const skull = SKULL_STAGE_NAMES[division.skull];
    const stamina = `${Math.round(division.fatigue)}/${
      this.mod?.divisions.rules.fatigue.max ?? 100
    } fatigue`;
    return [
      `${player?.displayName() ?? division.owner} — ${division.count} × ${
        template?.name ?? division.template
      }`,
      `${skull} · ${stamina} · ${Math.round(division.strength * 100)}% strength`,
      division.posture === "attack"
        ? "Attacking"
        : division.posture === "move"
          ? "Marching"
          : "Holding",
    ].join("\n");
  }

  private onScreen(point: { x: number; y: number }): boolean {
    return (
      point.x > -40 &&
      point.y > -40 &&
      point.x < window.innerWidth + 40 &&
      point.y < window.innerHeight + 40
    );
  }

  private sameBadges(next: Badge[]): boolean {
    if (next.length !== this.badges.length) return false;
    for (let i = 0; i < next.length; i++) {
      const a = next[i];
      const b = this.badges[i];
      if (
        a.id !== b.id ||
        a.x !== b.x ||
        a.y !== b.y ||
        a.count !== b.count ||
        a.skull !== b.skull ||
        a.selected !== b.selected ||
        a.title !== b.title
      ) {
        return false;
      }
    }
    return true;
  }

  private sameBubbles(next: Bubble[]): boolean {
    if (next.length !== this.bubbles.length) return false;
    for (let i = 0; i < next.length; i++) {
      const a = next[i];
      const b = this.bubbles[i];
      if (
        a.id !== b.id ||
        a.x !== b.x ||
        a.y !== b.y ||
        a.score !== b.score ||
        a.winning !== b.winning ||
        a.pushing !== b.pushing
      ) {
        return false;
      }
    }
    return true;
  }

  // ── Selection and orders ───────────────────────────────────────────────

  private pick(id: number, additive: boolean): void {
    if (additive) {
      if (this.selected.has(id)) this.selected.delete(id);
      else this.selected.add(id);
    } else {
      const only = this.selected.size === 1 && this.selected.has(id);
      this.selected.clear();
      if (!only) this.selected.add(id);
    }
    setSelectedDivisions(this.selected);
    this.requestUpdate();
  }

  private clear(): void {
    if (this.selected.size === 0) return;
    this.selected.clear();
    setSelectedDivisions(this.selected);
    this.requestUpdate();
  }

  /** A right-click while groups are selected is an order for them. */
  private order(screenX: number, screenY: number): void {
    if (!hasDivisionSelection()) return;
    const game = this.game;
    const transform = this.transformHandler;
    if (game === undefined || transform === undefined) return;
    const cell = transform.screenToWorldCoordinates(screenX, screenY);
    if (!game.isValidCoord(cell.x, cell.y)) return;
    const tile = game.ref(cell.x, cell.y);
    this.eventBus.emit(new DivisionOrderEvent([...this.selected], tile));
  }

  /** The city of ours closest to the selection, where a division is raised. */
  private deployTile(): TileRef | null {
    const game = this.game;
    const me = game?.myPlayer() ?? null;
    if (me === null) return null;
    const first = [...this.selected][0];
    const anchor =
      first === undefined
        ? null
        : (game.divisions().find((division) => division.id === first) ?? null);
    const cities = me.units(UnitType.City, UnitType.Port);
    if (cities.length === 0) return null;
    if (anchor === null) return cities[0].tile();
    let best = cities[0];
    let bestDistance = Infinity;
    for (const city of cities) {
      const distance = game.euclideanDistSquared(anchor.tile, city.tile());
      if (distance < bestDistance) {
        best = city;
        bestDistance = distance;
      }
    }
    return best.tile();
  }

  private deploy(template: string): void {
    const tile = this.deployTile();
    if (tile === null) return;
    this.eventBus.emit(new RecruitDivisionEvent(template, tile));
  }

  render() {
    if (this.badges.length === 0 && this.bubbles.length === 0) return html``;
    return html`
      ${this.bubbles.map((bubble) => this.renderBubble(bubble))}
      ${this.badges.map((badge) => this.renderBadge(badge))}
      ${this.renderPanel()} ${this.renderDeploy()}
    `;
  }

  /** A battle bubble: a circle with the watching player's share of the fight. */
  private renderBubble(bubble: Bubble) {
    const tone = bubble.winning
      ? "border-emerald-400/80 bg-emerald-500/85 text-white"
      : "border-red-400/80 bg-red-500/85 text-white";
    const ring = bubble.pushing ? "ring-2 ring-white/60" : "";
    return html`
      <button
        class="hud-panel pointer-events-auto absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-sm font-bold tabular-nums ${tone} ${ring}"
        style="left: ${bubble.x}px; top: ${bubble.y}px"
        title="Battle — click for the breakdown"
        @click=${(event: MouseEvent) => {
          event.stopPropagation();
          this.openBattle = this.openBattle === bubble.id ? null : bubble.id;
        }}
      >
        ${Math.round(bubble.score)}
      </button>
    `;
  }

  /** A clean counter: colour, template letter, count and one skull. */
  private renderBadge(badge: Badge) {
    const ring = badge.selected ? "ring-2 ring-white" : "ring-1 ring-black/50";
    return html`
      <button
        class="hud-panel pointer-events-auto absolute flex h-6 -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-md px-1.5 text-[11px] font-semibold text-white ${ring} ${
          badge.fat ? "opacity-90" : ""
        }"
        style="left: ${badge.x}px; top: ${badge.y}px; background-color: ${badge.color}"
        title=${badge.title}
        @click=${(event: MouseEvent) => {
          event.stopPropagation();
          this.pick(badge.id, event.shiftKey);
        }}
      >
        <span class="tabular-nums opacity-90">${badge.letter}</span>
        <span class="tabular-nums">${badge.count}</span>
        ${
          badge.skull === 0
            ? nothing
            : html`<span class="${SKULL_TONE[badge.skull]} leading-none"
                >${SKULL_GLYPH}</span
              >`
        }
      </button>
    `;
  }

  /** The battle's breakdown: why this side is winning or being pushed back. */
  private renderPanel() {
    const battle = this.battles().find((b) => b.id === this.openBattle);
    if (battle === undefined) return nothing;
    const game = this.game;
    const me = game?.myPlayer() ?? null;
    const mine =
      me === null
        ? "attacker"
        : battle.attacker === me.id()
          ? "attacker"
          : battle.defender === me.id()
            ? "defender"
            : "attacker";
    const other = mine === "attacker" ? "defender" : "attacker";
    const score = mine === "attacker" ? battle.score : 100 - battle.score;
    const name = (id: string) => this.playerOf(id)?.displayName() ?? id;

    const own = battle.modifiers.filter((m) => m.side === mine);
    const theirs = battle.modifiers.filter((m) => m.side === other);
    const goodOwn = own.filter((m) => m.percent > 0);
    const badOwn = own.filter((m) => m.percent < 0);

    return html`
      <div
        class="hud-panel pointer-events-auto absolute top-1/2 right-4 w-72 -translate-y-1/2 overflow-hidden rounded-xl text-white"
      >
        <div class="flex items-start gap-2 px-3 pt-2.5 pb-2">
          <div class="min-w-0 flex-1">
            <div class="text-[10px] uppercase tracking-[0.16em] text-white/50">
              Battle
            </div>
            <div class="truncate text-sm font-semibold">
              ${name(battle.attacker)} vs ${name(battle.defender)}
            </div>
          </div>
          <button
            class="pointer-events-auto rounded px-1.5 text-white/50 hover:text-white"
            title="Close"
            @click=${() => (this.openBattle = null)}
          >
            ✕
          </button>
        </div>
        <div
          class="flex items-baseline gap-2 border-t border-white/10 px-3 py-2"
        >
          <span
            class="text-lg font-bold tabular-nums ${
              score >= 50 ? "text-emerald-300" : "text-red-300"
            }"
            >${Math.round(score)}</span
          >
          <span class="text-xs text-white/60">
            ${
              battle.pushing === "neither"
                ? "the line holds"
                : (battle.pushing === "attacker") === (mine === "attacker")
                  ? "your side is pushing"
                  : "being pushed back"
            }
          </span>
          <span class="ms-auto text-[11px] tabular-nums text-white/50"
            >${battle.tilesTaken} tiles</span
          >
        </div>
        ${this.modifierList("Advantages", goodOwn, "own")}
        ${this.modifierList("Deficits", badOwn, "own")}
        ${this.modifierList(
          `The other side (${name(battle.attacker === mine ? battle.defender : battle.attacker)})`,
          theirs,
          "other",
        )}
      </div>
    `;
  }

  private modifierList(
    title: string,
    modifiers: BattleModifier[],
    tone: "own" | "other",
  ) {
    if (modifiers.length === 0) return nothing;
    return html`
      <div class="border-t border-white/10 px-3 py-2">
        <div class="text-[10px] uppercase tracking-[0.16em] text-white/45">
          ${title}
        </div>
        <ul class="mt-1 space-y-0.5 text-xs">
          ${modifiers.map(
            (modifier) => html`
              <li
                class="flex items-baseline justify-between gap-2 ${
                  tone === "other"
                    ? "text-white/60"
                    : modifier.percent > 0
                      ? "text-emerald-300"
                      : "text-red-300"
                }"
              >
                <span class="truncate">${modifier.label}</span>
                <span class="tabular-nums"
                  >${modifier.percent > 0 ? "+" : ""}${Math.round(
                    modifier.percent * 100,
                  )}%</span
                >
              </li>
            `,
          )}
        </ul>
      </div>
    `;
  }

  private battles(): readonly BattleView[] {
    return this.game?.battles() ?? [];
  }

  /** Raising divisions, and the hint for what a click does with them. */
  private renderDeploy() {
    const templates = this.mod?.templates ?? [];
    if (templates.length === 0) return nothing;
    if ((this.game?.divisions().length ?? 0) === 0) return nothing;
    const picked =
      this.selected.size > 0
        ? `${this.selected.size} selected`
        : "Select divisions, then right-click to order them";
    return html`
      <div
        class="hud-panel pointer-events-auto absolute bottom-4 left-4 flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-[11px] text-white"
      >
        <span class="text-white/60">${picked}</span>
        ${templates.map(
          (template) => html`
            <button
              class="rounded-md bg-white/10 px-2 py-1 font-semibold hover:bg-white/20"
              title="Raise ${template.name} from the nearest city (${template.manpowerCost} men)"
              @click=${() => this.deploy(template.id)}
            >
              ${templateLetter(template.id)} ${template.name}
            </button>
          `,
        )}
        ${
          this.selected.size === 0
            ? nothing
            : html`<button
                class="rounded-md bg-white/5 px-2 py-1 text-white/60 hover:bg-white/10"
                @click=${() => this.clear()}
              >
                Clear
              </button>`
        }
      </div>
    `;
  }
}
