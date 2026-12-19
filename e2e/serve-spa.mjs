import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../frontend/dist/hk-management-frontend/browser');
const indexHtmlPath = path.join(distDir, 'index.html');
const port = Number(process.env.SPA_PORT || 4200);
const apiTarget = new URL(process.env.API_ORIGIN || 'http://127.0.0.1:3000');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

// Pre-index allowed static files in distDir so request paths are never passed to fs APIs directly
const allowedFiles = new Map();
function indexDistFiles(dir, prefix = '') {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const urlPath = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      indexDistFiles(fullPath, urlPath);
    } else if (entry.isFile()) {
      allowedFiles.set(urlPath, fullPath);
    }
  }
}
indexDistFiles(distDir);

const server = http.createServer((req, res) => {
  const reqUrl = req.url || '/';

  if (reqUrl.startsWith('/api/')) {
    const proxyReq = http.request(
      {
        hostname: apiTarget.hostname,
        port: apiTarget.port,
        path: reqUrl,
        method: req.method,
        headers: {
          ...req.headers,
          host: apiTarget.host,
        },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res, { end: true });
      },
    );

    proxyReq.on('error', (err) => {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: `Proxy error: ${err.message}` }));
    });

    req.pipe(proxyReq, { end: true });
    return;
  }

  const cleanPath = reqUrl.split('?')[0];
  const filePath = allowedFiles.get(cleanPath) ?? indexHtmlPath;
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`SPA + API proxy server running at http://127.0.0.1:${port}`);
});
