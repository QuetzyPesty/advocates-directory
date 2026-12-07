// Local server for dist/ with live save of your own notes and links.
// Binds to 127.0.0.1 only. Writes data/private/zz-my-annotations.json, which
// `npm run build` merges into the database. That folder is gitignored.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const FILE = path.join(ROOT, 'data', 'private', 'zz-my-annotations.json');
const PORT = Number(process.env.PORT) || 4174;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript' };
const localHost = h => /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(h || '');

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/annotations') {
    // Refuse anything not addressed to this machine, and anything a web page
    // on another origin could send without a preflight.
    if (!localHost(req.headers.host)) return res.writeHead(403).end();
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(fs.existsSync(FILE) ? fs.readFileSync(FILE) : 'null');
    }
    if (req.method === 'POST' && (req.headers['content-type'] || '').startsWith('application/json')) {
      let body = '';
      req.on('data', c => { body += c; if (body.length > 5e6) req.destroy(); });
      req.on('end', () => {
        try {
          const d = JSON.parse(body);
          if (!d || d._merge !== true) throw new Error('not an annotations file');
          fs.mkdirSync(path.dirname(FILE), { recursive: true });
          fs.writeFileSync(FILE, JSON.stringify(d, null, 1));
          res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
        } catch (e) { res.writeHead(400).end(String(e.message)); }
      });
      return;
    }
    return res.writeHead(405).end();
  }
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.join(DIST, rel);
  if (!file.startsWith(DIST) || !fs.existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`http://127.0.0.1:${PORT}  (notes and links save to data/private/)`));
