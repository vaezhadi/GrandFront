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

  it("mounts the utility doors Navigation routes on, plus the boot-queried modals", async () => {
    await mount();
    // The page doors the deleted nav bars carried: Navigation's delegation
    // routes any `.nav-menu-item[data-page]` click, so the contract is the
    // class + data-page pair.
    for (const page of [
      "page-item-store",
      "page-inventory",
      "page-leaderboard",
      "page-clan",
      "page-scenarios",
    ]) {
      expect(
        el.querySelector(`.nav-menu-item[data-page="${page}"]`),
        page,
      ).not.toBeNull();
    }
    // The utility cluster and the version span Main renders into.
    expect(el.querySelector("nav-utility-icons")).not.toBeNull();
    expect(el.querySelector("nav-account-menu")).not.toBeNull();
    expect(el.querySelector("lang-selector")).not.toBeNull();
    expect(el.querySelector("#game-version")).not.toBeNull();
    // The deleted identity/lobby elements are gone for good: the join paths
    // resolve names and gates without touching the DOM.
    for (const gone of ["username-input", "game-mode-selector"]) {
      expect(el.querySelector(gone), gone).toBeNull();
    }
    // Main queries both of these at boot; they must stay mounted.
    expect(el.querySelector("token-login")).not.toBeNull();
    expect(el.querySelector("rewards-modal")).not.toBeNull();
  });

  it("renders none of the old landing widgets", async () => {
    await mount();
    for (const gone of [
      "hamburger-btn",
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
