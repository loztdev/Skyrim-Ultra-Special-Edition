#!/usr/bin/env node
/*
 * Skyrim Ultra Special Edition — local game server.
 *
 * Zero dependencies. Requires Node 18+ (uses the built-in fetch + web streams).
 *
 * Two jobs:
 *   1. Serve the static game UI from ./public
 *   2. Act as a thin pass-through proxy to LLM providers so the browser can
 *      talk to OpenAI / Anthropic / Google / xAI / Groq / OpenRouter / NanoGPT
 *      etc. without running into CORS walls. The proxy forwards verbatim and
 *      streams Server-Sent-Events straight back to the browser.
 *
 * Your API key is sent from the browser to THIS local server only, then on to
 * the provider you chose. It is never stored on disk and never sent anywhere
 * else. To keep the open proxy from being abused, outbound requests are
 * restricted to a known allow-list of provider hosts (plus anything you add
 * via the SUSE_EXTRA_HOSTS env var, comma separated).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = process.env.PORT || 8787;
const PUBLIC_DIR = path.join(__dirname, 'public');

// Hosts the proxy is allowed to forward to. Suffix match.
const ALLOWED_HOSTS = [
  'api.openai.com',
  'api.anthropic.com',
  'generativelanguage.googleapis.com',
  'api.x.ai',
  'api.groq.com',
  'openrouter.ai',
  'nano-gpt.com',
  'api.deepseek.com',
  'api.mistral.ai',
  'api.together.xyz',
  'api.cohere.ai',
  'api.perplexity.ai',
  'integrate.api.nvidia.com',
  'api.fireworks.ai',
  'api.cerebras.ai',
  ...(process.env.SUSE_EXTRA_HOSTS ? process.env.SUSE_EXTRA_HOSTS.split(',').map(s => s.trim()).filter(Boolean) : []),
];

function hostAllowed(hostname) {
  return ALLOWED_HOSTS.some(h => hostname === h || hostname.endsWith('.' + h));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 25 * 1024 * 1024) { reject(new Error('payload too large')); req.destroy(); }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// POST /api/proxy  { url, method, headers, body }
// Forwards the request and streams the response back to the browser.
async function handleProxy(req, res) {
  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch (e) {
    return send(res, 400, JSON.stringify({ error: 'Invalid JSON request body' }), { 'Content-Type': 'application/json' });
  }

  const { url, method = 'POST', headers = {}, body } = payload;
  let target;
  try {
    target = new URL(url);
  } catch (e) {
    return send(res, 400, JSON.stringify({ error: 'Invalid target URL' }), { 'Content-Type': 'application/json' });
  }
  if (target.protocol !== 'https:') {
    return send(res, 400, JSON.stringify({ error: 'Only https provider URLs are allowed' }), { 'Content-Type': 'application/json' });
  }
  if (!hostAllowed(target.hostname)) {
    return send(res, 403, JSON.stringify({
      error: `Host "${target.hostname}" is not in the allow-list. Add it via the SUSE_EXTRA_HOSTS env var if you trust it.`,
    }), { 'Content-Type': 'application/json' });
  }

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  let upstream;
  try {
    upstream = await fetch(target.href, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
      signal: controller.signal,
    });
  } catch (e) {
    if (controller.signal.aborted) return;
    return send(res, 502, JSON.stringify({ error: 'Could not reach provider: ' + e.message }), { 'Content-Type': 'application/json' });
  }

  const respHeaders = {
    'Content-Type': upstream.headers.get('content-type') || 'application/octet-stream',
    'Cache-Control': 'no-store',
  };
  res.writeHead(upstream.status, respHeaders);

  if (!upstream.body) {
    const text = await upstream.text();
    return res.end(text);
  }

  // Stream the upstream web ReadableStream into the Node response.
  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!res.write(Buffer.from(value))) {
        await new Promise(r => res.once('drain', r));
      }
    }
  } catch (e) {
    // client went away or stream broke; nothing more to do
  } finally {
    res.end();
  }
}

function serveStatic(req, res) {
  let urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) return send(res, 403, 'Forbidden');

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/proxy') return handleProxy(req, res);
  if (req.method === 'GET' && req.url === '/api/health') {
    return send(res, 200, JSON.stringify({ ok: true, hosts: ALLOWED_HOSTS }), { 'Content-Type': 'application/json' });
  }
  if (req.method === 'GET') return serveStatic(req, res);
  send(res, 405, 'Method not allowed');
});

server.listen(PORT, () => {
  console.log('\n  ⚔  Skyrim Ultra Special Edition');
  console.log('  ─────────────────────────────────────');
  console.log(`  Play at:  http://localhost:${PORT}`);
  console.log('  Press Ctrl+C to quit.\n');
});
