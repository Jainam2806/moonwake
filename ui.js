/* Screens, controls and turn flow. The rules live in engine.js, the picture in scene.js. */
import { createScene, moonImage, COLORS } from './scene.js';
import { ICON, DEFS } from './icons.js';
import * as snd from './audio.js';
const M = window.Moonwake, $ = id => document.getElementById(id), SAVE = 'moonwake.game.v1', PREF = 'moonwake.prefs.v1';
document.body.insertAdjacentHTML('afterbegin', DEFS);

const GOOD = { kelp: 'Kelp', shell: 'Shell', resin: 'Resin', copper: 'Copper' };
const MOON = ['New moon', 'Rising sliver', 'Rising swell', 'Full moon', 'Fading swell', 'Last sliver'], SHORT = ['New', 'Rising sliver', 'Rising swell', 'Full', 'Fading swell', 'Last sliver'];
const LEVEL = { deckhand: ['Deckhand', 'Easy. Plays loosely and accepts most trades.'], sailor: ['Sailor', 'Medium. Has a plan, makes some mistakes.'], captain: ['Captain', 'Hard. Plans well and watches your score.'], legend: ['Legend', 'Expert. Plays each turn ahead before choosing.'] };
const RIVALS = ['Odessa', 'Brine', 'Tamsin', 'Corrow'];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const goodIcon = k => `<i>${ICON[k]}</i>`;
const costHTML = c => `<span class="cost">${M.GOODS.filter(k => c[k]).map(k => c[k] + goodIcon(k)).join('')}</span>`;
const needHTML = (c, p) => `<span class="needs">${M.GOODS.filter(k => c[k]).map(k => `<span class="${p && p.goods[k] < c[k] ? 'lack' : ''}">${goodIcon(k)}${p ? Math.min(p.goods[k], c[k]) + '/' : ''}${c[k]}</span>`).join('')}</span>`;
const moonURL = {}; const moonPic = (n, px = 96) => moonURL[n + '/' + px] || (moonURL[n + '/' + px] = moonImage(n, px).toDataURL());
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- saved things ---------- */
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const prefs = Object.assign({ sound: true, fast: false, saver: false, rivals: 2, levels: ['sailor', 'captain', 'sailor'], target: 18, hue: 0, seen: false, won: {} }, read(PREF) || {});
const savePrefs = () => write(PREF, prefs);
function save() { if (!G) return; if (G.phase === 'over') { try { localStorage.removeItem(SAVE); } catch (e) {} return; } const s = Object.assign({}, G); delete s.dist; if (!write(SAVE, { state: s, feed: feed.slice(-6) }) && !save.told) { save.told = true; toast('This browser is not letting the game save.'); } }
function loadSave() { const d = read(SAVE); return d && d.state && d.state.v === 1 && d.state.phase !== 'over' ? d : null; }

/* ---------- state of the screen ---------- */
let G = null, busy = false, undo = [], feed = [], hurry = false, chosen = -1, sceneReady = null, runId = 0, onTitle = true, showing = false;
const me = 0, myTurn = () => G && G.phase !== 'over' && !G.players[G.turn].bot && !G.pending;
const palette = s => s.players.map(p => COLORS[p.hue]);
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
function titleScene() { // a posed corner of the sea behind the title
  const s = M.newGame({ seed: 5, players: [0, 1, 2].map(i => ({ name: '', bot: 'sailor', hue: [0, 1, 2][i] })) }), I = (x, y, good, owner = -1, level = 0) => ({ x, y, good, moon: 0, owner, level, market: false });
  s.islets = [I(150, 262, 'resin', 0, 2), I(28, 95, 'copper', 1, 1), I(262, 120, 'shell', 2, 1), I(215, -20, 'copper'), I(-70, -60, 'resin'), I(228, 372, 'kelp')]; s.near = s.islets.map(() => []); s.lanes = []; s.title = true; s.showcase = 0;
  s.players[0].at = 0; s.players[1].at = 1; s.players[2].at = 2; return s;
}
async function showTitle(first) {
  onTitle = true; runId++; G = null; closeSheet(); hideInfo(); $('game').hidden = true; $('labels').innerHTML = ''; if (!first) { $('curtain').classList.remove('gone'); await wait(350); }
  const s = titleScene(); sea.setGame(s, palette(s)); sea.weather('clear'); sea.moon(3); sea.highlight([]); sea.setView('title'); $('title').hidden = false; titleButtons(); sea.start(); requestAnimationFrame(() => setTimeout(() => $('curtain').classList.add('gone'), 60));
}
function titleButtons() {
  const d = loadSave(); let h = '';
  if (d) { const s = d.state; h += `<button class="btn main" id="resume">Continue<small>Round ${Math.max(1, s.round)}, you have ${M.glow(s, 0)} of ${s.target} glow</small></button>`; }
  h += `<button class="btn ${d ? '' : 'main'}" id="new">New game</button><button class="btn" id="how">How to play</button>`; $('titleButtons').innerHTML = h;
  if (d) $('resume').onclick = () => { tapSound(); begin(d.state, d.feed); }; $('new').onclick = () => { tapSound(); newGameSheet(); }; $('how').onclick = () => { tapSound(); howTo(); };
}
const tapSound = () => { snd.wake(); snd.setSound(prefs.sound); snd.play('tap'); };
function seg(id, list, value) { return `<div class="seg" id="${id}" role="group">${list.map(([v, l]) => `<button data-v="${v}" aria-pressed="${String(v) === String(value)}">${l}</button>`).join('')}</div>`; }
function bindSeg(root, id, f) { root.querySelector('#' + id).onclick = e => { const b = e.target.closest('button'); if (!b) return; snd.play('tap'); [...b.parentNode.children].forEach(x => x.setAttribute('aria-pressed', x === b)); f(b.dataset.v); }; }
function newGameSheet() {
  const draw = root => {
    const h = `<h3>Rivals</h3>${seg('count', [[1, 'One'], [2, 'Two'], [3, 'Three']], prefs.rivals)}
      ${Array.from({ length: prefs.rivals }, (_, i) => `<div><h3>${RIVALS[i]}</h3>${seg('lv' + i, M.LEVELS.map(l => [l, LEVEL[l][0]]), prefs.levels[i])}<p style="font-size:14px;margin-top:4px" id="ld${i}">${LEVEL[prefs.levels[i]][1]}</p></div>`).join('')}
      <h3>Race to</h3>${seg('len', [[12, '12 glow<br>Short'], [18, '18 glow<br>Standard'], [24, '24 glow<br>Long']], prefs.target)}
      <h3>Your sail</h3><div class="sails">${COLORS.map((c, i) => `<button data-i="${i}" style="--c:${c}" aria-label="${['Coral', 'Gold', 'Violet', 'Mint'][i]}" aria-pressed="${i === prefs.hue}"></button>`).join('')}</div>
      ${loadSave() ? '<p style="font-size:14px">Starting a new game replaces the one you saved.</p>' : ''}<button class="btn main" id="go">Set sail</button>`;
    root.querySelector('.body').innerHTML = h; bindSeg(root, 'count', v => { prefs.rivals = +v; savePrefs(); draw(root); }); bindSeg(root, 'len', v => { prefs.target = +v; savePrefs(); });
    for (let i = 0; i < prefs.rivals; i++) bindSeg(root, 'lv' + i, v => { prefs.levels[i] = v; savePrefs(); root.querySelector('#ld' + i).textContent = LEVEL[v][1]; });
    root.querySelector('.sails').onclick = e => { const b = e.target.closest('button'); if (!b) return; prefs.hue = +b.dataset.i; savePrefs(); [...b.parentNode.children].forEach(x => x.setAttribute('aria-pressed', x === b)); };
    root.querySelector('#go').onclick = () => { tapSound(); const hues = [0, 1, 2, 3].filter(h => h !== prefs.hue); begin(M.newGame({ seed: (Date.now() ^ (Math.random() * 1e9)) | 0, target: prefs.target, players: [{ name: 'You', hue: prefs.hue }].concat(Array.from({ length: prefs.rivals }, (_, i) => ({ name: RIVALS[i], bot: prefs.levels[i], hue: hues[i] }))) }), []); };
  };
  sheet('New game', '', draw);
}

/* ---------- starting and resuming ---------- */
async function begin(state, oldFeed) {
  const id = ++runId; closeSheet(); G = state; feed = oldFeed || []; undo = []; busy = true; hurry = false; chosen = -1; save();
  $('curtain').classList.remove('gone'); await wait(380); if (id !== runId) return; onTitle = false; $('title').hidden = true; $('game').hidden = false;
  sea.setGame(G, palette(G)); sea.weather(G.weather); sea.moon(G.moon); makeTags(); render(); sea.setView('board', insets()); $('curtain').classList.add('gone'); await wait(250); if (id !== runId) return; busy = false; render(); next();
  if (!prefs.seen) { prefs.seen = true; savePrefs(); howTo(true); }
}
const insets = () => { const p = $('panel').offsetHeight; document.documentElement.style.setProperty('--ph', p + 'px'); return { top: $('top').offsetHeight - 14, bottom: p + 4 }; };
function next() {
  if (!G || busy) return; const id = runId;
  if (G.phase === 'over') return results(); if (G.pending) return askMe(); if (!G.players[G.turn].bot) return;
  busy = true; const pace = hurry ? 60 : prefs.fast ? 260 : 620;
  setTimeout(async () => { while (id === runId && (document.hidden || showing)) await wait(300); if (id !== runId) return; busy = false; const m = M.botMove(G); await run(m) || (G && id === runId && await run(G.phase === 'moon' ? { t: 'moon', n: 1 } : { t: 'end' })); }, pace);
}
async function run(a) { // every move, yours or a rival's, goes through here
  if (busy || !G) return false; const id = runId, mine = !G.players[G.turn].bot, before = mine && a.t !== 'answer' ? M.clone(Object.assign({}, G, { dist: null })) : null, r = M.act(G, a);
  if (!r.ok) { if (mine) { snd.play('no'); toast(r.why); } return false; }
  if (before) { if (['deliver', 'offer', 'end', 'home'].includes(a.t)) undo = []; else undo.push(before); }
  busy = true; save(); hideInfo(); await perform(r.ev, mine); if (id !== runId) return true; busy = false; if (mine && G.turn !== me) hurry = false; render(); next(); return true;
}

/* ---------- showing what happened ---------- */
const listGoods = g => M.GOODS.filter(k => g[k]).map(k => g[k] + ' ' + k).join(', ');
const isletName = k => G.islets[k].name;
function say(t) { feed.push(t); if (feed.length > 30) feed.shift(); const f = $('feed'); if (f) f.innerHTML = feedHTML(); }
const feedHTML = () => feed.slice(-4).map(x => `<p>${esc(x)}</p>`).join('');
async function perform(ev, mine) {
  const quick = mine ? 1 : hurry ? 4 : prefs.fast ? 1.9 : 1.15, W = nameOf, s = i => i === me ? '' : 's', id = runId;
  for (const e of ev) {
    if (id !== runId) return;
    if (e.e === 'moon') {
      sea.moon(e.moon); snd.play('moon'); sea.pulse(G.islets.map((t, k) => t.moon === e.moon ? k : -1).filter(k => k >= 0)); tagsFor(e.moon);
      say(`${W(e.i)} turned the moon: ${MOON[e.moon].toLowerCase()}.`); const g = e.got[me]; if (M.total(g)) say(`Your lamps brought in ${listGoods(g)}.`);
      G.islets.forEach((t, k) => { if (t.moon === e.moon && t.owner >= 0) fly(k, t.good, t.owner); }); if (M.total(g)) setTimeout(() => snd.play('goods'), 450 / quick); await wait(950 / quick); tagsFor(-1);
    } else if (e.e === 'sail') { snd.play('sail'); if (mine) render(true); say(`${W(e.i)} sailed to ${isletName(e.to)}.`); await sea.sail(e.i, e.from, e.to, quick); }
    else if (e.e === 'gather') { snd.play('goods'); fly(e.at, e.good, e.i); say(`${W(e.i)} gathered ${e.n} ${e.good}.`); await wait(450 / quick); }
    else if (e.e === 'lamp') { sea.sync(G); snd.play('lamp'); plus(e.at, '+1'); say(`${W(e.i)} lit a lamp on ${isletName(e.at)}.`); await wait(850 / quick); }
    else if (e.e === 'tower') { sea.sync(G); snd.play('tower'); plus(e.at, '+2'); sea.pulse([e.at], '#ffd98a'); say(`${W(e.i)} raised a lighthouse on ${isletName(e.at)}.`); await wait(1000 / quick); }
    else if (e.e === 'deliver') { snd.play('deliver'); plus(e.at, '+' + e.n); sea.pulse([e.at], '#ffd98a'); say(`${W(e.i)} delivered an order to ${isletName(e.at)} for ${e.n} glow.`); await wait(850 / quick); }
    else if (e.e === 'sails') { snd.play('lamp'); say(`${W(e.i)} fitted tall sails.`); await wait(350 / quick); } else if (e.e === 'hold') { snd.play('lamp'); say(`${W(e.i)} built a deep hold.`); await wait(350 / quick); }
    else if (e.e === 'row') { snd.play('sail'); say(`${W(e.i)} put the crew to the oars.`); }
    else if (e.e === 'swap') { snd.play('trade'); say(`${W(e.i)} swapped ${e.r} ${e.give} for 1 ${e.get}.`); await wait(300 / quick); }
    else if (e.e === 'trade') { if (e.yes) { snd.play('trade'); say(`${W(e.i)} traded ${listGoods(e.give)} to ${e.to === me ? 'you' : W(e.to)} for ${listGoods(e.get)}.`); } else if (mine || e.i === me) say(`${W(e.to)} turned the trade down.`); await wait(300 / quick); }
    else if (e.e === 'end') { if (M.total(e.lost)) { say(`${W(e.i)} lost ${listGoods(e.lost)} overboard.`); if (e.i === me) toast(`Your hold was full: ${listGoods(e.lost)} went overboard.`); } }
    else if (e.e === 'round') { const w = M.WEATHER[e.weather]; sea.weather(e.weather); makeTags(); if (e.round > 0) say(`Round ${e.round}. ${w.name}: ${w.text}`); }
  }
  if (G && id === runId) sea.sync(G, false);
}
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
function fly(k, good, i) {
  if (still || !G) return; const p = sea.spot(k, 1), el = document.createElement('div'); el.className = 'fly'; el.innerHTML = ICON[good]; $('fx').append(el);
  const to = (i === me ? document.querySelector(`.good[data-k=${good}]`) : document.querySelectorAll('.keeper')[i])?.getBoundingClientRect(); if (!to) return el.remove();
  const x = to.left + (i === me ? 20 : to.width / 2) - 13, y = to.top + to.height / 2 - 13, a = `translate(${p.x - 13}px,${p.y - 26}px)`;
  el.animate([{ transform: a + ' scale(.3)', opacity: 0 }, { transform: `translate(${p.x - 13}px,${p.y - 52}px) scale(1.35)`, opacity: 1, offset: .35, easing: 'ease-in' }, { transform: `translate(${x}px,${y}px) scale(.8)`, opacity: .9 }], { duration: hurry ? 300 : 900 }).onfinish = () => { el.remove(); if (i === me) { const c = document.querySelector(`.good[data-k=${good}]`); if (c) c.classList.add('bump'); } };
}
function plus(k, text) { const p = sea.spot(k, 3), el = document.createElement('div'); el.className = 'plus'; el.textContent = text + ' glow'; $('fx').append(el); el.animate([{ transform: `translate(${p.x - 30}px,${p.y}px) scale(.6)`, opacity: 0 }, { transform: `translate(${p.x - 30}px,${p.y - 26}px)`, opacity: 1, offset: .3 }, { transform: `translate(${p.x - 30}px,${p.y - 58}px)`, opacity: 0 }], { duration: 1500 }).onfinish = () => el.remove(); }

/* ---------- labels on the sea ---------- */
function makeTags() { if (!G) return; $('labels').innerHTML = G.islets.map((t, k) => { const o = G.orders.find(o => o.at === k); return `<div class="tag" data-k="${k}"><i class="moonpic" style="background-image:url(${moonPic(t.moon)})"></i><i>${ICON[t.good]}</i>${o ? `<b>${o.glow + (G.weather === 'festival' ? 1 : 0)}★</b>` : ''}${t.market ? '<u>2:1</u>' : ''}</div>`; }).join(''); styleTags(); placeTags(); }
function styleTags() { document.querySelectorAll('.tag').forEach((el, k) => { const o = G.islets[k].owner; el.style.setProperty('--c', o < 0 ? '#ffffff3d' : color(o)); }); }
function placeTags() { if (!G) return; document.querySelectorAll('.tag').forEach((el, k) => { const p = sea.spot(k, 0, 2.95); el.style.transform = `translate(${Math.round(p.x - 22.5)}px,${Math.round(p.y - 8)}px) scale(${innerHeight < 700 ? .84 : 1})`; }); }
function tagsFor(m) { document.querySelectorAll('.tag').forEach((el, k) => { el.classList.toggle('hot', m >= 0 && G.islets[k].moon === m); el.classList.toggle('dim', m >= 0 && G.islets[k].moon !== m); }); }
sea.onMove(placeTags);

/* ---------- the panels ---------- */
let lastGoods = '';
function render(mid) {
  if (!G) return; const p = G.players[me], turn = G.turn, mine = myTurn();
  $('top').innerHTML = `<div class="bar"><button class="icon" id="menu" aria-label="Menu">${ICON.menu}</button><div class="race"><strong>${G.round ? 'Round ' + G.round : 'Choose homes'}</strong>Race to ${G.target}</div><button class="sky" id="sky" aria-label="Weather: ${M.WEATHER[G.weather].name}. Next: ${M.WEATHER[G.forecast].name}">${ICON[G.weather]}${M.WEATHER[G.weather].name}<span class="next">next ${ICON[G.forecast]}</span></button></div>
    <div class="keepers">${G.players.map((q, i) => { const n = M.glow(G, i); return `<button class="keeper ${i === turn ? 'now' : ''}" data-i="${i}" style="--c:${color(i)};--p:${Math.min(100, n / G.target * 100)}%"><span>${esc(nameOf(i))}</span><em>${n}<small>${M.total(q.goods)} goods</small></em></button>`; }).join('')}</div>`;
  $('menu').onclick = () => { snd.play('tap'); menu(); }; $('sky').onclick = () => { snd.play('tap'); weatherSheet(); }; document.querySelectorAll('.keeper').forEach(b => b.onclick = () => { snd.play('tap'); keeperSheet(+b.dataset.i); });
  const n = M.total(p.goods), cap = M.holdSize(p);
  const tray = `<div class="goods">${M.GOODS.map(k => `<div class="good ${p.goods[k] ? '' : 'zero'}" data-k="${k}" aria-label="${p.goods[k]} ${k}">${goodIcon(k)}${p.goods[k]}</div>`).join('')}<div class="cap ${n > cap ? 'full' : ''}">Hold<br>${n} of ${cap}</div></div>`;
  let line = '', deck = '';
  if (!mine) { line = G.phase === 'over' ? 'The race is over' : G.phase === 'home' ? `${nameOf(turn)} is choosing a home islet` : G.pending ? 'You have an offer' : `${nameOf(turn)}, ${LEVEL[G.players[turn].bot] ? LEVEL[G.players[turn].bot][0] : ''}, is playing`; deck = `<div class="deck wait"><div class="feed" id="feed">${feedHTML()}</div><button class="act ${hurry ? 'good-now' : ''}" id="hurry">${ICON.fast}${hurry ? 'Hurrying' : 'Hurry'}</button></div>`; }
  else if (G.phase === 'home') { line = 'Your turn'; deck = `<div class="deck wait" style="grid-template-columns:1fr"><div class="feed" style="justify-content:center"><p style="white-space:normal;opacity:1;font-size:16px">Tap an islet to make it your home. Look for one with several neighbours that bring in different goods.</p></div></div>`; }
  else if (G.phase === 'moon') {
    line = 'Your turn. How far will the moon move?';
    deck = `<div class="deck moons">${M.moonSteps(G).map(k => { const m = (G.moon + k) % 6, g = M.yieldFor(G, me, m); return `<button class="moon" data-n="${k}"><i class="pic" style="background-image:url(${moonPic(m, 192)})"></i><strong>${SHORT[m]}</strong>${M.total(g) ? `<span class="gain">${M.GOODS.filter(x => g[x]).map(x => '+' + g[x] + goodIcon(x)).join(' ')}</span>` : '<span class="gain nil">' + (G.weather === 'slack' ? 'Nothing' : 'Nothing for you') + '</span>'}<span class="dots">${G.players.map((q, i) => { const t = M.total(M.yieldFor(G, i, m)); return i !== me && t ? `<span style="color:${color(i)}">+${t}</span>` : ''; }).join('')}</span></button>`; }).join('')}</div>`;
  } else {
    const t = G.islets[p.at], o = G.orders.find(x => x.at === p.at), can = o && M.has(p, o.need), free = t.owner < 0, up = t.owner === me && t.level === 1, kind = up ? 'tower' : 'lamp', build = (free || up) && M.has(p, M.COST[kind]);
    line = `${t.name}${t.market ? ', a market' : ''}. ${G.moves ? G.moves + (G.moves > 1 ? ' lanes' : ' lane') + ' left to sail' : 'No sailing left'}`;
    const b = (id, icon, label, small, off, cls = '') => `<button class="act ${off ? 'off' : ''} ${cls}" id="${id}">${ICON[icon]}${label}<small>${small}</small></button>`, ga = M.canGather(G, me);
    deck = `<div class="deck acts">${b('aGather', 'gather', 'Gather', G.gathered ? 'Done' : ga ? `+${G.weather === 'shimmer' ? 2 : 1} ${t.good}` : 'Rival islet', !ga)}
      ${b('aBuild', up ? 'tower' : 'lamp', up ? 'Lighthouse' : 'Light lamp', free || up ? costHTML(M.COST[kind]) : t.owner === me ? 'Complete' : 'Rival islet', !build, build ? 'good-now' : '')}
      ${b('aOrders', 'order', can ? 'Deliver' : 'Orders', can ? '+' + (o.glow + (G.weather === 'festival' ? 1 : 0)) + ' glow' : G.orders.length + ' open', false, can ? 'good-now' : '')}
      ${b('aTrade', 'trade', 'Trade', M.swapRate(G, p) + ' for 1')}
      ${b('aRow', 'row', 'Row', G.rowed ? 'Done' : `<span class="cost">1${goodIcon('kelp')} +2 lanes</span>`, G.rowed || !p.goods.kelp)}
      ${b('aShip', 'ship', 'Ship', p.sails && p.hold ? 'Complete' : 'Upgrades', p.sails && p.hold)}
      ${b('aUndo', 'undo', 'Undo', undo.length ? 'Last move' : 'Nothing yet', !undo.length)}
      <button class="act main" id="aEnd">${ICON.end}End turn</button></div>`;
  }
  $('panel').innerHTML = tray + `<p class="say">${esc(line)}</p>` + deck;
  if ($('hurry')) $('hurry').onclick = () => { hurry = !hurry; snd.play('tap'); render(); };
  document.querySelectorAll('.moon').forEach(b => b.onclick = () => run({ t: 'moon', n: +b.dataset.n }));
  const on = (id, f) => { if ($(id)) $(id).onclick = () => { if (busy) return; f(); }; };
  on('aGather', () => run({ t: 'gather' })); on('aBuild', () => { const t = G.islets[p.at]; run({ t: t.owner === me ? 'tower' : 'lamp' }); });
  on('aOrders', () => { const o = G.orders.find(x => x.at === p.at); if (o && M.has(p, o.need)) run({ t: 'deliver', id: o.id }); else { snd.play('tap'); ordersSheet(); } });
  on('aTrade', () => { snd.play('tap'); tradeSheet(); }); on('aRow', () => run({ t: 'row' })); on('aShip', () => { snd.play('tap'); shipSheet(); }); on('aUndo', stepBack); on('aEnd', endTurn);
  if (!mid && !busy) { sea.highlight(mine && G.phase === 'act' ? Object.keys(M.reach(G, me)).map(Number) : mine && G.phase === 'home' ? G.islets.map((t, k) => t.owner < 0 ? k : -1).filter(k => k >= 0) : []); makeTags(); } else { sea.highlight([]); styleTags(); }
}
function endTurn() {
  const p = G.players[me], over = M.total(p.goods) - M.holdSize(p), left = M.canGather(G, me);
  if (over > 0 || left) { snd.play('tap'); return sheet('End your turn?', `${left ? `<p>You can still gather ${G.weather === 'shimmer' ? 2 : 1} ${G.islets[p.at].good} here.</p>` : ''}${over + (left ? 1 : 0) > 0 ? `<p>Your hold keeps ${M.holdSize(p)} goods. Anything above that goes overboard, starting with whatever you have most of.</p>` : ''}${left ? '<button class="btn main" id="gEnd">Gather, then end turn</button>' : ''}<button class="btn ${left ? '' : 'main'}" id="yEnd">End turn now</button>`, r => { r.querySelector('#yEnd').onclick = () => { closeSheet(); run({ t: 'end' }); }; if (left) r.querySelector('#gEnd').onclick = async () => { closeSheet(); await run({ t: 'gather' }); run({ t: 'end' }); }; }); }
  run({ t: 'end' });
}
function stepBack() { if (!undo.length) { snd.play('no'); return toast('There is nothing to undo.'); } G = undo.pop(); delete G.dist; snd.play('tap'); feed.pop(); save(); sea.moon(G.moon); sea.sync(G, true); render(); }

/* ---------- tapping the sea ---------- */
function hideInfo() { $('info').hidden = true; chosen = -1; }
function showInfo(k) {
  const t = G.islets[k], o = G.orders.find(o => o.at === k), mine = myTurn(), p = G.players[me], reach = mine && G.phase === 'act' ? M.reach(G, me) : {}, bits = [`${GOOD[t.good]}, at ${MOON[t.moon].toLowerCase()}.`];
  bits.push(t.owner < 0 ? 'No lamp yet.' : `${t.owner === me ? 'Your' : G.players[t.owner].name + '’s'} ${t.level === 2 ? 'lighthouse' : 'lamp'}.`); if (t.market) bits.push('Market: swaps cost 2.'); if (o) bits.push(`Wants ${listGoods(o.need)} for ${o.glow} glow.`); if (mine && G.phase === 'act' && k !== p.at && !reach[k]) bits.push('Too far to reach now.');
  chosen = k; const act = mine && G.phase === 'home' && t.owner < 0 ? 'Settle here' : '';
  $('info').innerHTML = `<i class="pic moonpic" style="background-image:url(${moonPic(t.moon, 192)})"></i><div><strong>${t.name}</strong>${esc(bits.join(' '))}</div>${act ? `<button class="btn main" id="infoGo">${act}</button>` : ''}`; $('info').hidden = false; sea.pulse([k]);
  if (act) $('infoGo').onclick = () => { snd.wake(); run({ t: 'home', at: k }); };
}
$('sea').addEventListener('pointerup', e => {
  if (!G || onTitle || !$('sheet').hidden) return; const k = sea.pickIslet(e.clientX, e.clientY); if (k < 0) return hideInfo();
  if (!busy && myTurn() && G.phase === 'act' && M.reach(G, me)[k]) return run({ t: 'sail', to: k });
  snd.play('tap'); if (chosen === k && !$('info').hidden) hideInfo(); else showInfo(k);
});

/* ---------- each sheet ---------- */
function weatherSheet() { const row = (w, label) => `<div class="rowline"><i class="pic" style="color:var(--gold)">${ICON[w]}</i><div><strong>${label}: ${M.WEATHER[w].name}</strong><small>${M.WEATHER[w].text}</small></div></div>`; sheet('Weather', `<p>The weather changes each round and treats everyone the same.</p>${row(G.weather, 'Now')}${row(G.forecast, 'Next round')}`); }
function ordersSheet() {
  const p = G.players[me];
  sheet('Orders', `<p>Carry the goods to the islet that asked for them. Each order leaves after ${M.ORDER_LIFE} rounds.</p>` + G.orders.map(o => { const left = M.ORDER_LIFE - (G.round - o.born); return `<div class="rowline"><i class="pic">${ICON.glow}</i><div><strong>${isletName(o.at)}, ${o.glow + (G.weather === 'festival' ? 1 : 0)} glow</strong>${needHTML(o.need, p)}<small>${left > 1 ? left + ' rounds left' : 'Last round'}</small></div><button class="btn" data-k="${o.at}">Show</button></div>`; }).join(''), r => r.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { closeSheet(); showInfo(+b.dataset.k); }));
}
function shipSheet() {
  const p = G.players[me], row = (k, name, text) => `<div class="rowline"><i class="pic" style="color:var(--gold)">${ICON[k === 'sails' ? 'ship' : 'market']}</i><div><strong>${name}</strong><small>${text}</small>${p[k] ? '' : needHTML(M.COST[k], p)}</div><button class="btn" data-u="${k}" ${p[k] || !M.has(p, M.COST[k]) ? 'disabled' : ''}>${p[k] ? 'Fitted' : 'Fit'}</button></div>`;
  sheet('Your ship', row('sails', 'Tall sails', 'Sail 1 lane further every turn.') + row('hold', 'Deep hold', 'Keep 12 goods between turns, not 8.'), r => r.querySelectorAll('[data-u]').forEach(b => b.onclick = () => { closeSheet(); run({ t: b.dataset.u }); }));
}
function keeperSheet(i) {
  const p = G.players[i], own = G.islets.filter(t => t.owner === i), tw = own.filter(t => t.level === 2).length, lit = M.litLanes(G, i), lv = p.bot && LEVEL[p.bot];
  sheet(esc(nameOf(i)), `${lv ? `<p>${lv[0]}. ${lv[1]}</p>` : ''}<div class="rowline"><div>${`<span class="needs">${M.GOODS.map(k => `<span>${goodIcon(k)}${p.goods[k]}</span>`).join('')}</span>`}</div><small style="font-size:14px;color:var(--soft)">Hold ${M.total(p.goods)} of ${M.holdSize(p)}</small></div>
    <table><tr><th>Glow from</th><th>Count</th><th>Glow</th></tr><tr><td>Lamps</td><td>${own.length - tw}</td><td>${own.length - tw}</td></tr><tr><td>Lighthouses</td><td>${tw}</td><td>${tw * 3}</td></tr><tr><td>Lit lanes (up to 3)</td><td>${lit}</td><td>${Math.min(3, lit)}</td></tr><tr><td>Deliveries</td><td>${p.deliveries}</td><td>${p.delivered}</td></tr><tr><td>Total</td><td></td><td>${M.glow(G, i)}</td></tr></table>${p.sails || p.hold ? `<p>Ship: ${[p.sails && 'tall sails', p.hold && 'deep hold'].filter(Boolean).join(' and ')}.</p>` : ''}`);
}
let deal = null;
function tradeSheet() {
  const p = G.players[me], rate = M.swapRate(G, p); if (!deal) deal = { give: '', get: '', a: {}, b: {} };
  const draw = r => {
    const q = G.players[me]; deal.give = q.goods[deal.give] >= rate ? deal.give : M.GOODS.find(k => q.goods[k] >= rate) || '';
    const st = (side, k) => `<div class="stepper"><i>${ICON[k]}</i><b>${deal[side][k] || 0}</b><div><button data-s="${side}" data-k="${k}" data-d="-1" aria-label="Less ${k}">−</button><button data-s="${side}" data-k="${k}" data-d="1" aria-label="More ${k}">+</button></div></div>`;
    const ready = M.total(deal.a) && M.total(deal.b);
    r.querySelector('.body').innerHTML = `<h3>Market: ${rate} of one good for 1 of another</h3>${rate === 3 ? '<p style="font-size:14px;margin-top:-8px">Dock at an islet marked 2:1 for a better rate.</p>' : ''}
      ${deal.give ? `<div class="rowline"><div><small>Give ${rate}</small>${seg('mg', M.GOODS.filter(k => q.goods[k] >= rate).map(k => [k, GOOD[k]]), deal.give)}<small style="margin-top:6px">Get 1</small>${seg('mt', M.GOODS.filter(k => k !== deal.give).map(k => [k, GOOD[k]]), deal.get)}</div></div><button class="btn" id="swap" ${deal.get && deal.get !== deal.give ? '' : 'disabled'}>Swap</button>` : `<p>You need ${rate} of the same good to swap here.</p>`}
      <h3 style="margin-top:6px">Trade with a rival</h3><small style="color:var(--soft);font-size:14px;margin-bottom:-6px">You give</small><div class="steps">${M.GOODS.map(k => st('a', k)).join('')}</div><small style="color:var(--soft);font-size:14px;margin-bottom:-6px">You get</small><div class="steps">${M.GOODS.map(k => st('b', k)).join('')}</div>
      ${G.players.map((b, i) => { if (i === me) return ''; const has = M.GOODS.every(k => b.goods[k] >= (deal.b[k] || 0)), yes = ready && has && M.botAccepts(G, i, me, deal.a, deal.b); return `<div class="rowline"><div><strong style="color:${color(i)}">${esc(b.name)}</strong><span class="needs" style="font-size:15px">${M.GOODS.map(k => `<span>${goodIcon(k)}${b.goods[k]}</span>`).join('')}</span></div><button class="btn ${yes ? 'main' : ''}" data-to="${i}" ${yes ? '' : 'disabled'}>${!ready ? 'Set a deal' : !has ? 'Lacks goods' : yes ? 'Trade' : 'Says no'}</button></div>`; }).join('')}`;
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
  sheet('Moonwake', `<button class="btn" id="mHow">How to play</button><h3>Sound</h3>${seg('pS', [[1, 'On'], [0, 'Off']], +prefs.sound)}<h3>Rivals play</h3>${seg('pF', [[0, 'Steady'], [1, 'Fast']], +prefs.fast)}<h3>Picture</h3>${seg('pB', [[0, 'Full detail'], [1, 'Save battery']], +prefs.saver)}<p style="font-size:14px">Your game saves after every move. You can close it at any time and carry on later.</p><button class="btn" id="mTitle">Save and go to the title</button>`, r => {
    bindSeg(r, 'pS', v => { prefs.sound = !!+v; savePrefs(); snd.setSound(prefs.sound); }); bindSeg(r, 'pF', v => { prefs.fast = !!+v; savePrefs(); }); bindSeg(r, 'pB', v => { prefs.saver = !!+v; savePrefs(); sea.setSaver(prefs.saver); }); r.querySelector('#mHow').onclick = () => howTo(); r.querySelector('#mTitle').onclick = () => { save(); showTitle(); };
  });
}
function howTo(first) {
  const c = (icon, h, t) => `<div class="rowline" style="align-items:flex-start"><i class="pic" style="color:var(--gold)">${ICON[icon] || icon}</i><div><strong>${h}</strong><p style="font-size:15px;line-height:1.4">${t}</p></div></div>`;
  sheet('How to play', `<p>You keep the lamps on a chain of islets. Earn glow faster than your rivals: the race ends when someone reaches the target and everyone has had the same number of turns.</p>
    ${c(`<span class="pic moonpic" style="display:block;background-image:url(${moonPic(3, 192)})"></span>`, '1. Turn the moon', 'Start each turn by moving the moon 1, 2 or 3 phases. Every islet wears a moon badge. When its moon comes up, each lamp there gives its keeper 1 good and each lighthouse gives 2. That includes your rivals, so choose with care.')}
    ${c('ship', '2. Sail', 'Tap a ringed islet to sail there. You have 2 lanes a turn. Row for 2 more by spending 1 kelp.')}
    ${c('gather', '3. Gather', 'Once a turn, take 1 good from the islet where you are docked, unless a rival keeps it.')}
    ${c('lamp', '4. Build', `A lamp needs ${costHTML(M.COST.lamp)} and an islet with no lamp. Turn your own lamp into a lighthouse for ${costHTML(M.COST.tower)}.`)}
    ${c('order', '5. Deliver and trade', 'A star badge marks an islet with an order. Bring what it asks for to earn 2 or 3 glow. Swap 3 of one good for 1 of another anywhere, or 2 for 1 at a market, or strike a deal with a rival.')}
    <table><tr><th>What earns glow</th><th>Glow</th></tr><tr><td>Each lamp</td><td>1</td></tr><tr><td>Each lighthouse</td><td>3</td></tr><tr><td>Each lane with your lamps at both ends, up to 3</td><td>1</td></tr><tr><td>Each delivery</td><td>2 or 3</td></tr></table>
    <p style="font-size:14px">Your hold keeps 8 goods when your turn ends. If nobody gets there by round ${M.LAST_ROUND}, the most glow wins. Ties go to the keeper with more deliveries, then more goods.</p><button class="btn main" id="gotIt">${first ? 'Start playing' : 'Done'}</button>`, r => r.querySelector('#gotIt').onclick = () => { snd.play('tap'); closeSheet(); });
}
function results() {
  const order = M.ranking(G), won = G.winner === me; if (!G.told) { G.told = true; snd.play(won ? 'win' : 'lose'); } save(); sea.weather('festival'); sea.highlight([]);
  const cell = i => { const own = G.islets.filter(t => t.owner === i), tw = own.filter(t => t.level === 2).length; return `<tr><td style="color:${color(i)}">${esc(nameOf(i))}</td><td>${own.length - tw}</td><td>${tw * 3}</td><td>${Math.min(3, M.litLanes(G, i))}</td><td>${G.players[i].delivered}</td><td>${M.glow(G, i)}</td></tr>`; };
  sheet(won ? 'The isles are yours' : `${esc(nameOf(G.winner))} wins the race`, `<p>${won ? `You finished first after ${G.round} rounds.` : `The race took ${G.round} rounds. You finished ${['first', 'second', 'third', 'fourth'][order.indexOf(me)]}.`}</p><table><tr><th>Glow from</th><th>Lamps</th><th>Light-houses</th><th>Lanes</th><th>Orders</th><th>Total</th></tr>${order.map(cell).join('')}</table><button class="btn main" id="again">Play again</button><button class="btn" id="home">Back to the title</button>`, r => { r.querySelector('#again').onclick = () => { tapSound(); newGameSheet(); }; r.querySelector('#home').onclick = () => { tapSound(); showTitle(); }; }, { locked: true });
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
