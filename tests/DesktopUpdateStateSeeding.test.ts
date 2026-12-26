// @vitest-environment jsdom
import { GameMapType, GameMode } from "@openfront/engine-api/game/GameTypes";
import type { GameConfig } from "@openfront/engine-api/Schemas";
import type {
  PublicGameInfo,
  PublicGames,
} from "@openfront/shared/WireSchemas";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { ClientEnv } from "../src/client/ClientEnv";
import type {
  DesktopUpdateBridge,
  DesktopUpdateState,
} from "../src/client/DesktopShell";

// Both consumers open a public-lobby WebSocket the moment they connect. jsdom
// has no WebSocket worth talking to and this file is about the seed, not the
// lobby list, so the socket is a no-op -- except for retaining the update
// callback the real socket would drive off the wire, which is the only way a
// lobby card ever renders.
const { lobbiesCallbackRef } = vi.hoisted(() => ({
  lobbiesCallbackRef: { current: null as ((g: PublicGames) => void) | null },
}));

vi.mock("../src/client/LobbySocket", () => ({
  PublicLobbySocket: class {
    constructor(onUpdate: (g: PublicGames) => void) {
      lobbiesCallbackRef.current = onUpdate;
    }
    start(): void {}
    stop(): void {}
  },
}));

// The lobby modals load on demand; the stubs below stand in for loaded ones.
vi.mock("../src/client/LazyModals", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/client/LazyModals")>()),
  whenModalLoaded: (_tag: string, open: () => void) => open(),
}));

// The status bar is imported FIRST on purpose: that is the order Main.ts
// uses, and it is the whole reason the bug exists.
import { DesktopStatusBar } from "../src/client/components/DesktopStatusBar";
import { DetailedGameViewModal } from "../src/client/components/DetailedGameViewModal";
import * as LobbyFlow from "../src/client/LobbyFlow";
import { PLAY_SCENARIO_EVENT } from "../src/client/scenario/BrowserPick";

/**
 * OPE-396. The sibling wiring tests mount a consumer and THEN dispatch
 * `desktop-update-state` by hand, which proves each entry point consults the
 * gate. By construction they cannot see the delivery failure underneath it:
 * the shell bridge replays its current state to a new subscriber
 * SYNCHRONOUSLY, so DesktopStatusBar -- the sole subscriber and therefore the
 * sole publisher of that event -- dispatches during its own upgrade, before
 * the lobby flow can exist. The dispatch is one-shot, so a consumer that
 * mounts afterwards used to gate on `null` forever: the bar read
 * "Update ready -- Reload" while multiplayer stayed wide open, which is
 * exactly the pair of symptoms reported from the Steam Playtest.
 *
 * So every test here expresses the opposite order to those files: publish
 * first, through the real bridge and the real status bar, then mount.
 */
let wiggle: Mock<() => void>;
let joinOpen: ReturnType<typeof vi.fn>;
let hostOpen: ReturnType<typeof vi.fn>;
let joinLobby: ReturnType<typeof vi.fn>;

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

/**
 * Mounts the real <desktop-status-bar> against a bridge that ALREADY holds
 * `state`, replaying it synchronously on subscribe exactly as
 * openfront-desktop's updater does. The publish therefore happens here, during
 * the bar's upgrade -- before any consumer in these tests exists.
 */
function publishBeforeAnyConsumerMounts(state: DesktopUpdateState): void {
  const bridge: DesktopUpdateBridge = {
    subscribe(cb) {
      cb(state); // the synchronous replay -- see updater.ts's subscribe()
      return () => {};
    },
    apply: async () => {},
    retry: async () => {},
  };
  (window as { openfrontDesktop?: unknown }).openfrontDesktop = {
    update: bridge,
  };
  document.body.appendChild(document.createElement("desktop-status-bar"));
}

/** Mounts <detailed-view-modal> with one rendered lobby card. */
async function mountModal(): Promise<
  HTMLElement & { updateComplete: Promise<unknown> }
> {
  // `new DetailedGameViewModal()` rather than document.createElement: the
  // constructor sets `this.id`, which jsdom's spec-strict createElement path
  // rejects. See DetailedGameViewModalGatingWiring.test.ts.
  const modal = new DetailedGameViewModal() as unknown as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  document.body.appendChild(modal);
  await modal.updateComplete;
  lobbiesCallbackRef.current?.({
    serverTime: Date.now(),
    games: { ffa: [publicLobby("public-1")] },
  });
  await modal.updateComplete;
  return modal;
}

const STAGED: DesktopUpdateState = { status: "staged", bytes: 10, total: 10 };
const CURRENT: DesktopUpdateState = { status: "current", bytes: 0, total: 0 };

beforeEach(() => {
  // ClientEnv.get() throws without the config the server injects into
  // index.html, and components in this graph read it at upgrade.
  window.BOOTSTRAP_CONFIG = {
    gameEnv: "dev",
    numWorkers: 1,
    turnstileSiteKey: "",
    jwtAudience: "test",
    instanceId: "test",
    gitCommit: "test",
  };
  ClientEnv.reset();

  joinOpen = vi.fn();
  hostOpen = vi.fn();
  joinLobby = vi.fn();
  stub("join-lobby-modal", { open: joinOpen });
  stub("host-lobby-modal", { open: hostOpen });
  stub("single-player-modal", { open: vi.fn() });
  // The real bar is the publisher here, so spy on the real method rather than
  // standing in a fake element the way the wiring tests do.
  wiggle = vi.fn<() => void>();
  vi.spyOn(DesktopStatusBar.prototype, "wiggle").mockImplementation(wiggle);

  document.addEventListener("join-lobby", joinLobby as EventListener);
  lobbiesCallbackRef.current = null;
});

afterEach(() => {
  document.removeEventListener("join-lobby", joinLobby as EventListener);
  document.body.innerHTML = "";
  (window as { openfrontDesktop?: unknown }).openfrontDesktop = undefined;
  window.BOOTSTRAP_CONFIG = undefined;
  ClientEnv.reset();
  vi.restoreAllMocks();
});

function playHostScenario() {
  document.dispatchEvent(
    new CustomEvent(PLAY_SCENARIO_EVENT, {
      detail: { mode: "host", pick: { kind: "scenario", entry: {} } },
    }),
  );
}

describe("a consumer mounting AFTER the update state was published", () => {
  // Runs first on purpose: initLobbyFlow() is once-per-module, and this is
  // the case that proves its seed -- not a later live event -- carried the
  // staged state into the gate.
  it("seeds LobbyFlow's gate from a staged update published before init", async () => {
    publishBeforeAnyConsumerMounts(STAGED);

    // No `desktop-update-state` event reaches the lobby flow from here on:
    // the only one this document will ever see already fired, during the
    // status bar's upgrade above. The seed in initLobbyFlow() is the sole
    // path by which the gate can know.
    LobbyFlow.initLobbyFlow();
    expect(LobbyFlow.lobbyFlowState().desktopUpdateState).toEqual(STAGED);

    playHostScenario();

    expect(hostOpen).not.toHaveBeenCalled();
    // Refusing silently would look like a broken button.
    expect(wiggle).toHaveBeenCalled();
  });

  it("lets Host through when the state published was healthy", async () => {
    // The control. Without it, a gate stuck shut for some unrelated reason
    // -- or a door that never opened at all -- would pass the case above.
    publishBeforeAnyConsumerMounts(CURRENT);

    playHostScenario();

    expect(hostOpen).toHaveBeenCalled();
    expect(wiggle).not.toHaveBeenCalled();
  });

  it("gates DetailedGameViewModal's join() on a staged update", async () => {
    publishBeforeAnyConsumerMounts(STAGED);

    const modal = await mountModal();
    const card = modal.querySelector<HTMLButtonElement>(
      '[data-lobby-slot="public-1"] button.group',
    );
    expect(card).not.toBeNull();
    card!.click();

    expect(joinLobby).not.toHaveBeenCalled();
    expect(wiggle).toHaveBeenCalled();
  });

  it("still lets the modal through when the state published was healthy", async () => {
    publishBeforeAnyConsumerMounts(CURRENT);

    const modal = await mountModal();
    const card = modal.querySelector<HTMLButtonElement>(
      '[data-lobby-slot="public-1"] button.group',
    );
    expect(card).not.toBeNull();
    card!.click();

    expect(joinLobby).toHaveBeenCalled();
    expect(joinLobby.mock.calls[0][0].detail.gameID).toBe("public-1");
  });
});
