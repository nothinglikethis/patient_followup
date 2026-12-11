// Run the whole app on your own computer without Vercel:  npm run local
// Serves /public and the /api functions. Data is kept in .local-data.json (when Redis is not set).
const http = require('http'), fs = require('fs'), path = require('path');

// load .env.local
try {
  for (const l of fs.readFileSync(path.join(__dirname, '.env.local'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(l);
    if (m && !l.trim().startsWith('#') && m[2] && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { console.log('No .env.local found. Create it from .env.example first.'); }

const handlers = { '/api/login': require('./api/login.js'), '/api/data': require('./api/data.js') };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const PUB = path.join(__dirname, 'public');

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const h = handlers[url.pathname];
  if (h) {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
      res.status = (s) => { res.statusCode = s; return res; };
      res.json = (b) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); return res; };
      try { await h(req, res); } catch (e) { res.status(500).json({ error: e.message }); }
    });
    return;
  }
  let f = path.normalize(path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-cache');
  fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('Ready: http://localhost:' + (process.env.PORT || 3000)));
