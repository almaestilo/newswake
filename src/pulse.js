// Read-only data layer for the two smoke-test tools + metering + signup capture.
// Reads: PulseSnapshots (board), PulseEvents (what-changed). Writes: ProbeSignups, ProbeMcpCalls.
// All queries are index-free (no composite Firestore index required).
const admin = require('firebase-admin');
const { FREE_DAILY } = require('../config');

function initDb() {
  if (admin.apps.length === 0) {
    const inline = process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON;
    if (inline) admin.initializeApp({ credential: admin.credential.cert(JSON.parse(inline)) });
    else admin.initializeApp(); // ADC fallback for local dev
  }
  return admin.firestore();
}
const db = initDb();

const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : (t ? Date.parse(t) : null));
const fmtDate = (d) => d.toISOString().slice(0, 10);
const round = (n, p = 3) => (typeof n === 'number' ? Number(n.toFixed(p)) : n);

// ---------- metering (in-memory daily counter; measures demand + gates the wall) ----------
const callBuckets = new Map(); // `${ipHash}|${YYYY-MM-DD}` -> count
function noteCall(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const k = `${hashIp(ip)}|${day}`;
  const used = (callBuckets.get(k) || 0) + 1;
  callBuckets.set(k, used);
  if (callBuckets.size > 50000) callBuckets.clear(); // crude memory guard
  return { allowed: used <= FREE_DAILY, used, remaining: Math.max(0, FREE_DAILY - used) };
}

// ---------- board (for find_trending + the live landing sample) ----------
// `items` (~60) is the full hourly board = the depth pool. `nowEvents` (~6) carries the
// richer momentum/acceleration numbers — we enrich the pool from it by clusterId/eventId.
let boardCache = { at: 0, value: null };
async function getBoard() {
  if (Date.now() - boardCache.at < 60_000 && boardCache.value) return boardCache.value;
  const now = new Date();
  for (let back = 0; back < 3; back++) {
    const date = fmtDate(new Date(now.getTime() - back * 86400000));
    const hoursSnap = await db.collection('PulseSnapshots').doc(date).collection('Hours').get();
    if (hoursSnap.empty) continue;
    const hours = {};
    hoursSnap.forEach((doc) => { hours[doc.id] = doc.data(); });
    const sorted = Object.keys(hours).sort();
    for (let i = sorted.length - 1; i >= 0; i--) {
      const h = hours[sorted[i]];
      const items = h.items || [];
      if (items.length) {
        const rich = new Map(); // eventId -> {momentum, accel, velocity, outlets}
        for (const e of [...(h.nowEvents || []), ...(h.movingFastEvents || [])]) {
          rich.set(e.eventId, {
            momentum: e.momentumScore, accel: e.accelerationScore,
            velocity: e.velocityScore, outlets: e.sourceCount,
          });
        }
        const value = { date, hour: sorted[i], items, rich };
        boardCache = { at: Date.now(), value };
        return value;
      }
    }
  }
  return { date: null, hour: null, items: [], rich: new Map() };
}

function runwayHint(trend) {
  const t = String(trend || '').toUpperCase();
  if (t === 'NEW') return 'just emerged — early, runway ahead';
  if (t === 'RISING' || t === 'UP') return 'climbing — attention still rising';
  if (t === 'RESURGING') return 'second wind — climbing again';
  if (t === 'PEAKING') return 'near peak — act now, short window';
  if (t === 'FADING' || t === 'DOWN') return 'cooling — window closing';
  return 'steady';
}
const RISING = new Set(['NEW', 'RISING', 'RESURGING', 'UP']);
const isRising = (t) => RISING.has(String(t || '').toUpperCase());

function shapeTrending(it, rich) {
  const r = rich.get(it.clusterId) || {};
  return {
    headline: it.title,
    trend: it.trend,
    heat: round(it.heat, 2),
    momentum: r.momentum != null ? round(r.momentum) : undefined,
    acceleration: r.accel != null ? round(r.accel, 4) : undefined,
    outlets: r.outlets != null ? r.outlets : undefined,
    topics: it.topics || [],
    runway: runwayHint(it.trend),
    why_now: (it.reasons || [])[0] || null,
    link: it.url || null,
    confidence: (it.heat || 0) >= 70 ? 'high' : (it.heat || 0) >= 40 ? 'medium' : 'low',
    event_id: it.clusterId,
  };
}

// find_trending: what's climbing right now, optionally scoped to a beat/topic.
// Rising-trend items first, then by heat. Draws from the full ~60-event board for topic depth.
async function getTrending(topic, limit = 8) {
  const board = await getBoard();
  let items = board.items;
  const t = topic ? String(topic).toLowerCase().trim() : null;
  if (t) {
    items = items.filter((e) =>
      (e.topics || []).some((x) => String(x).toLowerCase().includes(t)) ||
      String(e.title || '').toLowerCase().includes(t));
  }
  // drop near-duplicate stories (same lead, different cluster)
  const seen = new Set();
  items = items.filter((e) => {
    const k = String(e.title || '').toLowerCase().slice(0, 42);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  items = items
    .slice()
    .sort((a, b) => (isRising(b.trend) - isRising(a.trend)) || ((b.heat || 0) - (a.heat || 0)))
    .slice(0, Math.max(1, Math.min(15, limit)));
  return {
    as_of: `${board.date} ${board.hour}:00 UTC`,
    topic: topic || 'all beats',
    matched: items.length,
    note: 'Signals + links only, ~2h behind live, across ~296 mainstream sources.',
    results: items.map((it) => shapeTrending(it, board.rich)),
  };
}

// whats_changed: the delta on an entity — new + updated story-events since `since`.
// Index-free: scan recent events by lastChangedAt, match the entity in memory.
async function getWhatsChanged(entity, sinceISO) {
  const ent = String(entity || '').toLowerCase().trim();
  if (!ent) return { error: 'entity_required' };
  const sinceMs = sinceISO && !isNaN(Date.parse(sinceISO))
    ? Date.parse(sinceISO)
    : Date.now() - 7 * 86400000;

  const snap = await db.collection('PulseEvents')
    .orderBy('lastChangedAt', 'desc').limit(1500).get();

  let oldestScanned = Infinity;
  const changes = [];
  snap.forEach((doc) => {
    const x = doc.data();
    const changedMs = ms(x.lastChangedAt) || 0;
    oldestScanned = Math.min(oldestScanned, changedMs);
    if (changedMs < sinceMs) return;
    const hay = [
      x.headline, x.summary,
      ...(x.entityConstellation || []), ...(x.entityTags || []), ...(x.topSources || []),
    ].join(' ').toLowerCase();
    if (!hay.includes(ent)) return;
    const firstMs = ms(x.firstSeenAt) || changedMs;
    changes.push({
      type: firstMs >= sinceMs ? 'new_story' : (String(x.trend).toUpperCase() === 'FADING' ? 'fading' : 'updated'),
      headline: x.headline,
      trend: x.trend,
      importance: round(x.importanceScore, 1),
      outlets: x.sourceCount || 0,
      when: new Date(changedMs).toISOString(),
      link: x.lastPrimaryUrl || null,
    });
  });

  changes.sort((a, b) => (b.importance || 0) - (a.importance || 0));
  const windowTruncated = sinceMs < oldestScanned;
  const newN = changes.filter((c) => c.type === 'new_story').length;
  const summary =
    changes.length === 0
      ? `No tracked story-events mention "${entity}" since ${new Date(sinceMs).toISOString().slice(0, 10)}.`
      : `${changes.length} story-event${changes.length > 1 ? 's' : ''} on "${entity}" since ${new Date(sinceMs).toISOString().slice(0, 10)} — ${newN} new, ${changes.length - newN} updated.`;

  return {
    entity,
    since: new Date(sinceMs).toISOString(),
    summary_line: summary,
    new_stories: newN,
    updated_stories: changes.length - newN,
    changes: changes.slice(0, 12),
    window_truncated: windowTruncated || undefined,
    note: windowTruncated
      ? 'Scan covers the most recent ~1500 events; older changes not included in this beta.'
      : undefined,
    confidence: changes.length >= 3 ? 'high' : changes.length >= 1 ? 'medium' : 'none',
  };
}

// ---------- signup / metrics writes ----------
async function addSignup(email, useCase, payIntent, ip) {
  await db.collection('ProbeSignups').add({
    email: String(email).slice(0, 200),
    useCase: String(useCase || '').slice(0, 2000),
    payIntent: payIntent ? String(payIntent).slice(0, 40) : null,
    product: require('../config').PRODUCT,
    ipHash: hashIp(ip),
    createdAt: new Date(),
  });
}
function logMcpCall(tool, ip) {
  db.collection('ProbeMcpCalls').add({
    tool, product: require('../config').PRODUCT, ipHash: hashIp(ip), createdAt: new Date(),
  }).catch(() => {}); // metrics must never break a tool call
}
function hashIp(ip) {
  let h = 0; const s = String(ip || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h);
}

module.exports = { getBoard, getTrending, getWhatsChanged, noteCall, addSignup, logMcpCall };
