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
import type { DesktopUpdateState } from "../src/client/DesktopShell";
import * as ServerList from "../src/client/ServerList";

// The public-lobby socket is a no-op here: unreachable in jsdom, and this
// file is about the gate the scenario door consults, not the wire.
vi.mock("../src/client/LobbySocket", () => ({
  PublicLobbySocket: class {
    start(): void {}
    stop(): void {}
  },
}));

// The lobby modals load on demand; the stubs below stand in for loaded ones,
// so whenModalLoaded opens immediately as if the chunk were already here.
vi.mock("../src/client/LazyModals", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/client/LazyModals")>()),
  whenModalLoaded: (_tag: string, open: () => void) => open(),
}));

import * as LobbyFlow from "../src/client/LobbyFlow";
import { PLAY_SCENARIO_EVENT } from "../src/client/scenario/BrowserPick";

/**
 * The pure predicates are covered in LobbyFlowGating.test.ts and
 * ReachabilityGating.test.ts. What they cannot see is whether the surviving
 * entry point -- the scenario browser's play door, which used to be the
 * deleted selector's handler -- actually CONSULTS the gate before opening
 * Host. So this drives real PLAY_SCENARIO_EVENTs on document into gated and
 * ungated states, through the real events LobbyFlow listens to.
 */
let soloOpen: ReturnType<typeof vi.fn>;
let hostOpen: ReturnType<typeof vi.fn>;
let wiggle: ReturnType<typeof vi.fn>;

function stub(tag: string, methods: Record<string, unknown>): void {
  const el = document.createElement(tag);
  Object.assign(el, methods);
  document.body.appendChild(el);
}

const PICK = {
  kind: "scenario",
  entry: { id: "abcdefghijklmnopqrstuv", version: 1 },
} as never;

function play(mode: "solo" | "host") {
  document.dispatchEvent(
    new CustomEvent(PLAY_SCENARIO_EVENT, { detail: { mode, pick: PICK } }),
  );
}

function setUpdate(state: DesktopUpdateState | null) {
  document.dispatchEvent(
    new CustomEvent("desktop-update-state", { detail: state }),
  );
}

function setSession(detail: { status: string; reason?: string }) {
  document.dispatchEvent(new CustomEvent("desktop-session-state", { detail }));
}

function setOutage(confirmed: boolean) {
  document.dispatchEvent(
    new CustomEvent("backend-reachability", {
      detail: { reachable: !confirmed, confirmed },
    }),
  );
}

const STAGED: DesktopUpdateState = { status: "staged", bytes: 10, total: 10 };
const CURRENT: DesktopUpdateState = {
  status: "current",
  bytes: 0,
  total: 0,
};

beforeAll(() => {
  soloOpen = vi.fn();
  hostOpen = vi.fn();
  wiggle = vi.fn();
  stub("single-player-modal", { open: soloOpen });
  stub("host-lobby-modal", { open: hostOpen });
  stub("desktop-status-bar", { wiggle });
  LobbyFlow.initLobbyFlow();
});

beforeEach(() => {
  LobbyFlow.resetJoinState();
  setUpdate(CURRENT);
  setSession({ status: "signed-in" });
  setOutage(false);
  soloOpen.mockClear();
  hostOpen.mockClear();
  wiggle.mockClear();
});

afterEach(() => {
  LobbyFlow.resetJoinState();
  setOutage(false);
});

describe("the scenario door", () => {
  it("opens Solo with the pick when ungated", () => {
    play("solo");
    expect(soloOpen).toHaveBeenCalledWith({ pick: PICK });
    expect(wiggle).not.toHaveBeenCalled();
  });

  it("opens Host with the pick when ungated", () => {
    play("host");
    expect(hostOpen).toHaveBeenCalledWith({ pick: PICK });
    expect(wiggle).not.toHaveBeenCalled();
  });

  // Solo runs entirely in-client, so the multiplayer gates do not apply to
  // it: a staged update must not strand a scenario the player owns locally.
  it("still opens Solo while an update is staged", () => {
    setUpdate(STAGED);

    play("solo");

    expect(soloOpen).toHaveBeenCalledWith({ pick: PICK });
  });

  it("refuses Host while an update is staged, and says why", () => {
    setUpdate(STAGED);

    play("host");

    expect(hostOpen).not.toHaveBeenCalled();
    // Refusing silently would look like a broken button.
    expect(wiggle).toHaveBeenCalledTimes(1);
  });

  it("refuses Host while the backend is confirmed unreachable, and retries the list", () => {
    const probe = vi
      .spyOn(ServerList, "retryServerList")
      .mockResolvedValue("fallback");
    try {
      setOutage(true);

      play("host");

      expect(hostOpen).not.toHaveBeenCalled();
      // The refused click itself probes: on the web there is no status bar
      // to read the reason from (wiggle still fires, harmlessly).
      expect(probe).toHaveBeenCalledTimes(1);
    } finally {
      probe.mockRestore();
    }
  });

  it("refuses Host while the desktop session is gated", () => {
    setSession({ status: "signed-out", reason: "steam-unavailable" });

    play("host");

    expect(hostOpen).not.toHaveBeenCalled();
    expect(wiggle).toHaveBeenCalledTimes(1);
  });

  it("opens neither Solo nor Host while the player is in a lobby", () => {
    document.dispatchEvent(
      new CustomEvent("join-lobby", { detail: { gameID: "abc" } }),
    );
    expect(LobbyFlow.lobbyFlowState().inLobby).toBe(true);

    play("solo");
    play("host");

    expect(soloOpen).not.toHaveBeenCalled();
    expect(hostOpen).not.toHaveBeenCalled();
  });
});
