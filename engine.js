/* Moonwake rules engine. Pure state in, state out: no screen code here.
   A game is one plain JSON object, so saving is JSON.stringify(state). */
(function (root) {
'use strict';
const GOODS = ['kelp', 'shell', 'resin', 'copper'];
const COST = {
  lamp: { kelp: 1, shell: 1, resin: 1 },
  tower: { shell: 1, resin: 1, copper: 2 },
  sails: { kelp: 1, resin: 2 },
  hold: { shell: 1, copper: 1 },
};
const TARGET = 18, LAST_ROUND = 30, HOLD = 8, BIG_HOLD = 12, ORDER_LIFE = 5;
const WEATHER = {
  clear: { name: 'Clear skies', text: 'Nothing unusual this round.' },
  tradewind: { name: 'Trade wind', text: 'Ships sail 1 lane further.' },
  fog: { name: 'Fog bank', text: 'Ships sail 1 lane less.' },
  market: { name: 'Market day', text: 'Every market swap costs 2, wherever you are.' },
  shimmer: { name: 'Shimmer tide', text: 'Gathering brings in 2 goods.' },
  slack: { name: 'Slack water', text: 'The moon may also stay where it is.' },
  squall: { name: 'Squall', text: 'Lighthouses bring in 1 good, not 2.' },
  festival: { name: 'Lantern festival', text: 'Each delivery is worth 1 extra glow.' },
};
const NAMES = ['Fennick', 'Low Marrow', 'Thistle Cay', 'Old Ebb', 'Harrow Rock', 'Pellin', 'Quiet Skerry', 'Brannoch', 'Tansy', 'Little Wick', 'Gull Table', 'Ormsey', 'Nettlefold', 'Vesper Cay', 'Drumlin', 'Saltmother', 'Ivory Bar', 'Cobble Ness', 'Wendle', 'Far Tally', 'Eddystow', 'Murrow'];
const DECK = ['clear', 'clear', 'tradewind', 'fog', 'market', 'shimmer', 'slack', 'squall', 'festival'];
const LEVELS = ['deckhand', 'sailor', 'captain', 'legend'];

/* ---------- small helpers ---------- */
function rnd(s) { // seeded, kept in the state so a saved game replays the same
  s.seed = (s.seed + 0x6D2B79F5) | 0;
  let t = Math.imul(s.seed ^ (s.seed >>> 15), 1 | s.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (s, a) => a[Math.floor(rnd(s) * a.length)];
function shuffle(s, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const none = () => ({ kelp: 0, shell: 0, resin: 0, copper: 0 });
const total = g => GOODS.reduce((n, k) => n + (g[k] || 0), 0);
const has = (p, c) => GOODS.every(k => p.goods[k] >= (c[k] || 0));
const pay = (p, c) => GOODS.forEach(k => { p.goods[k] -= c[k] || 0; });
const gain = (p, c) => GOODS.forEach(k => { p.goods[k] += c[k] || 0; });
const missing = (p, c) => GOODS.reduce((n, k) => n + Math.max(0, (c[k] || 0) - p.goods[k]), 0);
const clone = s => JSON.parse(JSON.stringify(s));

/* ---------- the sea ---------- */
const W = 330, H = 540;
function makeSea(s, count) {
  for (let tries = 0; tries < 400; tries++) {
    const pts = [];
    for (let i = 0; i < 1500 && pts.length < count; i++) {
      const p = { x: Math.round(34 + rnd(s) * (W - 68)), y: Math.round(36 + rnd(s) * (H - 72)) };
      if (pts.every(q => Math.hypot(p.x - q.x, p.y - q.y) > 69)) pts.push(p);
    }
    if (pts.length < count) continue;
    const lanes = [], near = pts.map(() => []);
    for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
      const mx = (pts[a].x + pts[b].x) / 2, my = (pts[a].y + pts[b].y) / 2;
      const r = Math.hypot(pts[a].x - mx, pts[a].y - my);
      // a lane exists where no third islet sits between the two: always one connected sea, no crossings
      if (pts.every((c, i) => i === a || i === b || Math.hypot(c.x - mx, c.y - my) > r)) {
        lanes.push([a, b]); near[a].push(b); near[b].push(a);
      }
    }
    if (near.some(n => n.length > 6)) continue;
    const goods = shuffle(s, pts.map((_, i) => GOODS[i % 4]));
    const moons = shuffle(s, pts.map((_, i) => i % 6));
    const markets = [];
    for (const i of shuffle(s, pts.map((_, i) => i))) {
      if (markets.length < 3 && markets.every(m => Math.hypot(pts[m].x - pts[i].x, pts[m].y - pts[i].y) > 140)) markets.push(i);
    }
    if (markets.length < 3) continue;
    const names = shuffle(s, NAMES.slice());
    return {
      lanes, near,
      islets: pts.map((p, i) => ({ name: names[i], x: p.x, y: p.y, good: goods[i], moon: moons[i], market: markets.includes(i), owner: -1, level: 0 })),
    };
  }
  throw new Error('no sea');
}
function distances(s, from) {
  const d = s.islets.map(() => 99); d[from] = 0;
  const q = [from];
  while (q.length) { const a = q.shift(); for (const b of s.near[a]) if (d[b] === 99) { d[b] = d[a] + 1; q.push(b); } }
  return d;
}
const distTable = s => s.dist || (s.dist = s.islets.map((_, i) => distances(s, i)));

/* ---------- orders and weather ---------- */
function newOrder(s) {
  const big = rnd(s) < 0.4, kinds = shuffle(s, GOODS.slice()).slice(0, 2), need = {};
  need[kinds[0]] = big ? 3 : 2; need[kinds[1]] = 2;
  const used = s.orders.map(o => o.at);
  let at; do { at = Math.floor(rnd(s) * s.islets.length); } while (used.includes(at));
  s.orderId = (s.orderId || 0) + 1;
  return { id: s.orderId, at, need, glow: big ? 3 : 2, born: s.round };
}
function drawWeather(s) {
  if (!s.deck.length) s.deck = shuffle(s, DECK.slice());
  return s.deck.pop();
}

/* ---------- setup ---------- */
function newGame(opt) {
  const s = {
    v: 1, seed: opt.seed | 0, round: 0, phase: 'home', turn: 0, moon: 0, orders: [], deck: [], log: [],
    pending: null, winner: -1, target: opt.target || TARGET,
    players: opt.players.map((p, i) => ({
      name: p.name, bot: p.bot || null, goods: { kelp: 1, shell: 1, resin: 1, copper: 1 },
      at: -1, sails: false, hold: false, delivered: 0, deliveries: 0, hue: p.hue == null ? i : p.hue,
    })),
  };
  Object.assign(s, makeSea(s, 14 + 2 * s.players.length));
  s.first = Math.floor(rnd(s) * s.players.length);
  s.turn = s.first; s.moon = Math.floor(rnd(s) * 6);
  for (let i = 0; i < 3; i++) s.orders.push(newOrder(s));
  s.weather = 'clear'; s.forecast = drawWeather(s);
  freshTurn(s);
  return s;
}
function freshTurn(s) { s.moves = 0; s.gathered = false; s.rowed = false; s.offers = 0; }

/* ---------- facts about a state ---------- */
const sailRange = (s, p) => Math.max(1, 2 + (p.sails ? 1 : 0) + (s.weather === 'tradewind' ? 1 : 0) - (s.weather === 'fog' ? 1 : 0));
const holdSize = p => p.hold ? BIG_HOLD : HOLD;
const swapRate = (s, p) => s.weather === 'market' || s.islets[p.at].market ? 2 : 3;
function litLanes(s, i) { return s.lanes.filter(([a, b]) => s.islets[a].owner === i && s.islets[b].owner === i).length; }
function glow(s, i) {
  let n = s.players[i].delivered + Math.min(3, litLanes(s, i));
  for (const t of s.islets) if (t.owner === i) n += t.level === 2 ? 3 : 1;
  return n;
}
function yieldFor(s, i, moon) {
  const g = none();
  for (const t of s.islets) if (t.owner === i && t.moon === moon) g[t.good] += t.level === 2 && s.weather !== 'squall' ? 2 : 1;
  return g;
}
const moonSteps = s => s.weather === 'slack' ? [0, 1, 2, 3] : [1, 2, 3];
const canGather = (s, i) => !s.gathered && (s.islets[s.players[i].at].owner === -1 || s.islets[s.players[i].at].owner === i);
function reach(s, i) { // islet -> lanes used
  const d = distTable(s)[s.players[i].at], out = {};
  d.forEach((n, k) => { if (n > 0 && n <= s.moves) out[k] = n; });
  return out;
}

/* ---------- every move in the game goes through act() ---------- */
function act(s, a) {
  const i = s.turn, p = s.players[i], here = p.at >= 0 ? s.islets[p.at] : null, ev = [];
  const no = why => ({ ok: false, why });
  if (s.phase === 'over') return no('The game has finished.');
  if (s.pending && a.t !== 'answer') return no('An offer is waiting for an answer.');
  if (s.phase === 'home' && a.t !== 'home') return no('Choose a home islet first.');
  if (s.phase === 'moon' && a.t !== 'moon') return no('Turn the moon first.');

  if (a.t === 'home') {
    const t = s.islets[a.at];
    if (s.phase !== 'home' || !t || t.owner !== -1) return no('That islet is taken.');
    t.owner = i; t.level = 1; p.at = a.at;
    ev.push({ e: 'lamp', i, at: a.at });
    s.turn = (s.turn + 1) % s.players.length;
    if (s.turn === s.first) startRound(s, ev);
  } else if (a.t === 'moon') {
    if (s.phase !== 'moon' || !moonSteps(s).includes(a.n)) return no('The moon cannot move that far.');
    s.moon = (s.moon + a.n) % 6;
    const got = s.players.map((q, k) => { const g = yieldFor(s, k, s.moon); gain(q, g); return g; });
    s.phase = 'act'; s.moves = sailRange(s, p);
    ev.push({ e: 'moon', i, moon: s.moon, got });
  } else if (a.t === 'sail') {
    const n = distTable(s)[p.at][a.to];
    if (!n || n > s.moves) return no('Too far to sail this turn.');
    const from = p.at; p.at = a.to; s.moves -= n;
    ev.push({ e: 'sail', i, from, to: a.to });
  } else if (a.t === 'row') {
    if (s.rowed) return no('Your crew has already rowed this turn.');
    if (p.goods.kelp < 1) return no('You need 1 kelp to feed the crew.');
    p.goods.kelp--; s.moves += 2; s.rowed = true; ev.push({ e: 'row', i });
  } else if (a.t === 'gather') {
    if (s.gathered) return no('You have already gathered this turn.');
    if (!canGather(s, i)) return no('A rival keeps this islet.');
    const n = s.weather === 'shimmer' ? 2 : 1;
    p.goods[here.good] += n; s.gathered = true; ev.push({ e: 'gather', i, at: p.at, good: here.good, n });
  } else if (a.t === 'lamp') {
    if (here.owner !== -1) return no('This islet already has a lamp.');
    if (!has(p, COST.lamp)) return no('A lamp needs 1 kelp, 1 shell and 1 resin.');
    pay(p, COST.lamp); here.owner = i; here.level = 1; ev.push({ e: 'lamp', i, at: p.at });
  } else if (a.t === 'tower') {
    if (here.owner !== i || here.level !== 1) return no('Dock at one of your lamps to raise a lighthouse.');
    if (!has(p, COST.tower)) return no('A lighthouse needs 1 shell, 1 resin and 2 copper.');
    pay(p, COST.tower); here.level = 2; ev.push({ e: 'tower', i, at: p.at });
  } else if (a.t === 'sails' || a.t === 'hold') {
    if (p[a.t]) return no('Your ship already has that.');
    if (!has(p, COST[a.t])) return no('You do not have the goods for that.');
    pay(p, COST[a.t]); p[a.t] = true; if (a.t === 'sails') s.moves++;
    ev.push({ e: a.t, i });
  } else if (a.t === 'swap') {
    const r = swapRate(s, p);
    if (a.give === a.get || !GOODS.includes(a.give) || !GOODS.includes(a.get)) return no('Pick two different goods.');
    if (p.goods[a.give] < r) return no('You need ' + r + ' ' + a.give + ' for that.');
    p.goods[a.give] -= r; p.goods[a.get]++; ev.push({ e: 'swap', i, give: a.give, get: a.get, r });
  } else if (a.t === 'deliver') {
    const k = s.orders.findIndex(o => o.id === a.id), o = s.orders[k];
    if (!o || o.at !== p.at) return no('Sail to the islet that wants this order.');
    if (!has(p, o.need)) return no('You do not have everything on the order.');
    const n = o.glow + (s.weather === 'festival' ? 1 : 0);
    pay(p, o.need); p.delivered += n; p.deliveries++; s.orders[k] = newOrder(s);
    ev.push({ e: 'deliver', i, at: p.at, n });
  } else if (a.t === 'offer') {
    const q = s.players[a.to];
    if (!q || a.to === i) return no('Pick another keeper.');
    if (!total(a.give) || !total(a.get)) return no('Put something on both sides.');
    if (!has(p, a.give) || !has(q, a.get)) return no('Those goods are not there to trade.');
    s.offers++;
    if (q.bot) {
      const yes = botAccepts(s, a.to, i, a.give, a.get);
      if (yes) { pay(p, a.give); gain(q, a.give); pay(q, a.get); gain(p, a.get); }
      ev.push({ e: 'trade', i, to: a.to, give: a.give, get: a.get, yes });
    } else { s.pending = { from: i, to: a.to, give: a.give, get: a.get }; ev.push({ e: 'offer', i, to: a.to }); }
  } else if (a.t === 'answer') {
    const o = s.pending; if (!o) return no('There is no offer to answer.');
    const f = s.players[o.from], q = s.players[o.to], yes = !!a.yes && has(f, o.give) && has(q, o.get);
    if (yes) { pay(f, o.give); gain(q, o.give); pay(q, o.get); gain(f, o.get); }
    s.pending = null; ev.push({ e: 'trade', i: o.from, to: o.to, give: o.give, get: o.get, yes });
  } else if (a.t === 'end') {
    const lost = none();
    while (total(p.goods) > holdSize(p)) { const k = GOODS.reduce((m, g) => p.goods[g] > p.goods[m] ? g : m); p.goods[k]--; lost[k]++; }
    ev.push({ e: 'end', i, lost });
    s.turn = (s.turn + 1) % s.players.length; freshTurn(s);
    if (s.turn === s.first) startRound(s, ev); else s.phase = 'moon';
  } else return no('Unknown move.');
  return { ok: true, ev };
}
function ranking(s) {
  const score = i => glow(s, i) * 10000 + s.players[i].deliveries * 100 + total(s.players[i].goods);
  return s.players.map((_, i) => i).sort((a, b) => score(b) - score(a));
}
function startRound(s, ev) {
  // everyone has had the same number of turns here, so this is where a game can end
  const top = ranking(s)[0];
  if (glow(s, top) >= s.target || s.round >= LAST_ROUND) {
    s.phase = 'over'; s.winner = top; ev.push({ e: 'over', i: top }); return;
  }
  s.round++;
  s.orders = s.orders.filter(o => s.round - o.born < ORDER_LIFE);
  while (s.orders.length < 3) s.orders.push(newOrder(s));
  s.weather = s.forecast; s.forecast = drawWeather(s);
  s.phase = 'moon'; ev.push({ e: 'round', round: s.round, weather: s.weather });
}

/* ---------- bots ---------- */
const STYLE = {
  deckhand: { blur: 1.3, lazy: 0.35, trades: 0, moonSkill: 0, rival: 0 },
  sailor: { blur: 0.35, lazy: 0.06, trades: 1, moonSkill: 0.7, rival: 0 },
  captain: { blur: 0, lazy: 0, trades: 2, moonSkill: 1, rival: 0.35 },
  legend: { blur: 0, lazy: 0, trades: 2, moonSkill: 1, rival: 0.35 },
};
// repeatable per-turn noise: it must not use up the game's own random numbers
function blur(s, i, k) { const x = Math.sin((s.round * 97 + i * 31 + k * 57 + (s.lanes.length * 7)) * 12.9898) * 43758.5453; return x - Math.floor(x); }

function income(s, i) { const g = none(); for (const t of s.islets) if (t.owner === i) g[t.good] += t.level; return g; }

function goals(s, i) {
  const p = s.players[i], d = distTable(s)[p.at], inc = income(s, i), my = glow(s, i), st = STYLE[p.bot] || STYLE.captain;
  const left = Math.max(1, s.target - my), late = Math.min(1, my / s.target), per = 2 + (p.sails ? 1 : 0), out = [];
  const lit = Math.min(3, litLanes(s, i)), lamps = s.islets.filter(t => t.owner === i);
  const add = (kind, at, cost, value, extra) => {
    const far = at == null ? 0 : d[at], miss = missing(p, cost);
    const sail = far <= s.moves ? 0 : Math.ceil((far - s.moves) / per);
    const wait = miss ? 0.35 + miss / 1.7 : 0;
    const turns = Math.max(sail, wait) + 0.25 * Math.min(sail, wait);
    if (extra && extra.life != null && turns > extra.life) return;
    let v = value / (1 + 0.75 * turns);
    if (st.blur) v *= 1 + st.blur * (blur(s, i, out.length) - 0.5) * 2 * 0.8;
    out.push({ kind, at, cost, v, far, miss, id: extra && extra.id });
  };
  s.islets.forEach((t, k) => {
    if (t.owner === -1) {
      const links = s.near[k].filter(n => s.islets[n].owner === i).length;
      const newMoon = lamps.every(l => l.moon !== t.moon) ? 0.25 : 0;
      const need = inc[t.good] === 0 ? 0.9 : inc[t.good] === 1 ? 0.35 : 0;
      add('lamp', k, COST.lamp, 1 + Math.min(3 - lit, links) + (1 - late) * (1.1 + need + newMoon));
    } else if (t.owner === i && t.level === 1) add('tower', k, COST.tower, 2 + (1 - late) * 1.0);
  });
  s.orders.forEach(o => add('deliver', o.at, o.need, o.glow + (s.weather === 'festival' ? 1 : 0), { id: o.id, life: ORDER_LIFE - 1 - (s.round - o.born) }));
  if (left > 5) {
    if (!p.sails) add('sails', null, COST.sails, 1.0 * (1 - late));
    if (!p.hold) add('hold', null, COST.hold, 0.5 * (1 - late));
  }
  return out.sort((a, b) => b.v - a.v);
}
// what one more (or one less) of a good is worth to a keeper right now
function worth(s, i, gs) {
  const p = s.players[i], w = {}; gs = gs || goals(s, i).slice(0, 3);
  for (const k of GOODS) {
    w[k] = 0.35;
    gs.forEach((g, n) => { if ((g.cost[k] || 0) > p.goods[k]) w[k] += (g.v / (1 + n)) * 0.8; else if ((g.cost[k] || 0) === p.goods[k] && g.cost[k]) w[k] += (g.v / (1 + n)) * 0.45; });
    if (p.goods[k] > 3) w[k] -= 0.15;
  }
  return w;
}
const valueOf = (w, g) => GOODS.reduce((n, k) => n + w[k] * (g[k] || 0), 0);
function botAccepts(s, i, from, get, give) { // i receives `get`, hands over `give`
  const st = STYLE[s.players[i].bot];
  if (glow(s, from) >= s.target - 2) return false;
  if (st.trades === 0) return total(get) >= total(give) && blur(s, i, total(get)) < 0.75; // deckhands are easy to please
  const w = worth(s, i);
  return valueOf(w, get) > valueOf(w, give) * (st.rival ? 1.25 : 1.05);
}
function moonScore(s, i, m) {
  const st = STYLE[s.players[i].bot] || STYLE.captain, w = worth(s, i);
  let v = valueOf(w, yieldFor(s, i, m));
  if (st.rival) s.players.forEach((q, k) => { if (k !== i) v -= total(yieldFor(s, k, m)) * st.rival * (0.4 + glow(s, k) / s.target) * 0.5; });
  return v;
}
function homeScore(s, i, k) {
  const t = s.islets[k], dd = distTable(s)[k];
  const free = s.near[k].filter(n => s.islets[n].owner === -1);
  const kinds = new Set(free.map(n => s.islets[n].good)); kinds.add(t.good);
  let v = free.length * 0.5 + kinds.size * 0.8;
  dd.forEach((d, n) => { if (d === 2 && s.islets[n].owner === -1) v += 0.12; });
  s.orders.forEach(o => { if (dd[o.at] <= 2) v += 0.3; });
  return v;
}
/* One move for the bot whose turn it is. The screen calls this again and again,
   so a game closed in the middle of a bot's turn simply carries on. */
function botMove(s, forced) {
  const i = s.turn, p = s.players[i], st = STYLE[p.bot] || STYLE.captain;
  if (s.phase === 'home') {
    const free = s.islets.map((t, k) => k).filter(k => s.islets[k].owner === -1);
    const f = k => homeScore(s, i, k) + st.blur * 6 * blur(s, i, k);
    return { t: 'home', at: free.reduce((a, b) => f(b) > f(a) ? b : a) };
  }
  if (!forced && p.bot === 'legend') { const plan = lookAhead(s); if (plan) return plan; }
  if (s.phase === 'moon') {
    const f = n => blur(s, i, 40 + n) < 1 - st.moonSkill ? blur(s, i, 60 + n) : 1 + moonScore(s, i, (s.moon + n) % 6);
    return { t: 'moon', n: moonSteps(s).reduce((a, b) => f(b) > f(a) + 1e-9 ? b : a) };
  }
  if (st.lazy && blur(s, i, 80) < st.lazy) return canGather(s, i) ? { t: 'gather' } : { t: 'end' };
  const list = goals(s, i);
  const plan = forced ? list.filter(g => g.kind === forced.kind && g.at === forced.at && g.id === forced.id).concat(list) : list;
  return towards(s, i, plan, st);
}
function towards(s, i, list, st) {
  const p = s.players[i], here = s.islets[p.at], r = swapRate(s, p);
  // finish anything that is ready where the ship is docked
  for (const g of list.slice(0, 4)) if (!g.miss && (g.at == null || g.at === p.at)) return g.kind === 'deliver' ? { t: 'deliver', id: g.id } : { t: g.kind };
  const g = list[0];
  if (!g) return canGather(s, i) ? { t: 'gather' } : { t: 'end' };
  const wants = k => (g.cost[k] || 0) > p.goods[k];
  if (canGather(s, i) && wants(here.good)) return { t: 'gather' };
  if (g.miss) {
    const need = GOODS.filter(wants), spare = k => p.goods[k] - (g.cost[k] || 0);
    // ask another keeper first
    if (s.offers < st.trades) for (const get of need) for (const give of GOODS) {
      if (spare(give) < 1 || give === get) continue;
      for (let q = 0; q < s.players.length; q++) {
        if (q === i || s.players[q].goods[get] < 1 || glow(s, q) >= s.target - 2) continue;
        const a = { t: 'offer', to: q, give: { [give]: 1 }, get: { [get]: 1 } };
        if (!s.players[q].bot ? s.players[q].goods[get] > 1 && spare(give) > 1 && s.offers === 0 && (s.round + i) % 2 === 0 : botAccepts(s, q, i, a.give, a.get)) return a;
      }
    }
    const give = GOODS.filter(k => spare(k) >= r).sort((a, b) => spare(b) - spare(a))[0];
    if (give) return { t: 'swap', give, get: need[0] };
  }
  const row = distTable(s);
  if (g.at != null && g.at !== p.at) {
    if (g.far > s.moves && !g.miss && !s.rowed && p.goods.kelp > (g.cost.kelp || 0) && g.far <= s.moves + 2) return { t: 'row' };
    if (s.moves > 0) {
      const stop = k => { // nearest to the goal, then whichever stop has something useful to gather
        const t = s.islets[k], free = t.owner === -1 || t.owner === i;
        return -row[k][g.at] * 10 + (!s.gathered && free ? (wants(t.good) ? 6 : 2) : 0) + (g.miss && t.market ? 1 : 0);
      };
      const can = Object.keys(reach(s, i)).map(Number);
      const best = can.reduce((a, b) => stop(b) > stop(a) ? b : a, can[0]);
      if (best != null && row[best][g.at] < row[p.at][g.at]) {
        if (canGather(s, i) && !(s.islets[best].owner === -1 || s.islets[best].owner === i)) return { t: 'gather' };
        return { t: 'sail', to: best };
      }
    }
  } else if (s.moves > 0 && g.miss && !s.gathered && !wants(here.good)) {
    // already where it needs to be, or no place needed: step out for the missing good
    const hop = Object.keys(reach(s, i)).map(Number).filter(k => wants(s.islets[k].good) && (s.islets[k].owner === -1 || s.islets[k].owner === i))
      .sort((a, b) => row[p.at][a] - row[p.at][b])[0];
    if (hop != null) return { t: 'sail', to: hop };
  }
  if (canGather(s, i)) return { t: 'gather' };
  return { t: 'end' };
}
/* Legend: tries each moon move and its best few aims in its head, plays the
   next round and a half out, and keeps whichever leaves it furthest ahead. */
function standing(s, i) {
  const f = k => {
    const p = s.players[k], g = goals(s, k), inc = total(income(s, k)), late = Math.min(1, glow(s, k) / s.target);
    return glow(s, k) + (1 - late * 0.8) * inc * 0.45 + Math.min(total(p.goods), holdSize(p)) * 0.13 + (g[0] ? g[0].v * 0.45 : 0) + (p.sails ? 0.4 : 0) * (1 - late);
  };
  if (s.phase === 'over') return s.winner === i ? 1000 : -1000;
  const mine = f(i); let best = -99, sum = 0;
  s.players.forEach((_, k) => { if (k !== i) { const v = f(k); best = Math.max(best, v); sum += v; } });
  return mine - 0.35 * best - 0.15 * sum / Math.max(1, s.players.length - 1);
}
function lookAhead(s) {
  const i = s.turn;
  if (s.phase === 'act' && s.aim && s.aim.round === s.round && s.aim.i === i) {
    if (s.aim.done) return null;
    const m = botMove(s, s.aim.goal);
    if (['lamp', 'tower', 'deliver', 'sails', 'hold'].includes(m.t)) s.aim.done = true;
    return m;
  }
  if (s.phase !== 'moon') return null;
  let best = null;
  for (const n of moonSteps(s)) {
    const base = clone(s); base.seed ^= 0x5bd1e995; // never peeks at the real deck or orders
    base.deck = []; base.players.forEach(p => { p.bot = 'captain'; });
    act(base, { t: 'moon', n });
    const aims = goals(base, i).slice(0, 4);
    for (const goal of aims) {
      const c = clone(base); let guard = 0, spent = false;
      while (c.turn === i && c.phase === 'act' && guard++ < 30) {
        const m = botMove(c, spent ? { kind: '-' } : goal);
        if (['lamp', 'tower', 'deliver', 'sails', 'hold'].includes(m.t)) spent = true;
        if (!act(c, m).ok) act(c, { t: 'end' });
        if (c.pending) act(c, { t: 'answer', yes: false });
      }
      const until = c.players.length + 1; let turns = 0, last = c.turn;
      while (turns < until && c.phase !== 'over' && guard++ < 250) {
        if (!act(c, botMove(c)).ok) act(c, { t: 'end' });
        if (c.pending) act(c, { t: 'answer', yes: false });
        if (c.turn !== last) { turns++; last = c.turn; }
      }
      const v = standing(c, i);
      if (!best || v > best.v) best = { v, n, goal: { kind: goal.kind, at: goal.at, id: goal.id } };
    }
  }
  if (!best) return null;
  s.aim = { round: s.round, i, goal: best.goal, done: false };
  return { t: 'moon', n: best.n };
}

const api = { GOODS, COST, TARGET, LAST_ROUND, ORDER_LIFE, WEATHER, LEVELS, W, H, newGame, act, botMove, botAccepts, glow, litLanes, yieldFor, moonSteps, reach, canGather, sailRange, holdSize, swapRate, ranking, total, has, missing, goals, clone };
if (typeof module !== 'undefined') module.exports = api; else root.Moonwake = api;
})(typeof self !== 'undefined' ? self : this);
