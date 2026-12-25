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
const TARGET = 22, LAST_ROUND = 40, HOLD = 10, ORDER_LIFE = 6;
const CARD = {
  gambler: { name: 'Gambler', text: 'Roll the dice again. Everyone collects as usual.' },
  foreman: { name: 'Foreman', text: 'All your buildings on one terrain work once now. You choose which.' },
  broker: { name: 'Broker', text: 'Your market swaps cost 1 for the rest of this turn.' },
  mason: { name: 'Mason', text: 'Your next city this turn needs no cement.' },
  herald: { name: 'Herald', text: 'Your next delivery this turn earns 1 extra point.' },
};
const BAG = ['gambler', 'gambler', 'foreman', 'foreman', 'foreman', 'broker', 'broker', 'mason', 'mason', 'mason', 'herald', 'herald'];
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
const clone = s => JSON.parse(JSON.stringify(s));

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
    const near = land.map(a => land.map((b, k) => beside(a, b) ? k : -1).filter(k => k >= 0)), links = [];
    near.forEach((n, a) => n.forEach(b => { if (a < b) links.push([a, b]); }));
    const extra = shuffle(s, [2, 3, 4, 5, 6, 7, 8, 9, 10, 4, 6, 8]), dice = shuffle(s, land.map((_, i) => i < 12 ? i + 1 : extra[i - 12])), golds = count > 21 ? 3 : 2, goods = shuffle(s, land.map((_, i) => i < golds ? 'gold' : BASIC[i % 4]));
    if (!untangle(s, dice, near) && tries < 500) continue;
    if (goods.some((g, i) => g === 'gold' && near[i].some(k => goods[k] === 'gold'))) continue;
    if (goods.some((g, i) => near[i].filter(k => goods[k] === g).length > 2)) continue;
    const coast = shuffle(s, land.map((_, i) => i).filter(i => near[i].length < 5 && goods[i] !== 'gold')), markets = [];
    for (const i of coast) if (markets.length < 3 && markets.every(m => !near[m].includes(i) && !near[m].some(k => near[i].includes(k)))) markets.push(i);
    if (markets.length < 3) continue;
    const names = shuffle(s, NAMES.slice()), xs = land.map(px), ys = land.map(py), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    return { links, near, roads: links.map(() => -1), tiles: land.map((c, i) => ({ name: names[i % names.length], row: c.y, x: +(xs[i] - mx).toFixed(3), y: +(ys[i] - my).toFixed(3), good: goods[i], die: dice[i], market: markets.includes(i), owner: -1, level: 0 })) };
  }
  throw new Error('no land');
}
function untangle(s, dice, near) { // no two neighbours share a number
  for (let n = 0; n < 400; n++) {
    const bad = dice.findIndex((d, i) => near[i].some(k => dice[k] === d)); if (bad < 0) return true;
    const k = Math.floor(rnd(s) * dice.length); [dice[bad], dice[k]] = [dice[k], dice[bad]];
  }
  return false;
}

/* ---------- orders and cards ---------- */
function newOrder(s) {
  const big = rnd(s) < 0.4, kinds = shuffle(s, BASIC.slice()).slice(0, 2), need = {};
  need[kinds[0]] = big ? 3 : 2; need[kinds[1]] = 2;
  const used = s.orders.map(o => o.at);
  let at; do { at = Math.floor(rnd(s) * s.tiles.length); } while (used.includes(at));
  s.orderId = (s.orderId || 0) + 1;
  return { id: s.orderId, at, need, points: big ? 3 : 2, born: s.round };
}
function drawCard(s) { if (!s.bag.length) s.bag = shuffle(s, BAG.slice()); return s.bag.pop(); }

/* ---------- setup ---------- */
function newGame(opt) {
  const n = opt.players.length;
  const s = {
    v: 4, seed: opt.seed | 0, round: 0, phase: 'home', turn: 0, dice: [0, 0], orders: [], bag: [], pending: null, storm: null, owed: false, winner: -1,
    target: opt.target || TARGET, homes: n === 2 ? 3 : 2, placed: 0,
    players: opt.players.map((p, i) => ({ name: p.name, bot: p.bot || null, goods: { wood: 2, cement: 3, wool: 1, wheat: 1, gold: 0 }, at: -1, cards: [], delivered: 0, deliveries: 0, hue: p.hue == null ? i : p.hue })),
  };
  Object.assign(s, makeLand(s, 12 + 3 * n));
  s.first = Math.floor(rnd(s) * n); s.turn = s.first;
  if (s.players.length > 2) [1, 3].forEach(k => { if (k < s.players.length) s.players[(s.first + k) % s.players.length].goods.wheat += 1; }); // playing order evens out in simulation with this
  for (let i = 0; i < 3; i++) s.orders.push(newOrder(s));
  freshTurn(s);
  return s;
}
function freshTurn(s) { s.offers = 0; s.swaps = 0; s.boon = {}; s.played = false; s.fresh = 0; }

/* ---------- facts about a state ---------- */
const linkOf = (s, a, b) => s.links.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
// tiles a keeper can use: their own, and any their roads touch
function touched(s, i) {
  const t = new Set(); s.tiles.forEach((x, k) => { if (x.owner === i) t.add(k); });
  s.links.forEach(([a, b], k) => { if (s.roads[k] === i) { t.add(a); t.add(b); } });
  return t;
}
function openLinks(s, i) { const t = touched(s, i); return s.links.map((l, k) => k).filter(k => s.roads[k] < 0 && (t.has(s.links[k][0]) || t.has(s.links[k][1]))); }
function openTiles(s, i) { const t = touched(s, i); return [...t].filter(k => s.tiles[k].owner < 0); }
function raisable(s, i) { return s.tiles.map((t, k) => k).filter(k => s.tiles[k].owner === i && s.tiles[k].level === 1); }
function markets(s, i) { const t = touched(s, i); return [...t].filter(k => s.tiles[k].market).length; }
const cityCost = (s, i) => s.boon.mason && s.turn === i ? Object.assign({}, COST.city, { cement: COST.city.cement - 2 }) : COST.city;
const swapRate = (s, i, get) => (s.boon.broker && s.turn === i ? 1 : s.tiles.some(t => t.owner === i && t.market) ? 2 : 3) + (get === 'gold' ? 1 : 0); // gold always costs one more
function points(s, i) {
  let n = s.players[i].delivered + markets(s, i);
  for (const t of s.tiles) if (t.owner === i) n += t.level === 2 ? 3 : 1;
  return n;
}
function yieldFor(s, i, n) {
  const g = none(); s.tiles.forEach(t => { if (t.owner === i && t.die === n && !stormy(s, t)) g[t.good] += t.level; }); return g;
}
const stormy = (s, t) => !!s.storm && s.storm.row === t.row;
// after a roll the player chooses: both dice pay separately, or the total pays double
function payout(s, i, how) {
  const g = none(), add = (n, k) => { const y = yieldFor(s, i, n); GOODS.forEach(x => { g[x] += y[x] * k; }); };
  if (how === 'total') add(s.dice[0] + s.dice[1], 2); else s.dice.forEach(n => add(n, 1)); return g;
}
function terrainYield(s, i, good) { const g = none(); s.tiles.forEach(t => { if (t.owner === i && t.good === good) g[good] += t.level; }); return g; }
const canDeliver = (s, i, o) => touched(s, i).has(o.at) && has(s.players[i], o.need);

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
  const wants = { home: 'Choose a home hexagon first.', roll: 'Roll the dice first.', choose: 'Choose what pays first.', storm: 'Choose where the storm goes first.', pick: 'Choose a good first.' }[s.phase];
  if (wants && a.t !== s.phase && a.t !== 'answer') return no(wants);
  if (!wants && ['home', 'roll', 'choose', 'storm', 'pick'].includes(a.t)) return no('You cannot do that now.');

  if (a.t === 'home') {
    const t = s.tiles[a.at]; if (!t || t.owner !== -1) return no('That hexagon is taken.'); if (t.good === 'gold') return no('Your first houses cannot go on gold.');
    t.owner = i; t.level = 1; p.at = a.at; ev.push({ e: 'house', i, at: a.at, home: true });
    s.placed++; const n = s.players.length, lap = Math.floor(s.placed / n), k = s.placed % n;
    if (lap >= s.homes) { s.turn = s.first; startRound(s, ev); }
    else s.turn = (s.first + (lap % 2 ? n - 1 - k : k)) % n; // the order turns round each lap, so nobody always picks last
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
    if (!openLinks(s, i).includes(a.link)) return no('A road has to start from your buildings or roads, across a free border.');
    if (!has(p, COST.road)) return no('A road needs 2 cement.');
    const was = markets(s, i); pay(p, COST.road);
    const t = touched(s, i), [x, y] = s.links[a.link], to = t.has(x) && !t.has(y) ? y : t.has(y) && !t.has(x) ? x : p.at === x ? y : x, from = to === x ? y : x;
    s.roads[a.link] = i; p.at = to; ev.push({ e: 'road', i, link: a.link, from, to, n: markets(s, i) - was });
  } else if (a.t === 'house') {
    if (!s.tiles[a.at] || s.tiles[a.at].owner !== -1) return no('That hexagon already has a house.');
    if (!touched(s, i).has(a.at)) return no('One of your roads has to reach that hexagon first.');
    if (!has(p, COST.house)) return no('A house needs 2 wood, 1 cement and 1 wool.');
    pay(p, COST.house); s.tiles[a.at].owner = i; s.tiles[a.at].level = 1; p.at = a.at; ev.push({ e: 'house', i, at: a.at });
  } else if (a.t === 'city') {
    const t = s.tiles[a.at]; if (!t || t.owner !== i || t.level !== 1) return no('Choose one of your houses to raise.');
    const c = cityCost(s, i); if (!has(p, c)) return no(`A city needs ${c.cement ? c.cement + ' cement, ' : ''}2 wheat and 1 gold.`);
    pay(p, c); delete s.boon.mason; t.level = 2; p.at = a.at; ev.push({ e: 'city', i, at: a.at });
  } else if (a.t === 'card') {
    if (!has(p, COST.card)) return no('A card costs 1 wool and 1 gold.');
    if (p.cards.length >= 3) return no('You can have 3 cards at most.');
    pay(p, COST.card); const b = drawCard(s); p.cards.push(b); s.fresh++; ev.push({ e: 'card', i, b });
  } else if (a.t === 'play') {
    const k = p.cards.indexOf(a.b); if (k < 0) return no('You do not have that card.');
    if (s.played) return no('You can play one card a turn.');
    if (k >= p.cards.length - s.fresh) return no('Wait until next turn to play a card you just bought.');
    if (a.b === 'foreman' && !GOODS.includes(a.good)) return no('Choose a good for the foreman.');
    p.cards.splice(k, 1); s.played = true; ev.push({ e: 'play', i, b: a.b });
    if (a.b === 'foreman') { const g = terrainYield(s, i, a.good); gain(p, g); ev.push({ e: 'foreman', i, good: a.good, got: g }); }
    else if (a.b === 'gambler') roll(s, i, ev); else s.boon[a.b] = true;
  } else if (a.t === 'swap') {
    const r = swapRate(s, i, a.get);
    if (a.give === a.get || !GOODS.includes(a.give) || !GOODS.includes(a.get)) return no('Pick two different goods.');
    if (p.goods[a.give] < r) return no('You need ' + r + ' ' + a.give + ' for that.');
    p.goods[a.give] -= r; p.goods[a.get]++; s.swaps++; ev.push({ e: 'swap', i, give: a.give, get: a.get, r });
  } else if (a.t === 'deliver') {
    const k = s.orders.findIndex(o => o.id === a.id), o = s.orders[k];
    if (!o || !touched(s, i).has(o.at)) return no('Your buildings or roads have to reach the hexagon that wants this.');
    if (!has(p, o.need)) return no('You do not have everything on the order.');
    const n = o.points + (s.boon.herald ? 1 : 0); delete s.boon.herald;
    pay(p, o.need); p.delivered += n; p.deliveries++; p.at = o.at; s.orders[k] = newOrder(s); ev.push({ e: 'deliver', i, at: o.at, n });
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
    ev.push({ e: 'end', i, lost }); s.turn = (s.turn + 1) % s.players.length; freshTurn(s); if (s.storm && s.storm.by === s.turn) s.storm = null;
    if (s.turn === s.first) startRound(s, ev); else s.phase = 'roll';
  } else return no('Unknown move.');
  return { ok: true, ev };
}
function ranking(s) {
  const score = i => points(s, i) * 10000 + s.players[i].deliveries * 100 + total(s.players[i].goods);
  return s.players.map((_, i) => i).sort((a, b) => score(b) - score(a));
}
function startRound(s, ev) { // everyone has had the same number of turns here, so this is where a game can end
  const top = ranking(s)[0];
  if (points(s, top) >= s.target || s.round >= LAST_ROUND) { s.phase = 'over'; s.winner = top; ev.push({ e: 'over', i: top }); return; }
  s.round++; s.orders = s.orders.filter(o => s.round - o.born < ORDER_LIFE);
  while (s.orders.length < 3) s.orders.push(newOrder(s));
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
function blur(s, i, k) { const x = Math.sin((s.round * 97 + i * 31 + k * 57 + (s.links.length * 7)) * 12.9898) * 43758.5453; return x - Math.floor(x); }
function income(s, i) { const g = none(); s.tiles.forEach((t, k) => { if (t.owner === i) g[t.good] += t.level * yieldRate(t.die) / 0.2; }); return g; } // per roll, in units of a fair house

// cheapest string of new roads from a keeper's network to every tile
function paths(s, i) {
  const d = s.tiles.map(() => 99), via = s.tiles.map(() => -1), q = [];
  for (const k of touched(s, i)) { d[k] = 0; q.push(k); }
  while (q.length) { const a = q.shift(); for (const b of s.near[a]) { if (d[b] < 99) continue; const l = linkOf(s, a, b); if (s.roads[l] >= 0) continue; d[b] = d[a] + 1; via[b] = l; q.push(b); } }
  return { d, first(k) { let l = -1; while (d[k] > 0) { l = via[k]; const [x, y] = s.links[l]; k = d[x] < d[y] ? x : y; } return l; } };
}
function goals(s, i) {
  const p = s.players[i], inc = income(s, i), my = points(s, i), st = styleOf(p), late = Math.min(1, my / s.target), out = [], P = paths(s, i), rate = swapRate(s, i), n = s.players.length;
  const perRound = GOODS.reduce((o, k) => { o[k] = inc[k] * 0.2 * n; return o; }, {}), all = total(perRound) + 0.35;
  const add = (kind, at, base, value, steps = 0, extra = {}) => {
    const cost = Object.assign(none(), base); if (steps) { cost.cement += 2 * steps; }
    let turns = 0, spare = 0; const miss = missing(p, cost); for (const k of BASIC) spare += Math.max(0, p.goods[k] - cost[k]);
    const short = Math.max(0, miss - Math.floor(spare / rate)); // the rest has to be waited for
    turns = short / (all * 0.72) + (miss ? 0.12 : 0) + 0.08 * steps;
    for (const k of BASIC) { const m = cost[k] - p.goods[k]; if (m > 1 && perRound[k] < 0.2) turns += 0.35 * (m - 1); }
    if (extra.life != null && turns > extra.life) return;
    let v = value / (0.8 + turns); if (st.blur) v *= Math.max(0.05, 1 + st.blur * (blur(s, i, out.length) - 0.5) * 1.7);
    out.push({ kind, at, cost, base, steps, v, miss, id: extra.id });
  };
  const early = 1 - late * 0.85, bonus = (k) => s.tiles[k].market && !touchedSet.has(k) ? 1 : 0, touchedSet = touched(s, i);
  const faces = new Set(s.tiles.filter(t => t.owner === i).map(t => t.die));
  s.tiles.forEach((t, k) => {
    if (t.owner === -1 && P.d[k] < 5) {
      const need = t.good === 'gold' ? 1.5 : inc[t.good] < 0.5 ? 0.8 : inc[t.good] < 1.5 ? 0.3 : 0;
      add('house', k, COST.house, 1 + bonus(k) + early * (1.3 + need + (faces.has(t.die) ? 0 : 0.15) + (yieldRate(t.die) - 0.2) * 5 + (t.market && rate === 3 ? 0.5 : 0)), P.d[k]);
    } else if (t.owner === i && t.level === 1) add('city', k, cityCost(s, i), 2 + early * 1.2 * yieldRate(t.die) / 0.2);
    else if (bonus(k) && P.d[k] > 0 && P.d[k] < 5) add('reach', k, {}, 1.1, P.d[k]);
  });
  s.orders.forEach(o => { if (P.d[o.at] < 4) add('deliver', o.at, o.need, o.points + (s.boon.herald ? 1 : 0) + bonus(o.at) + 0.2 * P.d[o.at] * early, P.d[o.at], { id: o.id, life: ORDER_LIFE - 1 - (s.round - o.born) }); });
  if (p.cards.length < 2 && my < s.target - 3) add('card', null, COST.card, 0.95);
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
  if (points(s, from) >= s.target - 2) return false;
  if (st.trades === 0) return total(get) >= total(give) && blur(s, i, total(get)) < 0.75; // deckhands are easy to please
  const w = worth(s, i);
  return valueOf(w, get) > valueOf(w, give) * (st.rival ? 1.2 : 1.05);
}
function homeScore(s, i, k) {
  const t = s.tiles[k], free = s.near[k].filter(n => s.tiles[n].owner === -1), inc = income(s, i), mine = s.tiles.filter(x => x.owner === i);
  let v = free.length * 0.45 + new Set(free.map(n => s.tiles[n].good)).size * 0.35 + (t.market ? 1.4 : 0);
  v += (yieldRate(t.die) - 0.2) * 14 + (inc[t.good] ? 0 : 1.5) + (t.good === 'cement' ? 0.5 : 0); v += mine.some(x => x.die === t.die) ? 0 : 0.8;
  s.orders.forEach(o => { if (o.at === k) v += 0.4; });
  return v;
}
const SAMPLES = 6, DEPTH = 5; // how many futures Legend imagines, and how many rounds of each
const BUILD = ['house', 'city', 'deliver', 'card', 'reach'];
/* One move for the bot whose turn it is. The screen calls this again and again,
   so a game closed in the middle of a bot's turn simply carries on. */
function botMove(s, forced) {
  const i = s.turn, p = s.players[i], st = styleOf(p);
  if (s.phase === 'home') {
    if (!forced && p.bot === 'legend') return bestHome(s);
    const f = k => homeScore(s, i, k) + st.blur * 4 * blur(s, i, k + s.placed * 7);
    return { t: 'home', at: s.tiles.map((t, k) => k).filter(k => s.tiles[k].owner === -1 && s.tiles[k].good !== 'gold').reduce((a, b) => f(b) > f(a) ? b : a) };
  }
  if (s.phase === 'roll') return { t: 'roll' };
  if (s.phase === 'choose') {
    const w = worth(s, i), f = how => { let v = valueOf(w, payout(s, i, how)); if (st.rival) s.players.forEach((q, n) => { if (n !== i) v -= total(payout(s, n, how)) * 0.22; }); return v + st.blur * 0.7 * blur(s, i, how === 'pair' ? 70 : 71); };
    return { t: 'choose', how: f('total') > f('pair') ? 'total' : 'pair' };
  }
  if (s.phase === 'storm') {
    const f = row => s.tiles.reduce((v, t) => { if (t.row !== row || t.owner < 0) return v; const r = t.level * yieldRate(t.die); return v + (t.owner === i ? -1.6 * r : r * (st.rival ? 0.4 + points(s, t.owner) / s.target * 1.5 : 0.7)); }, st.blur * 0.4 * blur(s, i, 50 + row));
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
  for (const b of ready) {
    if (b === 'gambler') return { t: 'play', b };
    if (b === 'foreman') { const w = worth(s, i), n = k => total(terrainYield(s, i, k)), good = GOODS.reduce((a, x) => n(x) * w[x] > n(a) * w[a] ? x : a); if (n(good) >= 2 || (n(good) && g && (g.cost[good] || 0) > p.goods[good])) return { t: 'play', b, good }; }
    if (b === 'mason' && raisable(s, i).length && has(p, { wheat: 2, gold: 1 })) return { t: 'play', b };
    if (b === 'herald' && s.orders.some(o => canDeliver(s, i, o))) return { t: 'play', b };
    if (b === 'broker' && g && g.miss && total(p.goods) - total(g.cost) >= 0) return { t: 'play', b };
  }
  return null;
}
function towards(s, i, list, st) {
  const p = s.players[i], g = list[0], card = useCard(s, i, g); if (card) return card;
  const doIt = x => x.kind === 'deliver' ? { t: 'deliver', id: x.id } : x.kind === 'card' ? { t: 'card' } : { t: x.kind, at: x.at };
  if (!g) return { t: 'end' };
  const start = x => x.steps ? { t: 'road', link: paths(s, i).first(x.at) } : doIt(x);
  if (!g.miss) return start(g);
  for (const x of list.slice(1, 5)) if (!x.miss && x.v > g.v * 0.45) { // something else is ready and does not cost what the main aim needs most
    const clash = GOODS.some(k => (x.cost[k] || 0) && (g.cost[k] || 0) > p.goods[k] - x.cost[k]); if (!clash || x.v > g.v * 0.8) return start(x);
  }
  const wants = k => (g.cost[k] || 0) > p.goods[k], need = GOODS.filter(wants).sort((a, b) => (a === 'gold') - (b === 'gold')), spare = k => p.goods[k] - (g.cost[k] || 0), r = swapRate(s, i);
  if (r > 1 && s.offers < st.trades) for (const get of need) for (const give of GOODS) { // ask another keeper first
    if (spare(give) < 1 || give === get) continue;
    for (let q = 0; q < s.players.length; q++) {
      if (q === i || s.players[q].goods[get] < 1 || points(s, q) >= s.target - 2) continue;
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
  const c = clone(s); c.seed = (k + 1) * 7919 + s.round * 104729 + s.placed * 31; c.bag = []; c.aim = null; c.players.forEach(p => { p.bot = 'master'; }); return c;
}
function playOn(c, i, goal, rounds) {
  let guard = 0, spent = !goal; const own = c.turn, stop = c.round + rounds; let first = true;
  while (c.phase !== 'over' && c.round < stop && guard++ < 1500) {
    if (c.turn !== own) first = false;
    const m = botMove(c, first && !spent ? goal : { kind: '-' }); if (first && BUILD.includes(m.t)) spent = true;
    if (!act(c, m).ok) act(c, { t: 'end' }); if (c.pending) act(c, { t: 'answer', yes: false });
  }
  const f = k => { const p = c.players[k]; return points(c, k) + (c.phase === 'over' ? 0 : total(income(c, k)) * 0.35 + Math.min(total(p.goods), HOLD) * 0.14); };
  let best = -99; c.players.forEach((_, k) => { if (k !== i) best = Math.max(best, f(k)); });
  return Math.max(-8, Math.min(8, f(i) - best)) + (c.phase === 'over' ? (c.winner === i ? 6 : -6) : 0);
}
function bestHome(s) {
  const i = s.turn, all = s.tiles.map((t, k) => k).filter(k => s.tiles[k].owner === -1 && s.tiles[k].good !== 'gold').sort((a, b) => homeScore(s, i, b) - homeScore(s, i, a)).slice(0, 5); let best = null;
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

const api = { GOODS, BASIC, COST, TARGET, LAST_ROUND, HOLD, ORDER_LIFE, CARD, LEVELS, HEX, newGame, act, botMove, botAccepts, points, markets, terrainYield, cityCost, touched, openLinks, openTiles, raisable, canDeliver, yieldFor, payout, stormy, ways, swapRate, ranking, total, has, missing, goals, clone };
if (typeof module !== 'undefined') module.exports = api; else root.Moonwake = api;
})(typeof self !== 'undefined' ? self : this);
