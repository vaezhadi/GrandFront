/**
 * DesktopNotice — the gate that makes GrandFront a desktop game.
 *
 * The 1936 HUD is laid out for a PC: a country menu on the left, the clock on
 * the right, the build bar along the bottom, and the map filling the screen
 * behind them. Below the layout's minimum (1024×600) there is no room for any
 * of that, so the game shows this instead of a squeezed phone layout — the
 * small-screen drawers, touch bars and the portrait unit column are not part
 * of GrandFront.
 *
 * It listens to the window's own resize event and costs nothing while the
 * viewport is large enough: no DOM is rendered at all then.
 */

import { LitElement, html, nothing } from "lit";
import { customElement, state } from "lit/decorators.js";
import { Controller } from "../../Controller";
import { isScenarioGame } from "../../grandfront/ScenarioMode";
import { on } from "../../Lifecycle";
import { icon } from "../grandfront/Icons";

/** The smallest viewport the HUD is built for, in CSS pixels. */
export const MIN_WIDTH = 1024;
export const MIN_HEIGHT = 600;

@customElement("desktop-notice")
export class DesktopNotice extends LitElement implements Controller {
  @state() private tooSmall = false;

  /** A 1936 game is desktop-only; a stock game keeps its small screens. */
  private scenario = false;

  createRenderRoot() {
    this.style.position = "fixed";
    this.style.inset = "0";
    this.style.zIndex = "4000";
    this.style.pointerEvents = "none";
    return this;
  }

  init(): () => void {
    this.scenario = isScenarioGame();
    this.measure();
    const stopListening = on(window, "resize", this.measure);
    return () => {
      stopListening();
      this.scenario = false;
      this.setBlocked(false);
    };
  }

  private measure = (): void => {
    this.setBlocked(
      this.scenario &&
        (window.innerWidth < MIN_WIDTH || window.innerHeight < MIN_HEIGHT),
    );
  };

  /** Hide the HUD behind the notice, so a small window is not a squeezed 1936. */
  private setBlocked(blocked: boolean): void {
    document.body.classList.toggle("gf-too-small", blocked);
    if (blocked !== this.tooSmall) {
      this.tooSmall = blocked;
      this.requestUpdate();
    }
  }

  render() {
    if (!this.tooSmall) return nothing;
    return html`
      <div class="gf-desktop-notice pointer-events-auto">
        <div class="gf-panel w-[30rem] max-w-full px-8 py-7 text-center">
          <div class="flex items-center justify-center gap-2 text-gf-brass">
            ${icon("army", 22)}
            <span class="text-[13px] font-semibold uppercase tracking-[0.24em]">
              GrandFront
            </span>
          </div>
          <p class="mt-3 text-sm text-gf-text">
            The 1936 campaign is a desktop game.
          </p>
          <p class="mt-2 text-[12px] leading-relaxed text-gf-text-dim">
            Its command panels, map and build bar are laid out for a PC screen.
            Open it in a window at least
            <span class="tabular-nums">${MIN_WIDTH}×${MIN_HEIGHT}</span>, or go
            fullscreen with <span class="text-gf-brass">F11</span>.
          </p>
          <p class="mt-4 text-[11px] tabular-nums text-gf-text-faint">
            This window: ${window.innerWidth}×${window.innerHeight}
          </p>
        </div>
      </div>
    `;
  }
}
