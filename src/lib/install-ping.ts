// Counts a new install on Lectiomizer's server (server/, POST /v1/install), so the
// website can show how many installs there are. Sent once, when the extension is
// installed (not on updates). The request has no body: nothing from Lectio, no id,
// nothing that tells one install from another. The server only adds one to today's count.
//
// No host permission is needed: the server answers the extension's origin with CORS.
// Firefox asks about it in the install dialog ("technicalAndInteraction"), and the
// ping is only sent if the student left that on.
import { extApi } from './storage';
import { VOTES_API } from './votes-host';

/** Firefox's built-in data consent for the install count. */
export const INSTALL_DATA = ['technicalAndInteraction'];
const CLIENT_KEY: string = (import.meta.env.WXT_VOTES_KEY || '').trim();

/** Whether Firefox's data consent allows it. Chrome doesn't know data_collection: always allowed there. */
export async function installCountAllowed(api: { permissions: { contains(p: object): Promise<boolean> } } = extApi): Promise<boolean> {
  try {
    return await api.permissions.contains({ data_collection: INSTALL_DATA });
  } catch {
    return true;
  }
}

/** Never throws: a failed count must not get in the way of the install. */
export async function countInstall({ dev = import.meta.env.DEV, allowed = installCountAllowed, send = fetch } = {}): Promise<boolean> {
  if (dev || !CLIENT_KEY) return false;
  try {
    if (!(await allowed())) return false;
    const response = await send(`${VOTES_API}/v1/install`, {
      method: 'POST',
      headers: { 'X-Lectiomizer-Key': CLIENT_KEY },
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
