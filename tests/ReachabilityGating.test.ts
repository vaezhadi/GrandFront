// @vitest-environment jsdom
import { GameMapType, GameMode } from "@openfront/engine-api/game/GameTypes";
import type { GameConfig } from "@openfront/engine-api/Schemas";
import type { PublicGameInfo } from "@openfront/shared/WireSchemas";
import { render } from "lit";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ClientEnv } from "../src/client/ClientEnv";
import { lobbyCard } from "../src/client/components/LobbyCard";
import { PlayPage } from "../src/client/components/PlayPage";
import {
  initLobbyFlow,
  lobbyFlowState,
  shouldBlockMultiplayerAction,
  shouldBlockSocketSourcedAction,
} from "../src/client/LobbyFlow";
import { PLAY_SCENARIO_EVENT } from "../src/client/scenario/BrowserPick";
import {
  attemptInFlight,
  backendUnreachableConfirmed,
  ensureServerList,
  MANUAL_RETRY_COOLDOWN_MS,
  resetServerList,
  retryServerList,
} from "../src/client/ServerList";

// The feed socket is a no-op here: this file is about the gate, not the
// lobby list. LobbyFlow constructs it at module load and starts it from
// initLobbyFlow(); nothing under test reads the feed itself.
vi.mock("../src/client/LobbySocket", () => ({
  PublicLobbySocket: class {
    start(): void {}
    stop(): void {}
  },
}));

// The lobby modals load on demand; the stubs below stand in for loaded ones.
vi.mock("../src/client/LazyModals", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/client/LazyModals")>()),
  whenModalLoaded: (_tag: string, open: () => void) => open(),
}));

vi.mock("@openfront/shared/AssetUrls", () => ({
  assetUrl: (path: string) => path,
}));

/**
 * OPE-439, ported off the deleted <game-mode-selector>. The server-list
 * heartbeat already knows whether the API answers; this is the half that
 * turns that into something the player can see, on the WEB as well as on
 * desktop -- which is what separates it from the desktop update/session
 * gates the sibling files cover.
 *
 * The gated entry points are now LobbyFlow's: the scenario door's host mode
 * (an API-dependent action, refused by blockedFromApiAction), while solo --
 * which runs entirely in-client -- is never gated. A public lobby card is
 * socket-sourced and keeps joining through an outage. Everything runs
 * against the real ServerList module, driven by a stubbed fetch, and the
 * real LobbyFlow module, driven by the real "backend-reachability" events
 * the heartbeat dispatches.
 */
let hostOpen: ReturnType<typeof vi.fn>;
let spOpen: ReturnType<typeof vi.fn>;
let wiggle: ReturnType<typeof vi.fn>;
let joinLobbyEvents: CustomEvent[];
let onJoinLobby: (e: Event) => void;
let messages: string[];
let onShowMessage: (e: Event) => void;
let fetchMock: ReturnType<typeof vi.fn>;
// Added to the real clock, so a test can step past the manual-retry cooldown
// without waiting out five real seconds. Only Date.now is moved: ServerList's
// throttles are all clock comparisons, and faking timers wholesale would
// stall Lit's own scheduling.
let clockOffset: number;

const PICK = {
  kind: "scenario",
  entry: { id: "abcdefghijklmnopqrstuv", version: 1 },
} as never;

function stub(tag: string, methods: Record<string, unknown>): void {
  const el = document.createElement(tag);
  Object.assign(el, methods);
  document.body.appendChild(el);
}

function publicLobby(gameID: string): PublicGameInfo {
  return {
    gameID,
    numClients: 3,
    publicGameType: "ffa",
    gameConfig: {
      gameMap: GameMapType.GiantWorldMap,
      gameMode: GameMode.FFA,
      maxPlayers: 8,
    } as unknown as GameConfig,
  };
}

/** Fires the real scenario door LobbyFlow listens on. */
function playScenario(mode: "solo" | "host"): void {
  document.dispatchEvent(
    new CustomEvent(PLAY_SCENARIO_EVENT, { detail: { mode, pick: PICK } }),
  );
}

/**
 * Renders one public lobby card wired the way DetailedGameViewModal wires
 * it: blocked by the socket-sourced gate (update/session only -- never the
 * outage), clicking through to a join-lobby dispatch.
 */
function renderLobbyCard(): HTMLButtonElement {
  const lobby = publicLobby("public-1");
  const container = document.createElement("div");
  document.body.appendChild(container);
  render(
    lobbyCard({
      lobby,
      subtitle: "FFA",
      timeDisplay: "3",
      blocked: shouldBlockSocketSourcedAction(null, null),
      onClick: () => {
        document.dispatchEvent(
          new CustomEvent("join-lobby", {
            detail: {
              gameID: lobby.gameID,
              source: "public",
              publicLobbyInfo: lobby,
            },
            bubbles: true,
          }),
        );
      },
    }),
    container,
  );
  const button = container.querySelector<HTMLButtonElement>("button.group");
  if (button === null) throw new Error("lobby card did not render a button");
  return button;
}

/** Announces a reachability change the way the heartbeat does. */
async function announce(reachable: boolean, confirmed = false): Promise<void> {
  document.dispatchEvent(
    new CustomEvent("backend-reachability", {
      detail: { reachable, confirmed },
    }),
  );
  await vi.waitFor(() =>
    expect(lobbyFlowState().backendOutage).toBe(confirmed),
  );
}

/**
 * Drives the real module through enough failed attempts that the outage is
 * confirmed. Uses the manual retry for the second one so the test does not
 * have to wait out the heartbeat's retry interval.
 */
async function confirmOutage(): Promise<void> {
  fetchMock.mockImplementation(async () => {
    throw new TypeError("network down");
  });
  await ensureServerList();
  await retryServerList();
  expect(backendUnreachableConfirmed()).toBe(true);
  await vi.waitFor(() => expect(lobbyFlowState().backendOutage).toBe(true));
}

beforeAll(() => {
  initLobbyFlow();
});

beforeEach(async () => {
  // ServerList reads ClientEnv.gameCreationRate(), which throws without the
  // config the server injects into index.html. No serverHost and no
  // openfrontDesktop: this is the web build, where the update and session
  // gates do not exist and reachability is the only one that can fire.
  window.BOOTSTRAP_CONFIG = {
    gameEnv: "dev",
    numWorkers: 1,
    turnstileSiteKey: "",
    jwtAudience: "test",
    instanceId: "test",
    gitCommit: "test",
  };
  ClientEnv.reset();
  resetServerList();

  fetchMock = vi.fn(async () => new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);
  clockOffset = 0;
  const realNow = Date.now.bind(Date);
  vi.spyOn(Date, "now").mockImplementation(() => realNow() + clockOffset);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});

  hostOpen = vi.fn();
  spOpen = vi.fn();
  wiggle = vi.fn();
  stub("host-lobby-modal", { open: hostOpen });
  stub("single-player-modal", { open: spOpen });
  stub("join-lobby-modal", { open: vi.fn() });
  // Present on the web too -- index.html mounts it on every build and it
  // simply renders nothing there -- which is exactly why the web message
  // cannot key on whether this element exists.
  stub("desktop-status-bar", { wiggle });
  (window as { showPage?: (id: string) => void }).showPage = vi.fn();

  joinLobbyEvents = [];
  onJoinLobby = (e: Event) => joinLobbyEvents.push(e as CustomEvent);
  document.addEventListener("join-lobby", onJoinLobby);

  messages = [];
  onShowMessage = (e: Event) => {
    messages.push((e as CustomEvent).detail?.message);
  };
  window.addEventListener("show-message", onShowMessage);

  // LobbyFlow is a module singleton: clear the outage and any in-lobby state
  // a previous test's card click left behind.
  document.dispatchEvent(
    new CustomEvent("backend-reachability", {
      detail: { reachable: true, confirmed: false },
    }),
  );
  document.dispatchEvent(new CustomEvent("leave-lobby"));
  await vi.waitFor(() => {
    expect(lobbyFlowState().backendOutage).toBe(false);
    expect(lobbyFlowState().inLobby).toBe(false);
  });
});

afterEach(() => {
  document.removeEventListener("join-lobby", onJoinLobby);
  window.removeEventListener("show-message", onShowMessage);
  document.dispatchEvent(new CustomEvent("leave-lobby"));
  document.body.innerHTML = "";
  window.BOOTSTRAP_CONFIG = undefined;
  ClientEnv.reset();
  resetServerList();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the multiplayer entry points while the backend is unreachable", () => {
  it("lets everything through before the first attempt has settled", async () => {
    // The rule that matters most: a player must never be locked out of
    // multiplayer on a suspicion we have not even tested yet. Every page is
    // in this state for its first few hundred milliseconds.
    expect(lobbyFlowState().backendOutage).toBe(false);

    playScenario("host");
    playScenario("solo");
    renderLobbyCard().click();

    expect(hostOpen).toHaveBeenCalled();
    expect(spOpen).toHaveBeenCalled();
    expect(joinLobbyEvents).toHaveLength(1);
    expect(messages).toEqual([]);
  });

  it("lets everything through after a SINGLE missed attempt", async () => {
    // One timed-out heartbeat is a blip. The cached list is still serving,
    // the next request would very likely work, and refusing every entry
    // point for a retry interval over it -- with no Retry on the web to
    // escape with -- takes the game away for no good reason.
    await announce(false, false);

    playScenario("host");
    playScenario("solo");

    expect(hostOpen).toHaveBeenCalled();
    expect(spOpen).toHaveBeenCalled();
    expect(messages).toEqual([]);
  });

  it("refuses the API-DEPENDENT entry points once the outage is confirmed", async () => {
    // Hosting has to resolve a server for something nothing has told this
    // client about, so a dead list API really does mean the click cannot
    // work. Solo runs entirely in-client and is left alone.
    await announce(false, true);

    playScenario("host");
    playScenario("solo");

    expect(hostOpen).not.toHaveBeenCalled();
    expect(spOpen).toHaveBeenCalled();
    expect(messages).toContain("common.backend_unreachable");
  });

  it("still joins the public lobby card during a confirmed outage", async () => {
    // The rule (LobbyFlow, top of file): this lobby arrived over a live
    // game-server socket, which is the only liveness the join needs. The
    // server-list API's health says nothing about that server, and Main's
    // funnel would let the very same join through -- so refusing here would
    // only reject a join that is already under way.
    await announce(false, true);

    renderLobbyCard().click();

    expect(joinLobbyEvents).toHaveLength(1);
    expect(joinLobbyEvents[0].detail.gameID).toBe("public-1");
  });

  it("does not dim the public lobby card during a confirmed outage", async () => {
    await announce(false, true);

    expect(renderLobbyCard().getAttribute("aria-disabled")).toBe("false");
  });

  it("says nothing when a card click goes through during an outage", async () => {
    // The toast is for a REFUSAL. A join that proceeded has nothing to
    // apologise for, and telling the player the servers are unreachable while
    // taking them into a game would be a lie.
    await announce(false, true);

    renderLobbyCard().click();

    expect(messages).toEqual([]);
  });

  it("says why, on the web, where there is no status bar to read", async () => {
    await announce(false, true);

    playScenario("host");

    // Refusing silently would look like a broken button, and unlike the
    // desktop gates there is nothing else on screen naming the reason.
    expect(messages).toContain("common.backend_unreachable");
  });

  it("re-enables everything when the backend comes back", async () => {
    await announce(false, true);
    playScenario("host");
    expect(hostOpen).not.toHaveBeenCalled();

    await announce(true);

    playScenario("host");
    playScenario("solo");
    expect(hostOpen).toHaveBeenCalled();
    expect(spOpen).toHaveBeenCalled();
  });

  it("leaves the play card alone", async () => {
    if (!customElements.get("play-page")) {
      customElements.define("play-page", PlayPage);
    }
    const page = document.createElement("play-page") as PlayPage;
    document.body.appendChild(page);
    await page.updateComplete;
    window.location.hash = "";
    await announce(false, true);

    page.querySelector<HTMLButtonElement>(".gf-home-btn-sp")!.click();

    // The 1936 game runs entirely in-client: an unreachable backend is no
    // reason to refuse it, and refusing would break the desktop build's core
    // offline promise.
    expect(window.location.hash).toBe("#grandfront");
    page.remove();
  });
});

/**
 * The web's escape hatch. Desktop has the status bar's Retry button; the web
 * has no bar at all, so without this the only way out of a gated state is the
 * heartbeat's next beat -- and that backs off to as much as RETRY_MAX_MS once
 * an outage has run a while. A toast reading "Check your connection and try
 * again" over a button where trying again provably does nothing is worse than
 * no toast, so on the web the refused click IS the retry.
 *
 * Driven through the real ServerList module: the point is that the click
 * reaches the same probe the desktop button does, throttled by the same
 * policy (manualRetryAvailable) and the same clock.
 */
describe("a refused multiplayer click on the web", () => {
  /** Past the shared manual-retry cooldown, so a probe is available again. */
  function advancePastRetryCooldown(): void {
    clockOffset += MANUAL_RETRY_COOLDOWN_MS + 1;
  }

  /** Confirms an outage against a module LobbyFlow is already listening to. */
  async function mountGated(): Promise<void> {
    await confirmOutage();
    // confirmOutage's own manual retry started the cooldown; step past it so
    // each test starts from "a probe is available".
    advancePastRetryCooldown();
  }

  it("probes the API again", async () => {
    await mountGated();
    const before = fetchMock.mock.calls.length;

    playScenario("host");

    expect(messages).toContain("common.backend_unreachable");
    expect(fetchMock.mock.calls.length).toBe(before + 1);
  });

  it("collapses a flurry of refused clicks into a single probe", async () => {
    // Three refused clicks in one pass. The first starts an attempt; while
    // it is in flight the rest could only join it, so offering them a
    // request each would just point traffic at a backend that is already
    // known to be struggling.
    await mountGated();
    const before = fetchMock.mock.calls.length;

    playScenario("host");
    playScenario("host");
    playScenario("host");

    expect(fetchMock.mock.calls.length).toBe(before + 1);
  });

  it("does not probe again inside the cooldown, but still says why", async () => {
    await mountGated();
    playScenario("host");
    await vi.waitFor(() => expect(attemptInFlight()).toBe(false));
    const after = fetchMock.mock.calls.length;
    messages.length = 0;

    playScenario("host");

    expect(fetchMock.mock.calls.length).toBe(after);
    // The player is still being refused, so they are still told so: the
    // throttle is on the request, not on the explanation.
    expect(messages).toContain("common.backend_unreachable");
  });

  it("probes again once the cooldown has elapsed", async () => {
    await mountGated();
    playScenario("host");
    await vi.waitFor(() => expect(attemptInFlight()).toBe(false));
    const after = fetchMock.mock.calls.length;

    advancePastRetryCooldown();
    playScenario("host");

    expect(fetchMock.mock.calls.length).toBe(after + 1);
  });

  it("lets the player back in when the probe finds the backend up", async () => {
    // End to end: a refused click starts the probe, the probe answers, the
    // reachability event that carries the answer clears the outage, and the
    // next click goes through. No Retry button involved anywhere.
    await mountGated();
    fetchMock.mockImplementation(
      async () =>
        new Response("{}", {
          status: 404,
        }),
    );

    playScenario("host");
    await vi.waitFor(() => expect(backendUnreachableConfirmed()).toBe(false));
    await vi.waitFor(() => expect(lobbyFlowState().backendOutage).toBe(false));

    playScenario("host");
    playScenario("solo");
    expect(hostOpen).toHaveBeenCalled();
    expect(spOpen).toHaveBeenCalled();
  });

  it("does not probe when the click was not refused", async () => {
    // The control. A healthy page fires the same door; nothing here may turn
    // an ordinary click into an extra request.
    const before = fetchMock.mock.calls.length;

    playScenario("host");

    expect(hostOpen).toHaveBeenCalled();
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("does not probe on a card click that goes through", async () => {
    // Socket-sourced: it was never refused, so there is nothing to retry.
    await mountGated();
    const before = fetchMock.mock.calls.length;

    renderLobbyCard().click();

    expect(joinLobbyEvents).toHaveLength(1);
    expect(fetchMock.mock.calls.length).toBe(before);
  });
});

/**
 * `multiplayerAllowedForSession` refuses every `signed-out` state regardless
 * of `reason`, so "needs-account" gates multiplayer for free and needed no
 * production change here. This pins that: if the rule is ever narrowed to an
 * allowlist of reasons, this is what would catch a player with no account yet
 * slipping through.
 */
describe("shouldBlockMultiplayerAction with a needs-account session", () => {
  it("blocks multiplayer when no account exists yet, online or offline", () => {
    for (const backendOutage of [false, true]) {
      expect(
        shouldBlockMultiplayerAction(
          null,
          { status: "signed-out", reason: "needs-account" },
          backendOutage,
        ),
      ).toBe(true);
    }
  });
});
