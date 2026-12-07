// Where iBøger live. ibog.dk is the student's bookshelf (Systime's login and
// the list of books); each book is its own site on its publisher's domain.
// Kept apart from client.ts so wxt.config.ts can list them as optional hosts
// without importing browser code.

export const IBOG_HOME = 'https://ibog.dk';

/** The publishers on ibog.dk. A book elsewhere asks for its own host when opened. */
export const IBOG_DOMAINS = ['systime.dk', 'nucleus.dk', 'gyldendal.dk', 'forlagetplenum.dk', 'dansklf.dk', 'frydenlund.dk', 'ffefonden.dk', 'organdonor.dk'];

/** Asked for when the student first opens their iBøger. */
export const IBOG_ORIGINS = [`${IBOG_HOME}/*`, ...IBOG_DOMAINS.map((d) => `https://*.${d}/*`)];
