import { assetUrl } from "@openfront/shared/AssetUrls";
import { LitElement, html } from "lit";
import { customElement } from "lit/decorators.js";
import { openGrandFront } from "../grandfront/GrandFrontRoute";
import "../LangSelector";
import { translateText } from "../Translate";
import "./NavAccountMenu";
import "./NavUtilityIcons";

/**
 * The home screen: the illustrated war-room stage (general at the map desk,
 * GRAND FRONT plates) with the two riveted menu plates overlaid exactly
 * where the template artwork bakes them. SINGLE PLAYER opens the 1936
 * game; MULTIPLAYER is the coming-soon plate and does nothing.
 *
 * Everything the old menu chrome carried lives here now, in one small
 * utility cluster: the store/inventory/leaderboard/clans/scenarios page
 * doors (the `.nav-menu-item[data-page]` contract Navigation.ts routes on),
 * the notifications/help/settings icons, the account menu and the language
 * flag. The build version and the legal links sit in the bottom corner.
 *
 * <token-login> and <rewards-modal> stay mounted for Main's boot queries.
 * The player name is no longer edited on this page: the join paths resolve
 * it from PlayerName.ts, and the lobby feed and multiplayer gates live in
 * LobbyFlow.ts.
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

        <div class="gf-home-utilities">
          <button
            class="nav-menu-item gf-util-btn no-game-portal text-white/70 hover:text-malibu-blue [&.active]:text-malibu-blue font-medium tracking-wider uppercase cursor-pointer transition-colors"
            data-page="page-item-store"
            data-i18n="main.store"
          ></button>
          <button
            class="nav-menu-item gf-util-btn text-white/70 hover:text-malibu-blue [&.active]:text-malibu-blue font-medium tracking-wider uppercase cursor-pointer transition-colors"
            data-page="page-inventory"
            data-i18n="main.inventory"
          ></button>
          <button
            class="nav-menu-item gf-util-btn gf-util-btn-wide text-white/70 hover:text-malibu-blue [&.active]:text-malibu-blue font-medium tracking-wider uppercase cursor-pointer transition-colors"
            data-page="page-leaderboard"
            data-i18n="main.leaderboard"
          ></button>
          <button
            class="nav-menu-item gf-util-btn gf-util-btn-wide no-game-portal text-white/70 hover:text-malibu-blue [&.active]:text-malibu-blue font-medium tracking-wider uppercase cursor-pointer transition-colors"
            data-page="page-clan"
            data-i18n="main.clans"
          ></button>
          <button
            class="nav-menu-item gf-util-btn gf-util-btn-wide no-game-portal text-white/70 hover:text-malibu-blue [&.active]:text-malibu-blue font-medium tracking-wider uppercase cursor-pointer transition-colors"
            data-page="page-scenarios"
            data-i18n="main.scenarios"
          ></button>
          <span class="gf-util-divider" aria-hidden="true"></span>
          <nav-utility-icons size="desktop"></nav-utility-icons>
          <nav-account-menu variant="desktop"></nav-account-menu>
          <lang-selector></lang-selector>
        </div>

        <div class="gf-home-legal">
          <span id="game-version"></span>
          <a
            href="/terms-of-service.html"
            data-i18n="main.terms_of_service"
            target="_blank"
            rel="noopener noreferrer"
          ></a>
          <span data-i18n="main.copyright"></span>
          <a
            href="/privacy-policy.html"
            data-i18n="main.privacy_policy"
            target="_blank"
            rel="noopener noreferrer"
          ></a>
        </div>
      </div>
    `;
  }
}
