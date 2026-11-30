// Where the teacher-ratings server lives (server/ in this repo). Kept apart from
// votes.ts so wxt.config.ts can list it as an optional host without importing
// browser code.
export const VOTES_API = 'https://lectiomizer.turtlezz.dk';
/** Asked for when the student turns teacher ratings on. */
export const VOTES_ORIGINS = [`${VOTES_API}/*`];
