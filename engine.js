/* Moonwake rules engine. Pure state in, state out: no screen code here.
   A game is one plain JSON object, so saving is JSON.stringify(state). */
(function (root) {
'use strict';
const GOODS = ['wood', 'cement', 'wool', 'wheat', 'gold'];
const BASIC = ['wood', 'cement', 'wool', 'wheat']; // gold is rare and can stand in for any of these
const COST = {
  road: { cement: 2 },
  house: { wood: 2, cement: 1, wool: 1 },
  city: { cement: 2, wheat: 2, gold: 1 },
  card: { wool: 1, gold: 1 },
};
const ways = n => (n <= 6 ? 11 : 0) + (n > 1 ? 6 - Math.abs(7 - n) : 0); // rolls out of 36 that can make a number pay
const yieldRate = n => (n <= 6 ? 11 / 36 : 0) * 0.55 + (n > 1 ? (6 - Math.abs(7 - n)) / 36 : 0) * 2 * 0.45; // what it really brings in, since only one choice pays
const TARGET = 15, LAST_ROUND = 40, HOLD = 12;
const CARD = {
  rook: { name: 'Rook', text: 'Move the snow to any hexagon, then take 1 random resource from a player built beside it.' },
  crew: { name: 'Road Factory', text: 'Build 2 roads for free this turn.' },
  supply: { name: 'Abundance', text: 'Take any 2 resources you like.' },
  market: { name: 'Market Day', text: 'Your swap rate is 1:1 for the rest of this turn.' },
  order: { name: 'Big Order', text: 'Name a resource. Every other player gives you up to 2 of it.' },
  landmark: { name: 'Winning Point', text: 'Worth 1 point. It stays hidden from your rivals until the game ends.' },
};
const LANDMARKS = ['Lighthouse', 'Windmill', 'Clock Tower', 'Harbour'];
const DECK = { rook: 8, landmark: 4, crew: 4, market: 4, supply: 3, order: 3 };
const LEVELS = ['deckhand', 'sailor', 'captain', 'legend'];
const NAMES = ['Fennick', 'Low Marrow', 'Thistle Rise', 'Old Ebb', 'Harrow', 'Pellin', 'Quiet Reach', 'Brannoch', 'Tansy', 'Little Wick', 'Gull Table', 'Ormsey', 'Nettlefold', 'Vesper', 'Drumlin', 'Ambleside', 'Ivory Bar', 'Cobble Ness', 'Wendle', 'Far Tally', 'Eddystow', 'Murrow', 'Kestrel Hill', 'Saffrey'];

/* ---------- small cards ---------- */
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
const none = () => ({ wood: 0, cement: 0, wool: 0, wheat: 0, gold: 0 });
const total = g => GOODS.reduce((n, k) => n + (g[k] || 0), 0);
const holds = (p, c) => GOODS.every(k => p.goods[k] >= (c[k] || 0)); // exactly these, as in a trade
// what is still missing after gold has filled the gaps it can
const missing = (p, c) => Math.max(0, BASIC.reduce((n, k) => n + Math.max(0, (c[k] || 0) - p.goods[k]), 0) + (c.gold || 0) - p.goods.gold);
const has = (p, c) => missing(p, c) === 0;
const pay = (p, c) => { p.goods.gold -= c.gold || 0; BASIC.forEach(k => { const own = Math.min(p.goods[k], c[k] || 0); p.goods[k] -= own; p.goods.gold -= (c[k] || 0) - own; }); };
const gain = (p, c) => GOODS.forEach(k => { p.goods[k] += c[k] || 0; });
// the land itself never changes during a game, so copies share it
function clone(s) { const { tiles, map, ...rest } = s, c = JSON.parse(JSON.stringify(rest)); c.tiles = tiles; c.map = map; return c; }

/* ---------- the land: a new coastline of hexagons every game ---------- */
const COLS = 4, ROWS = 7, HEX = 4; // HEX is a tile's radius in world units
function makeLand(s, count) {
  const cells = [];
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) cells.push({ x, y });
  const px = c => (c.x + (c.y % 2 ? 0.5 : 0)) * HEX * Math.sqrt(3), py = c => c.y * HEX * 1.5;
  const beside = (a, b) => a !== b && Math.hypot(px(a) - px(b), py(a) - py(b)) < HEX * 1.8;
  const joined = list => { const seen = new Set([list[0]]), q = [list[0]]; while (q.length) { const a = q.pop(); for (const b of list) if (!seen.has(b) && beside(a, b)) { seen.add(b); q.push(b); } } return seen.size === list.length; };
  for (let tries = 0; tries < 900; tries++) {
    let land = cells.slice(), guard = 0;
    while (land.length > count && guard++ < 300) { // the sea eats away at the edge
      const c = pick(s, land); if (land.filter(b => beside(c, b)).length > (guard > 200 ? 6 : 4)) continue;
      const left = land.filter(b => b !== c); if (left.every(q => left.filter(b => beside(q, b)).length > 1) && joined(left)) land = left;
    }
    if (land.length !== count) continue;
    const near = land.map(a => land.map((b, k) => beside(a, b) ? k : -1).filter(k => k >= 0));
    const extra = shuffle(s, [2, 3, 4, 5, 6, 7, 8, 9, 10, 4, 6, 8]), dice = shuffle(s, land.map((_, i) => i < 12 ? i + 1 : extra[i - 12])), golds = count > 21 ? 3 : 2, goods = shuffle(s, land.map((_, i) => i < golds ? 'gold' : BASIC[i % 4]));
    if (!untangle(s, dice, near) && tries < 500) continue;
    if (goods.some((g, i) => g === 'gold' && near[i].some(k => goods[k] === 'gold'))) continue;
    if (goods.some((g, i) => near[i].filter(k => goods[k] === g).length > 2)) continue;
    const coast = shuffle(s, land.map((_, i) => i).filter(i => near[i].length < 5 && goods[i] !== 'gold')), markets = [];
    for (const i of coast) if (markets.length < 3 && markets.every(m => !near[m].includes(i) && !near[m].some(k => near[i].includes(k)))) markets.push(i);
    if (markets.length < 3) continue;
    const names = shuffle(s, NAMES.slice()), xs = land.map(px), ys = land.map(py), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    const tiles = land.map((c, i) => ({ name: names[i % names.length], row: c.y, x: +(xs[i] - mx).toFixed(3), y: +(ys[i] - my).toFixed(3), good: goods[i], die: dice[i], market: markets.includes(i) }));
    const map = outline(tiles); return { tiles, map, own: map.corners.map(() => -1), level: map.corners.map(() => 0), roads: map.edges.map(() => -1) };
  }
  throw new Error('no land');
}
// every corner and edge of the hexagons: c.t its tiles, c.n the corners next to it, c.e the edges that meet there
function outline(tiles) {
  const corners = [], edges = [], at = {}, seen = {};
  tiles.forEach((t, k) => {
    const ring = Array.from({ length: 6 }, (_, j) => {
      const a = Math.PI / 3 * j + Math.PI / 6, x = t.x + Math.cos(a) * HEX, y = t.y + Math.sin(a) * HEX, id = Math.round(x * 2) + '/' + Math.round(y * 2);
      if (at[id] == null) { at[id] = corners.length; corners.push({ x: +x.toFixed(3), y: +y.toFixed(3), t: [], n: [], e: [] }); } corners[at[id]].t.push(k); return at[id];
    });
    ring.forEach((a, j) => { const b = ring[(j + 1) % 6], id = Math.min(a, b) + '/' + Math.max(a, b); if (seen[id]) return; seen[id] = 1; corners[a].n.push(b); corners[b].n.push(a); corners[a].e.push(edges.length); corners[b].e.push(edges.length); edges.push([a, b]); });
  });
  return { corners, edges };
}
function untangle(s, dice, near) { // no two neighbours share a number
  for (let n = 0; n < 400; n++) {
    const bad = dice.findIndex((d, i) => near[i].some(k => dice[k] === d)); if (bad < 0) return true;
    const k = Math.floor(rnd(s) * dice.length); [dice[bad], dice[k]] = [dice[k], dice[bad]];
  }
  return false;
}

/* ---------- cards ---------- */
function drawCard(s) { // the four landmarks are only ever dealt once
  if (!s.bag.length) { s.bag = shuffle(s, Object.keys(DECK).flatMap(k => k === 'landmark' ? LANDMARKS.slice(s.dealt).map(() => k) : Array(DECK[k]).fill(k))); }
  const b = s.bag.pop(); if (b === 'landmark') s.dealt++; return b;
}

/* ---------- setup ---------- */
function newGame(opt) {
  const n = opt.players.length;
  const s = {
    v: 5, seed: opt.seed | 0, round: 0, phase: 'home', turn: 0, dice: [0, 0], bag: [], dealt: 0, pending: null, storm: null, snow: null, rate: 3, builder: -1, thief: -1, at: -1, owed: false, winner: -1,
    target: opt.target || TARGET, homes: 2, placed: 0,
    players: opt.players.map((p, i) => ({ name: p.name, bot: p.bot || null, goods: { wood: 1, cement: 2, wool: 1, wheat: 1, gold: 0 }, cards: [], marks: [], thefts: 0, hue: p.hue == null ? i : p.hue })),
  };
  Object.assign(s, makeLand(s, 12 + 3 * n));
  s.first = Math.floor(rnd(s) * n); s.turn = s.first;
  if (n > 2) [0, 1].forEach(k => { s.players[(s.first + k) % n].goods.wheat++; }); // this evens out the playing order in simulated games
  freshTurn(s);
  return s;
}
function freshTurn(s) { s.offers = 0; s.swaps = 0; s.boon = {}; s.played = false; s.fresh = 0; }

/* ---------- facts about a state ---------- */
const mine = (s, i) => { const l = []; for (let c = 0; c < s.own.length; c++) if (s.own[c] === i) l.push(c); return l; };
// corners a player's buildings and roads touch
function touched(s, i) { const t = new Set(mine(s, i)); s.roads.forEach((o, e) => { if (o === i) { t.add(s.map.edges[e][0]); t.add(s.map.edges[e][1]); } }); return t; }
const free = (s, c) => s.own[c] < 0 && s.map.corners[c].n.every(n => s.own[n] < 0); // no two buildings on neighbouring corners
function openEdges(s, i) {
  if (s.phase === 'lay') return s.map.corners[s.at].e.filter(e => s.roads[e] < 0);
  const t = touched(s, i), from = c => t.has(c) && (s.own[c] < 0 || s.own[c] === i); // a rival's building blocks the way through
  return s.map.edges.map((_, e) => e).filter(e => s.roads[e] < 0 && s.map.edges[e].some(from));
}
function openCorners(s, i) { return (s.phase === 'home' ? s.own.map((_, c) => c) : [...touched(s, i)]).filter(c => free(s, c)); }
function raisable(s, i) { return mine(s, i).filter(c => s.level[c] === 1); }
const trader = (s, i) => mine(s, i).some(c => s.map.corners[c].t.some(k => s.tiles[k].market));
const roadCost = s => s.boon.free ? {} : COST.road;
// the market rate drifts during the game; building beside a market takes 2 off, and gold always costs one more
const swapRate = (s, i, get) => (s.boon.market && s.turn === i ? 1 : Math.max(1, s.rate - (trader(s, i) ? 2 : 0))) + (get === 'gold' ? 1 : 0);
const laid = (s, i) => s.roads.reduce((n, o) => n + (o === i ? 1 : 0), 0);
// a point each for the most roads and the most thefts; a tie stays with whoever got there first
function lead(s, i, key, count, ev) { const h = s[key]; if (h !== i && count(i) > (h < 0 ? 0 : count(h))) { s[key] = i; ev.push({ e: 'lead', key, i, from: h }); } }
const shown = (s, i) => mine(s, i).reduce((n, c) => n + s.level[c], 0) + (s.builder === i ? 1 : 0) + (s.thief === i ? 1 : 0); // what everyone can see
const points = (s, i) => shown(s, i) + s.players[i].marks.length;
const stormy = (s, t) => !!s.storm && s.storm.row === t.row, snowy = (s, t) => !!s.snow && s.tiles[s.snow.tile] === t, shut = (s, t) => stormy(s, t) || snowy(s, t);
function collect(s, i, test) { const g = none(); for (const c of mine(s, i)) for (const k of s.map.corners[c].t) { const t = s.tiles[k]; if (test(t) && !shut(s, t)) g[t.good] += s.level[c]; } return g; }
const yieldFor = (s, i, n) => collect(s, i, t => t.die === n);
// after a roll the player chooses: both dice pay separately, or the total pays double
function payout(s, i, how) {
  const g = none(), add = (n, k) => { const y = yieldFor(s, i, n); GOODS.forEach(x => { g[x] += y[x] * k; }); };
  if (how === 'total') add(s.dice[0] + s.dice[1], 2); else s.dice.forEach(n => add(n, 1)); return g;
}
function roll(s, i, ev) {
  s.dice = [1 + Math.floor(rnd(s) * 6), 1 + Math.floor(rnd(s) * 6)]; ev.push({ e: 'roll', i, dice: s.dice.slice() });
  const any = s.players.some((_, k) => total(payout(s, k, 'pair')) || total(payout(s, k, 'total')));
  if (any) s.phase = 'choose'; else afterRoll(s, i);
}
function afterRoll(s, i) { // doubles bring a storm; a roll that could not pay you at all earns 1 resource
  s.owed = !total(payout(s, i, 'pair')) && !total(payout(s, i, 'total'));
  s.phase = s.dice[0] === s.dice[1] ? 'storm' : s.owed ? 'pick' : 'act';
}

/* ---------- every move in the game goes through act() ---------- */
function act(s, a) {
  const i = s.turn, p = s.players[i], ev = [];
  const no = why => ({ ok: false, why });
  if (s.phase === 'over') return no('The game has finished.');
  if (s.pending && a.t !== 'answer') return no('An offer is waiting for an answer.');
  const wants = { home: 'Choose a corner for your house first.', lay: 'Choose an edge for your road first.', roll: 'Roll the dice first.', choose: 'Choose what pays first.', storm: 'Choose where the storm goes first.', pick: 'Choose a good first.' }[s.phase];
  if (wants && a.t !== s.phase && a.t !== 'answer') return no(wants);
  if (!wants && ['home', 'lay', 'roll', 'choose', 'storm', 'pick'].includes(a.t)) return no('You cannot do that now.');

  if (a.t === 'home') {
    if (!openCorners(s, i).includes(a.at)) return no(crowded(s, a.at));
    s.own[a.at] = i; s.level[a.at] = 1; s.at = a.at; s.phase = 'lay'; ev.push({ e: 'house', i, at: a.at, home: true });
  } else if (a.t === 'lay') {
    if (!openEdges(s, i).includes(a.link)) return no('Your first road has to touch the house you just built.');
    s.roads[a.link] = i; s.phase = 'home'; ev.push({ e: 'road', i, link: a.link, home: true });
    s.placed++; const n = s.players.length, lap = Math.floor(s.placed / n), k = s.placed % n;
    if (lap >= s.homes) { s.turn = s.first; startRound(s, ev); }
    else s.turn = (s.first + (lap % 2 ? n - 1 - k : k)) % n; // the second time round goes backwards, so whoever picked last picks first
  } else if (a.t === 'roll') roll(s, i, ev);
  else if (a.t === 'choose') {
    if (a.how !== 'pair' && a.how !== 'total') return no('Choose both numbers or the total.');
    const got = s.players.map((q, k) => { const g = payout(s, k, a.how); gain(q, g); return g; });
    ev.push({ e: 'choose', i, how: a.how, dice: s.dice.slice(), got }); afterRoll(s, i);
  } else if (a.t === 'storm') {
    if (!s.tiles.some(t => t.row === a.row)) return no('Choose a row of hexagons.');
    s.storm = { row: a.row, by: i }; s.phase = s.owed ? 'pick' : 'act'; ev.push({ e: 'storm', i, row: a.row });
  } else if (a.t === 'pick') {
    if (!BASIC.includes(a.good)) return no('Pick one resource, but not gold.');
    p.goods[a.good]++; s.phase = 'act'; ev.push({ e: 'pick', i, good: a.good });
  } else if (a.t === 'road') {
    if (!openEdges(s, i).includes(a.link)) return no('A road has to join your buildings or roads, along a free edge.');
    if (!has(p, roadCost(s))) return no('A road needs 2 cement.');
    pay(p, roadCost(s)); if (s.boon.free) s.boon.free--; s.roads[a.link] = i; ev.push({ e: 'road', i, link: a.link }); lead(s, i, 'builder', k => laid(s, k), ev); // the two setup roads never count as a lead
  } else if (a.t === 'house') {
    if (!s.map.corners[a.at] || !free(s, a.at)) return no(crowded(s, a.at));
    if (!touched(s, i).has(a.at)) return no('One of your roads has to reach that corner first.');
    if (!has(p, COST.house)) return no('A house needs 2 wood, 1 cement and 1 wool.');
    pay(p, COST.house); s.own[a.at] = i; s.level[a.at] = 1; ev.push({ e: 'house', i, at: a.at });
  } else if (a.t === 'city') {
    if (s.own[a.at] !== i || s.level[a.at] !== 1) return no('Only one of your houses can become a city.');
    if (!has(p, COST.city)) return no('A city needs 2 cement, 2 wheat and 1 gold.');
    pay(p, COST.city); s.level[a.at] = 2; ev.push({ e: 'city', i, at: a.at });
  } else if (a.t === 'card') {
    if (!has(p, COST.card)) return no('A card costs 1 wool and 1 gold.');
    if (p.cards.length >= 3) return no('You can have 3 cards at most.');
    pay(p, COST.card); const b = drawCard(s); let mark; if (b === 'landmark') { mark = LANDMARKS[s.dealt - 1]; p.marks.push(mark); } else { p.cards.push(b); s.fresh++; } ev.push({ e: 'card', i, b, mark });
  } else if (a.t === 'play') {
    const k = p.cards.indexOf(a.b); if (k < 0) return no('You do not have that card.');
    if (s.played) return no('You can play one card a turn.');
    if (k >= p.cards.length - s.fresh) return no('Wait until next turn to play a card you just bought.');
    if (a.b === 'rook') { if (!s.tiles[a.tile]) return no('Choose a hexagon for the snow.'); if (a.from != null && !victims(s, i, a.tile).includes(a.from)) return no('They have nothing to take there.'); if (a.from == null && victims(s, i, a.tile).length) return no('Choose who to take from.'); }
    if (a.b === 'supply' && !(Array.isArray(a.goods) && a.goods.length === 2 && a.goods.every(g => GOODS.includes(g)))) return no('Choose 2 resources.');
    if (a.b === 'order' && !GOODS.includes(a.good)) return no('Name a resource.');
    p.cards.splice(k, 1); s.played = true; ev.push({ e: 'play', i, b: a.b });
    if (a.b === 'rook') {
      s.snow = { tile: a.tile, left: s.players.length + 1 }; ev.push({ e: 'snow', tile: a.tile });
      if (a.from != null) { const q = s.players[a.from], g = pick(s, GOODS.flatMap(x => Array(q.goods[x]).fill(x))); q.goods[g]--; p.goods[g]++; ev.push({ e: 'take', i, from: a.from, good: g }); p.thefts++; lead(s, i, 'thief', k => s.players[k].thefts, ev); }
    } else if (a.b === 'supply') { a.goods.forEach(g => { p.goods[g]++; }); ev.push({ e: 'supply', i, goods: a.goods }); }
    else if (a.b === 'order') { let n = 0; s.players.forEach((q, j) => { if (j !== i && q.goods[a.good] > 0) { const x = Math.min(2, q.goods[a.good]); q.goods[a.good] -= x; n += x; } }); p.goods[a.good] += n; ev.push({ e: 'gather', i, good: a.good, n }); }
    else if (a.b === 'crew') s.boon.free = 2; else s.boon.market = true;
  } else if (a.t === 'swap') {
    const r = swapRate(s, i, a.get);
    if (a.give === a.get || !GOODS.includes(a.give) || !GOODS.includes(a.get)) return no('Pick two different goods.');
    if (p.goods[a.give] < r) return no('You need ' + r + ' ' + a.give + ' for that.');
    p.goods[a.give] -= r; p.goods[a.get]++; s.swaps++; ev.push({ e: 'swap', i, give: a.give, get: a.get, r });
  } else if (a.t === 'offer') {
    const q = s.players[a.to];
    if (!q || a.to === i) return no('Pick another keeper.');
    if (!total(a.give) || !total(a.get)) return no('Put something on both sides.');
    if (!holds(p, a.give) || !holds(q, a.get)) return no('Those goods are not there to trade.');
    s.offers++;
    if (q.bot) {
      const yes = botAccepts(s, a.to, i, a.give, a.get);
      if (yes) { pay(p, a.give); gain(q, a.give); pay(q, a.get); gain(p, a.get); }
      ev.push({ e: 'trade', i, to: a.to, give: a.give, get: a.get, yes });
    } else { s.pending = { from: i, to: a.to, give: a.give, get: a.get }; ev.push({ e: 'offer', i, to: a.to }); }
  } else if (a.t === 'answer') {
    const o = s.pending; if (!o) return no('There is no offer to answer.');
    const f = s.players[o.from], q = s.players[o.to], yes = !!a.yes && holds(f, o.give) && holds(q, o.get);
    if (yes) { pay(f, o.give); gain(q, o.give); pay(q, o.get); gain(f, o.get); }
    s.pending = null; ev.push({ e: 'trade', i: o.from, to: o.to, give: o.give, get: o.get, yes });
  } else if (a.t === 'end') {
    const lost = none();
    while (total(p.goods) > HOLD) { const k = GOODS.reduce((m, g) => p.goods[g] > p.goods[m] ? g : m); p.goods[k]--; lost[k]++; }
    ev.push({ e: 'end', i, lost }); s.turn = (s.turn + 1) % s.players.length; freshTurn(s); if (s.storm && s.storm.by === s.turn) s.storm = null; drift(s, ev);
    if (s.turn === s.first) startRound(s, ev); else s.phase = 'roll';
  } else return no('Unknown move.');
  return { ok: true, ev };
}
const victims = (s, i, k) => s.players.map((_, j) => j).filter(j => j !== i && total(s.players[j].goods) > 0 && s.map.corners.some((c, n) => s.own[n] === j && c.t.includes(k))); // who can be taken from beside a hexagon
const crowded = (s, c) => s.own[c] >= 0 ? 'That corner is already built on.' : 'That is right next to another building. Leave a corner between them.';
// between turns the market rate can jump anywhere from 8:1 to 1:1, and snow can cover a hexagon for a round or two
const RATES = [1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 6, 7, 8];
function drift(s, ev) {
  const n = s.players.length;
  if (rnd(s) < 0.4) { const r = pick(s, RATES.filter(x => x !== s.rate)); ev.push({ e: 'rate', was: s.rate, rate: r }); s.rate = r; }
  if (s.snow) { if (--s.snow.left <= 0) { ev.push({ e: 'melt', tile: s.snow.tile }); s.snow = null; } }
  else if (rnd(s) < 0.6 / n) { s.snow = { tile: Math.floor(rnd(s) * s.tiles.length), left: n + Math.floor(rnd(s) * (n + 1)) }; ev.push({ e: 'snow', tile: s.snow.tile }); }
}
function ranking(s) {
  const score = i => points(s, i) * 10000 + mine(s, i).filter(c => s.level[c] === 2).length * 100 + total(s.players[i].goods);
  return s.players.map((_, i) => i).sort((a, b) => score(b) - score(a));
}
function startRound(s, ev) { // everyone has had the same number of turns here, so this is where a game can end
  const top = ranking(s)[0];
  if (points(s, top) >= s.target || s.round >= LAST_ROUND) { s.phase = 'over'; s.winner = top; ev.push({ e: 'over', i: top }); return; }
  s.round++;
  s.phase = 'roll'; ev.push({ e: 'round', round: s.round });
}

/* ---------- bots ---------- */
const STYLE = {
  deckhand: { blur: 1.5, lazy: 0.38, trades: 0, rival: 0 },
  sailor: { blur: 1.0, lazy: 0.13, trades: 1, rival: 0 },
  captain: { blur: 0.4, lazy: 0.03, trades: 2, rival: 0.35 },
  master: { blur: 0, lazy: 0, trades: 3, rival: 0.35 },
  legend: { blur: 0, lazy: 0, trades: 3, rival: 0.35 },
};
const styleOf = p => STYLE[p.bot] || STYLE.captain;
// repeatable per-turn noise: it must not use up the game's own random numbers
function blur(s, i, k) { const x = Math.sin((s.round * 97 + i * 31 + k * 57 + (s.map.edges.length * 7)) * 12.9898) * 43758.5453; return x - Math.floor(x); }
const pull = t => yieldRate(t.die) / 0.2; // how often a hexagon pays, where 1 is average
function income(s, i) { const g = none(); for (const c of mine(s, i)) for (const k of s.map.corners[c].t) g[s.tiles[k].good] += s.level[c] * pull(s.tiles[k]); return g; }

// fewest new roads from a player's network to every corner
function paths(s, i) {
  const { corners, edges } = s.map, d = corners.map(() => 99), via = corners.map(() => -1), q = [];
  for (const c of touched(s, i)) if (s.own[c] < 0 || s.own[c] === i) { d[c] = 0; q.push(c); }
  while (q.length) { const a = q.shift(); if (s.own[a] >= 0 && s.own[a] !== i) continue; corners[a].e.forEach(e => { const b = edges[e][0] === a ? edges[e][1] : edges[e][0]; if (d[b] < 99 || s.roads[e] >= 0) return; d[b] = d[a] + 1; via[b] = e; q.push(b); }); }
  return { d, first(k) { let l = -1; while (d[k] > 0) { l = via[k]; const [x, y] = edges[l]; k = d[x] < d[y] ? x : y; } return l; } };
}
function goals(s, i) {
  const p = s.players[i], inc = income(s, i), my = points(s, i), st = styleOf(p), late = Math.min(1, my / s.target), out = [], P = paths(s, i), rate = swapRate(s, i), n = s.players.length;
  const perRound = GOODS.reduce((o, k) => { o[k] = inc[k] * 0.2 * n; return o; }, {}), all = total(perRound) + 0.35;
  const add = (kind, at, base, value, steps = 0) => {
    const cost = Object.assign(none(), base); cost.cement += 2 * Math.max(0, steps - (s.boon.free || 0));
    let turns = 0, spare = 0; const miss = missing(p, cost); for (const k of BASIC) spare += Math.max(0, p.goods[k] - cost[k]);
    const short = Math.max(0, miss - Math.floor(spare / rate)); // the rest has to be waited for
    turns = short / (all * 0.72) + (miss ? 0.12 : 0) + 0.08 * steps;
    for (const k of BASIC) { const m = cost[k] - p.goods[k]; if (m > 1 && perRound[k] < 0.2) turns += 0.35 * (m - 1); }
    let v = value / (0.8 + turns); if (st.blur) v *= Math.max(0.05, 1 + st.blur * (blur(s, i, out.length) - 0.5) * 1.7);
    out.push({ kind, at, cost, base, steps, v, miss, id: null });
  };
  const early = 1 - late * 0.85, sells = trader(s, i), want = t => (t.good === 'gold' ? 0.35 : 0) + (inc[t.good] < 0.5 ? 0.35 : inc[t.good] < 1.5 ? 0.12 : 0);
  s.map.corners.forEach((c, k) => {
    if (P.d[k] < 4 && free(s, k)) add('house', k, COST.house, 1 + early * (c.t.reduce((v, j) => v + pull(s.tiles[j]) * (0.42 + want(s.tiles[j])), 0) + (!sells && c.t.some(j => s.tiles[j].market) ? 0.5 : 0)), P.d[k]);
    else if (s.own[k] === i && s.level[k] === 1) add('city', k, COST.city, 1.1 + early * c.t.reduce((v, j) => v + pull(s.tiles[j]) * 0.42, 0));
  });
  if (s.builder !== i) { const n = (s.builder < 0 ? 2 : laid(s, s.builder)) + 1 - laid(s, i); if (n < 5 && openEdges(s, i).length) add('lead', null, {}, 0.9 + late * 0.4, n); } // overtake whoever has the most roads
  if (p.cards.length < 2 && my < s.target - 3) add('card', null, COST.card, 1.2);
  return out.sort((a, b) => b.v - a.v);
}
// what one more (or one less) of a good is worth to a keeper right now
function worth(s, i, gs) {
  const p = s.players[i], w = {}; gs = gs || goals(s, i).slice(0, 3);
  for (const k of GOODS) {
    w[k] = k === 'gold' ? 0.9 : 0.35;
    gs.forEach((g, n) => { const c = g.cost[k] || 0; if (c > p.goods[k]) w[k] += (g.v / (1 + n)) * 0.8; else if (c && c === p.goods[k]) w[k] += (g.v / (1 + n)) * 0.45; });
    if (p.goods[k] > 3) w[k] -= 0.15;
  }
  return w;
}
const valueOf = (w, g) => GOODS.reduce((n, k) => n + w[k] * (g[k] || 0), 0);
function botAccepts(s, i, from, get, give) { // i receives `get`, hands over `give`
  const st = styleOf(s.players[i]);
  if (shown(s, from) >= s.target - 2) return false;
  if (st.trades === 0) return total(get) >= total(give) && blur(s, i, total(get)) < 0.75; // deckhands are easy to please
  const w = worth(s, i);
  return valueOf(w, get) > valueOf(w, give) * (st.rival ? 1.2 : 1.05);
}
function homeScore(s, i, c) {
  const inc = income(s, i), dice = new Set(); mine(s, i).forEach(m => s.map.corners[m].t.forEach(k => dice.add(s.tiles[k].die)));
  let v = 0; const kinds = new Set();
  for (const k of s.map.corners[c].t) {
    const t = s.tiles[k]; v += pull(t) * (1 + (inc[t.good] || kinds.has(t.good) ? 0 : 0.45) + (t.good === 'cement' ? 0.2 : t.good === 'gold' ? 0.25 : 0)) + (dice.has(t.die) ? 0 : 0.12) + (t.market ? 0.3 : 0);
    kinds.add(t.good); dice.add(t.die);
  }
  return v;
}
const beyond = (s, i, e) => { const [a, b] = s.map.edges[e], far = a === s.at ? b : a; return s.map.corners[far].n.filter(c => c !== s.at && free(s, c)).reduce((v, c) => Math.max(v, homeScore(s, i, c)), 0) + s.map.corners[far].t.length * 0.1; };
const SAMPLES = 6, DEPTH = 5; // how many futures Legend imagines, and how many rounds of each
const BUILD = ['house', 'city', 'card'];
/* One move for the bot whose turn it is. The screen calls this again and again,
   so a game closed in the middle of a bot's turn simply carries on. */
function botMove(s, forced) {
  const i = s.turn, p = s.players[i], st = styleOf(p);
  if (s.phase === 'home') {
    if (!forced && p.bot === 'legend') return bestHome(s);
    const f = k => homeScore(s, i, k) + st.blur * 2 * blur(s, i, k + s.placed * 7);
    return { t: 'home', at: openCorners(s, i).reduce((a, b) => f(b) > f(a) ? b : a) };
  }
  if (s.phase === 'lay') { const f = e => beyond(s, i, e) + st.blur * 2 * blur(s, i, e + 200); return { t: 'lay', link: openEdges(s, i).reduce((a, b) => f(b) > f(a) ? b : a) }; }
  if (s.phase === 'roll') return { t: 'roll' };
  if (s.phase === 'choose') {
    const w = worth(s, i), f = how => { let v = valueOf(w, payout(s, i, how)); if (st.rival) s.players.forEach((q, n) => { if (n !== i) v -= total(payout(s, n, how)) * 0.22; }); return v + st.blur * 0.7 * blur(s, i, how === 'pair' ? 70 : 71); };
    return { t: 'choose', how: f('total') > f('pair') ? 'total' : 'pair' };
  }
  if (s.phase === 'storm') {
    const hit = {}; s.own.forEach((o, c) => { if (o >= 0) s.map.corners[c].t.forEach(k => { const t = s.tiles[k], r = s.level[c] * yieldRate(t.die); hit[t.row] = (hit[t.row] || 0) + (o === i ? -1.6 * r : r * (st.rival ? 0.4 + shown(s, o) / s.target * 1.5 : 0.7)); }); });
    const f = row => (hit[row] || 0) + st.blur * 0.4 * blur(s, i, 50 + row);
    return { t: 'storm', row: [...new Set(s.tiles.map(t => t.row))].reduce((a, b) => f(b) > f(a) ? b : a) };
  }
  if (s.phase === 'pick') { const w = worth(s, i), f = k => w[k] + st.blur * blur(s, i, 90 + GOODS.indexOf(k)); return { t: 'pick', good: BASIC.reduce((a, b) => f(b) > f(a) ? b : a) }; }
  if (!forced && p.bot === 'legend') { const plan = lookAhead(s); if (plan) return plan; }
  if (st.lazy && blur(s, i, 80) < st.lazy) return { t: 'end' };
  const list = goals(s, i), order = forced ? list.filter(g => g.kind === forced.kind && g.at === forced.at && g.id === forced.id).concat(list) : list;
  return towards(s, i, order, st);
}
function useCard(s, i, g) {
  const p = s.players[i], ready = p.cards.slice(0, p.cards.length - s.fresh); if (s.played || !ready.length) return null;
  const need = g ? GOODS.flatMap(k => Array(Math.max(0, (g.cost[k] || 0) - p.goods[k])).fill(k)) : [], w = worth(s, i), best = l => l.reduce((a, b) => w[b] > w[a] ? b : a);
  for (const b of ready) {
    if (b === 'supply' && ((need.length && need.length <= 2) || ready.length > 1)) return { t: 'play', b, goods: need.concat(best(GOODS), best(GOODS)).slice(0, 2) };
    if (b === 'order') { const n = k => s.players.reduce((t, q, j) => t + (j === i ? 0 : Math.min(2, q.goods[k])), 0), k = GOODS.reduce((a, x) => n(x) * w[x] > n(a) * w[a] ? x : a); if (n(k) > 1 || (n(k) && (need.includes(k) || s.players.length === 2))) return { t: 'play', b, good: k }; }
    if (b === 'crew' && goals(s, i).some(x => x.kind === 'house' && x.steps)) return { t: 'play', b };
    if (b === 'market' && g && g.miss && swapRate(s, i) > 1 && total(p.goods) - total(g.cost) >= 0) return { t: 'play', b };
    if (b === 'rook') {
      const f = k => { let v = 0; s.map.corners.forEach((c, n) => { if (s.own[n] >= 0 && c.t.includes(k)) v += s.level[n] * pull(s.tiles[k]) * (s.own[n] === i ? -1.5 : 0.5 + shown(s, s.own[n]) / s.target); }); return v + (victims(s, i, k).length ? 0.8 + (s.thief !== i ? 0.5 : 0) : 0); };
      const k = s.tiles.map((_, n) => n).reduce((a, x) => f(x) > f(a) ? x : a), v = victims(s, i, k); if (f(k) > 1) return Object.assign({ t: 'play', b, tile: k }, v.length ? { from: v.reduce((a, x) => shown(s, x) > shown(s, a) ? x : a) } : {});
    }
  }
  return null;
}
function towards(s, i, list, st) {
  const p = s.players[i], g = list[0], card = useCard(s, i, g); if (card) return card;
  const doIt = x => x.kind === 'card' ? { t: 'card' } : { t: x.kind, at: x.at };
  if (!g) return { t: 'end' };
  if (s.boon.free) { const x = list.find(y => y.kind === 'house' && y.steps); if (x) { const P = paths(s, i); return { t: 'road', link: P.first(x.at) }; } const e = openEdges(s, i); if (e.length && s.builder !== i) return { t: 'road', link: e[0] }; }
  const start = x => { if (!x.steps) return doIt(x); const P = paths(s, i); return { t: 'road', link: x.kind === 'lead' ? openEdges(s, i)[0] : P.first(x.at) }; };
  if (!g.miss) return start(g);
  for (const x of list.slice(1, 5)) if (!x.miss && x.v > g.v * 0.45) { // something else is ready and does not cost what the main aim needs most
    const clash = GOODS.some(k => (x.cost[k] || 0) && (g.cost[k] || 0) > p.goods[k] - x.cost[k]); if (!clash || x.v > g.v * 0.8) return start(x);
  }
  const wants = k => (g.cost[k] || 0) > p.goods[k], need = GOODS.filter(wants).sort((a, b) => (a === 'gold') - (b === 'gold')), spare = k => p.goods[k] - (g.cost[k] || 0), r = swapRate(s, i);
  if (r > 1 && s.offers < st.trades) for (const get of need) for (const give of GOODS) { // ask another keeper first
    if (spare(give) < 1 || give === get) continue;
    for (let q = 0; q < s.players.length; q++) {
      if (q === i || s.players[q].goods[get] < 1 || shown(s, q) >= s.target - 2) continue;
      const a = { t: 'offer', to: q, give: { [give]: 1 }, get: { [get]: 1 } };
      if (!s.players[q].bot ? s.players[q].goods[get] > 1 && spare(give) > 1 && s.offers === 0 && (s.round + i) % 2 === 0 : botAccepts(s, q, i, a.give, a.get)) return a;
    }
  }
  if (s.swaps < 6) for (const get of need) { const rate = swapRate(s, i, get), give = BASIC.filter(k => k !== get && spare(k) >= rate).sort((a, b) => spare(b) - spare(a))[0]; if (give) return { t: 'swap', give, get }; }
  if (g.steps && has(p, COST.road) && g.v > 0.4 && total(p.goods) >= 5) return start(g); // lay the first part of a longer way
  if (total(p.goods) > HOLD) { const x = list.find(y => !y.miss); if (x) return start(x); }
  return { t: 'end' };
}
/* Legend: tries each of its best aims in its head, plays the race on with
   imagined dice, and keeps whichever leaves it furthest ahead. */
function imagine(s, k) { // a copy with made-up luck: it never looks at the real dice, orders or cards to come
  const c = clone(s); c.seed = (k + 1) * 7919 + s.round * 104729 + s.placed * 31; c.bag = []; c.dealt = Math.min(4, s.players.reduce((n, p, j) => n + (j === s.turn ? p.marks.length : 0), 0)); c.aim = null; c.players.forEach(p => { p.bot = 'master'; }); return c;
}
function playOn(c, i, goal, rounds) {
  let guard = 0, spent = !goal; const own = c.turn, stop = c.round + rounds; let first = true;
  while (c.phase !== 'over' && c.round < stop && guard++ < 1500) {
    if (c.turn !== own) first = false;
    const m = botMove(c, first && !spent ? goal : { kind: '-' }); if (first && BUILD.includes(m.t)) spent = true;
    if (!act(c, m).ok) act(c, { t: 'end' }); if (c.pending) act(c, { t: 'answer', yes: false });
  }
  const f = k => { const p = c.players[k]; return points(c, k) + (c.phase === 'over' ? 0 : total(income(c, k)) * 0.2 + Math.min(total(p.goods), HOLD) * 0.14); };
  let best = -99; c.players.forEach((_, k) => { if (k !== i) best = Math.max(best, f(k)); });
  return Math.max(-8, Math.min(8, f(i) - best)) + (c.phase === 'over' ? (c.winner === i ? 6 : -6) : 0);
}
function bestHome(s) {
  const i = s.turn, all = openCorners(s, i).sort((a, b) => homeScore(s, i, b) - homeScore(s, i, a)).slice(0, 5); let best = null;
  for (const at of all) { let v = 0; for (let k = 0; k < SAMPLES; k++) { const c = imagine(s, k); act(c, { t: 'home', at }); v += playOn(c, i, null, 99); } if (!best || v > best.v) best = { v, at }; }
  return { t: 'home', at: best.at };
}
function lookAhead(s) {
  const i = s.turn;
  if (s.aim && s.aim.round === s.round && s.aim.i === i) {
    if (s.aim.done) return null;
    const m = botMove(s, s.aim.goal); if (BUILD.includes(m.t)) s.aim.done = true;
    return m;
  }
  const aims = goals(s, i).slice(0, 5); if (!aims.length) return null; let best = null;
  for (const goal of aims) { let v = 0; for (let k = 0; k < SAMPLES; k++) v += playOn(imagine(s, k), i, goal, DEPTH); if (!best || v > best.v) best = { v, goal: { kind: goal.kind, at: goal.at, id: goal.id } }; }
  s.aim = { round: s.round, i, goal: best.goal, done: false };
  return lookAhead(s);
}

const api = { GOODS, BASIC, COST, TARGET, LAST_ROUND, HOLD, CARD, LEVELS, HEX, newGame, act, botMove, botAccepts, points, shown, victims, roadCost, LANDMARKS, touched, laid, openEdges, openCorners, raisable, trader, shut, snowy, mine, crowded, outline, yieldFor, payout, stormy, ways, swapRate, ranking, total, has, missing, goals, clone };
if (typeof module !== 'undefined') module.exports = api; else root.Moonwake = api;
})(typeof self !== 'undefined' ? self : this);
