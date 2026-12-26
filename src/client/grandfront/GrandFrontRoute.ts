/**
 * The GrandFront 1936 game's URL hash: `#grandfront`. Opening it replaces the
 * menu with the 1936 country picker, and leaving it (anything else in the
 * hash, or a reload) goes home like leaving a game does.
 *
 * Kept out of the game's own module so Main and the menu can use the route
 * without loading the WebGL map and the simulation.
 */

const HASH = "#grandfront";

/** Whether this hash opens the GrandFront game (it takes no parameters). */
export function parseGrandFrontHash(hash: string): boolean {
  return hash === HASH || hash === `${HASH}/`;
}

/** The hash to navigate to, to open the game. */
export function grandFrontHash(): string {
  return HASH;
}

/** Where the menu's Play button sends the player. */
export function openGrandFront(): void {
  window.location.hash = HASH;
}
