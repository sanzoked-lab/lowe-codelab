import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../out/', import.meta.url));
const port = Number(process.env.PORT || 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json; charset=utf-8',
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';

    const requested = resolve(root, `.${pathname}`);
    if (!requested.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) {
      response.writeHead(403, { 'Content-Type': 'text/plain' });
      response.end('Forbidden');
      return;
    }

    let file = requested;
    let data;
    try {
      data = await readFile(file);
    } catch {
      // Static hosts fall back to index.html for app routes, but never for a
      // missing asset such as a hashed JS chunk.
      if (extname(pathname)) {
        response.writeHead(404, { 'Content-Type': 'text/plain' });
        response.end('Not found');
        return;
      }
      file = resolve(root, 'index.html');
      data = await readFile(file);
    }

    const extension = extname(file).toLowerCase();
    response.writeHead(200, {
      'Content-Type': MIME[extension] ?? 'application/octet-stream',
      'Cache-Control': extension === '.html' ? 'no-store' : 'public, max-age=3600',
    });
    response.end(data);
  } catch (error) {
    const message =
      error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
        ? 'Build output not found. Run "npm run build" first.'
        : 'Preview server error.';
    response.writeHead(500, { 'Content-Type': 'text/plain' });
    response.end(message);
  }
});

server.listen(port, () => {
  console.log(`Lowe CodeLab preview → http://localhost:${port}`);
});
