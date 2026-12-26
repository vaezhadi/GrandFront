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

// The feed socket is irrelevant here; LobbyFlow only needs the type to
// exist. (Its lifecycle is covered in LobbyFlowRestart.test.ts.)
vi.mock("../src/client/LobbySocket", () => ({
  PublicLobbySocket: class {
    start(): void {}
    stop(): void {}
  },
}));

import * as LobbyFlow from "../src/client/LobbyFlow";

// Ported from the deleted <game-mode-selector> lock suite: the card/button
// locking UI is gone with the page, but the join-state tracking behind it
// (inLobby / joiningLobbyId) is what Main's refused-join and leave paths
// drive, so its transitions are pinned here against lobbyFlowState().
describe("LobbyFlow join-state tracking", () => {
  beforeAll(() => {
    LobbyFlow.initLobbyFlow();
  });

  beforeEach(() => {
    LobbyFlow.resetJoinState();
  });

  afterEach(() => {
    LobbyFlow.resetJoinState();
  });

  it("starts unlocked", () => {
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();
  });

  it("locks on join-lobby, recording the game", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "ffa-game-123" } }),
    );

    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(true);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBe("ffa-game-123");
  });

  it("ignores defaultPrevented join-lobby events from external modals", () => {
    const prevent = (e: Event) => e.preventDefault();
    document.addEventListener("join-lobby", prevent, {
      capture: true,
      once: true,
    });
    try {
      document.dispatchEvent(
        new CustomEvent("join-lobby", {
          detail: { gameID: "ffa-game-123" },
          cancelable: true,
        }),
      );
      expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
      expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();
    } finally {
      document.removeEventListener("join-lobby", prevent, { capture: true });
    }
  });

  it("unlocks on leave-lobby and on menu-restored", () => {
    const join = () =>
      document.dispatchEvent(
        new CustomEvent("join-lobby", { detail: { gameID: "ffa-game-123" } }),
      );

    join();
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(true);

    document.dispatchEvent(new CustomEvent("leave-lobby"));
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();

    join();
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(true);

    document.dispatchEvent(new CustomEvent("menu-restored"));
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();
  });

  // The refusal Main reports when its funnel turns a join away: only the
  // lock that refusal owns is released, so a newer join already in flight
  // keeps its lock (and its deferred-update state) intact.
  it("releaseRefusedJoin releases only its own game's lock", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "ffa-game-123" } }),
    );

    LobbyFlow.releaseRefusedJoin("unrelated-game");
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(true);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBe("ffa-game-123");

    LobbyFlow.releaseRefusedJoin("ffa-game-123");
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();
  });

  it("releaseRefusedJoin() with no gameID releases whatever lock is held", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "ffa-game-123" } }),
    );

    LobbyFlow.releaseRefusedJoin();

    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();
  });

  it("resetJoinState clears the lock outright", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "ffa-game-123" } }),
    );

    LobbyFlow.resetJoinState();

    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();
  });

  it("startLobbyFeed clears the lock (the in-place menu restore)", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "ffa-game-123" } }),
    );

    LobbyFlow.startLobbyFeed();

    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(false);
    expect(LobbyFlow.lobbyFlowState().joiningLobbyId).toBeNull();
  });
});
