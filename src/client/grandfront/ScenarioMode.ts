/**
 * Whether the game being played is a 1936 scenario game.
 *
 * The scenario's own controls differ from a stock OpenFront game in one place:
 * Space pauses, as it does in every strategy game, instead of holding the
 * alternate view (which moves to V). The rest of OpenFront's keybinds are
 * untouched, and a normal game, replay or editor never sees this flag.
 */

let scenarioGame = false;

/** Called once a game's client is created: `true` for a scenario start. */
export function setScenarioGame(isScenario: boolean): void {
  scenarioGame = isScenario;
}

export function isScenarioGame(): boolean {
  return scenarioGame;
}
