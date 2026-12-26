import { beforeEach, describe, expect, it, vi } from "vitest";

// The stateful player-name engine (PlayerName.ts), ported from the deleted
// <username-input> suites (steam/viverse/validation/verified-route). The
// element's rendering and typing cases died with the element; what remains
// under test is the behaviour the join paths actually consume: seeding,
// stored-name precedence, verified defaults, the clan tag and the lapse
// notice. The pure precedence rules stay in PlayerName.test.ts.
//
// Module state is loaded once per session by design, so every test re-imports
// the graph fresh (vi.resetModules) against a cleared localStorage.
const { alertMock } = vi.hoisted(() => ({
  alertMock: vi.fn(async (_message: string) => true),
}));

vi.mock("../../src/client/InGameModal", () => ({
  showInGameAlert: (message: string) => alertMock(message),
  showInGameConfirm: vi.fn(async () => false),
}));

// Echo keys (plus interpolations) so assertions read as i18n keys, matching
// the old boundary stubs.
vi.mock("../../src/client/Translate", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/client/Translate")>();
  return {
    ...actual,
    translateText: (key: string, vars?: Record<string, unknown>) =>
      vars ? `${key}:${JSON.stringify(vars)}` : key,
  };
});

type PlayerNameModule = typeof import("../../src/client/PlayerName");
type SteamSDKModule = typeof import("../../src/client/SteamSDK");
type GamePortalModule = typeof import("../../src/client/GamePortal");
type UserSettingsModule = typeof import("../../src/client/UserSettings");

let PN: PlayerNameModule;
let steam: SteamSDKModule["steamSDK"];
let portal: GamePortalModule["gamePortal"];
let UserSettingsCls: UserSettingsModule["UserSettings"];

async function loadModules() {
  PN = await import("../../src/client/PlayerName");
  steam = (await import("../../src/client/SteamSDK")).steamSDK;
  portal = (await import("../../src/client/GamePortal")).gamePortal;
  UserSettingsCls = (await import("../../src/client/UserSettings"))
    .UserSettings;
}

async function freshModules() {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  alertMock.mockClear();
  await loadModules();
}

beforeEach(freshModules);

const flush = () => new Promise((r) => setTimeout(r, 0));

function broadcast(detail: unknown) {
  document.dispatchEvent(new CustomEvent("userMeResponse", { detail }));
}

/* ------------------------------------------------------------ Steam seeding */

function onSteam(name: string | Promise<{ steamId: string; name: string }>) {
  vi.spyOn(steam, "isOnSteam").mockReturnValue(true);
  vi.spyOn(steam, "getUser").mockReturnValue(
    Promise.resolve(
      typeof name === "string" ? { steamId: "77", name } : name,
    ) as never,
  );
}

describe("Steam persona seeding", () => {
  it("seeds and persists the Steam persona when nothing is stored", async () => {
    onSteam("Ada");
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe("Ada");
    expect(localStorage.getItem("username")).toBe("Ada");
  });

  it("keeps an already-stored username", async () => {
    localStorage.setItem("username", "MyName");
    onSteam("Ada");
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe("MyName");
  });

  it("strips brackets from the Steam persona", async () => {
    onSteam("[Ada]");
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe("Ada");
  });

  it("keeps a valid generated name when nothing of the persona survives", async () => {
    onSteam("日本語");
    const seeded = PN.playerNameSeeded();
    // Captured synchronously, before the async getUser() seed resolves: this
    // is the generated anon name the load just produced.
    const generated = PN.resolveCurrentPlayerName().name;
    await seeded;
    // The unusable persona must be rejected and the exact generated name kept
    // — not merely replaced by some other valid name.
    expect(PN.resolveCurrentPlayerName().name).toBe(generated);
    expect(generated.length).toBeGreaterThan(0);
    // Still ours, so a later launch or a Steam rename gets another go.
    expect(localStorage.getItem("usernameIsGenerated")).toBe("true");
  });

  // The old rule ran the persona through validateUsername() and threw the
  // whole thing away on any failure, so most real Steam personas — which
  // carry decoration — produced a guest name. This is the launch bug.
  it.each([
    ["🔥Ada🔥", "Ada"],
    ["José", "José"],
    ["Müller-42", "Müller-42"],
    ["★★ Ada Lovelace ★★", "Ada Lovelace"],
    ["日本語Ada", "Ada"],
    ["Ada Lovelace the Countess of Lovelace", "Ada Lovelace the"],
  ])("seeds %s as %s rather than a guest name", async (persona, expected) => {
    onSteam(persona);
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe(expected);
    expect(localStorage.getItem("username")).toBe(expected);
    // A seeded persona is the player's own identity, not ours to overwrite.
    expect(localStorage.getItem("usernameIsGenerated")).toBe("false");
  });

  // The seed used to be gated on empty localStorage, so one launch that
  // finished before getUser() resolved left a generated name that nothing
  // would ever replace.
  it("reseeds over a name we generated", async () => {
    localStorage.setItem("username", "AnonAnchor");
    localStorage.setItem("usernameIsGenerated", "true");
    onSteam("Ada");
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe("Ada");
    expect(localStorage.getItem("username")).toBe("Ada");
  });

  // Installs from before the flag existed have no key to read, so the name's
  // own shape is what un-poisons them.
  it("reseeds over a generated name stored before the flag existed", async () => {
    localStorage.setItem("username", "AnonAnchor3");
    onSteam("Ada");
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe("Ada");
  });

  it("never reseeds over a name the player typed", async () => {
    localStorage.setItem("username", "MyCoolName");
    localStorage.setItem("usernameIsGenerated", "false");
    onSteam("Ada");
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe("MyCoolName");
    expect(localStorage.getItem("username")).toBe("MyCoolName");
  });

  it("never reseeds over a pre-flag name that is not one of ours", async () => {
    localStorage.setItem("username", "MyCoolName");
    onSteam("Ada");
    await PN.playerNameSeeded();
    expect(PN.resolveCurrentPlayerName().name).toBe("MyCoolName");
  });

  it("does not reseed off Steam", async () => {
    localStorage.setItem("username", "AnonAnchor");
    localStorage.setItem("usernameIsGenerated", "true");
    vi.spyOn(steam, "isOnSteam").mockReturnValue(false);
    const getUser = vi.spyOn(steam, "getUser");
    await PN.playerNameSeeded();
    expect(getUser).not.toHaveBeenCalled();
    expect(PN.resolveCurrentPlayerName().name).toBe("AnonAnchor");
  });
});

/* ------------------------------------------------------------- portal names */

function onPortal(
  name: "viverse" | "poki",
  accountName: string | null | Promise<string | null>,
) {
  vi.spyOn(portal, "isOnGamePortal").mockReturnValue(true);
  vi.spyOn(portal, "name").mockReturnValue(name);
  vi.spyOn(portal, "getUsername").mockReturnValue(Promise.resolve(accountName));
  vi.spyOn(portal, "addAuthListener").mockResolvedValue(undefined);
}

async function settlePortal() {
  await PN.playerNameSeeded();
  await flush();
}

describe("portal account names", () => {
  it("starts from the VIVERSE name when nothing is stored", async () => {
    onPortal("viverse", "Ada");
    await settlePortal();
    expect(PN.resolveCurrentPlayerName().name).toBe("Ada");
    expect(localStorage.getItem("username")).toBe("Ada");
    // Ours, not the player's: another account here gets its own name.
    expect(localStorage.getItem("usernameIsGenerated")).toBe("true");
  });

  // The bug: every page load started from a guest name and then applied the
  // account name, so a name the player typed was gone by the next session.
  // (Typed then; now the same storage state the join paths must respect.)
  it("keeps a stored player name across page loads", async () => {
    localStorage.setItem("username", "Countess");
    localStorage.setItem("usernameIsGenerated", "false");
    onPortal("viverse", "Ada");
    await settlePortal();
    expect(PN.resolveCurrentPlayerName().name).toBe("Countess");
    expect(localStorage.getItem("username")).toBe("Countess");
  });

  it("gives another VIVERSE account its own name", async () => {
    localStorage.setItem("username", "Ada");
    localStorage.setItem("usernameIsGenerated", "true");
    onPortal("viverse", "Grace");
    await settlePortal();
    expect(PN.resolveCurrentPlayerName().name).toBe("Grace");
  });

  it("doesn't pass an account's name to a player without one", async () => {
    localStorage.setItem("username", "Ada");
    localStorage.setItem("usernameIsGenerated", "true");
    onPortal("viverse", null);
    await settlePortal();
    const name = PN.resolveCurrentPlayerName().name;
    expect(name).not.toBe("Ada");
    expect(localStorage.getItem("username")).toBe(name);
  });

  it("doesn't join under an earlier account's name before this one's arrives", async () => {
    localStorage.setItem("username", "Ada");
    localStorage.setItem("usernameIsGenerated", "true");
    let resolve!: (name: string | null) => void;
    onPortal(
      "viverse",
      new Promise<string | null>((r) => {
        resolve = r;
      }),
    );
    const seeded = PN.playerNameSeeded().then(
      () => PN.resolveCurrentPlayerName().name,
    );
    resolve("Grace");
    expect(await seeded).toBe("Grace");
  });

  it("keeps a stored name when the VIVERSE name is unavailable", async () => {
    localStorage.setItem("username", "Countess");
    localStorage.setItem("usernameIsGenerated", "false");
    onPortal("viverse", null);
    await settlePortal();
    expect(PN.resolveCurrentPlayerName().name).toBe("Countess");
  });

  it("persists the VIVERSE account name while anonymize is active and restores it on disable", async () => {
    const settings = new UserSettingsCls();
    settings.setAnonymizeToggle(true);
    onPortal("viverse", "Ada");
    await settlePortal();
    expect(localStorage.getItem("username")).toBe("Ada");

    settings.setAnonymizeToggle(false);
    expect(PN.resolveCurrentPlayerName().name).toBe("Ada");
  });

  it("on Poki still applies the account name in-session without storing it", async () => {
    localStorage.setItem("username", "Countess");
    onPortal("poki", "Ada");
    await settlePortal();
    await flush();
    expect(PN.resolveCurrentPlayerName().name).toBe("Ada");
    expect(localStorage.getItem("username")).toBe("Countess");
  });
});

/* ------------------------------------------------- verified defaults & stored */

function premiumMe() {
  return {
    user: { email: "player@example.com" },
    player: {
      publicId: "p",
      usernameStatus: "premium",
      usernameBase: "RyanTheGreat",
      username: "RyanTheGreat",
      usernameClaimExpiresAt: null,
      nextUsernameChangeAt: null,
    },
  } as never;
}

describe("verified-name resolution", () => {
  it("plays verified by default for a new profile with no preference stored", () => {
    broadcast(premiumMe());
    const resolved = PN.resolveCurrentPlayerName();
    expect(resolved.verified).toBe(true);
    expect(resolved.name).toBe("RyanTheGreat");
  });

  it("stays off for an existing profile that never answered", () => {
    localStorage.setItem("username", "Veteran1");
    localStorage.setItem("usernameIsGenerated", "false");
    broadcast(premiumMe());
    const resolved = PN.resolveCurrentPlayerName();
    expect(resolved.verified).toBe(false);
    expect(resolved.name).toBe("Veteran1");
  });

  it("stays off when the player has explicitly opted out", () => {
    localStorage.setItem("useVerifiedName", "false");
    broadcast(premiumMe());
    expect(PN.resolveCurrentPlayerName().verified).toBe(false);
  });

  it("decides the cohort once and does not revisit it", async () => {
    // First launch on this profile: it has a stored name, so it is not new.
    localStorage.setItem("username", "Veteran1");
    localStorage.setItem("usernameIsGenerated", "false");
    broadcast(premiumMe());
    expect(PN.resolveCurrentPlayerName().verified).toBe(false);

    // The stored name is later cleared; the recorded cohort must stand.
    localStorage.removeItem("username");
    vi.resetModules();
    await loadModules();
    broadcast(premiumMe());
    expect(PN.resolveCurrentPlayerName().verified).toBe(false);
  });

  it("trims a stored name that predates the cap instead of blocking play", () => {
    const long = "Barbarbarbarbarbarbarbarbarbarbarbar";
    localStorage.setItem("username", long);
    localStorage.setItem("usernameIsGenerated", "false");
    const resolved = PN.resolveCurrentPlayerName();
    expect(resolved.name.length).toBeLessThan(long.length);
    expect(long.startsWith(resolved.name)).toBe(true);
  });

  it("rerolls a fresh name when anonymize is active", () => {
    new UserSettingsCls().setAnonymizeToggle(true);
    const first = PN.rerollCurrentPlayerName();
    expect(first.verified).toBe(false);
    expect(first.source).toBe("generated");
    let name = first.name;
    for (let i = 0; i < 5 && name === first.name; i++) {
      name = PN.rerollCurrentPlayerName().name;
    }
    expect(name).not.toBe(first.name);
  });
});

/* ------------------------------------------------------------------ clan tag */

describe("stored clan tag", () => {
  it("returns the stored tag when it is submittable", () => {
    localStorage.setItem("clanTag", "ALLY");
    expect(PN.storedClanTag()).toBe("ALLY");
  });

  it("rejects stored tags that would not be submitted", () => {
    localStorage.setItem("clanTag", "A");
    expect(PN.storedClanTag()).toBeNull();
    localStorage.setItem("clanTag", "TOOLONGTAG");
    expect(PN.storedClanTag()).toBeNull();
  });

  it("clears the stored tag when it matches the rejected one (case-insensitive)", () => {
    localStorage.setItem("clanTag", "ALLY");
    PN.clearStoredClanTag("ally");
    expect(PN.storedClanTag()).toBeNull();
    expect(localStorage.getItem("clanTag")).toBe("");
  });

  it("preserves a newer stored tag", () => {
    localStorage.setItem("clanTag", "BETA");
    PN.clearStoredClanTag("ALLY");
    expect(PN.storedClanTag()).toBe("BETA");
  });

  it("clearing with no expectation clears whatever is stored", () => {
    localStorage.setItem("clanTag", "BETA");
    PN.clearStoredClanTag();
    expect(PN.storedClanTag()).toBeNull();
  });
});

/* -------------------------------------------------------------- lapse notice */

function lapsedMe(expiresAt: string | null) {
  return {
    user: { email: "player@example.com" },
    player: {
      publicId: "p",
      usernameStatus: "claimed",
      usernameBase: "RyanTheGreat",
      username: "RyanTheGreat",
      usernameClaimExpiresAt: expiresAt,
      nextUsernameChangeAt: null,
      rewards: [],
    },
  } as never;
}

function announce(me: unknown) {
  PN.initPlayerNameTracking();
  broadcast(me);
}

describe("claim-grace lapse announcement", () => {
  it("announces the lapse once, naming the name, and spends the marker", () => {
    announce(lapsedMe("2099-01-01T00:00:00.000Z"));
    expect(alertMock).toHaveBeenCalledTimes(1);
    expect(alertMock.mock.calls[0][0]).toContain("username.lapse_notice");
    expect(alertMock.mock.calls[0][0]).toContain("RyanTheGreat");
    expect(localStorage.getItem(PN.LAPSE_NOTICE_KEY)).toBe(
      "RyanTheGreat:reserved",
    );

    broadcast(lapsedMe("2099-01-01T00:00:00.000Z"));
    expect(alertMock).toHaveBeenCalledTimes(1);
  });

  it("uses the at-risk wording once the deadline has passed", () => {
    announce(lapsedMe("2000-01-01T00:00:00.000Z"));
    expect(alertMock.mock.calls[0][0]).toContain(
      "username.lapse_notice_at_risk",
    );
    expect(localStorage.getItem(PN.LAPSE_NOTICE_KEY)).toBe(
      "RyanTheGreat:atrisk",
    );
  });

  it("uses the after-grant wording for a former Steam grant holder", () => {
    localStorage.setItem(
      "steamGrantNotice",
      JSON.stringify({
        p: {
          periodEnd: "2000-01-01T00:00:00.000Z",
          tier: "premium",
          besidePaid: false,
          steam: true,
          welcomed: true,
          endedShown: false,
          seenAt: 0,
        },
      }),
    );
    announce(lapsedMe("2099-01-01T00:00:00.000Z"));
    expect(alertMock.mock.calls[0][0]).toContain(
      "username.lapse_notice_after_grant",
    );
  });

  it("stays silent while the server sends no deadline", () => {
    announce(lapsedMe(null));
    expect(alertMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(PN.LAPSE_NOTICE_KEY)).toBeNull();
  });

  it("shows nothing while the subscription is still active", () => {
    announce(premiumMe());
    expect(alertMock).not.toHaveBeenCalled();
  });
});
