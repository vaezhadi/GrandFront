import { assetUrl } from "@openfront/shared/AssetUrls";
import { LitElement, html } from "lit";
import { customElement } from "lit/decorators.js";
import { openGrandFront } from "../grandfront/GrandFrontRoute";
import { translateText } from "../Translate";

/**
 * The home screen: the illustrated war-room stage (general at the map desk,
 * GRAND FRONT plate) with the two riveted menu plates overlaid exactly
 * where the template artwork bakes them. SINGLE PLAYER opens the 1936
 * game, as the old menu's GrandFront card did; MULTIPLAYER is the
 * coming-soon plate and does nothing.
 *
 * The old landing widgets (news, username row, streaming, promos) are gone
 * from the visible page. Two of them stay mounted, hidden, because other
 * code reaches for them by tag name: <username-input> (Main, the store,
 * matchmaking clan tags, GameModeSelector's validity gate) and
 * <game-mode-selector> (it owns the scenario browser's play-scenario
 * event and the lobby/session gates). Neither renders anything here, so
 * every one of those paths behaves exactly as it did under the old menu.
 * <token-login> and <rewards-modal> likewise stay for Main's boot queries.
 */
@customElement("play-page")
export class PlayPage extends LitElement {
  createRenderRoot() {
    return this;
  }

  private onPlaySinglePlayer = () => {
    openGrandFront();
  };

  render() {
    return html`
      <div id="page-play" class="gf-home-root">
        <token-login class="absolute"></token-login>
        <rewards-modal class="absolute"></rewards-modal>

        <div
          class="gf-stage"
          style="background-image:url(${assetUrl(
            "images/grandfront/home/stage.webp",
          )})"
        >
          <button
            type="button"
            class="gf-home-btn gf-home-btn-sp"
            aria-label=${translateText("main.play_grandfront")}
            @click=${this.onPlaySinglePlayer}
          >
            <img
              src=${assetUrl("images/grandfront/home/single-player.webp")}
              alt=""
              draggable="false"
            />
          </button>
          <div class="gf-home-btn gf-home-btn-mp" aria-hidden="true">
            <img
              src=${assetUrl("images/grandfront/home/multiplayer.webp")}
              alt=""
              draggable="false"
            />
            <img
              class="gf-home-tag"
              src=${assetUrl("images/grandfront/home/coming-soon.webp")}
              alt=""
              draggable="false"
            />
          </div>
        </div>

        <username-input class="hidden"></username-input>
        <game-mode-selector class="hidden"></game-mode-selector>
      </div>
    `;
  }
}
