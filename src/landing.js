// Server-rendered landing page for the newswake smoke test.
// Shows the two outcome tools, a live find_trending sample, 3-tier pricing (middle = WTP signal),
// and a dual CTA: refundable reservation deposit (Stripe) + email waitlist.
const cfg = require('../config');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function trendChip(trend) {
  const t = String(trend || 'STEADY').toUpperCase();
  const map = { NEW: '#4FB584', RISING: '#3AA8A4', PEAKING: '#D9A441', FADING: '#8A929A', RESURGING: '#9C8CD6', STEADY: '#9AA3A9' };
  return `<span class="chip" style="color:${map[t] || '#9AA3A9'};border-color:${map[t] || '#9AA3A9'}44">${esc(t)}</span>`;
}

function renderLanding(trending) {
  const rows = (trending.results || []).slice(0, 5).map((e) => `
    <div class="event">
      <div class="ehead">${trendChip(e.trend)}<span class="meta">${e.outlets != null ? e.outlets + ' outlets · ' : ''}heat ${esc(e.heat)}</span></div>
      <h3>${esc(e.headline)}</h3>
      <div class="runway">${esc(e.runway)}</div>
      ${e.link ? `<a class="src" href="${esc(e.link)}" rel="noopener nofollow">source →</a>` : ''}
    </div>`).join('\n');

  const depositCta = cfg.STRIPE_DEPOSIT_URL
    ? `<a class="btn" href="${esc(cfg.STRIPE_DEPOSIT_URL)}" rel="noopener">Reserve early access — $${cfg.DEPOSIT_AMOUNT}, refundable</a>
       <p class="fineinline">Fully refundable. Credited to your first month when we open your account.</p>`
    : '';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(cfg.PRODUCT)} — ${esc(cfg.TAGLINE)}</title>
<style>
  :root{--bg:#0D1214;--panel:#131A1D;--ink:#E7ECEE;--soft:#A6AFB5;--faint:#727B81;--accent:#3AA8A4;--rule:#233034}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
  .wrap{max-width:880px;margin:0 auto;padding:48px 20px 80px}
  h1{font-family:Georgia,serif;font-size:40px;line-height:1.15;margin:0 0 12px;letter-spacing:-.01em}
  h1 .a{color:var(--accent)} .sub{color:var(--soft);font-size:18px;max-width:62ch}
  .badge{display:inline-block;font-family:ui-monospace,Consolas,monospace;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--accent);border:1px solid var(--accent);border-radius:3px;padding:3px 9px;margin-bottom:18px}
  .grid{display:grid;grid-template-columns:1fr;gap:14px;margin:30px 0}
  @media(min-width:720px){.grid{grid-template-columns:1fr 1fr}}
  .card{background:var(--panel);border:1px solid var(--rule);border-radius:6px;padding:20px 22px}
  .card h2{font-size:14px;margin:0 0 8px;color:var(--accent);font-family:ui-monospace,Consolas,monospace;letter-spacing:.06em}
  .card p{margin:0;color:var(--soft);font-size:14.5px}
  .board{background:var(--panel);border:1px solid var(--rule);border-radius:6px;padding:26px 28px;margin:34px 0}
  .board .bt{display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid var(--ink);padding-bottom:10px;margin-bottom:6px}
  .board .bt h2{font-family:Georgia,serif;font-size:22px;margin:0}
  .board .bt .live{font-family:ui-monospace,Consolas,monospace;font-size:11px;color:var(--accent)}
  .event{padding:16px 0;border-bottom:1px solid var(--rule)} .event:last-child{border-bottom:0}
  .event h3{font-family:Georgia,serif;font-size:19px;margin:6px 0 6px;line-height:1.3}
  .ehead{display:flex;gap:10px;align-items:center}
  .chip{font-family:ui-monospace,Consolas,monospace;font-size:10px;font-weight:600;letter-spacing:.06em;border:1px solid;border-radius:3px;padding:2px 7px}
  .meta{font-family:ui-monospace,Consolas,monospace;font-size:11px;color:var(--faint)}
  .runway{font-size:13px;color:var(--soft);margin-bottom:6px}
  .src{font-size:12.5px;color:var(--accent);text-decoration:none}
  .tiers{display:grid;grid-template-columns:1fr;gap:12px;margin:14px 0}
  @media(min-width:720px){.tiers{grid-template-columns:1fr 1fr 1fr}}
  .tier{background:var(--panel);border:1px solid var(--rule);border-radius:6px;padding:18px 20px}
  .tier.pop{border-color:var(--accent);position:relative}
  .tier.pop:before{content:"Most popular";position:absolute;top:-10px;left:16px;background:var(--accent);color:#08211F;font-size:10px;font-weight:700;letter-spacing:.06em;padding:2px 8px;border-radius:3px;text-transform:uppercase}
  .tier h3{margin:0 0 4px;font-size:15px}.tier .p{font-family:ui-monospace,Consolas,monospace;font-size:22px;margin:4px 0 8px}.tier p{color:var(--soft);font-size:13px;margin:0}
  .cta{background:var(--panel);border:1px solid var(--accent);border-radius:6px;padding:26px 28px;margin:34px 0}
  .btn{display:inline-block;background:var(--accent);color:#08211F;font-weight:700;border:0;border-radius:4px;padding:12px 22px;font:inherit;cursor:pointer;text-decoration:none;margin-bottom:8px}
  input,textarea{width:100%;background:var(--bg);border:1px solid var(--rule);border-radius:4px;color:var(--ink);padding:10px 12px;font:inherit;margin:6px 0 12px}
  .fine{color:var(--faint);font-size:12px;line-height:1.6;margin-top:28px} .fineinline{color:var(--faint);font-size:12px;margin:0 0 6px}
  code{background:var(--panel);border:1px solid var(--rule);border-radius:3px;padding:2px 6px;font-size:13px}
  pre{background:var(--panel);border:1px solid var(--rule);border-radius:6px;padding:14px 16px;overflow:auto;font-size:12.5px}
  .ok{color:var(--accent);display:none;margin-top:8px}
  .or{color:var(--faint);font-size:12px;margin:14px 0 8px;text-transform:uppercase;letter-spacing:.08em}
</style></head><body><div class="wrap">
  <div class="badge">Free beta · MCP + API</div>
  <h1>${esc(cfg.PRODUCT)} — <span class="a">news momentum &amp; what-changed</span>, for agents</h1>
  <p class="sub">Two outcome tools your agent can call: <b>what's accelerating right now</b>, and <b>what changed on any entity since last check</b>. Decided answers with confidence + links — not a search dump, not raw articles.</p>

  <div class="grid">
    <div class="card"><h2>find_trending(topic?)</h2><p>Ranked story-events climbing in attention, with momentum, acceleration, a runway hint (ride now vs window closing), and why-now. Scope to any beat.</p></div>
    <div class="card"><h2>whats_changed(entity, since?)</h2><p>The delta on a company/person/topic — new vs updated stories since your last check. The stateful answer search tools structurally can't give.</p></div>
  </div>

  <div class="board">
    <div class="bt"><h2>Live — what's accelerating now</h2><span class="live">${esc(trending.as_of || '')}</span></div>
    ${rows || '<p class="sub">Warming up — refresh in a minute.</p>'}
  </div>

  <h2 style="font-family:Georgia,serif">Use it now, free</h2>
  <p class="sub" style="font-size:15px">Point any MCP client at <code>/mcp</code> on this host. No key during beta; ${cfg.FREE_DAILY} calls/day.</p>
  <pre>{ "mcpServers": { "${esc(cfg.PRODUCT)}": { "type": "http", "url": "https://${esc(cfg.DOMAIN)}/mcp" } } }</pre>

  <h2 style="font-family:Georgia,serif">Pricing</h2>
  <div class="tiers">
    <div class="tier"><h3>Free</h3><div class="p">$0</div><p>${cfg.FREE_DAILY} calls/day · both tools · evaluation</p></div>
    <div class="tier pop"><h3>Pro</h3><div class="p">$${cfg.PRICES.pro}/mo</div><p>Higher limits · API key · for production agents</p></div>
    <div class="tier"><h3>Scale</h3><div class="p">$${cfg.PRICES.scale}/mo</div><p>High volume · webhooks · priority</p></div>
  </div>

  <div class="cta" id="beta">
    <h2 style="font-family:Georgia,serif;margin-top:0">Reserve early access</h2>
    ${depositCta}
    <p class="or">${cfg.STRIPE_DEPOSIT_URL ? 'or just tell us what you\'d build' : 'Tell us what you\'d build — and whether you\'d pay'}</p>
    <form onsubmit="return submitBeta(event)">
      <input type="email" id="em" required placeholder="you@company.com">
      <textarea id="uc" rows="2" placeholder="What agent are you building — and would you pay for this?"></textarea>
      <button class="btn" type="submit">Join the beta list</button>
      <p class="ok" id="ok">You're on the list — thank you.</p>
    </form>
  </div>

  <p class="fine">${esc(cfg.PRODUCT)} serves derived signals (momentum, deltas, trend state) and links to original reporting — never article text. Coverage spans ~296 mainstream sources, ~2h behind live. Beta service; no SLA yet.</p>
</div>
<script>
async function submitBeta(e){e.preventDefault();
  const r=await fetch('/api/beta',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:document.getElementById('em').value,useCase:document.getElementById('uc').value,payIntent:'email_only'})});
  if(r.ok){document.getElementById('ok').style.display='block';}
  return false;}
</script></body></html>`;
}

module.exports = { renderLanding };
