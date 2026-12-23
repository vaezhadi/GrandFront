// @vitest-environment jsdom
import { EventBus } from "@openfront/shared/EventBus";
import {
  isScenarioGame,
  setScenarioGame,
} from "../../src/client/grandfront/ScenarioMode";
import {
  AlternateViewEvent,
  InputHandler,
  TogglePauseIntentEvent,
} from "../../src/client/InputHandler";
import { KEYBINDS_KEY, UserSettings } from "../../src/client/UserSettings";
import { GameView } from "../../src/client/view";

/**
 * A 1936 game pauses on Space and holds the alternate view on V; a stock game
 * keeps Space for the view. The flag is set once per client game, so what is
 * tested here is the input layer's side of that.
 */
function makeHandler(canvas: HTMLElement, eventBus: EventBus): InputHandler {
  return new InputHandler(
    {
      inSpawnPhase: () => false,
      myPlayer: () => ({ isAlive: () => true }),
    } as unknown as GameView,
    {
      attackRatio: 20,
      ghostStructure: null,
      rocketDirectionUp: true,
      upgradeMultiplier: 1,
    },
    canvas,
    eventBus,
  );
}

function press(code: string, type: "keydown" | "keyup" = "keydown"): void {
  window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
}

describe("scenario input", () => {
  let handler: InputHandler;
  let eventBus: EventBus;
  let emit: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    new UserSettings().removeCached(KEYBINDS_KEY, false);
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
    eventBus = new EventBus();
    handler = makeHandler(canvas, eventBus);
    handler.initialize();
    emit = vi.spyOn(eventBus, "emit");
  });

  afterEach(() => {
    handler.destroy();
    setScenarioGame(false);
  });

  const emitted = (): unknown[] =>
    emit.mock.calls.map((call: unknown[]) => call[0]);
  const paused = (): boolean =>
    emitted().some((event) => event instanceof TogglePauseIntentEvent);
  const viewed = (up: boolean): boolean =>
    emitted().some(
      (event) =>
        event instanceof AlternateViewEvent && event.alternateView === up,
    );

  it("starts out as a stock game", () => {
    expect(isScenarioGame()).toBe(false);
  });

  it("pauses on Space in a scenario game, without holding the view", () => {
    setScenarioGame(true);
    press("Space");
    expect(paused()).toBe(true);
    expect(viewed(true)).toBe(false);
  });

  it("still sends only one pause per held Space", () => {
    setScenarioGame(true);
    press("Space");
    window.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Space", repeat: true }),
    );
    expect(
      emitted().filter((event) => event instanceof TogglePauseIntentEvent),
    ).toHaveLength(1);
  });

  it("holds the alternate view on V, and drops it on release", () => {
    setScenarioGame(true);
    press("KeyV");
    expect(viewed(true)).toBe(true);
    press("KeyV", "keyup");
    expect(viewed(false)).toBe(true);
    expect(paused()).toBe(false);
  });

  it("leaves a stock game's Space alone", () => {
    press("Space");
    expect(viewed(true)).toBe(true);
    expect(paused()).toBe(false);
  });
});
