import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const routes = {
  '/users/1': { id: 1, name: 'Alice' },
  '/users/bad': { id: '1', name: 'Alice' },
  '/users/raw': { id: 2, name: 'Bob' },
};

export async function startServer() {
  const server = createServer((req, res) => {
    const body = routes[req.url];
    if (!body) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
      return;
    }

    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  const address = server.address();
  assert.ok(address && typeof address === 'object');

  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
