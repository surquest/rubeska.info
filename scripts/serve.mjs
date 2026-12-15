// Local preview server that mimics GitHub Pages URL resolution:
// /path -> path.html, /dir/ -> dir/index.html, unknown -> 404.html
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT) || 8080;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

async function isFile(path) {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function resolveFile(urlPath) {
  const safe = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  const base = join(DIST, safe);
  if (!base.startsWith(DIST)) return null;
  const candidates = safe.endsWith('/') || safe.endsWith('\\') ? [join(base, 'index.html')] : [base, `${base}.html`];
  for (const candidate of candidates) {
    if (await isFile(candidate)) return candidate;
  }
  return null;
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (!pathname.endsWith('/') && (await isFile(join(DIST, pathname, 'index.html')))) {
    res.writeHead(301, { Location: `${pathname}/` });
    res.end();
    return;
  }
  const file = await resolveFile(pathname);
  const target = file || join(DIST, '404.html');
  const body = await readFile(target);
  res.writeHead(file ? 200 : 404, {
    'Content-Type': TYPES[extname(target)] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  res.end(body);
}).listen(PORT, () => console.log(`Serving ${DIST} at http://localhost:${PORT}`));
