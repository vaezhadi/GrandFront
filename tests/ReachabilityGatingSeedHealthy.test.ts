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
 * The control for ReachabilityGatingSeed.test.ts (see there for why the
 * seed needs its own file and a single dynamic-import test): a 404 is an
 * answer, so a site with no list at all is still a reachable backend, and
 * the seed must leave the host door open.
 */
let hostOpen: ReturnType<typeof vi.fn>;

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

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 404 })),
  );
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});

  hostOpen = vi.fn();
  stub("host-lobby-modal", { open: hostOpen });
  stub("single-player-modal", { open: vi.fn() });
  stub("desktop-status-bar", { wiggle: vi.fn() });
});

afterEach(() => {
  document.dispatchEvent(new CustomEvent("leave-lobby"));
  document.body.innerHTML = "";
  window.BOOTSTRAP_CONFIG = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("LobbyFlow's outage seed at init (healthy control)", () => {
  it("does not gate the host door when the seed attempt SUCCEEDED", async () => {
    const SL = await import("../src/client/ServerList");
    const LF = await import("../src/client/LobbyFlow");
    const { PLAY_SCENARIO_EVENT } =
      await import("../src/client/scenario/BrowserPick");

    await SL.ensureServerList();
    expect(SL.backendUnreachableConfirmed()).toBe(false);

    LF.initLobbyFlow();
    expect(LF.lobbyFlowState().backendOutage).toBe(false);

    document.dispatchEvent(
      new CustomEvent(PLAY_SCENARIO_EVENT, {
        detail: { mode: "host", pick: PICK },
      }),
    );
    expect(hostOpen).toHaveBeenCalled();

    SL.resetServerList();
  });
});
