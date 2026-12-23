/**
 * WorldClockBar — the scenario's date and time, in the top-right HUD column
 * (above the menu buttons, clear of the player card in the centre).
 *
 * The game's tick count is mapped one-to-one onto the mod's world clock, so a
 * scenario that starts in 1936 shows 1936: advancing the clock is the
 * scenario's job (`scenario.ticksPerDay`), not this component's.
 *
 * It is also the clock's controls, because the simulation's speed is otherwise
 * a keyboard control with no readout in a singleplayer game: a pause button
 * (Space's own event) and two speed steps (`,` and `.`), with four pips showing
 * which of the four speeds is running. The stock right sidebar's settings,
 * fullscreen and exit buttons live here too: in a scenario game this bar is
 * the only top-right widget (see the `body.gf-1936` rules in grandfront.css).
 */

import {
  formatWorldDate,
  formatWorldHour,
} from "@openfront/engine-lib/regions/WorldClock";
import { EventBus } from "@openfront/shared/EventBus";
import { LitElement, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { isDesktopShell } from "../../DesktopShell";
import { gamePortal } from "../../GamePortal";
import { showInGameConfirm } from "../../InGameModal";
import {
  GameSpeedDownIntentEvent,
  GameSpeedUpIntentEvent,
  ReplaySpeedChangeEvent,
  TogglePauseIntentEvent,
} from "../../InputHandler";
import { on, whileConnected } from "../../Lifecycle";
import { type BaseMod, onBaseModLoaded } from "../../regions/BaseMod";
import { ReplaySpeedMultiplier } from "../../utilities/ReplaySpeedMultiplier";
import { exitGame, translateText } from "../../Utils";
import { GameView } from "../../view";
import { icon } from "../grandfront/Icons";
import { ShowSettingsModalEvent } from "./SettingsModal";

/** The four steps `,` and `.` walk through, slowest first. */
const SPEED_STEPS = [
  ReplaySpeedMultiplier.slow,
  ReplaySpeedMultiplier.normal,
  ReplaySpeedMultiplier.fast,
  ReplaySpeedMultiplier.fastest,
] as const;

/** The four steps, as the clock shows them. */
const SPEED_LABELS: Record<ReplaySpeedMultiplier, string> = {
  [ReplaySpeedMultiplier.slow]: "½×",
  [ReplaySpeedMultiplier.normal]: "1×",
  [ReplaySpeedMultiplier.fast]: "2×",
  [ReplaySpeedMultiplier.fastest]: "MAX",
};

@customElement("world-clock")
export class WorldClockBar extends LitElement implements Controller {
  public game: GameView;
  public eventBus: EventBus;

  private mod: BaseMod | null = null;
  private stopWaiting: (() => void) | null = null;

  @state() private date = "";
  @state() private hour = "";
  @state() private scenarioName = "";
  @state() private speedStep = SPEED_STEPS.indexOf(
    ReplaySpeedMultiplier.normal,
  );
  @state() private paused = false;
  @state() private isFullscreen = false;

  // Portals provide their own fullscreen control around the game frame, and
  // the desktop shell owns its window mode, so hide the button on both (as
  // the stock right sidebar does).
  private readonly hideFullscreenButton =
    gamePortal.isOnGamePortal() || isDesktopShell();

  createRenderRoot() {
    return this;
  }

  private onFullscreenChange = () => {
    this.isFullscreen = !!document.fullscreenElement;
  };

  constructor() {
    super();
    whileConnected(this, () =>
      on(document, "fullscreenchange", this.onFullscreenChange),
    );
  }

  connectedCallback() {
    super.connectedCallback();
    this.onFullscreenChange();
  }

  init(): () => void {
    if (this.eventBus !== undefined) {
      this.eventBus.on(ReplaySpeedChangeEvent, (event) => {
        const step = SPEED_STEPS.indexOf(event.replaySpeedMultiplier);
        if (step >= 0) this.speedStep = step;
      });
    }
    this.stopWaiting = onBaseModLoaded((mod) => {
      this.mod = mod;
      this.scenarioName = mod.name;
      this.sync();
    });
    return () => {
      this.stopWaiting?.();
      this.stopWaiting = null;
      this.mod = null;
      this.date = "";
      this.hour = "";
      this.scenarioName = "";
    };
  }

  // Four updates a second is enough for a clock whose smallest step is an
  // hour, and it keeps the HUD's 10 Hz tick loop cheap.
  getTickIntervalMs(): number {
    return 250;
  }

  tick(): void {
    this.sync();
  }

  private sync(): void {
    const clock = this.mod?.clock;
    if (clock === undefined) return;
    const ticks = this.game?.ticks();
    if (ticks === undefined) return;
    // The clock only moves forward; a fresh game resets tick to 0, and the
    // smallest tick wins so the clock never runs backwards.
    if (ticks > clock.tick) clock.advance(ticks - clock.tick);
    const time = clock.time();
    this.date = formatWorldDate(time);
    this.hour = formatWorldHour(time);
    this.paused = this.game?.isPaused() ?? false;
  }

  private onSettingsClick(): void {
    this.eventBus?.emit(new ShowSettingsModalEvent(true, true, this.paused));
  }

  private onFullscreenClick(): void {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.warn("Failed to enter fullscreen:", err);
      });
    } else {
      document.exitFullscreen().catch((err) => {
        console.warn("Failed to exit fullscreen:", err);
      });
    }
  }

  private async onExitClick(): Promise<void> {
    const isAlive = this.game?.myPlayer()?.isAlive();
    if (isAlive) {
      const isConfirmed = await showInGameConfirm(
        translateText("help_modal.exit_confirmation"),
      );
      if (!isConfirmed) return;
    }
    await gamePortal.requestMidgameAd();
    await gamePortal.gameplayStop();
    exitGame();
  }

  render() {
    if (this.mod === null || this.date === "") return html``;
    const speed = SPEED_LABELS[SPEED_STEPS[this.speedStep]];
    return html`
      <div class="flex justify-end">
        <div
          class="gf-panel pointer-events-auto flex items-center gap-2 px-2 py-1"
        >
          <button
            class="gf-tab h-6.5 w-6.5 ${this.paused ? "gf-tab--active" : ""}"
            title=${this.paused ? "Resume (Space)" : "Pause (Space)"}
            aria-label=${this.paused ? "Resume" : "Pause"}
            @click=${() => this.eventBus?.emit(new TogglePauseIntentEvent())}
          >
            ${icon(this.paused ? "play" : "pause", 11)}
          </button>

          <div class="flex flex-col leading-none">
            <span class="gf-stat-label">${this.scenarioName}</span>
            <span class="mt-0.5 text-[13px] font-semibold tabular-nums">
              ${this.date}
              <span class="text-gf-brass">${this.hour}</span>
            </span>
          </div>

          <div class="h-6 w-px bg-black/60"></div>

          <div
            class="flex items-center gap-0.5"
            title="Simulation speed (, / .)"
          >
            <button
              class="gf-tab h-5 w-5"
              aria-label="Slower"
              ?disabled=${this.speedStep === 0}
              @click=${() => this.eventBus?.emit(new GameSpeedDownIntentEvent())}
            >
              <span class="text-[11px]">‹</span>
            </button>
            <div class="flex flex-col gap-0.5 px-0.5">
              ${SPEED_STEPS.map(
                (_, step) => html`
                  <span
                    class="h-[3px] w-3 rounded-[1px] ${
                      step <= this.speedStep ? "bg-gf-brass" : "bg-white/12"
                    }"
                  ></span>
                `,
              )}
            </div>
            <button
              class="gf-tab h-5 w-5"
              aria-label="Faster"
              ?disabled=${this.speedStep === SPEED_STEPS.length - 1}
              @click=${() => this.eventBus?.emit(new GameSpeedUpIntentEvent())}
            >
              <span class="text-[11px]">›</span>
            </button>
          </div>

          <span class="gf-stat-label w-6 text-right tabular-nums"
            >${this.paused ? "PAUSE" : speed}</span
          >

          <div class="h-6 w-px bg-black/60"></div>

          <button
            class="gf-tab h-6.5 w-6.5"
            title="Settings"
            aria-label="Settings"
            @click=${() => this.onSettingsClick()}
          >
            ${icon("settings", 13)}
          </button>
          ${
            document.fullscreenEnabled && !this.hideFullscreenButton
              ? html`<button
                  class="gf-tab h-6.5 w-6.5"
                  title=${
                    this.isFullscreen
                      ? translateText("fullscreen.exit")
                      : translateText("fullscreen.enter")
                  }
                  aria-label=${
                    this.isFullscreen
                      ? translateText("fullscreen.exit")
                      : translateText("fullscreen.enter")
                  }
                  @click=${() => this.onFullscreenClick()}
                >
                  ${icon("fullscreen", 13)}
                </button>`
              : nothing
          }
          <button
            class="gf-tab h-6.5 w-6.5"
            title="Exit to menu"
            aria-label="Exit to menu"
            @click=${() => void this.onExitClick()}
          >
            ${icon("exit", 13)}
          </button>
        </div>
      </div>
    `;
  }
}
