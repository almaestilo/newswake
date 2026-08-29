// newswake smoke test: landing + beta capture + free MCP server (2 outcome tools).
// Reads the news engine read-only; writes only ProbeSignups/ProbeMcpCalls.
const express = require('express');
const pulse = require('./src/pulse');
const { renderLanding } = require('./src/landing');
const { handleMcpRequest } = require('./src/mcp');

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '256kb' }));

// Coarse per-IP request throttle (abuse guard; the real free-tier meter is per-tool in pulse.js).
const buckets = new Map();
function limited(ip, key, max) {
  const now = Date.now();
  const k = `${key}:${ip}`;
  const b = buckets.get(k) || { count: 0, windowStart: now };
  if (now - b.windowStart > 60_000) { b.count = 0; b.windowStart = now; }
  b.count++;
  buckets.set(k, b);
  if (buckets.size > 10_000) buckets.clear();
  return b.count > max;
}

app.get('/health', (_req, res) => res.json({ ok: true }));

app.get('/', async (_req, res) => {
  try {
    const trending = await pulse.getTrending(null, 5);
    res.set('Cache-Control', 'public, max-age=60').type('html').send(renderLanding(trending));
  } catch (e) {
    res.status(500).type('text').send('temporarily unavailable');
  }
});

app.post('/api/beta', async (req, res) => {
  if (limited(req.ip, 'beta', 10)) return res.status(429).json({ error: 'rate_limited' });
  const { email, useCase, payIntent } = req.body || {};
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email))) {
    return res.status(400).json({ error: 'invalid_email' });
  }
  try {
    await pulse.addSignup(email, useCase, payIntent, req.ip);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'store_failed' });
  }
});

app.post('/mcp', (req, res) => {
  if (limited(req.ip, 'mcp', 60)) {
    return res.status(429).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Rate limited (60 req/min in beta)' }, id: null });
  }
  return handleMcpRequest(req, res);
});
app.get('/mcp', (_req, res) => res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed (stateless; POST only)' }, id: null }));
app.delete('/mcp', (_req, res) => res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }));

const port = process.env.PORT || 8080;
app.listen(port, () => console.log(`newswake listening on :${port}`));
