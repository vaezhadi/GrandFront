/**
 * DivisionExecution — the 1936 scenario's land war.
 *
 * The pixel engine owns every tile; this execution owns which tiles a division
 * takes next. Once a tick it:
 *
 * 1. marches groups that were given a destination;
 * 2. finds the fronts: each pair of countries whose ground touches, and each
 *    offensive a player has ordered onto ground that does not;
 * 3. puts the divisions standing near a front into it;
 * 4. scores each front with the mod's HOI4-style calculation
 *    (`divisions/Combat.ts`) over templates, ground, support, flanking and the
 *    skull ladder;
 * 5. moves the line: the winner takes tiles one at a time, through the same
 *    `conquer` a player's attack takes them with, so territory stays pixel by
 *    pixel and the renderer sees ordinary tile updates;
 * 6. ages fatigue (`divisions/Fatigue.ts`): fighting, mountains, losing and a
 *    thin line all burn a division out; rest clears it.
 *
 * A player's order is the only thing that starts an offensive — a group holds
 * by default. AI countries attack once they have `aiAttackSuperiority` times
 * the enemy in front of them, so a 1936 world is not a frozen one.
 *
 * Every number here comes from the mod's `rules`; the engine has no combat
 * constants of its own.
 */

import type {
  BattleView,
  DivisionPosture,
  DivisionView,
  SkullStage,
} from "@openfront/engine-api/game/Divisions";
import { skullStageOf } from "@openfront/engine-api/game/Divisions";
import type { TileRef } from "@openfront/engine-api/game/GameMap";
import { PlayerType, UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  GameUpdateType,
  type DivisionUpdate,
} from "@openfront/engine-api/game/GameUpdates";
import type { ScenarioDivisionRules } from "@openfront/engine-api/game/ScenarioStart";
import {
  CombatRulesSchema,
  type CombatRules,
  type DivisionTemplate,
  DivisionTemplateSchema,
} from "@openfront/engine-api/regions/RegionSchemas";
import { z } from "zod";
import { Execution, Game, Player } from "../game/Game";
import { execSnapshotType } from "../snapshot/ExecutionSnapshot";
import type {
  ExecRecord,
  SnapshotReader,
  SnapshotWriter,
} from "../snapshot/SnapshotContext";
import { CombatGroup, CombatSide, resolveCombat } from "./Combat";
import { CombatTerrain, fatigueOverTick, isCombatTerrain } from "./Fatigue";

/** A stack of divisions of one template under one flag. */
interface DivisionGroup {
  id: number;
  /** The owner, as the engine's small id (snapshots store players that way). */
  owner: number;
  templateID: string;
  count: number;
  tile: TileRef;
  /** 0–`rules.fatigue.max`. */
  fatigue: number;
  /** 0–1: the share of a full complement of men it still has. */
  strength: number;
  posture: DivisionPosture;
  target: TileRef | null;
}

/** Two countries whose ground touches, or an offensive ordered at one. */
interface Front {
  id: number;
  /** Small ids, `a < b`. */
  a: number;
  b: number;
  /** The middle of the contested ground, where the battle bubble sits. */
  centre: TileRef;
}

/** What a group's front costs it this tick, for the fatigue step. */
interface FrontLoad {
  ownDivisions: number;
  enemyDivisions: number;
  losing: boolean;
}

export class DivisionExecution implements Execution {
  private mg!: Game;
  private active = true;
  private groups: DivisionGroup[] = [];
  private battles: BattleView[] = [];
  private nextGroupID = 1;
  private nextFrontID = 1;
  // A restored instance is a bare prototype shell: nothing here may rely on a
  // field initializer having run, so both are set up in `restoreSnapshot`.
  private templates = new Map<string, DivisionTemplate>();
  private rules!: CombatRules;
  /** Rebuilt every `frontRefreshTicks`; the map's ground, not the save's. */
  private frontTicks = -1;

  constructor(divisionRules: ScenarioDivisionRules) {
    for (const template of divisionRules.templates) {
      this.templates.set(template.id, template);
    }
    this.rules = divisionRules.rules;
  }

  init(mg: Game, _ticks: number): void {
    this.mg = mg;
  }

  isActive(): boolean {
    return this.active;
  }

  activeDuringSpawnPhase(): boolean {
    return false;
  }

  /** The scenario's starting army: a country's divisions, standing on tiles. */
  seed(
    game: Game,
    player: Player,
    divisions: { template: string; count: number; tile: TileRef }[],
  ): void {
    const map = game.map();
    for (const division of divisions) {
      if (!this.templates.has(division.template)) continue;
      if (division.count <= 0) continue;
      if (!map.isValidRef(division.tile)) continue;
      // An army stands on ground, never on a lake or a cliff.
      if (!map.isLand(division.tile) || map.isImpassable(division.tile)) {
        continue;
      }
      this.groups.push({
        id: this.nextGroupID++,
        owner: player.smallID(),
        templateID: division.template,
        count: division.count,
        tile: division.tile,
        fatigue: 0,
        strength: 1,
        posture: "hold",
        target: null,
      });
    }
  }

  // ── Orders ─────────────────────────────────────────────────────────────

  /**
   * Sends groups to a tile. Ground of a country the player is not friendly
   * with is an offensive: the group marches on it and, once it is there, the
   * front it opens starts pushing pixels.
   */
  order(player: Player, divisionIDs: readonly number[], tile: TileRef): void {
    if (!this.mg.map().isValidRef(tile)) return;
    const owner = this.mg.owner(tile);
    const hostile = owner.isPlayer() && !(owner as Player).isFriendly(player);
    for (const id of divisionIDs) {
      const group = this.groups.find((g) => g.id === id);
      if (group === undefined || group.owner !== player.smallID()) continue;
      group.target = tile;
      group.posture = hostile ? "attack" : "move";
    }
  }

  /**
   * Raises a division of a template at a tile: the country pays the template's
   * manpower, and the ground has to be its own and within reach of one of its
   * cities — an army is raised in a city, not in a field.
   */
  recruit(player: Player, templateID: string, tile: TileRef): boolean {
    const template = this.templates.get(templateID);
    if (template === undefined) return false;
    const map = this.mg.map();
    if (!map.isValidRef(tile)) return false;
    if (this.mg.owner(tile) !== player) return false;
    if (!map.isLand(tile) || map.isImpassable(tile)) return false;
    const reach = this.rules.push.citySupportRadius;
    const city = this.mg.hasUnitNearby(tile, reach, UnitType.City, player.id());
    if (!city) return false;
    if (player.troops() < template.manpowerCost) return false;
    player.removeTroops(template.manpowerCost);
    this.groups.push({
      id: this.nextGroupID++,
      owner: player.smallID(),
      templateID,
      count: 1,
      tile,
      fatigue: 0,
      strength: 1,
      posture: "hold",
      target: null,
    });
    return true;
  }

  // ── The tick ───────────────────────────────────────────────────────────

  tick(ticks: number): void {
    if (!this.active || this.groups.length === 0) return;

    for (const group of this.groups) this.march(group);

    const engaged = new Map<number, FrontLoad>();
    const strengthLoss = new Map<number, number>();
    const battles: BattleView[] = [];

    for (const front of this.fronts(ticks)) {
      const battle = this.fightFront(front, engaged, strengthLoss);
      if (battle !== null) battles.push(battle);
    }

    this.applyLosses(strengthLoss);
    this.ageFatigue(engaged);
    this.groups = this.groups.filter((group) => group.count > 0);
    this.battles = battles;

    const update: DivisionUpdate = {
      type: GameUpdateType.Division,
      divisions: this.groups.map((group) => this.view(group)),
      battles,
    };
    this.mg.addUpdate(update);
  }

  /** A group ordered somewhere walks there, one ground step at a time. */
  private march(group: DivisionGroup): void {
    const target = group.target;
    if (target === null || group.posture === "attack") return;
    const map = this.mg.map();
    const speed = this.marchSpeed(group);
    for (let step = 0; step < speed; step++) {
      if (group.tile === target) break;
      const hereX = map.x(group.tile);
      const hereY = map.y(group.tile);
      const dx = Math.sign(map.x(target) - hereX);
      const dy = Math.sign(map.y(target) - hereY);
      // Across first, then along: a group does not zig-zag over ground it was
      // not sent to.
      let moved = false;
      for (const [ox, oy] of [
        [dx, dy],
        [dx, 0],
        [0, dy],
      ] as const) {
        if (ox === 0 && oy === 0) continue;
        const x = hereX + ox;
        const y = hereY + oy;
        if (!map.isValidCoord(x, y)) continue;
        const next = map.ref(x, y);
        if (!map.isLand(next) || map.isImpassable(next)) continue;
        const owner = this.mg.owner(next);
        if (owner.isPlayer() && (owner as Player).smallID() !== group.owner) {
          continue;
        }
        group.tile = next;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    if (group.tile === target) {
      group.posture = "hold";
      group.target = null;
    }
  }

  private marchSpeed(group: DivisionGroup): number {
    const template = this.templates.get(group.templateID);
    const speed = template?.speed ?? 4;
    return (
      Math.max(1, Math.round(speed / 4)) * this.rules.push.moveTilesPerTick
    );
  }

  // ── Fronts ─────────────────────────────────────────────────────────────

  /**
   * The fronts this tick: each country with an army paired with every country
   * its ground touches, plus every offensive ordered at a country's ground.
   * Kept for `frontRefreshTicks` between scans — a border does not change much
   * from tick to tick, and this scan is the expensive part.
   */
  private fronts(ticks: number): Front[] {
    const stale = ticks - this.frontTicks >= this.rules.push.frontRefreshTicks;
    if (!stale && this.cachedFronts !== null) return this.cachedFronts;

    const found = new Map<string, Front>();
    const owners = new Set<number>();
    for (const group of this.groups) owners.add(group.owner);

    const frontFor = (x: number, y: number): Front => {
      const a = Math.min(x, y);
      const b = Math.max(x, y);
      const key = `${a}:${b}`;
      const existing = found.get(key);
      if (existing !== undefined) return existing;
      const centre = this.borderCentre(a, b);
      const front: Front = { id: -1, a, b, centre: centre ?? 0 };
      found.set(key, front);
      return front;
    };

    const map = this.mg.map();
    const neighbours: TileRef[] = [0, 0, 0, 0];
    for (const smallID of owners) {
      const self = this.mg.playerBySmallID(smallID);
      if (!self.isPlayer()) continue;
      for (const tile of (self as Player).borderTiles()) {
        const count = map.neighbors4(tile, neighbours);
        for (let i = 0; i < count; i++) {
          const other = this.mg.owner(neighbours[i]);
          if (!other.isPlayer()) continue;
          const otherSmallID = (other as Player).smallID();
          if (otherSmallID === smallID) continue;
          if (!(other as Player).isAlive()) continue;
          frontFor(smallID, otherSmallID);
        }
      }
    }
    // An order to take ground that is not ours opens a front with whoever
    // holds it, land border or not — that is how a landing happens.
    for (const group of this.groups) {
      if (group.posture !== "attack" || group.target === null) continue;
      const owner = this.mg.owner(group.target);
      if (!owner.isPlayer()) continue;
      const otherSmallID = (owner as Player).smallID();
      if (otherSmallID === group.owner) continue;
      const front = frontFor(group.owner, otherSmallID);
      if (front.centre === 0) front.centre = group.target;
    }

    const fronts: Front[] = [];
    for (const front of found.values()) {
      if (front.centre === 0) continue;
      front.id = this.nextFrontID++;
      fronts.push(front);
    }
    this.cachedFronts = fronts;
    this.frontTicks = ticks;
    return fronts;
  }

  private cachedFronts: Front[] | null = null;

  /**
   * The middle of two countries' shared border: the average of the boundary
   * tiles, snapped to a tile that is one of them, so the bubble sits on the
   * border rather than near it.
   */
  private borderCentre(a: number, b: number): TileRef | null {
    const map = this.mg.map();
    const aPlayer = this.mg.playerBySmallID(a);
    const bPlayer = this.mg.playerBySmallID(b);
    if (!aPlayer.isPlayer() || !bPlayer.isPlayer()) return null;
    const neighbours: TileRef[] = [0, 0, 0, 0];
    let sx = 0;
    let sy = 0;
    let n = 0;
    let sample: TileRef | null = null;
    for (const tile of (aPlayer as Player).borderTiles()) {
      const count = map.neighbors4(tile, neighbours);
      let touches = false;
      for (let i = 0; i < count; i++) {
        const other = this.mg.owner(neighbours[i]);
        if (other === bPlayer) touches = true;
      }
      if (!touches) continue;
      sx += map.x(tile);
      sy += map.y(tile);
      n++;
      sample = tile;
    }
    if (n === 0 || sample === null) return null;
    const x = Math.round(sx / n);
    const y = Math.round(sy / n);
    if (!map.isValidCoord(x, y)) return sample;
    return map.ref(x, y);
  }

  // ── A front's battle ───────────────────────────────────────────────────

  private fightFront(
    front: Front,
    engaged: Map<number, FrontLoad>,
    strengthLoss: Map<number, number>,
  ): BattleView | null {
    const aPlayer = this.mg.playerBySmallID(front.a);
    const bPlayer = this.mg.playerBySmallID(front.b);
    if (!aPlayer.isPlayer() || !bPlayer.isPlayer()) return null;
    const a = aPlayer as Player;
    const b = bPlayer as Player;
    if (!a.isAlive() || !b.isAlive() || a.isFriendly(b)) return null;

    const aGroups = this.groupsNear(front.a, front.centre);
    const bGroups = this.groupsNear(front.b, front.centre);
    if (aGroups.length === 0 && bGroups.length === 0) return null;

    const aAttacks = this.wantsAttack(a, aGroups, bGroups, front);
    const bAttacks = this.wantsAttack(b, bGroups, aGroups, front);
    if (!aAttacks && !bAttacks) return null;

    const attackerIsA = aAttacks && !bAttacks;
    const attacker = attackerIsA ? a : b;
    const defender = attackerIsA ? b : a;
    const attackerGroups = attackerIsA ? aGroups : bGroups;
    const defenderGroups = attackerIsA ? bGroups : aGroups;

    const terrain = this.terrainOf(front.centre);
    const outcome = resolveCombat({
      rules: this.rules,
      terrain,
      attacker: this.combatSide(attackerGroups, attacker, front, terrain),
      defender: this.combatSide(defenderGroups, defender, front, terrain),
    });

    let tilesTaken = 0;
    if (outcome.pushing === "attacker") {
      tilesTaken = this.pushLine(
        attacker,
        defender,
        front.centre,
        outcome.tilesPerTick,
      );
    } else if (outcome.pushing === "defender") {
      tilesTaken = this.pushLine(
        defender,
        attacker,
        front.centre,
        outcome.tilesPerTick,
      );
    }

    const total = outcome.attackerPower + outcome.defenderPower;
    const share = this.rules.push.attritionPerTick;
    const attackerLoss =
      total > 0 ? share * (outcome.defenderPower / total) : 0;
    const defenderLoss =
      total > 0 ? share * (outcome.attackerPower / total) : 0;

    const load = (losing: boolean): FrontLoad => ({
      ownDivisions: 0,
      enemyDivisions: 0,
      losing,
    });
    const attackerLoad = load(outcome.pushing === "defender");
    const defenderLoad = load(outcome.pushing === "attacker");
    for (const group of attackerGroups) {
      engaged.set(group.id, attackerLoad);
      strengthLoss.set(
        group.id,
        (strengthLoss.get(group.id) ?? 0) + attackerLoss,
      );
    }
    for (const group of defenderGroups) {
      engaged.set(group.id, defenderLoad);
      strengthLoss.set(
        group.id,
        (strengthLoss.get(group.id) ?? 0) + defenderLoss,
      );
    }
    attackerLoad.ownDivisions = countDivisions(attackerGroups);
    attackerLoad.enemyDivisions = countDivisions(defenderGroups);
    defenderLoad.ownDivisions = attackerLoad.enemyDivisions;
    defenderLoad.enemyDivisions = attackerLoad.ownDivisions;

    return {
      id: front.id,
      tile: front.centre,
      attacker: attacker.id(),
      defender: defender.id(),
      score: outcome.score,
      pushing: outcome.pushing,
      attackerDivisions: outcome.attackerDivisions,
      defenderDivisions: outcome.defenderDivisions,
      tilesTaken,
      modifiers: outcome.modifiers,
    };
  }

  /**
   * Whether a country pushes this front. A human's army only attacks where it
   * was sent; an AI's attacks once it has the numbers, so the world moves on
   * its own.
   */
  private wantsAttack(
    player: Player,
    own: DivisionGroup[],
    enemy: DivisionGroup[],
    front: Front,
  ): boolean {
    if (own.length === 0) return false;
    const ordered = own.some(
      (group) =>
        group.posture === "attack" &&
        group.target !== null &&
        this.mg.owner(group.target) !== undefined &&
        this.mg.owner(group.target).isPlayer() &&
        (this.mg.owner(group.target) as Player).smallID() ===
          (player.smallID() === front.a ? front.b : front.a),
    );
    if (ordered) return true;
    if (player.type() === PlayerType.Human) return false;
    const ownCount = countDivisions(own);
    const enemyCount = countDivisions(enemy);
    if (enemyCount === 0) return false;
    return ownCount >= enemyCount * this.rules.push.aiAttackSuperiority;
  }

  /**
   * Takes up to `limit` of the defender's tiles that touch the attacker's own
   * ground near the front, one `conquer` at a time. With no shared ground the
   * attacker lands: the front's own tile is the beachhead.
   */
  private pushLine(
    attacker: Player,
    defender: Player,
    anchor: TileRef,
    limit: number,
  ): number {
    if (limit <= 0 || anchor === 0) return 0;
    const map = this.mg.map();
    const ground = this.ownGroundNear(attacker, anchor);
    const neighbours: TileRef[] = [0, 0, 0, 0];
    const candidates = new Map<TileRef, number>();
    for (const tile of ground) {
      const count = map.neighbors4(tile, neighbours);
      for (let i = 0; i < count; i++) {
        const next = neighbours[i];
        if (this.mg.owner(next) !== defender) continue;
        if (!map.isLand(next) || map.isImpassable(next)) continue;
        candidates.set(next, map.euclideanDistSquared(next, anchor));
      }
    }
    // Closest to the front first, then by tile, so a push replays identically.
    const ordered = [...candidates.entries()]
      .sort((x, y) => x[1] - y[1] || x[0] - y[0])
      .map(([tile]) => tile);

    let taken = 0;
    if (ordered.length === 0) {
      if (this.mg.owner(anchor) !== defender) return 0;
      if (!map.isLand(anchor) || map.isImpassable(anchor)) return 0;
      attacker.conquer(anchor);
      return 1;
    }
    for (const tile of ordered) {
      if (taken >= limit) break;
      if (this.mg.owner(tile) !== defender) continue;
      attacker.conquer(tile);
      taken++;
    }
    return taken;
  }

  /** The player's own ground within the front radius of a tile. */
  private ownGroundNear(player: Player, anchor: TileRef): TileRef[] {
    const map = this.mg.map();
    const radius = Math.min(this.rules.push.frontRadius, 48);
    const x0 = map.x(anchor);
    const y0 = map.y(anchor);
    const tiles: TileRef[] = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (!map.isValidCoord(x, y)) continue;
        const tile = map.ref(x, y);
        if (this.mg.owner(tile) === player) tiles.push(tile);
      }
    }
    return tiles;
  }

  private groupsNear(smallID: number, centre: TileRef): DivisionGroup[] {
    const map = this.mg.map();
    const radius = this.rules.push.frontRadius;
    return this.groups.filter(
      (group) =>
        group.owner === smallID &&
        map.euclideanDistSquared(group.tile, centre) <= radius * radius,
    );
  }

  // ── Sides ──────────────────────────────────────────────────────────────

  private combatSide(
    groups: DivisionGroup[],
    player: Player,
    front: Front,
    terrain: CombatTerrain,
  ): CombatSide {
    const combatGroups: CombatGroup[] = groups.map((group) => {
      const template = this.templates.get(group.templateID);
      return {
        templateID: group.templateID,
        count: group.count,
        softAttack: template?.softAttack ?? 1,
        defense: template?.defense ?? 1,
        strength: group.strength,
        fatigue: group.fatigue,
        skull: this.skullOf(group),
        terrainModifier: template?.terrainModifiers[terrain] ?? 1,
      };
    });
    const push = this.rules.push;
    return {
      groups: combatGroups,
      cities: this.supportNear(player, front.centre, push.citySupportRadius, [
        UnitType.City,
        UnitType.Port,
      ]),
      factories: this.supportNear(
        player,
        front.centre,
        push.factorySupportRadius,
        [UnitType.Factory],
      ),
      directions: this.directionsOf(player, front.centre),
      seaCrossing: this.isSeaCrossing(groups, front),
    };
  }

  private supportNear(
    player: Player,
    tile: TileRef,
    radius: number,
    types: readonly UnitType[],
  ): number {
    if (radius <= 0 || !this.mg.map().isValidRef(tile)) return 0;
    const id = player.id();
    return this.mg.nearbyUnits(tile, radius, types, ({ unit }) => {
      return unit.owner().id() === id;
    }).length;
  }

  /**
   * How many axes an attack has: the quadrants around the front in which the
   * attacker already holds ground. Two or more is a flank, and the rules pay a
   * bonus for each extra one.
   */
  private directionsOf(player: Player, anchor: TileRef): number {
    const map = this.mg.map();
    const radius = Math.min(this.rules.push.frontRadius, 32);
    const x0 = map.x(anchor);
    const y0 = map.y(anchor);
    const quadrants = new Set<number>();
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const x = x0 + dx;
        const y = y0 + dy;
        if (!map.isValidCoord(x, y)) continue;
        if (this.mg.owner(map.ref(x, y)) !== player) continue;
        quadrants.add((dx < 0 ? 0 : 1) + (dy < 0 ? 0 : 2));
        if (quadrants.size >= this.rules.push.maxDirections) {
          return quadrants.size;
        }
      }
    }
    return Math.max(1, quadrants.size);
  }

  /** An attack whose groups stand across water from the front is a landing. */
  private isSeaCrossing(groups: DivisionGroup[], front: Front): boolean {
    if (groups.length === 0) return false;
    const map = this.mg.map();
    // The group stands on its own ground; if none of it touches the front's
    // ground, the attack came over water.
    for (const group of groups) {
      if (map.euclideanDistSquared(group.tile, front.centre) < 4) return false;
    }
    return !this.ownGroundNear(
      this.mg.playerBySmallID(groups[0].owner) as Player,
      front.centre,
    ).some((tile) => map.euclideanDistSquared(tile, front.centre) < 4);
  }

  private terrainOf(tile: TileRef): CombatTerrain {
    const map = this.mg.map();
    if (!map.isValidRef(tile)) return "plains";
    const name = map.terrainType(tile).toString();
    const lower = name.charAt(0).toLowerCase() + name.slice(1);
    return isCombatTerrain(lower) ? lower : "plains";
  }

  private skullOf(group: DivisionGroup): SkullStage {
    return skullStageOf(group.fatigue, this.rules.fatigue);
  }

  // ── Fatigue, losses, recovery ──────────────────────────────────────────

  private ageFatigue(engaged: Map<number, FrontLoad>): void {
    const rules = this.rules.fatigue;
    for (const group of this.groups) {
      const load = engaged.get(group.id);
      group.fatigue = fatigueOverTick(
        group.fatigue,
        rules,
        this.terrainOf(group.tile),
        {
          ownDivisions: load?.ownDivisions ?? 0,
          enemyDivisions: load?.enemyDivisions ?? 0,
          losing: load?.losing ?? false,
          inBattle: load !== undefined,
        },
      );
      if (load === undefined) {
        group.strength = Math.min(
          1,
          group.strength + this.rules.push.strengthRecoveryPerTick,
        );
      }
    }
  }

  private applyLosses(strengthLoss: Map<number, number>): void {
    for (const group of this.groups) {
      const loss = strengthLoss.get(group.id);
      if (loss === undefined) continue;
      group.strength -= loss;
      while (group.strength <= 0 && group.count > 0) {
        group.count--;
        group.strength += 1;
      }
      if (group.count <= 0) group.strength = 0;
    }
  }

  // ── Views ──────────────────────────────────────────────────────────────

  private view(group: DivisionGroup): DivisionView {
    const player = this.mg.playerBySmallID(group.owner);
    return {
      id: group.id,
      owner: player.isPlayer() ? (player as Player).id() : "",
      template: group.templateID,
      count: group.count,
      tile: group.tile,
      fatigue: group.fatigue,
      skull: this.skullOf(group),
      posture: group.posture,
      target: group.target,
      strength: group.strength,
    };
  }

  /** The battles of the tick that just ran, for a caller that asks. */
  battlesThisTick(): readonly BattleView[] {
    return this.battles;
  }

  // ── Snapshot ───────────────────────────────────────────────────────────

  snapshot(w: SnapshotWriter): ExecRecord {
    return DivisionExecutionSnapshot.write({
      // The save is self-contained: a restored game is handed these bytes and
      // nothing else, so the mod's templates and rules ride with its armies.
      templates: [...this.templates.values()],
      rules: this.rules,
      active: this.active,
      initialized: this.mg !== undefined,
      nextGroupID: this.nextGroupID,
      nextFrontID: this.nextFrontID,
      groups: this.groups.map((group) => ({ ...group })),
      battles: this.battles.map((battle) => ({ ...battle })),
    });
  }

  restoreSnapshot(s: DivisionState, r: SnapshotReader): void {
    this.templates = new Map();
    for (const template of s.templates) {
      this.templates.set(template.id, template);
    }
    this.rules = s.rules;
    this.active = s.active;
    if (s.initialized) this.mg = r.game;
    this.nextGroupID = s.nextGroupID;
    this.nextFrontID = s.nextFrontID;
    this.groups = s.groups.map((group) => ({ ...group }));
    this.battles = s.battles.map((battle) => ({ ...battle }));
    // Fronts are the map's, not the save's: the next tick rebuilds them.
    this.cachedFronts = null;
    this.frontTicks = -1;
  }
}

function countDivisions(groups: DivisionGroup[]): number {
  let total = 0;
  for (const group of groups) total += group.count;
  return total;
}

const DivisionGroupSchema = z.object({
  id: z.number().int().nonnegative(),
  owner: z.number().int().nonnegative(),
  templateID: z.string().min(1).max(32),
  count: z.number().int().nonnegative(),
  tile: z.number().int().nonnegative(),
  fatigue: z.number().min(0),
  strength: z.number().min(0).max(1),
  posture: z.enum(["hold", "attack", "move"]),
  target: z.number().int().nonnegative().nullable(),
});

const BattleModifierSchema = z.object({
  side: z.enum(["attacker", "defender"]),
  label: z.string(),
  percent: z.number(),
});

const BattleViewSchema = z.object({
  id: z.number().int().nonnegative(),
  tile: z.number().int().nonnegative(),
  attacker: z.string(),
  defender: z.string(),
  score: z.number(),
  pushing: z.enum(["attacker", "defender", "neither"]),
  attackerDivisions: z.number().int().nonnegative(),
  defenderDivisions: z.number().int().nonnegative(),
  modifiers: z.array(BattleModifierSchema),
  tilesTaken: z.number().int().nonnegative(),
});

const DivisionStateSchema = z.object({
  templates: z.array(DivisionTemplateSchema).min(1).max(64),
  rules: CombatRulesSchema,
  active: z.boolean(),
  initialized: z.boolean(),
  nextGroupID: z.number().int().nonnegative(),
  nextFrontID: z.number().int().nonnegative(),
  groups: z.array(DivisionGroupSchema),
  battles: z.array(BattleViewSchema),
});
type DivisionState = z.infer<typeof DivisionStateSchema>;

export const DivisionExecutionSnapshot = execSnapshotType({
  name: "Division",
  version: 1,
  schema: DivisionStateSchema,
  cls: () => DivisionExecution,
});
