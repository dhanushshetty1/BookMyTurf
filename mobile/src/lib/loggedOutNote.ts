// "You're logged out" on Home right after logging out. A flag in memory (not a route param),
// so it survives whichever screen redirects to Home first, and is shown only once.
let pending = false;

/** Called when the player confirms logging out. */
export const noteLoggedOut = () => { pending = true; };

/** True once after a log out (Home shows the note), then false. */
export const takeLoggedOutNote = () => {
  const was = pending;
  pending = false;
  return was;
};
