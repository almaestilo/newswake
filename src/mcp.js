// MCP server (Streamable HTTP, stateless): two OUTCOME tools over the news engine.
// Returns decided outcomes + links, never article text. Free calls are metered; the
// wall points at the paid beta (that click/return is the demand signal).
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const pulse = require('./pulse');
const cfg = require('../config');

const WALL = {
  content: [{
    type: 'text',
    text: JSON.stringify({
      limit_reached: true,
      message: `Free tier is ${cfg.FREE_DAILY} calls/day. Higher limits + an API key are in the paid beta.`,
      reserve: `Reserve early access ($${cfg.DEPOSIT_AMOUNT}, fully refundable, credited to month one): https://${cfg.DOMAIN}/#beta`,
      pricing: cfg.PRICES,
    }),
  }],
};
const asText = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });

function buildServer(ip) {
  const server = new McpServer({ name: cfg.PRODUCT, version: '0.1.0' });

  server.registerTool('find_trending', {
    description:
      'What news is ACCELERATING right now — a ranked list of story-events climbing in attention, ' +
      'optionally scoped to a beat/topic. Each returns trend, momentum, acceleration, outlet count, a ' +
      'runway hint (act now vs window closing), why-now, and a link. Use to decide what to ride/publish/watch. ' +
      '~2h behind live, ~296 mainstream sources, signals + links only.',
    inputSchema: {
      topic: z.string().optional().describe('Beat or keyword to scope to, e.g. "technology", "crypto", "nvidia". Omit for all beats.'),
      limit: z.number().int().min(1).max(15).optional().describe('Max results (default 8).'),
    },
  }, async ({ topic, limit }) => {
    pulse.logMcpCall('find_trending', ip);
    if (!pulse.noteCall(ip).allowed) return WALL;
    return asText(await pulse.getTrending(topic, limit || 8));
  });

  server.registerTool('whats_changed', {
    description:
      'The DELTA on an entity — what is new or has shifted in news coverage of a company/person/topic since a ' +
      'given time. Returns new vs updated story-events, trend, importance, and links. This is the stateful ' +
      '"what changed since my last check" that stateless search tools cannot answer. ~296 mainstream sources, ' +
      'signals + links only.',
    inputSchema: {
      entity: z.string().describe('Company, person, or topic, e.g. "Nvidia", "OpenAI", "Donald Trump".'),
      since: z.string().optional().describe('ISO timestamp of your last check. Default: 7 days ago.'),
    },
  }, async ({ entity, since }) => {
    pulse.logMcpCall('whats_changed', ip);
    if (!pulse.noteCall(ip).allowed) return WALL;
    return asText(await pulse.getWhatsChanged(entity, since));
  });

  return server;
}

async function handleMcpRequest(req, res) {
  try {
    const server = buildServer(req.ip);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  }
}

module.exports = { handleMcpRequest };
