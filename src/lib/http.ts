// fetch() for other sites than Lectio: ibog.dk and the publishers, studienet.dk,
// OpenAI (or the student's own provider) and Lectiomizer's own server.
//
// In the extension this is plain fetch: host permissions lift CORS for the hosts
// the student has allowed. The phone app has no host permissions and a web view
// obeys CORS, so its start-up swaps in native HTTP here (src/mobile/http.ts).
// Requests to Lectio never go through this: they have their own gate (lectioFetch).

let impl: typeof fetch | null = null;

export const setHttp = (f: typeof fetch) => {
  impl = f;
};

// `fetch` is looked up on every call, so tests that replace the global still work.
export const http: typeof fetch = (input, init) => (impl ?? fetch)(input, init);
