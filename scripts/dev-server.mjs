// Local stand-in for `vercel dev`: serves the page and runs api/santa.js
// with an in-memory store. No accounts or env vars needed.
//
// Run: npm run dev   →  http://localhost:3000

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.SANTA_API_SECRET ||= 'dev-secret';
const { default: santa } = await import('../api/santa.js');

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT) || 3000;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/api/santa') return santa(req, res);

  const path = normalize(join(root, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!path.startsWith(root) || /[\\/](api|lib|scripts|node_modules|\.)/.test(path.slice(root.length))) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  try {
    const file = await readFile(path);
    res.setHeader('Content-Type', types[extname(path)] || 'application/octet-stream');
    res.end(file);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(port, () => {
  console.log(`Santa tracker on http://localhost:${port}`);
  console.log(`POST secret for local testing: ${process.env.SANTA_API_SECRET}`);
});
