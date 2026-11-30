// Safari can't fetch Lectio from the extension: its session cookie is SameSite=Lax, so
// Safari leaves it off requests from safari-web-extension:// pages, and Lectio's reply then
// overwrites the student's real session. There, every Lectio request goes to the container
// app's extension handler (safari/), which sends it with the login made in the app.

/** `fetch` for Lectio URLs: the browser's own, or on Safari through the container app. */
export const lectioFetch: (url: string, init?: RequestInit) => Promise<Response> = import.meta.env.SAFARI
  ? nativeFetch
  : (url, init) => fetch(url, { credentials: 'include', ...init });

interface NativeReply {
  status?: number;
  url?: string;
  bodyBase64?: string;
  contentType?: string;
  error?: string;
}

async function nativeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  init.signal?.throwIfAborted();
  const message: Record<string, unknown> = { type: 'lectio-fetch', url, method: init.method ?? 'GET' };
  if (init.body != null) {
    // Let Request serialise forms and uploads (multipart boundary included).
    const request = new Request(url, { method: 'POST', body: init.body });
    message.bodyBase64 = toBase64(new Uint8Array(await request.arrayBuffer()));
    const type = request.headers.get('content-type');
    if (type) message.headers = { 'Content-Type': type };
  }
  const reply: NativeReply = await (globalThis as any).browser.runtime.sendNativeMessage('dk.lectiomizer.ext', message);
  init.signal?.throwIfAborted();
  if (!reply || reply.error) throw new TypeError(reply?.error || 'Lectiomizer-appen svarede ikke');
  const status = reply.status ?? 0;
  // A redirect away from Lectio (Unilogin: the app's login has expired) comes back as the
  // 3xx itself. Response can't carry 3xx with a body, and callers treat it as logged out.
  const bodyless = status < 200 || (status >= 300 && status < 400) || status === 204;
  const response = new Response(bodyless ? null : fromBase64(reply.bodyBase64 ?? ''), {
    status: bodyless ? 200 : status,
    headers: reply.contentType ? { 'content-type': reply.contentType } : {},
  });
  Object.defineProperty(response, 'status', { value: status });
  Object.defineProperty(response, 'ok', { value: status >= 200 && status < 300 });
  Object.defineProperty(response, 'url', { value: reply.url || url });
  return response;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return bytes;
}

// ---------------------------------------------------------------- the container app (Safari)

export interface AppStatus {
  /** A login is saved in the app (it may have run out since). */
  session: boolean;
  /** The school chosen in the app, which the extension follows. */
  school: { id: string; name: string } | null;
}

/** On Safari the school and the login are chosen in the Lectiomizer app. */
export async function appStatus(): Promise<AppStatus> {
  const reply = await (globalThis as any).browser.runtime.sendNativeMessage('dk.lectiomizer.ext', { type: 'lectio-status' });
  if (!reply || reply.error) throw new Error(reply?.error || 'Lectiomizer-appen svarede ikke');
  return { session: !!reply.session, school: reply.school ?? null };
}

/** Opens (or brings forward) the Lectiomizer app, to choose a school or log in. */
export async function openApp(): Promise<void> {
  const reply = await (globalThis as any).browser.runtime.sendNativeMessage('dk.lectiomizer.ext', { type: 'open-app' });
  if (!reply || reply.error) throw new Error(reply?.error || 'Kunne ikke åbne Lectiomizer-appen');
}
