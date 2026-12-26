// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The feed socket is irrelevant here; LobbyFlow only constructs and starts
// it. A no-op keeps jsdom from dialing real sockets.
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

/**
 * The seed half of OPE-439 (see ReachabilityGating.test.ts for the live
 * events). initLobbyFlow() seeds LobbyFlow's outage flag from
 * backendUnreachableConfirmed() because the "backend-reachability" event
 * alone would miss a heartbeat that settled before anything was listening
 * (OPE-396's bug, on a new signal). That seeding is only observable before
 * the one allowed initLobbyFlow() runs, so this file has exactly one test
 * and imports the module graph dynamically inside it: a second fresh graph
 * in the same jsdom would throw on already-registered custom elements.
 * The healthy-seed control lives in ReachabilityGatingSeedHealthy.test.ts.
 */
let hostOpen: ReturnType<typeof vi.fn>;
let joinLobbyEvents: CustomEvent[];
let onJoinLobby: (e: Event) => void;
let messages: string[];
let onShowMessage: (e: Event) => void;
let fetchMock: ReturnType<typeof vi.fn>;

const PICK = {
  kind: "scenario",
  entry: { id: "abcdefghijklmnopqrstuv", version: 1 },
} as never;

function stub(tag: string, methods: Record<string, unknown>): void {
  const el = document.createElement(tag);
  Object.assign(el, methods);
  document.body.appendChild(el);
}

beforeEach(() => {
  window.BOOTSTRAP_CONFIG = {
    gameEnv: "dev",
    numWorkers: 1,
    turnstileSiteKey: "",
    jwtAudience: "test",
    instanceId: "test",
    gitCommit: "test",
  };

  fetchMock = vi.fn(async () => new Response("{}", { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});

  hostOpen = vi.fn();
  stub("host-lobby-modal", { open: hostOpen });
  stub("single-player-modal", { open: vi.fn() });
  stub("desktop-status-bar", { wiggle: vi.fn() });

  joinLobbyEvents = [];
  onJoinLobby = (e: Event) => joinLobbyEvents.push(e as CustomEvent);
  document.addEventListener("join-lobby", onJoinLobby);

  messages = [];
  onShowMessage = (e: Event) => {
    messages.push((e as CustomEvent).detail?.message);
  };
  window.addEventListener("show-message", onShowMessage);
});

afterEach(() => {
  document.removeEventListener("join-lobby", onJoinLobby);
  window.removeEventListener("show-message", onShowMessage);
  document.dispatchEvent(new CustomEvent("leave-lobby"));
  document.body.innerHTML = "";
  window.BOOTSTRAP_CONFIG = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("LobbyFlow's outage seed at init", () => {
  it("gates the host door when the outage was confirmed before init ran", async () => {
    const SL = await import("../src/client/ServerList");
    const LF = await import("../src/client/LobbyFlow");
    const { PLAY_SCENARIO_EVENT } =
      await import("../src/client/scenario/BrowserPick");
    const { lobbyCard } = await import("../src/client/components/LobbyCard");
    const { GameMapType, GameMode } =
      await import("@openfront/engine-api/game/GameTypes");
    const { render } = await import("lit");

    // Drive the real ServerList to a confirmed outage. No
    // "backend-reachability" event reaches LobbyFlow from this: it has not
    // initialized yet, so the accessor is the sole path by which it can
    // know -- exactly the OPE-396 hole the seed exists to close.
    fetchMock.mockImplementation(async () => {
      throw new TypeError("network down");
    });
    await SL.ensureServerList();
    await SL.retryServerList();
    expect(SL.backendUnreachableConfirmed()).toBe(true);

    LF.initLobbyFlow();
    expect(LF.lobbyFlowState().backendOutage).toBe(true);

    document.dispatchEvent(
      new CustomEvent(PLAY_SCENARIO_EVENT, {
        detail: { mode: "host", pick: PICK },
      }),
    );
    expect(hostOpen).not.toHaveBeenCalled();
    expect(messages).toContain("common.backend_unreachable");

    // ...and the card that came over the socket still joins, from the same seed.
    const lobby = {
      gameID: "public-1",
      numClients: 3,
      publicGameType: "ffa",
      gameConfig: {
        gameMap: GameMapType.GiantWorldMap,
        gameMode: GameMode.FFA,
        maxPlayers: 8,
      },
    } as Parameters<typeof lobbyCard>[0]["lobby"];
    const container = document.createElement("div");
    document.body.appendChild(container);
    render(
      lobbyCard({
        lobby,
        subtitle: "FFA",
        timeDisplay: "3",
        blocked: LF.shouldBlockSocketSourcedAction(null, null),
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
    container.querySelector<HTMLButtonElement>("button.group")!.click();

    expect(joinLobbyEvents).toHaveLength(1);
    expect(joinLobbyEvents[0].detail.gameID).toBe("public-1");

    SL.resetServerList();
  });
});
