import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { providerPort, delayMs } from './config.mjs';
export async function startStub() {
  const counters = { received: 0, answered: 0 };
  const server = http.createServer(async (req, res) => {
    if (
      req.method !== 'POST' ||
      req.url !== '/generate' ||
      req.headers['x-goog-api-key'] !== 'local-host-fixture-only'
    ) {
      res.writeHead(404).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const prompt = JSON.parse(body);
      if (
        !prompt.systemInstruction?.parts?.length ||
        !prompt.contents?.at(-1)?.parts?.[0]?.text.includes('猫がいます。')
      )
        throw Error();
    } catch {
      res.writeHead(422).end();
      return;
    }
    counters.received++;
    await sleep(delayMs);
    counters.answered++;
    res
      .writeHead(200, { 'Content-Type': 'application/json' })
      .end(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'KOTOBA_SYNTHETIC_ANSWER' }] } }],
        }),
      );
  });
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(providerPort, '127.0.0.1', resolve),
  );
  return {
    counters,
    close: () =>
      new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      }),
  };
}
