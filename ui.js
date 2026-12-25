/* Screens, controls and turn flow. The rules live in engine.js, the picture in scene.js. */
import { createScene, COLORS } from './scene.js';
import { ICON, DEFS, die, num } from './icons.js';
import * as snd from './audio.js';
const M = window.Moonwake, $ = id => document.getElementById(id), SAVE = 'moonwake.game.v5', PREF = 'moonwake.prefs.v1';
document.body.insertAdjacentHTML('afterbegin', DEFS);

const GOOD = { wood: 'Wood', cement: 'Cement', wool: 'Wool', wheat: 'Wheat', gold: 'Gold' };
const LAND = { wood: 'Forest', cement: 'Quarry', wool: 'Pasture', wheat: 'Wheat field', gold: 'Gold mine' };
const LEVEL = { deckhand: ['Deckhand', 'Easy. Plays loosely and accepts most trades.'], sailor: ['Sailor', 'Medium. Has a plan, makes some mistakes.'], captain: ['Captain', 'Hard. Plans well and watches your score.'], legend: ['Legend', 'Expert. Plays each turn ahead before choosing.'] };
const RIVALS = ['Odessa', 'Brine', 'Tamsin', 'Corrow'];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const goodIcon = k => `<i>${ICON[k]}</i>`;
const priceHTML = (c, p) => { let wild = p.goods.gold - (c.gold || 0); return `<span class="price">${M.GOODS.filter(k => c[k]).map(k => Array.from({ length: c[k] }, (_, n) => `<i class="${n < p.goods[k] || (k !== 'gold' && wild-- > 0) ? '' : 'lack'}">${ICON[k]}</i>`).join('')).join('')}</span>`; }; // one icon for each resource it costs, faded while you lack it
const costHTML = c => `<span class="cost">${M.GOODS.filter(k => c[k]).map(k => c[k] + goodIcon(k)).join('')}</span>`;
const needHTML = (c, p) => `<span class="needs">${M.GOODS.filter(k => c[k]).map(k => `<span class="${p && p.goods[k] < c[k] ? 'lack' : ''}">${goodIcon(k)}${p ? Math.min(p.goods[k], c[k]) + '/' : ''}${c[k]}</span>`).join('')}</span>`;
const pts = n => n + (n === 1 ? ' point' : ' points');
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- saved things ---------- */
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const prefs = Object.assign({ sound: true, fast: false, saver: false, rivals: 2, levels: ['sailor', 'captain', 'sailor'], target: 15, hue: 0, seen: false, won: {} }, read(PREF) || {});
const GOAL = [8, 25]; if (!prefs.goalSet) { prefs.target = 15; prefs.goalSet = true; } prefs.target = Math.min(GOAL[1], Math.max(GOAL[0], prefs.target | 0));
try { localStorage.removeItem('moonwake.game.v1'); } catch (e) {}
const savePrefs = () => write(PREF, prefs);
function save() { if (!G) return; if (G.phase === 'over') { try { localStorage.removeItem(SAVE); } catch (e) {} return; } const s = Object.assign({}, G); if (!write(SAVE, { state: s, feed: feed.slice(-6) }) && !save.told) { save.told = true; toast('This browser is not letting the game save.'); } }
function loadSave() { const d = read(SAVE); return d && d.state && d.state.v === 5 && d.state.phase !== 'over' ? d : null; }

/* ---------- state of the screen ---------- */
let G = null, busy = false, undo = [], feed = [], hurry = false, chosen = -1, mode = '', gale = -1, runId = 0, onTitle = true, showing = false;
const me = 0, myTurn = () => G && G.phase !== 'over' && !G.players[G.turn].bot && !G.pending;
const palette = s => s.players.map(p => COLORS[p.hue]);
const DARK = ['#b8321b', '#8a5f00', '#6a3fc9', '#0b7650'], inkOf = i => DARK[G.players[i].hue], onOf = i => [0, 2].includes(G.players[i].hue) ? '#fff' : '#22313b'; // the player colours, dark enough to read as text
const color = i => COLORS[G.players[i].hue], nameOf = i => i === me ? 'You' : G.players[i].name;
let sea;
try { sea = createScene($('sea')); } catch (e) { $('curtain').innerHTML = '<p style="font:17px/1.5 system-ui;padding:30px;text-align:center">Moonwake needs 3D graphics, and this browser has them turned off. Try opening it in Safari.</p>'; throw e; }
$('sea').addEventListener('webglcontextlost', e => { e.preventDefault(); const back = () => { if (!document.hidden) location.reload(); }; document.hidden ? document.addEventListener('visibilitychange', back) : setTimeout(back, 300); }); // iPhones drop graphics for apps left in the background; the game is saved, so start again from there

let toastT; function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2300); }

/* ---------- sheets ---------- */
let sheetClose = null;
function sheet(title, html, bind, o = {}) {
  hideInfo(); $('sheet').innerHTML = `<header><h2 id="sheetTitle">${title}</h2>${o.locked ? '' : `<button class="icon" id="sheetX" aria-label="Close">${ICON.close}</button>`}</header><div class="body">${html}</div>`;
  $('sheet').hidden = $('shade').hidden = false; sheetClose = o.locked ? null : closeSheet; if (!o.locked) $('sheetX').onclick = () => { snd.play('tap'); closeSheet(); }; if (bind) bind($('sheet'));
}
function closeSheet() { $('sheet').hidden = $('shade').hidden = true; $('sheet').innerHTML = ''; sheetClose = null; }
$('shade').onclick = () => sheetClose && sheetClose();

/* ---------- title ---------- */
function titleScene() { // a posed stretch of coast behind the title
  const s = M.newGame({ seed: 5, players: [0, 1, 2].map(i => ({ name: '', bot: 'sailor', hue: i })) }), A = Math.sqrt(3) * 4, I = (x, y, good) => ({ x: x * A, y: y * 6, good, die: 1, market: false });
  s.tiles = [I(0, 0, 'wheat'), I(-1, 0, 'wood'), I(1, 0, 'cement'), I(-.5, -1, 'gold'), I(.5, -1, 'wood'), I(-.5, 1, 'wool'), I(1.5, -1, 'wool'), I(-1.5, -1, 'wheat')];
  const map = s.map = M.outline(s.tiles), at = (x, y) => map.corners.reduce((b, c, k) => Math.hypot(c.x - x, c.y - y) < Math.hypot(map.corners[b].x - x, map.corners[b].y - y) ? k : b, 0); s.own = map.corners.map(() => -1); s.level = map.corners.map(() => 0); s.roads = map.edges.map(() => -1);
  const put = (x, y, i, level) => { const c = at(x, y); s.own[c] = i; s.level[c] = level; return c; }, home = put(0, 4, 0, 2); put(-A / 2, -2, 1, 1); put(A / 2, -2, 2, 2); put(-A, 4, 0, 1); map.corners[home].e.forEach(e => { s.roads[e] = 0; }); map.corners[at(A / 2, -2)].e.forEach(e => { s.roads[e] = 2; }); return s;
}
async function showTitle(first) {
  onTitle = true; runId++; G = null; closeSheet(); hideInfo(); $('game').hidden = true; $('labels').innerHTML = ''; if (!first) { $('curtain').classList.remove('gone'); await wait(350); }
  const s = titleScene(); sea.setGame(s, palette(s)); sea.weather('clear'); sea.moon(3); sea.highlight([]); sea.setView('title'); $('title').hidden = false; titleButtons(); sea.start(); requestAnimationFrame(() => setTimeout(() => $('curtain').classList.add('gone'), 60));
}
function titleButtons() {
  const d = loadSave(); let h = '';
  if (d) { const s = d.state; h += `<button class="btn main" id="resume">Continue<small>Round ${Math.max(1, s.round)}, you have ${M.points(s, 0)} of ${s.target} points</small></button>`; }
  h += `<button class="btn ${d ? '' : 'main'}" id="new">New game</button><button class="btn" id="how">How to play</button>`; $('titleButtons').innerHTML = h;
  if (d) $('resume').onclick = () => { tapSound(); begin(d.state, d.feed); }; $('new').onclick = () => { tapSound(); newGameSheet(); }; $('how').onclick = () => { tapSound(); howTo(); };
}
const tapSound = () => { snd.wake(); snd.setSound(prefs.sound); snd.play('tap'); };
function seg(id, list, value) { return `<div class="seg ${id[0] === 'm' ? 'goodseg' : ''}" id="${id}" role="group">${list.map(([v, l]) => `<button data-v="${v}" aria-pressed="${String(v) === String(value)}">${l}</button>`).join('')}</div>`; }
function bindSeg(root, id, f) { root.querySelector('#' + id).onclick = e => { const b = e.target.closest('button'); if (!b) return; snd.play('tap'); [...b.parentNode.children].forEach(x => x.setAttribute('aria-pressed', x === b)); f(b.dataset.v); }; }
function newGameSheet() {
  const draw = root => {
    const h = `<h3>Rivals</h3>${seg('count', [[1, 'One'], [2, 'Two'], [3, 'Three']], prefs.rivals)}
      ${Array.from({ length: prefs.rivals }, (_, i) => `<div><h3>${RIVALS[i]}</h3>${seg('lv' + i, M.LEVELS.map(l => [l, LEVEL[l][0]]), prefs.levels[i])}<p class="note" style="margin-top:4px" id="ld${i}">${LEVEL[prefs.levels[i]][1]}</p></div>`).join('')}
      <h3>Points to win</h3><div class="goal"><button id="less" aria-label="Fewer points">−</button><div><b id="goal">${prefs.target}</b><small id="goalText"></small></div><button id="more" aria-label="More points">+</button></div>
      <h3>Your colour</h3><div class="sails">${COLORS.map((c, i) => `<button data-i="${i}" style="--c:${c}" aria-label="${['Coral', 'Gold', 'Violet', 'Mint'][i]}" aria-pressed="${i === prefs.hue}"></button>`).join('')}</div>
      ${loadSave() ? '<p class="note">Starting a new game replaces the one you saved.</p>' : ''}<button class="btn main" id="go">Start game</button>`;
    root.querySelector('.body').innerHTML = h; bindSeg(root, 'count', v => { prefs.rivals = +v; savePrefs(); draw(root); });
    const goal = d => { const v = Math.min(GOAL[1], Math.max(GOAL[0], prefs.target + d)); if (d) snd.play(v === prefs.target ? 'no' : 'tap'); prefs.target = v; savePrefs(); root.querySelector('#goal').textContent = v; root.querySelector('#goalText').textContent = v < 12 ? 'Quick game' : v < 19 ? 'Standard game' : 'Long game'; };
    root.querySelector('#less').onclick = () => goal(-1); root.querySelector('#more').onclick = () => goal(1); goal(0);
    for (let i = 0; i < prefs.rivals; i++) bindSeg(root, 'lv' + i, v => { prefs.levels[i] = v; savePrefs(); root.querySelector('#ld' + i).textContent = LEVEL[v][1]; });
    root.querySelector('.sails').onclick = e => { const b = e.target.closest('button'); if (!b) return; prefs.hue = +b.dataset.i; savePrefs(); [...b.parentNode.children].forEach(x => x.setAttribute('aria-pressed', x === b)); };
    root.querySelector('#go').onclick = () => { tapSound(); const hues = [0, 1, 2, 3].filter(h => h !== prefs.hue); begin(M.newGame({ seed: (Date.now() ^ (Math.random() * 1e9)) | 0, target: prefs.target, players: [{ name: 'You', hue: prefs.hue }].concat(Array.from({ length: prefs.rivals }, (_, i) => ({ name: RIVALS[i], bot: prefs.levels[i], hue: hues[i] }))) }), []); };
  };
  sheet('New game', '', draw);
}

/* ---------- starting and resuming ---------- */
async function begin(state, oldFeed) {
  const id = ++runId; closeSheet(); G = state; feed = oldFeed || []; undo = []; busy = true; hurry = false; chosen = -1; mode = ''; save();
  $('curtain').classList.remove('gone'); await wait(380); if (id !== runId) return; onTitle = false; $('title').hidden = true; $('game').hidden = false;
  sea.setGame(G, palette(G)); sea.weather('clear'); makeTags(); render(); sea.setView('board', insets()); zoomButtons(1); $('curtain').classList.add('gone'); await wait(250); if (id !== runId) return; busy = false; render(); next();
  if (!prefs.seen) { prefs.seen = true; savePrefs(); howTo(true); }
}
const insets = () => { const p = $('panel').offsetHeight; document.documentElement.style.setProperty('--ph', p + 'px'); return { top: $('top').offsetHeight - 4, bottom: p + 40 }; };
function next() {
  if (!G || busy) return; const id = runId;
  if (G.phase === 'over') return results(); if (G.pending) return askMe(); if (!G.players[G.turn].bot) return;
  busy = true; const pace = hurry ? 60 : prefs.fast ? 260 : 620;
  setTimeout(async () => { while (id === runId && (document.hidden || showing)) await wait(300); if (id !== runId) return; busy = false; const m = M.botMove(G); await run(m) || (G && id === runId && await run({ t: 'end' })); }, pace);
}
async function run(a) { // every move, yours or a rival's, goes through here
  if (busy || !G) return false; const id = runId, mine = !G.players[G.turn].bot, before = mine && a.t !== 'answer' ? M.clone(G) : null, r = M.act(G, a);
  if (!r.ok) { if (mine) { snd.play('no'); toast(r.why); } return false; }
  if (before) { if (['offer', 'end', 'lay', 'roll', 'choose', 'storm', 'card'].includes(a.t) || (a.t === 'play' && a.b === 'rook')) undo = []; else undo.push(before); }
  busy = true; mode = ''; save(); hideInfo(); await perform(r.ev, mine); if (id !== runId) return true; busy = false; if (mine && G.turn !== me) hurry = false; render(); next(); return true;
}

/* ---------- showing what happened ---------- */
const listGoods = g => M.GOODS.filter(k => g[k]).map(k => g[k] + ' ' + k).join(', ');
const tileName = k => G.tiles[k].name, cornerName = c => tileName(G.map.corners[c].t[0]);
const around = (k, f) => G.map.corners.forEach((c, n) => { if (G.own[n] >= 0 && c.t.includes(k)) f(G.own[n]); });
function say(t) { feed.push(t); if (feed.length > 30) feed.shift(); const f = $('feed'); if (f) f.innerHTML = feedHTML(); }
const feedHTML = () => feed.slice(-4).map(x => `<p>${esc(x)}</p>`).join('');
function payOut(test, got, quick) { sea.pulse(G.tiles.map((t, k) => test(t) ? k : -1).filter(k => k >= 0)); tagsFor(test); G.tiles.forEach((t, k) => { if (test(t)) around(k, i => fly(k, t.good, i)); }); if (M.total(got[me])) { say(`You collected ${listGoods(got[me])}.`); setTimeout(() => snd.play('goods'), 450 / quick); } }
async function perform(ev, mine) {
  const quick = mine ? 1 : hurry ? 4 : prefs.fast ? 1.9 : 1.15, W = nameOf, id = runId;
  for (const e of ev) {
    if (id !== runId) return;
    if (e.e === 'roll') { snd.play('dice'); say(`${W(e.i)} rolled ${e.dice[0]} and ${e.dice[1]}.`); lastRoll(e.dice); await sea.roll(e.dice, quick * (still ? 3 : 1)); if (id !== runId) return; await wait(250 / quick); }
    else if (e.e === 'choose') { const sum = e.dice[0] + e.dice[1], all = e.how === 'total', hit = t => (all ? t.die === sum : e.dice.includes(t.die)) && !M.shut(G, t); say(all ? `${W(e.i)} chose the total, ${sum}. It pays double.` : `${W(e.i)} chose both numbers, ${e.dice[0]} and ${e.dice[1]}.`); payOut(hit, e.got, quick); await wait(1100 / quick); tagsFor(null); }
    else if (e.e === 'storm') { snd.play('storm'); sea.sync(G); makeTags(); say(`${W(e.i)} sent a storm over ${G.tiles.filter(t => t.row === e.row).length} hexagons.`); await wait(1000 / quick); }
    else if (e.e === 'take') { snd.play('trade'); const what = e.i === me || e.from === me ? `1 ${e.good}` : '1 resource'; say(`${W(e.i)} took ${what} from ${e.from === me ? 'you' : W(e.from)}.`); if (e.i === me || e.from === me) toast(`${W(e.i)} took ${what} from ${e.from === me ? 'you' : W(e.from)}`); await wait(700 / quick); }
    else if (e.e === 'supply') { snd.play('goods'); say(`${W(e.i)} took ${e.goods[0] === e.goods[1] ? '2 ' + e.goods[0] : '1 ' + e.goods[0] + ' and 1 ' + e.goods[1]}.`); await wait(500 / quick); }
    else if (e.e === 'gather') { snd.play('goods'); say(`${W(e.i)} named ${e.good} and collected ${e.n}.`); toast(`${W(e.i)} named ${e.good} and collected ${e.n}`); await wait(700 / quick); }
    else if (e.e === 'pick') { snd.play('goods'); say(`${W(e.i)} took 1 ${e.good}.`); await wait(300 / quick); }
    else if (e.e === 'road') { sea.sync(G); snd.play('road'); say(`${W(e.i)} built a road.`); await wait(600 / quick); }
    else if (e.e === 'house') { sea.sync(G); snd.play('house'); plus(sea.nook(e.at), 1); say(`${W(e.i)} built a house by ${cornerName(e.at)}.`); await wait(700 / quick); }
    else if (e.e === 'city') { sea.sync(G); snd.play('city'); plus(sea.nook(e.at), 1); say(`${W(e.i)} turned a house into a city by ${cornerName(e.at)}.`); await wait(1000 / quick); }
    else if (e.e === 'rate') { snd.play('trade'); bar(); say(`The swap rate changed from ${e.was}:1 to ${e.rate}:1.`); toast(`Swap rate is now ${e.rate}:1`); await wait(700 / quick); }
    else if (e.e === 'snow') { snd.play('snow'); sea.sync(G); makeTags(); say(`Snow covered ${tileName(e.tile)}. It pays nothing for now.`); toast(`Snow! ${tileName(e.tile)} pays nothing for now`); await wait(900 / quick); }
    else if (e.e === 'melt') { sea.sync(G); makeTags(); say(`The snow on ${tileName(e.tile)} melted.`); await wait(400 / quick); }
    else if (e.e === 'lead') { const what = e.key === 'builder' ? 'the most roads' : 'the most thefts'; bar(); snd.play('deliver'); say(`${W(e.i)} now ${e.i === me ? 'have' : 'has'} ${what}, worth 1 point.`); toast(`${W(e.i)} now ${e.i === me ? 'have' : 'has'} ${what}: +1 point`); await wait(700 / quick); }
    else if (e.e === 'card') { snd.play('trade'); say(e.i === me ? `You drew ${M.CARD[e.b].name}.` : `${W(e.i)} bought a card.`); if (e.i === me) toast(e.mark ? `Winning Point: the ${e.mark}. It is worth 1 hidden point.` : `You drew ${M.CARD[e.b].name}. You can play it from your next turn.`); await wait(350 / quick); }
    else if (e.e === 'play') { snd.play('trade'); say(`${W(e.i)} played ${M.CARD[e.b].name}.`); await wait(450 / quick); }
    else if (e.e === 'swap') { snd.play('trade'); say(`${W(e.i)} swapped ${e.r} ${e.give} for 1 ${e.get}.`); await wait(300 / quick); }
    else if (e.e === 'trade') { if (e.yes) { snd.play('trade'); say(`${W(e.i)} traded ${listGoods(e.give)} to ${e.to === me ? 'you' : W(e.to)} for ${listGoods(e.get)}.`); } else if (mine || e.i === me) say(`${W(e.to)} turned the trade down.`); await wait(300 / quick); }
    else if (e.e === 'end') { if (M.total(e.lost)) { say(`${W(e.i)} had too much to store and lost ${listGoods(e.lost)}.`); if (e.i === me) toast(`Your store was full. You lost ${listGoods(e.lost)}.`); } }
    else if (e.e === 'round') { makeTags(); if (e.round > 1) say(`Round ${e.round} begins.`); }
  }
  if (G && id === runId) sea.sync(G, false);
}
let rolled = null; function lastRoll(d) { rolled = d; }
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
function fly(k, good, i) {
  if (still || !G) return; const p = sea.spot(k, 1), el = document.createElement('div'); el.className = 'fly'; el.innerHTML = ICON[good]; $('fx').append(el);
  const to = (i === me ? document.querySelector(`.good[data-k=${good}]`) : document.querySelectorAll('.keeper')[i])?.getBoundingClientRect(); if (!to) return el.remove();
  const x = to.left + (i === me ? 20 : to.width / 2) - 13, y = to.top + to.height / 2 - 13, a = `translate(${p.x - 13}px,${p.y - 26}px)`;
  el.animate([{ transform: a + ' scale(.3)', opacity: 0 }, { transform: `translate(${p.x - 13}px,${p.y - 52}px) scale(1.35)`, opacity: 1, offset: .35, easing: 'ease-in' }, { transform: `translate(${x}px,${y}px) scale(.8)`, opacity: .9 }], { duration: hurry ? 300 : 900 }).onfinish = () => { el.remove(); if (i === me) { const c = document.querySelector(`.good[data-k=${good}]`); if (c) c.classList.add('bump'); } };
}
function plus(p, text) { const el = document.createElement('div'); el.className = 'plus'; el.textContent = '+' + text; $('fx').append(el); el.animate([{ transform: `translate(${p.x - 14}px,${p.y}px) scale(.6)`, opacity: 0 }, { transform: `translate(${p.x - 14}px,${p.y - 26}px)`, opacity: 1, offset: .3 }, { transform: `translate(${p.x - 14}px,${p.y - 58}px)`, opacity: 0 }], { duration: 1500 }).onfinish = () => el.remove(); }


/* ---------- labels on the land ---------- */
const spots = () => { // where you can build right now: corners for houses and cities, edges for roads
  if (!myTurn() || busy) return { corners: [], edges: [] }; const ph = G.phase;
  return { edges: mode === 'road' || ph === 'lay' ? M.openEdges(G, me) : [], corners: ph === 'home' || mode === 'house' ? M.openCorners(G, me) : mode === 'city' ? M.raisable(G, me) : [] };
};
function makeTags() {
  if (!G) return; const sp = spots();
  $('labels').innerHTML = G.tiles.map((t, k) => { return `<div class="tag ${M.shut(G, t) ? 'shut' : ''}" data-k="${k}"><b>${t.die}</b><i>${M.snowy(G, t) ? ICON.snow : M.stormy(G, t) ? ICON.storm : ICON[t.good]}</i>${t.market ? `<u>${ICON.market}</u>` : ''}</div>`; }).join('')
    + sp.edges.map(k => `<div class="spot edge" data-e="${k}">+</div>`).join('') + sp.corners.map(k => `<div class="spot ${mode === 'city' ? 'up' : ''}" data-c="${k}"></div>`).join(''); placeTags();
}
function placeTags() { if (!G) return; const z = Math.min(1, innerHeight / 780) * Math.sqrt(sea.zoom); document.querySelectorAll('.tag').forEach(el => { const p = sea.spot(+el.dataset.k, .6, .35); el.style.transform = `translate(${Math.round(p.x - 26)}px,${Math.round(p.y - 13)}px) scale(${z})`; }); document.querySelectorAll('.spot').forEach(el => { const p = el.dataset.e ? sea.mid(+el.dataset.e) : sea.nook(+el.dataset.c); el.style.transform = `translate(${Math.round(p.x - 13)}px,${Math.round(p.y - 13)}px)`; }); }
function tagsFor(test) { document.querySelectorAll('.tag').forEach((el, k) => { el.classList.toggle('hot', !!test && test(G.tiles[k])); el.classList.toggle('dim', !!test && !test(G.tiles[k])); }); }
sea.onMove(placeTags);

/* ---------- the panels ---------- */
const gains = (g, none) => M.total(g) ? `<span class="gain">${M.GOODS.filter(x => g[x]).map(x => '+' + g[x] + goodIcon(x)).join('')}</span>` : `<span class="gain nil">${none}</span>`;
function bar() { // the race, the swap rate, the last roll and the score of every player
  const turn = G.turn, r = M.swapRate(G, me);
  $('top').innerHTML = `<div class="keepers">${G.players.map((q, i) => { const n = i === me || G.phase === 'over' ? M.points(G, i) : M.shown(G, i), lead = (G.builder === i ? `<i>${ICON.road}</i>` : '') + (G.thief === i ? `<i>${ICON.rook}</i>` : ''); return `<button class="keeper ${i === turn ? 'now' : ''}" data-i="${i}" aria-label="${esc(nameOf(i))}: ${n} points, ${M.total(q.goods)} resources" style="--c:${color(i)};--on:${onOf(i)};--p:${Math.min(100, n / G.target * 100)}%"><b>${n}</b><span>${esc(nameOf(i))}<small>${M.total(q.goods)} held</small></span>${lead ? `<div class="badges">${lead}</div>` : ''}</button>`; }).join('')}</div>
    <div class="bar"><button class="icon" id="menu" aria-label="Menu">${ICON.menu}</button><div class="race"><strong>${G.round ? 'Round ' + G.round : 'Setting up'}</strong>First to ${G.target} points</div><button class="rate ${r < 3 ? 'low' : r > 5 ? 'high' : ''}" id="rate" aria-label="Your swap rate is ${r} for 1">${ICON.trade}${r}:1</button>${G.dice[0] ? `<div class="rolled" aria-label="Last roll ${G.dice[0]} and ${G.dice[1]}"><i>${die(G.dice[0])}</i><i>${die(G.dice[1])}</i></div>` : ''}</div>`;
  $('menu').onclick = () => { snd.play('tap'); menu(); }; document.querySelectorAll('.keeper').forEach(b => b.onclick = () => { snd.play('tap'); keeperSheet(+b.dataset.i); });
  $('rate').onclick = () => { snd.play('tap'); toast(rateText()); };
}
const rateText = () => `Swap ${M.swapRate(G, me)} of one resource for 1 of another. The market rate is ${G.rate}:1${M.trader(G, me) ? ', and your market house takes 2 off' : ''}. It can change after any turn.`;
function render() {
  if (!G) return; const p = G.players[me], turn = G.turn, mine = myTurn(); bar();
  const n = M.total(p.goods), tray = `<div class="goods">${M.GOODS.map(k => `<div class="good ${p.goods[k] ? '' : 'zero'}" data-k="${k}" aria-label="${p.goods[k]} ${k}">${goodIcon(k)}${p.goods[k]}</div>`).join('')}<div class="cap ${n > M.HOLD ? 'full' : ''}">Store<br>${n}/${M.HOLD}</div></div>`;
  let line = '', deck = '';
  if (!mine) { line = G.phase === 'over' ? 'The race is over' : G.phase === 'home' || G.phase === 'lay' ? `${nameOf(turn)} is setting up` : G.pending ? 'You have an offer' : `${nameOf(turn)}, ${LEVEL[G.players[turn].bot] ? LEVEL[G.players[turn].bot][0] : ''}, is playing`; deck = `<div class="deck wait"><div class="feed" id="feed">${feedHTML()}</div><button class="act ${hurry ? 'good-now' : ''}" id="hurry">${ICON.fast}${hurry ? 'Hurrying' : 'Hurry'}</button></div>`; }
  else if (G.phase === 'home') { const c = M.mine(G, me).length; line = c ? 'Place your second house' : 'Place your first house'; deck = `<div class="deck wait solo"><div class="feed tell"><p>${c ? 'Tap a glowing corner. New resources and new numbers will help you collect more often.' : 'Tap a glowing corner. Your house collects from every hexagon it touches when their numbers pay.'}</p></div></div>`; }
  else if (G.phase === 'lay') { line = 'Now add a road beside it'; deck = `<div class="deck wait"><div class="feed tell"><p>Tap a + beside your new house. Your next houses will grow from this road.</p></div><button class="act ${undo.length ? '' : 'off'}" id="aUndo">${ICON.undo}Move house</button></div>`; }
  else if (G.phase === 'roll') { line = 'Your turn. Lit numbers pay you.'; deck = `<div class="deck rollup"><div class="odds">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(f => { const g = M.yieldFor(G, me, f), t = M.total(g); return `<div class="${t ? 'on' : ''}"><b>${f}</b>${M.GOODS.filter(x => g[x]).slice(0, 2).map(goodIcon).join('')}</div>`; }).join('')}</div><button class="act main" id="roll">${ICON.dice}Roll the dice</button></div>`; }
  else if (G.phase === 'choose') {
    const [a, b] = G.dice, opt = (how, title, nums) => { const g = M.payout(G, me, how); return `<button class="act pay" data-how="${how}"><span class="nums">${nums}</span><strong>${title}</strong>${gains(g, 'Nothing for you')}<span class="dots">Rivals ${G.players.map((q, i) => i === me ? '' : `<span style="color:${inkOf(i)}">+${M.total(M.payout(G, i, how))}</span>`).join('')}</span></button>`; };
    line = 'Choose what pays everyone'; deck = `<div class="deck two">${opt('pair', a === b ? `Pay ${a} twice` : 'Pay both numbers', `<i>${num(a)}</i><i>${num(b)}</i>`)}${opt('total', 'Pay the total, double', `<i>${num(a + b)}</i>`)}</div>`;
  }
  else if (G.phase === 'storm') {
    const rows = [...new Set(G.tiles.map(t => t.row))], hurt = (r, i) => M.mine(G, i).reduce((n, c) => n + G.map.corners[c].t.filter(k => G.tiles[k].row === r).length * G.level[c], 0), net = r => G.players.reduce((n, _, i) => n + hurt(r, i) * (i === me ? -2 : 1), 0);
    if (!rows.includes(gale)) gale = rows.reduce((x, y) => net(y) > net(x) ? y : x);
    line = 'Doubles! Tap a row for the storm'; deck = `<div class="deck rollup storms"><p>${G.players.map((q, i) => { const n = hurt(gale, i); return n ? `<span style="color:${inkOf(i)}">${esc(nameOf(i))} −${n}</span>` : ''; }).join('') || 'Nobody has built beside this row.'}</p><button class="act main" id="gale">${ICON.storm}Send the storm here</button></div>`;
  }
  else if (G.phase === 'pick') { line = 'No luck, so take 1 resource'; deck = `<div class="deck picks">${M.BASIC.map(k => `<button class="act" data-pick="${k}"><i class="big">${ICON[k]}</i>${GOOD[k]}<small>You have ${p.goods[k]}</small></button>`).join('')}</div>`; }
  else {
    const b = (id, icon, label, small, off, cls = '') => `<button class="act ${off ? 'off' : ''} ${cls}" id="${id}">${ICON[icon]}${label}<small>${small}</small></button>`, cc = M.COST.city;
    const cr = M.has(p, M.roadCost(G)) && M.openEdges(G, me).length, ch = M.has(p, M.COST.house) && M.openCorners(G, me).length, ci = M.has(p, cc) && M.raisable(G, me).length, on = k => mode === k ? 'good-now' : '';
    line = mode === 'rook' ? 'Tap the hexagon to cover in snow' : mode === 'road' ? 'Tap a + to build your road' : mode === 'house' ? 'Tap a corner to build a house' : mode === 'city' ? 'Tap a house to make it a city' : cr || ch || ci ? 'Build, trade or end your turn' : 'Trade, or save up for later';
    deck = `<div class="deck acts">${b('aRoad', 'road', 'Road', G.boon.free ? `<small class="free">${G.boon.free} free</small>` : priceHTML(M.COST.road, p), !cr, on('road'))}${b('aHouse', 'house', 'House', priceHTML(M.COST.house, p), !ch, on('house'))}${b('aCity', 'city', 'City', priceHTML(cc, p), !ci, on('city'))}${b('aCards', 'card', 'Cards', p.cards.length ? 'You have ' + p.cards.length : priceHTML(M.COST.card, p), !p.cards.length && !M.has(p, M.COST.card))}
      <button class="act line" id="aTrade">${ICON.trade}Trade</button><button class="act line ${undo.length ? '' : 'off'}" id="aUndo">${ICON.undo}Undo</button><button class="act main" id="aEnd">${ICON.end}End turn</button></div>`;
  }
  $('panel').innerHTML = tray + deck; $('panel').style.setProperty('--mine', inkOf(me)); $('hint').innerHTML = line ? `<span>${esc(line)}</span>` : '';
  if ($('hurry')) $('hurry').onclick = () => { hurry = !hurry; snd.play('tap'); render(); };
  const on = (id, f) => { if ($(id)) $(id).onclick = () => { if (!busy) f(); }; };
  on('roll', () => run({ t: 'roll' })); document.querySelectorAll('[data-how]').forEach(b => b.onclick = () => run({ t: 'choose', how: b.dataset.how })); on('gale', () => { const row = gale; gale = -1; run({ t: 'storm', row }); }); document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => run({ t: 'pick', good: b.dataset.pick }));
  on('aRoad', () => setMode('road')); on('aHouse', () => setMode('house')); on('aCity', () => setMode('city')); on('aCards', () => { snd.play('tap'); cardsSheet(); }); on('aTrade', () => { snd.play('tap'); tradeSheet(); }); on('aUndo', stepBack); on('aEnd', endTurn);
  sea.highlight(busy || !mine ? [] : G.phase === 'storm' ? G.tiles.map((t, k) => t.row === gale ? k : -1).filter(k => k >= 0) : []); makeTags();
}
function setMode(m) {
  hideInfo(); if (mode === m) { mode = ''; snd.play('tap'); return render(); }
  const p = G.players[me], c = m === 'road' ? M.roadCost(G) : M.COST[m], list = m === 'road' ? M.openEdges(G, me) : m === 'house' ? M.openCorners(G, me) : M.raisable(G, me);
  const why = !list.length ? { road: 'There is no free edge next to your roads.', house: 'Your roads need to reach a free corner that is not next to another building.', city: 'You need a house to turn into a city.' }[m] : !M.has(p, c) ? `You still need ${listGoods(Object.fromEntries(M.GOODS.map(k => [k, Math.max(0, (c[k] || 0) - p.goods[k])])))}.` + (m === 'city' ? '' : ' Gold can stand in.') : '';
  if (why) { snd.play('no'); return toast(why); } mode = m; snd.play('tap'); render();
}
function endTurn() {
  const over = M.total(G.players[me].goods) - M.HOLD;
  if (over > 0) { snd.play('tap'); return sheet('End your turn?', `<p>Your store keeps ${M.HOLD} resources. You will lose ${over}, starting with whatever you have most of. Trading or building first would save them.</p><button class="btn main" id="yEnd">End turn now</button>`, r => { r.querySelector('#yEnd').onclick = () => { closeSheet(); run({ t: 'end' }); }; }); }
  run({ t: 'end' });
}
function stepBack() { if (!undo.length) { snd.play('no'); return toast('There is nothing to undo.'); } G = undo.pop(); mode = ''; snd.play('tap'); feed.pop(); save(); sea.sync(G, true); render(); }

/* ---------- tapping the land ---------- */
function hideInfo() { $('info').hidden = true; chosen = -1; }
function showInfo(k) {
  const t = G.tiles[k], bits = [`${LAND[t.good]}, number ${t.die}. It can pay on ${M.ways(t.die)} of 36 rolls.`];
  if (M.stormy(G, t)) bits.push('Shut by a storm for now.');
  if (M.snowy(G, t)) bits.push('Covered in snow, so it pays nothing until it melts.'); const who = {}; around(k, i => { who[i] = (who[i] || 0) + 1; }); const w = Object.keys(who).map(i => (+i === me ? 'you' : G.players[i].name)); if (w.length) bits.push(`Built on by ${w.join(' and ')}.`);
  if (t.market) bits.push('Market: a house beside it takes 2 off your swap rate.');
  chosen = k; $('info').innerHTML = `<i class="pic">${num(t.die)}</i><div><strong>${t.name}</strong>${esc(bits.join(' '))}</div>`; $('info').hidden = false; sea.pulse([k]);
}
/* one finger moves the map while it is enlarged, two fingers zoom, and a clean tap plays */
const fingers = new Map(); let moved = false, start = null, lastTap = 0;
$('sea').addEventListener('pointerdown', e => { if (!fingers.size) { moved = false; start = { x: e.clientX, y: e.clientY }; } fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (fingers.size > 1) moved = true; try { $('sea').setPointerCapture(e.pointerId); } catch (x) {} });
$('sea').addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f || !G || onTitle) return; const was = [...fingers.values()].map(p => ({ x: p.x, y: p.y })), dx = e.clientX - f.x, dy = e.clientY - f.y;
  if (fingers.size === 1) { if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 9) return; moved = true; f.x = e.clientX; f.y = e.clientY; if (sea.zoom > 1) sea.panBy(dx, dy); return; }
  f.x = e.clientX; f.y = e.clientY; const now = [...fingers.values()], gap = l => Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y), mx = l => (l[0].x + l[1].x) / 2, my = l => (l[0].y + l[1].y) / 2;
  sea.panBy(mx(now) - mx(was), my(now) - my(was)); sea.zoomTo(sea.zoom * gap(now) / Math.max(1, gap(was)), mx(now), my(now)); zoomButtons();
});
const lift = e => { fingers.delete(e.pointerId); }; $('sea').addEventListener('pointercancel', lift); addEventListener('pointerup', lift);
$('sea').addEventListener('wheel', e => { e.preventDefault(); if (G && !onTitle) { sea.zoomTo(sea.zoom * Math.exp(-e.deltaY * .002), e.clientX, e.clientY); zoomButtons(); } }, { passive: false });
function zoomButtons(z = sea.zoom) { $('zoomOut').disabled = z < 1.02; $('zoomIn').disabled = z > 3.15; }
$('zoomIn').onclick = () => { const z = Math.min(3.2, sea.zoom * 1.5); snd.play('tap'); sea.glide(z); zoomButtons(z); };
$('zoomOut').onclick = () => { const z = Math.max(1, sea.zoom / 1.5); snd.play('tap'); sea.glide(z < 1.1 ? 1 : z); zoomButtons(z < 1.1 ? 1 : z); };
$('sea').addEventListener('pointerup', e => {
  if (!G || onTitle || !$('sheet').hidden || moved) return;
  if (mode === 'rook' && !busy && myTurn()) { const k = sea.pickTile(e.clientX, e.clientY); mode = ''; if (k < 0) return render(); return rookAt(k); }
  const sp = spots(), near = (list, f) => { let best = -1, bd = 32 * Math.sqrt(sea.zoom); for (const k of list) { const p = f(k), d = Math.hypot(p.x - e.clientX, p.y - e.clientY); if (d < bd) { bd = d; best = k; } } return best; };
  if (sp.edges.length) { const k = near(sp.edges, sea.mid); if (k >= 0) return run({ t: G.phase === 'lay' ? 'lay' : 'road', link: k }); if (mode) { mode = ''; return render(); } }
  if (sp.corners.length) { const k = near(sp.corners, c => sea.nook(c)); if (k >= 0) return run({ t: G.phase === 'home' ? 'home' : mode, at: k }); if (mode) { mode = ''; return render(); } }
  const k = sea.pickTile(e.clientX, e.clientY);
  if (!busy && myTurn() && G.phase === 'storm') { if (k >= 0) { gale = G.tiles[k].row; snd.play('tap'); render(); } return; }
  if (k < 0) return hideInfo(); snd.play('tap'); if (chosen === k && !$('info').hidden) hideInfo(); else showInfo(k);
});

/* ---------- each sheet ---------- */
function rookAt(k) { // the snow lands on hexagon k, then one player beside it loses a resource
  const v = M.victims(G, me, k), go = from => run(Object.assign({ t: 'play', b: 'rook', tile: k }, from == null ? {} : { from })); if (v.length < 2) return go(v[0]);
  render(); sheet('Take from whom?', v.map(i => `<button class="btn" data-v="${i}" style="color:${inkOf(i)}">${esc(nameOf(i))}<small>${M.total(G.players[i].goods)} resources</small></button>`).join(''), r => r.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { closeSheet(); go(+b.dataset.v); }));
}
function abundance() {
  const got = []; const draw = r => { r.querySelector('.body').innerHTML = `<p>${got.length ? `First: 1 ${got[0]}. Choose one more.` : 'Choose your first resource.'}</p><div class="deck picks five">${M.GOODS.map(k => `<button class="act" data-g="${k}"><i class="big">${ICON[k]}</i>${GOOD[k]}</button>`).join('')}</div>`; r.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { got.push(b.dataset.g); if (got.length < 2) { snd.play('tap'); return draw(r); } closeSheet(); run({ t: 'play', b: 'supply', goods: got }); }); };
  sheet(M.CARD.supply.name, '', draw);
}
function cardsSheet() {
  const p = G.players[me], old = p.cards.length - G.fresh;
  sheet('Cards', `<p>Play one card a turn, from the turn after you buy it. You can hold 3.</p>${p.cards.map((c, k) => `<div class="rowline"><i class="pic ink">${ICON.card}</i><div><strong>${M.CARD[c].name}</strong><small>${M.CARD[c].text}</small></div><button class="btn ${k < old && !G.played ? 'main' : ''}" data-c="${c}" ${k < old && !G.played ? '' : 'disabled'}>${k < old ? (G.played ? 'Next turn' : 'Play') : 'Next turn'}</button></div>`).join('')}
    ${p.marks.map(m => `<div class="rowline"><i class="pic">${ICON.glow}</i><div><strong>${m}</strong><small>Winning Point. 1 point, hidden from your rivals.</small></div></div>`).join('')}
    <div class="rowline"><div><strong>Buy a card</strong><small>Drawn at random</small>${needHTML(M.COST.card, p)}</div><button class="btn" id="buy" ${M.has(p, M.COST.card) && p.cards.length < 3 ? '' : 'disabled'}>Buy</button></div><h3>What is in the deck</h3><p style="font-size:15px">${Object.values(M.CARD).map(c => `<b>${c.name}.</b> ${c.text}`).join('<br>')}</p>`, r => {
    r.querySelector('#buy').onclick = () => { closeSheet(); run({ t: 'card' }); };
    r.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => {
      const c = b.dataset.c; snd.play('tap'); closeSheet(); if (c === 'rook') { mode = 'rook'; return render(); } if (c === 'supply') return abundance();
      if (c !== 'order') { await run({ t: 'play', b: c }); if (c === 'crew' && G && myTurn() && !busy) setMode('road'); return; }
      sheet(M.CARD.order.name, `<p>Which resource do you want? Every other player gives you up to 2.</p>${M.GOODS.map(k => { const n = G.players.reduce((t, q, i) => t + (i === me ? 0 : Math.min(2, q.goods[k])), 0); return `<button class="btn" data-g="${k}" ${n ? '' : 'disabled'}>${GOOD[k]}: +${n}</button>`; }).join('')}`, q => q.querySelectorAll('[data-g]').forEach(x => x.onclick = () => { closeSheet(); run({ t: 'play', b: 'order', good: x.dataset.g }); }));
    });
  });
}
function keeperSheet(i) {
  const p = G.players[i], own = M.mine(G, i), ci = own.filter(c => G.level[c] === 2).length, lv = p.bot && LEVEL[p.bot];
  sheet(esc(nameOf(i)), `${lv ? `<p>${lv[0]}. ${lv[1]}</p>` : ''}<div class="rowline"><div><span class="needs">${M.GOODS.map(k => `<span>${goodIcon(k)}${p.goods[k]}</span>`).join('')}</span></div><small style="font-size:14px;color:var(--soft)">${p.cards.length} ${p.cards.length === 1 ? 'card' : 'cards'}</small></div>
    <table><tr><th>Points from</th><th>Count</th><th>Points</th></tr><tr><td>Houses</td><td>${own.length - ci}</td><td>${own.length - ci}</td></tr><tr><td>Cities</td><td>${ci}</td><td>${ci * 2}</td></tr><tr><td>Most roads</td><td>${M.laid(G, i)}</td><td>${G.builder === i ? 1 : 0}</td></tr><tr><td>Most thefts</td><td>${p.thefts}</td><td>${G.thief === i ? 1 : 0}</td></tr>${i === me ? `<tr><td>Winning Points</td><td>${p.marks.length}</td><td>${p.marks.length}</td></tr>` : ''}<tr><td>Total</td><td></td><td>${i === me ? M.points(G, i) : M.shown(G, i)}</td></tr></table>`);
}
let deal = null;
function tradeSheet() {
  const p = G.players[me], rate = M.swapRate(G, me); if (!deal) deal = { give: '', get: '', a: {}, b: {} };
  const draw = r => {
    const q = G.players[me]; deal.give = q.goods[deal.give] >= rate ? deal.give : M.GOODS.find(k => q.goods[k] >= rate) || '';
    const st = (side, k) => `<div class="stepper"><i>${ICON[k]}</i><b>${deal[side][k] || 0}</b><div><button data-s="${side}" data-k="${k}" data-d="-1" aria-label="Less ${k}">−</button><button data-s="${side}" data-k="${k}" data-d="1" aria-label="More ${k}">+</button></div></div>`;
    const ready = M.total(deal.a) && M.total(deal.b);
    r.querySelector('.body').innerHTML = `<h3>Market: ${rate} of one resource for 1 of another</h3><p class="note">${G.boon.market ? 'Market Day: swaps are 1 for 1 this turn.' : `The market rate is ${G.rate}:1 and can change after any turn. ${M.trader(G, me) ? 'Your market house takes 2 off.' : 'A house beside a market takes 2 off.'}`} Gold costs one more.</p>
      ${deal.give ? `<div class="rowline"><div><small>Give ${rate}</small>${seg('mg', M.GOODS.filter(k => q.goods[k] >= rate).map(k => [k, `<i>${ICON[k]}</i>${GOOD[k]}`]), deal.give)}<small style="margin-top:6px">Get 1</small>${seg('mt', M.GOODS.filter(k => k !== deal.give).map(k => [k, `<i>${ICON[k]}</i>${GOOD[k]}`]), deal.get)}</div></div><button class="btn" id="swap" ${deal.get && deal.get !== deal.give && q.goods[deal.give] >= M.swapRate(G, me, deal.get) ? '' : 'disabled'}>${deal.get ? `Swap ${M.swapRate(G, me, deal.get)} ${deal.give} for 1 ${deal.get}` : 'Swap'}</button>` : `<p>You need ${rate} of the same resource to swap.</p>`}
      <h3 style="margin-top:6px">Trade with a rival</h3><p class="note" style="margin-bottom:-6px">You give</p><div class="steps">${M.GOODS.map(k => st('a', k)).join('')}</div><p class="note" style="margin-bottom:-6px">You get</p><div class="steps">${M.GOODS.map(k => st('b', k)).join('')}</div>
      ${G.players.map((b, i) => { if (i === me) return ''; const has = M.GOODS.every(k => b.goods[k] >= (deal.b[k] || 0)), yes = ready && has && M.botAccepts(G, i, me, deal.a, deal.b); return `<div class="rowline"><div><strong style="color:${inkOf(i)}">${esc(b.name)}</strong><span class="needs" style="font-size:15px">${M.GOODS.map(k => `<span>${goodIcon(k)}${b.goods[k]}</span>`).join('')}</span></div><button class="btn ${yes ? 'main' : ''}" data-to="${i}" ${yes ? '' : 'disabled'}>${!ready ? 'Set a deal' : !has ? 'Lacks goods' : yes ? 'Trade' : 'Says no'}</button></div>`; }).join('')}`;
    if (deal.give) { bindSeg(r, 'mg', v => { deal.give = v; if (deal.get === v) deal.get = ''; draw(r); }); bindSeg(r, 'mt', v => { deal.get = v; draw(r); }); r.querySelector('#swap').onclick = () => { closeSheet(); run({ t: 'swap', give: deal.give, get: deal.get }); deal = null; }; }
    r.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const { s, k, d } = b.dataset, o = s === 'a' ? 'b' : 'a', v = (deal[s][k] || 0) + +d, max = s === 'a' ? q.goods[k] : Math.max(...G.players.map((x, i) => i === me ? 0 : x.goods[k])); if (v < 0) return; if (v > max) { snd.play('no'); return toast(s === 'a' ? `You have ${max} ${k}.` : `No rival has more than ${max} ${k}.`); } snd.play('tap'); deal[s][k] = v; if (v) deal[o][k] = 0; draw(r); });
    r.querySelectorAll('[data-to]').forEach(b => b.onclick = () => { closeSheet(); run({ t: 'offer', to: +b.dataset.to, give: Object.assign({}, deal.a), get: Object.assign({}, deal.b) }); deal = null; });
  };
  deal.a = {}; deal.b = {}; sheet('Trade', '', draw);
}
function askMe() {
  const o = G.pending, p = G.players[me];
  sheet(`${esc(G.players[o.from].name)} offers a trade`, `<div class="rowline"><div><small>You would get</small>${needHTML(o.give)}</div><div><small>You would give</small>${needHTML(o.get)}</div></div><div class="rowline"><div><small>You have now</small><span class="needs">${M.GOODS.map(k => `<span>${goodIcon(k)}${p.goods[k]}</span>`).join('')}</span></div></div><button class="btn main" id="yes">Accept</button><button class="btn" id="no">Decline</button>`, r => { const f = yes => { closeSheet(); run({ t: 'answer', yes }); }; r.querySelector('#yes').onclick = () => f(true); r.querySelector('#no').onclick = () => f(false); }, { locked: true });
}
function menu() {
  sheet('Moonwake', `<button class="btn" id="mHow">How to play</button><h3>Sound</h3>${seg('pS', [[1, 'On'], [0, 'Off']], +prefs.sound)}<h3>Rivals play</h3>${seg('pF', [[0, 'Steady'], [1, 'Fast']], +prefs.fast)}<h3>Picture</h3>${seg('pB', [[0, 'Full detail'], [1, 'Save battery']], +prefs.saver)}<p class="note">Your game saves after every move. You can close it at any time and carry on later.</p><button class="btn" id="mTitle">Save and go to the title</button>`, r => {
    bindSeg(r, 'pS', v => { prefs.sound = !!+v; savePrefs(); snd.setSound(prefs.sound); }); bindSeg(r, 'pF', v => { prefs.fast = !!+v; savePrefs(); }); bindSeg(r, 'pB', v => { prefs.saver = !!+v; savePrefs(); sea.setSaver(prefs.saver); }); r.querySelector('#mHow').onclick = () => howTo(); r.querySelector('#mTitle').onclick = () => { save(); showTitle(); };
  });
}
function howTo(first) {
  const c = (icon, h, t) => `<div class="rowline" style="align-items:flex-start"><i class="pic ink">${ICON[icon]}</i><div><strong>${h}</strong><p style="font-size:15px;line-height:1.4">${t}</p></div></div>`;
  sheet('How to play', `<p>Settle a new coast every game. Collect resources, build along the hexagons and reach the points target before your rivals.</p>
    ${c('house', '1. Set up', 'A random player starts. Everyone places a house on a corner and a road beside it. Then the order turns round, so whoever went last goes first, and everyone places a second house and road. With three or more players, the first two get 1 extra wheat to keep it fair.')}
    ${c('dice', '2. Roll', 'Every hexagon has a number from 1 to 12. Roll two dice, then choose what pays: both numbers on the dice, or their total. For each hexagon that pays, every house touching it collects 1 and every city 2. The total pays double. Your choice pays every player, so look at what rivals would get.')}
    ${c('road', '3. Build', `A road costs ${costHTML(M.COST.road)} and runs along an edge from your own roads or buildings. A house costs ${costHTML(M.COST.house)} and goes on a corner your road reaches. Never build right next to another building: leave a corner between them. A house can become a city for ${costHTML(M.COST.city)}.`)}
    ${c('trade', '4. Swap and trade', 'Swap resources at the rate shown at the top. The rate can jump after any turn, anywhere from 8:1 to 1:1, so wait for a good one. A house beside a market takes 2 off. Gold costs one more. You can also offer a deal to any rival.')}
    ${c('snow', 'Snow', 'Snow can cover any hexagon at any time. It pays nothing until the snow melts, a round or two later.')}
    ${c('storm', 'Storms', 'Roll a double and you send a storm over one row of hexagons. Nothing there pays until your next turn. If your roll could not pay you either way, take 1 resource of your choice, but not gold.')}
    ${c('gold', 'Gold', 'Gold is rare. Cities need it, and 1 gold can stand in for 1 of any other resource when you build.')}
    ${c('card', 'Cards', `A card costs ${costHTML(M.COST.card)} and is drawn at random. Play one a turn, from the turn after you buy it. ${Object.values(M.CARD).map(c => `<br><b>${c.name}.</b> ${c.text}`).join('')}`)}
    <table><tr><th>What earns points</th><th>Points</th></tr><tr><td>House</td><td>1</td></tr><tr><td>City</td><td>2</td></tr><tr><td>Winning Point card, hidden until the end</td><td>1</td></tr><tr><td>Most roads built</td><td>1</td></tr><tr><td>Most thefts with the Rook</td><td>1</td></tr></table>
    <p class="note">The game ends once someone reaches the target and everyone has had the same number of turns. The most points wins. You choose the target when you create a game. If two players have equally many roads or thefts, the point stays with whoever got there first. If the final score is tied, more cities wins, then more resources. Your store keeps ${M.HOLD} resources when your turn ends.</p><button class="btn main" id="gotIt">${first ? 'Start playing' : 'Done'}</button>`, r => r.querySelector('#gotIt').onclick = () => { snd.play('tap'); closeSheet(); });
}
function results() {
  const order = M.ranking(G), won = G.winner === me; if (!G.told) { G.told = true; snd.play(won ? 'win' : 'lose'); } save(); sea.weather('festival'); sea.highlight([]);
  const cell = i => { const own = M.mine(G, i), ci = own.filter(c => G.level[c] === 2).length; return `<tr><td style="color:${inkOf(i)}">${esc(nameOf(i))}</td><td>${own.length - ci}</td><td>${ci * 2}</td><td>${G.builder === i ? 1 : 0}</td><td>${G.thief === i ? 1 : 0}</td><td>${G.players[i].marks.length}</td><td>${M.points(G, i)}</td></tr>`; };
  sheet(won ? 'The coast is yours' : `${esc(nameOf(G.winner))} wins the race`, `<p>${won ? `You finished first after ${G.round} rounds.` : `The race took ${G.round} rounds. You finished ${['first', 'second', 'third', 'fourth'][order.indexOf(me)]}.`}</p><table><tr><th>Points from</th><th>Houses</th><th>Cities</th><th>Roads</th><th>Thefts</th><th>Cards</th><th>Total</th></tr>${order.map(cell).join('')}</table><button class="btn main" id="again">Play again</button><button class="btn" id="home">Back to the title</button>`, r => { r.querySelector('#again').onclick = () => { tapSound(); newGameSheet(); }; r.querySelector('#home').onclick = () => { tapSound(); showTitle(); }; }, { locked: true });
}

/* ---------- phone life: background, rotation, offline ---------- */
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); snd.hush(); } });
document.addEventListener('pointerdown', () => { snd.wake(); snd.setSound(prefs.sound); });
document.addEventListener('gesturestart', e => e.preventDefault()); document.addEventListener('dblclick', e => e.preventDefault());
addEventListener('resize', () => { if (!onTitle && G) requestAnimationFrame(() => sea.setView('board', insets())); });
async function offline() {
  const el = $('offline'), app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (!('serviceWorker' in navigator) || !isSecureContext) return;
  try { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; el.textContent = app ? 'Ready to play without internet' : 'Saved for offline play. Add it to your Home Screen to install.'; if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* hosted somewhere that does not allow it: still playable online */ }
}
if (prefs.saver) sea.setSaver(true);
showTitle(true); offline();
window.__mw = { get G() { return G; }, get busy() { return busy; }, sea, run }; // for tests
