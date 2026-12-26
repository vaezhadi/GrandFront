import { GameType } from "@openfront/engine-api/game/GameTypes";
import { getDesktopSessionState } from "./Auth";
import {
  getDesktopUpdateState,
  isDesktopShell,
  isSteamShell,
  multiplayerAllowed,
  multiplayerAllowedForSession,
  type DesktopSessionState,
  type DesktopUpdateState,
} from "./DesktopShell";
import type { HostLobbyModal } from "./HostLobbyModal";
import { showInGameAlert } from "./InGameModal";
import { whenModalLoaded } from "./LazyModals";
import { on } from "./Lifecycle";
import { PublicLobbySocket } from "./LobbySocket";
import type { JoinLobbyEvent } from "./Main";
import {
  PLAY_SCENARIO_EVENT,
  type PlayScenarioRequest,
} from "./scenario/BrowserPick";
import {
  backendUnreachableConfirmed,
  isPinnedToAVersion,
  manualRetryAvailable,
  retryServerList,
  type BackendReachabilityDetail,
} from "./ServerList";
import type { SinglePlayerModal } from "./SinglePlayerModal";
import { reloadForUpdate, showToast, translateText } from "./Utils";
import { isReplayShellHost } from "./VersionedReplay";

/**
 * The menu lobby engine: multiplayer gates, join-state tracking, the
 * public-lobby socket's lifecycle and the scenario browser's play door.
 *
 * This lived inside <game-mode-selector> until the OpenFront main page was
 * deleted wholesale. None of it is main-page UI — Main's join funnel, the
 * detailed lobby view and the scenario browser all reach it — so it moved
 * here as a module with the same semantics, minus the cards it used to
 * render. `initLobbyFlow()` is called once at boot; the listeners it
 * registers live for the page's lifetime, exactly as they did inside the
 * never-disconnected <play-page>.
 *
 * The reachability rule everything below obeys: the server-list API's
 * health is NOT a signal about the game servers. Only API-dependent entry
 * points consult it (shouldBlockMultiplayerAction); socket-sourced ones
 * (shouldBlockSocketSourcedAction, joins) deliberately do not.
 */

/* ------------------------------------------------------------------ gates */

/** The debounced outage signal: one missed heartbeat must not dim controls. */
export function multiplayerAllowedForBackend(backendOutage: boolean): boolean {
  return !backendOutage;
}

/**
 * Whether an API-dependent multiplayer entry point should refuse to act.
 * A null update/session means that bridge is absent (the web build), so it
 * gates nothing; any one of the three alone is enough to block.
 * `backendOutage` is a required parameter so an entry point cannot forget
 * to pass it and silently stay ungated.
 */
export function shouldBlockMultiplayerAction(
  update: DesktopUpdateState | null,
  session: DesktopSessionState | null,
  backendOutage: boolean,
): boolean {
  if (update !== null && !multiplayerAllowed(update)) return true;
  if (session !== null && !multiplayerAllowedForSession(session)) return true;
  if (!multiplayerAllowedForBackend(backendOutage)) return true;
  return false;
}

/**
 * The same gate for an action whose target arrived over a live game-server
 * socket (a lobby card, any join): reachability is not an input, because a
 * target in front of the player arrived over a still-open socket that the
 * list API's health says nothing about.
 */
export function shouldBlockSocketSourcedAction(
  update: DesktopUpdateState | null,
  session: DesktopSessionState | null,
): boolean {
  return shouldBlockMultiplayerAction(update, session, false);
}

/** Whether the public-lobby feed should be closed (gated desktop session). */
function lobbyFeedSuspended(session: DesktopSessionState | null): boolean {
  return session !== null && !multiplayerAllowedForSession(session);
}

/**
 * Tells the player why a multiplayer action was refused — and, on the web,
 * acts as the retry it tells them to make. Desktop already shows the reason
 * in its status bar, so the click lands there as a wiggle; the web has no
 * status bar, so an unreachable backend gets a transient message and the
 * click itself probes via retryServerList (throttled by the same manual
 * retry policy as the desktop button).
 */
export function reportMultiplayerRefusal(backendOutage: boolean): void {
  (
    document.querySelector("desktop-status-bar") as
      | (HTMLElement & { wiggle?: () => void })
      | null
  )?.wiggle?.();
  if (!isDesktopShell() && backendOutage) {
    if (manualRetryAvailable()) {
      retryServerList().catch((err: unknown) => {
        console.warn("server list retry from a refused click failed", err);
      });
    }
    showToast(translateText("common.backend_unreachable"), "red");
  }
}

/**
 * Whether the multiplayer gate applies to a given join at all. Single-player
 * runs entirely in-client and a replay simulates from an archived record, so
 * neither needs a session, an up-to-date build, or a backend that is up.
 */
export function joinIsGateable(lobby: JoinLobbyEvent): boolean {
  return (
    lobby.gameStartInfo?.config.gameType !== GameType.Singleplayer &&
    lobby.gameRecord === undefined
  );
}

/**
 * The whole gate decision for one join. Backend reachability is deliberately
 * NOT an input: every source that dispatches a join has already reached a
 * server to produce it, and the outage signal tracks the separate
 * server-list API. Main adds only the shell check around this.
 */
export function shouldBlockJoin(
  lobby: JoinLobbyEvent,
  update: DesktopUpdateState | null,
  session: DesktopSessionState | null,
): boolean {
  if (!joinIsGateable(lobby)) return false;
  return shouldBlockSocketSourcedAction(update, session);
}

/* ------------------------------------------------------------------ state */

let desktopUpdateState: DesktopUpdateState | null = null;
let desktopSessionState: DesktopSessionState | null = null;
let backendOutage = false;
// True from join-lobby until leave-lobby: the player is waiting in (or
// loading into) a lobby. Not scoped to any page — Main stops the feed only
// when a game actually starts, so this stays true through the lobby wait.
let inLobby = false;
let joiningLobbyId: string | null = null;
// Whether Main wants the feed open at all (false from game start until the
// player is back at the menu), kept apart from socket state so a session
// change can close and reopen the feed without forgetting that.
let feedWanted = false;
// A version-drain signal arrived during a lobby wait; prompt on leave-lobby.
let updateDeferred = false;
let initialized = false;

/** Snapshot for tests; the live state above stays module-private. */
export function lobbyFlowState(): {
  desktopUpdateState: DesktopUpdateState | null;
  desktopSessionState: DesktopSessionState | null;
  backendOutage: boolean;
  inLobby: boolean;
  joiningLobbyId: string | null;
  feedWanted: boolean;
} {
  return {
    desktopUpdateState,
    desktopSessionState,
    backendOutage,
    inLobby,
    joiningLobbyId,
    feedWanted,
  };
}

/* ------------------------------------------------- public lobby feed socket
 *
 * The feed's lobby list had exactly one consumer — the deleted lobby
 * cards — but the socket also carries the version-drain signal behind the
 * web build's update prompt, so the connection and its lifecycle (Main
 * stops it at game start, restarts it when the menu is restored in place)
 * are preserved. Snapshots are simply not consumed any more.
 */

const lobbySocket = new PublicLobbySocket(() => {}, {
  onUpdateAvailable: () => handleLobbyUpdateAvailable(),
});

/** Re-open the feed after stop() (safe when already running). */
export function startLobbyFeed(): void {
  inLobby = false;
  joiningLobbyId = null;
  feedWanted = true;
  if (lobbyFeedSuspended(desktopSessionState)) return;
  void lobbySocket.start();
}

/** Close the feed (game start). Also clears nothing else: join state is
 * reset by releaseRefusedJoin/resetJoinState and the leave-lobby event. */
export function stopLobbyFeed(): void {
  feedWanted = false;
  lobbySocket.stop();
}

/**
 * The lobby socket (or a drain signal) says this deployment is being
 * replaced: prompt a reload — except on shells that manage their own
 * updates (desktop overlay, replay host, /v/<commit>/ pins), and never
 * mid-lobby-wait, where the prompt defers until the player leaves.
 */
export function handleLobbyUpdateAvailable(): void {
  if (isDesktopShell()) return;
  if (isReplayShellHost(window.location.hostname)) return;
  if (isPinnedToAVersion()) return;
  if (inLobby) {
    updateDeferred = true;
    return;
  }
  void showInGameAlert(translateText("update_available.message")).then(() => {
    reloadForUpdate();
  });
}

/* --------------------------------------------------------------- join state */

function noteJoinLobby(e?: Event): void {
  if (e?.defaultPrevented) return;
  inLobby = true;
  const detail = (e as CustomEvent<JoinLobbyEvent> | undefined)?.detail;
  if (detail?.gameID) {
    joiningLobbyId = detail.gameID;
  }
}

function noteLeaveLobby(): void {
  inLobby = false;
  joiningLobbyId = null;
  if (updateDeferred) {
    updateDeferred = false;
    handleLobbyUpdateAvailable();
  }
}

/** Main calls this when a leave resets the menu without a navigation. */
export function resetJoinState(): void {
  inLobby = false;
  joiningLobbyId = null;
}

/**
 * A join was refused before it began: release the joining lock, but only
 * the lock this refusal owns — an undefined gameID, or the game we are
 * actually joining, or no lock held at all.
 */
export function releaseRefusedJoin(gameID?: string): void {
  if (
    gameID === undefined ||
    joiningLobbyId === gameID ||
    joiningLobbyId === null
  ) {
    inLobby = false;
    joiningLobbyId = null;
  }
}

/* ------------------------------------------------------------- scenario door
 *
 * The scenario browser's Play solo / Host buttons fire PLAY_SCENARIO_EVENT;
 * this is the door they always led through (the old selector's handler),
 * minus its username-validity redirect — there is no name field to be
 * invalid any more, so validation can never fail here.
 */

function blockedFromApiAction(): boolean {
  if (
    !shouldBlockMultiplayerAction(
      desktopUpdateState,
      desktopSessionState,
      backendOutage,
    )
  ) {
    return false;
  }
  reportMultiplayerRefusal(backendOutage);
  return true;
}

function openSinglePlayerWithPick(pick: PlayScenarioRequest["pick"]): void {
  if (inLobby) return;
  whenModalLoaded("single-player-modal", () => {
    if (inLobby) return;
    (
      document.querySelector("single-player-modal") as SinglePlayerModal | null
    )?.open({ pick });
  });
}

function openHostWithPick(pick: PlayScenarioRequest["pick"]): void {
  if (inLobby) return;
  if (blockedFromApiAction()) return;
  whenModalLoaded("host-lobby-modal", () => {
    if (inLobby) return;
    (document.querySelector("host-lobby-modal") as HostLobbyModal | null)?.open(
      { pick },
    );
  });
}

function onPlayScenario(e: Event): void {
  const { mode, pick } = (e as CustomEvent<PlayScenarioRequest>).detail;
  if (mode === "solo") {
    openSinglePlayerWithPick(pick);
  } else {
    openHostWithPick(pick);
  }
}

/* -------------------------------------------------------------------- init */

/**
 * Seeds the gate states from the bridges' current values (the events alone
 * would miss replays dispatched before this ran — OPE-396), registers the
 * lifetime listeners, and opens the feed. Called once from bootstrap.
 */
export function initLobbyFlow(): void {
  if (initialized) return;
  initialized = true;

  // The session is the Steam sign-in, so only Steam seeds it.
  if (isDesktopShell()) desktopUpdateState = getDesktopUpdateState();
  if (isSteamShell()) desktopSessionState = getDesktopSessionState();
  // Seeded unconditionally: the backend is just as unreachable on the web,
  // and the heartbeat may settle before init runs.
  backendOutage = backendUnreachableConfirmed();

  // App-lifetime listeners; the returned cleanups are deliberately dropped.
  on(document, "desktop-update-state", (e: Event) => {
    desktopUpdateState = (e as CustomEvent<DesktopUpdateState>).detail;
  });
  on(document, "desktop-session-state", (e: Event) => {
    const next = (e as CustomEvent<DesktopSessionState>).detail;
    const wasSuspended = lobbyFeedSuspended(desktopSessionState);
    desktopSessionState = next;
    const suspended = lobbyFeedSuspended(next);
    if (suspended === wasSuspended || !feedWanted) return;
    if (suspended) {
      lobbySocket.stop();
    } else {
      void lobbySocket.start();
    }
  });
  on(document, "backend-reachability", (e: Event) => {
    backendOutage = (e as CustomEvent<BackendReachabilityDetail>).detail
      .confirmed;
  });
  on(document, "join-lobby", noteJoinLobby);
  on(document, "leave-lobby", noteLeaveLobby);
  on(document, "menu-restored", noteLeaveLobby);
  on(document, PLAY_SCENARIO_EVENT, onPlayScenario);

  startLobbyFeed();
}
