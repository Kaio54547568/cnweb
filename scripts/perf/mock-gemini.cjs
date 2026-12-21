// Preloaded only in the local benchmark Nest child. Never touches app source or real credentials.
const nativeFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (
    url.origin !== 'https://generativelanguage.googleapis.com' ||
    !url.pathname.endsWith(':generateContent') ||
    init?.headers?.['x-goog-api-key'] !== 'local-host-fixture-only'
  ) {
    throw new Error('Benchmark: external fetch refused');
  }
  return nativeFetch('http://127.0.0.1:53102/generate', { ...init, redirect: 'error' });
};
