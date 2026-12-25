import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@openfront/shared/AssetUrls", () => ({
  assetUrl: (path: string) => path,
}));

import { PlayPage } from "../../src/client/components/PlayPage";

describe("play-page home stage", () => {
  let el: PlayPage;

  async function mount() {
    if (!customElements.get("play-page")) {
      customElements.define("play-page", PlayPage);
    }
    el = document.createElement("play-page") as PlayPage;
    document.body.appendChild(el);
    await el.updateComplete;
  }

  beforeEach(() => {
    window.location.hash = "";
  });

  afterEach(() => {
    el?.remove();
    window.location.hash = "";
  });

  it("renders the stage, the single-player button and the coming-soon plate", async () => {
    await mount();

    // Navigation.ts toggles this exact element's `hidden` class to swap the
    // home for a modal page, so the id is load-bearing.
    const root = el.querySelector("#page-play");
    expect(root).not.toBeNull();
    expect(root!.className).toContain("gf-home-root");

    const stage = el.querySelector(".gf-stage") as HTMLElement;
    expect(stage).not.toBeNull();
    expect(stage.style.backgroundImage).toContain(
      "images/grandfront/home/stage.webp",
    );

    const single = el.querySelector<HTMLButtonElement>(".gf-home-btn-sp");
    expect(single).not.toBeNull();
    expect(single!.tagName).toBe("BUTTON");
    expect(single!.querySelector("img")?.getAttribute("src")).toBe(
      "images/grandfront/home/single-player.webp",
    );

    // Multiplayer is inert: a visual plate carrying the COMING SOON tag,
    // hidden from assistive tech because there is nothing to activate.
    const multi = el.querySelector(".gf-home-btn-mp");
    expect(multi).not.toBeNull();
    expect(multi!.tagName).toBe("DIV");
    expect(multi!.getAttribute("aria-hidden")).toBe("true");
    expect(multi!.querySelector("img")?.getAttribute("src")).toBe(
      "images/grandfront/home/multiplayer.webp",
    );
    expect(multi!.querySelector(".gf-home-tag")?.getAttribute("src")).toBe(
      "images/grandfront/home/coming-soon.webp",
    );
  });

  it("opens the GrandFront game from the single-player plate", async () => {
    await mount();
    el.querySelector<HTMLButtonElement>(".gf-home-btn-sp")!.click();
    expect(window.location.hash).toBe("#grandfront");
  });

  it("keeps the compatibility mounts other code queries by tag name", async () => {
    await mount();
    // <username-input> and <game-mode-selector> are reached across Main,
    // the store, matchmaking and the scenario browser; they stay mounted
    // (hidden) so those paths behave as they did under the old menu.
    for (const tag of ["username-input", "game-mode-selector"]) {
      const compat = el.querySelector(tag);
      expect(compat, tag).not.toBeNull();
      expect(compat!.className).toContain("hidden");
    }
    // Main queries both of these at boot; they must stay mounted.
    expect(el.querySelector("token-login")).not.toBeNull();
    expect(el.querySelector("rewards-modal")).not.toBeNull();
  });

  it("renders none of the old landing widgets", async () => {
    await mount();
    for (const gone of [
      "hamburger-btn",
      "nav-utility-icons",
      "nav-account-menu",
      "news-box",
      "streaming-now",
      "home-xp-booster",
      "feedback-poll-spot",
      "steam-wishlist",
      "jj-banner",
      "cosmetic-background",
      "cosmetics-input",
    ]) {
      expect(
        el.querySelector(`[id="${gone}"]`) ?? el.querySelector(gone),
        gone,
      ).toBeNull();
    }
  });
});
