// @vitest-environment jsdom
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { capturePagePin, resetPagePinForTests } from "../src/client/PagePin";

// OPE-255, ported from the deleted <game-mode-selector> suite. The public
// lobby feed stops when a game starts (Main calls stopLobbyFeed()), and its
// only (re)start paths are initLobbyFlow() and the in-place menu restore in
// handleLeaveLobby. Nothing may leave it stranded shut -- or reopen a feed
// Main closed for a game.
//
// jsdom has no WebSocket worth talking to and this test is about the
// lifecycle, not the wire, so the socket is a spy.
const { socketCalls } = vi.hoisted(() => ({
  socketCalls: {
    started: 0,
    stopped: 0,
    lastStart: undefined as { refreshList?: boolean } | undefined,
  },
}));

vi.mock("../src/client/LobbySocket", () => ({
  PublicLobbySocket: class {
    start(options?: { refreshList?: boolean }): void {
      socketCalls.started++;
      socketCalls.lastStart = options;
    }
    stop(): void {
      socketCalls.stopped++;
    }
  },
}));

// The suppression tests below need to see whether the prompt actually fired;
// everything else in InGameModal stays real.
vi.mock("../src/client/InGameModal", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/client/InGameModal")>();
  return {
    ...actual,
    // Never resolves: the real flow reloads the page after the alert, which
    // has no business running under jsdom.
    showInGameAlert: vi.fn(() => new Promise<void>(() => {})),
  };
});

import { showInGameAlert } from "../src/client/InGameModal";
import * as LobbyFlow from "../src/client/LobbyFlow";

function setSession(detail: { status: string; reason?: string }) {
  document.dispatchEvent(new CustomEvent("desktop-session-state", { detail }));
}

// The module registers its listeners once for its lifetime (the old element
// registered per mount), so the suite shares one init and resets state
// through the same events/exports production uses.
beforeAll(() => {
  LobbyFlow.initLobbyFlow();
});

beforeEach(() => {
  LobbyFlow.stopLobbyFeed();
  LobbyFlow.resetJoinState();
  setSession({ status: "signed-in" });
  document.dispatchEvent(
    new CustomEvent("desktop-update-state", { detail: null }),
  );
  document.dispatchEvent(
    new CustomEvent("backend-reachability", {
      detail: { reachable: true, confirmed: false },
    }),
  );
  socketCalls.started = 0;
  socketCalls.stopped = 0;
  vi.mocked(showInGameAlert).mockClear();
  // Baseline: one dial, from the start this reset performs.
  LobbyFlow.startLobbyFeed();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(showInGameAlert).mockClear();
  resetPagePinForTests();
});

describe("LobbyFlow public-lobby feed lifecycle", () => {
  it("stopLobbyFeed/startLobbyFeed are inverses", () => {
    LobbyFlow.stopLobbyFeed();
    expect(socketCalls.stopped).toBe(1);

    LobbyFlow.startLobbyFeed();
    expect(socketCalls.started).toBe(2);
  });

  // The regression OPE-255 was about: a stopped socket must be able to come
  // back without any element being torn down and recreated.
  it("reconnects after a stop, twice over", () => {
    LobbyFlow.stopLobbyFeed();
    LobbyFlow.startLobbyFeed();
    LobbyFlow.stopLobbyFeed();
    LobbyFlow.startLobbyFeed();

    expect(socketCalls.stopped).toBe(2);
    expect(socketCalls.started).toBe(3);
  });
});

// The socket is NOT scoped to the homepage: Main only stops it when a game
// actually starts, so it is still listening while the player waits in a
// lobby. An update/drain prompt firing there would reload the player out of
// a lobby the draining deployment deliberately lets finish — it must be
// deferred until they leave.
describe("LobbyFlow update prompt deferral", () => {
  it("defers the prompt while the player is in a lobby", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "abc" } }),
    );
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(true);

    LobbyFlow.handleLobbyUpdateAvailable();

    expect(showInGameAlert).not.toHaveBeenCalled();
  });

  it("re-fires the prompt when the player leaves the lobby", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "abc" } }),
    );
    LobbyFlow.handleLobbyUpdateAvailable();
    expect(showInGameAlert).not.toHaveBeenCalled();

    document.dispatchEvent(new CustomEvent("leave-lobby"));

    expect(showInGameAlert).toHaveBeenCalledTimes(1);
  });
});

// A versioned replay shell (replay.<domain>/<gameId>) is pinned to the
// archived game's build on purpose, but its baked-in serverHost points at a
// live deployment running a newer build — so the lobby socket's commit
// compare fires on every load, and reloading re-serves the same immutable
// shell: the prompt would loop forever.
describe("LobbyFlow update prompt on the replay shell host", () => {
  it("suppresses the prompt on replay.<domain>", () => {
    vi.stubGlobal("location", { hostname: "replay.openfront.io" });

    LobbyFlow.handleLobbyUpdateAvailable();

    expect(showInGameAlert).not.toHaveBeenCalled();
  });

  it("still prompts on ordinary hosts", () => {
    vi.stubGlobal("location", { hostname: "openfront.io" });

    LobbyFlow.handleLobbyUpdateAvailable();

    expect(showInGameAlert).toHaveBeenCalledTimes(1);
  });
});

// A page pinned under /v/<commit>/ sits on a draining build on purpose, so
// the lobby feed's drain signal fires on every load. Prompting would strip
// the pin, reload at latest, and be re-pinned straight back -- the loop the
// pinned-page work exists to prevent (see isOutdated and ClientGameRunner's
// version_mismatch handler for the other two exits).
describe("LobbyFlow update prompt on a pinned /v/<commit>/ page", () => {
  it("suppresses the prompt when the page is pinned to a version", () => {
    vi.stubGlobal("location", {
      hostname: "openfront.io",
      pathname: "/v/5ccc50a7/game/dAbCd12345",
    });
    // isPinnedToAVersion answers from the pin captured at boot (PagePin.ts),
    // so take it against the stubbed location, as Client.initialize() does.
    capturePagePin();

    LobbyFlow.handleLobbyUpdateAvailable();

    expect(showInGameAlert).not.toHaveBeenCalled();
  });

  it("still prompts at a version-free path", () => {
    vi.stubGlobal("location", {
      hostname: "openfront.io",
      pathname: "/game/dAbCd12345",
    });
    capturePagePin();

    LobbyFlow.handleLobbyUpdateAvailable();

    expect(showInGameAlert).toHaveBeenCalledTimes(1);
  });
});

// The feed is closed while the desktop session is gated -- every join it
// could offer would be refused -- and reopened when the session comes back.
// Main's own stopLobbyFeed() still wins: a session change must never reopen
// a feed Main closed for a game.
describe("LobbyFlow feed while the desktop session is gated", () => {
  it("closes the feed when the session drops and reopens it when it returns", () => {
    expect(socketCalls.started).toBe(1);

    setSession({ status: "signed-out", reason: "steam-unavailable" });
    expect(socketCalls.stopped).toBe(1);

    setSession({ status: "signed-in" });
    expect(socketCalls.started).toBe(2);
  });

  it("does not churn the socket on a session change that keeps it gated", () => {
    setSession({ status: "signed-out", reason: "steam-unavailable" });
    setSession({ status: "retrying" });
    setSession({ status: "signed-out", reason: "steam-unavailable" });
    expect(socketCalls.stopped).toBe(1);
    expect(socketCalls.started).toBe(1);
  });

  it("does not reopen a feed Main stopped for a game", () => {
    LobbyFlow.stopLobbyFeed();
    setSession({ status: "signed-out", reason: "steam-unavailable" });
    setSession({ status: "signed-in" });
    expect(socketCalls.started).toBe(1);

    LobbyFlow.startLobbyFeed();
    expect(socketCalls.started).toBe(2);
  });

  it("keeps a startLobbyFeed() while gated closed until the session returns", () => {
    setSession({ status: "signed-out", reason: "steam-unavailable" });
    LobbyFlow.stopLobbyFeed();
    LobbyFlow.startLobbyFeed();
    expect(socketCalls.started).toBe(1);

    setSession({ status: "signed-in" });
    expect(socketCalls.started).toBe(2);
  });
});
