import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { appBasePath } from '../../app.config.ts';

const dist = resolve('dist');
const types: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (!pathname.startsWith(appBasePath)) {
      response.writeHead(404).end();
      return;
    }

    const suffix = decodeURIComponent(pathname.slice(appBasePath.length));
    let file = resolve(dist, suffix || 'index.html');
    if (!file.startsWith(dist + sep)) {
      response.writeHead(404).end();
      return;
    }
    if ((await stat(file).catch(() => undefined))?.isDirectory()) {
      file = join(file, 'index.html');
    }
    let status = 200;
    let body;
    try {
      body = await readFile(file);
    } catch {
      file = join(dist, '404.html');
      body = await readFile(file);
      status = 404;
    }
    response
      .writeHead(status, {
        'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      })
      .end(body);
  } catch {
    response
      .writeHead(500)
      .end('Build the Pages artifact before running the smoke suite.');
  }
}).listen(4175, '127.0.0.1');
