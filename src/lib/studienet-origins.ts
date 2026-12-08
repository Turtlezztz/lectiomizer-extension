// Where "Relateret på studienet.dk" searches (src/lib/studienet.ts). Kept apart
// so wxt.config.ts can list it as an optional host without importing browser code.

export const STUDIENET_HOME = 'https://www.studienet.dk';
export const STUDIENET_ORIGINS = [`${STUDIENET_HOME}/*`];
