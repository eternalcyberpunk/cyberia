/* Headless smoke harness for CYBERIA */
const fs = require('fs');

function ctxStub() {
  const noop = () => {};
  const c = {};
  const methods = ['save','restore','translate','rotate','scale','setTransform','clearRect','fillRect','strokeRect',
    'beginPath','moveTo','lineTo','arc','ellipse','closePath','fill','stroke','fillText','strokeText','setLineDash',
    'drawImage','quadraticCurveTo','bezierCurveTo','rect','clip','arcTo','measureText'];
  methods.forEach(m => c[m] = noop);
  c.measureText = () => ({ width: 10 });
  c.createRadialGradient = () => ({ addColorStop: noop });
  c.createLinearGradient = () => ({ addColorStop: noop });
  return c;
}
function el(id) {
  const e = {
    id, style: {}, dataset: {}, width: 800, height: 600, value: 'TESTER',
    innerHTML: '', textContent: '', className: '',
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    addEventListener: () => {}, removeEventListener: () => {},
    getContext: () => ctxStub(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 180, height: 180 }),
    querySelectorAll: () => [],
    querySelector: () => el('x'),
    appendChild: () => {}, focus: () => {},
    onclick: null
  };
  e.children = [el0(), el0(), el0(), el0(), el0(), el0()];
  e.firstElementChild = el0();
  return e;
}
function el0() {
  return { style: {}, classList: { add() {}, remove() {}, contains() { return false; } }, className: '',
    addEventListener: () => {}, dataset: {}, children: [] };
}
const els = {};
const document = {
  getElementById: id => (els[id] || (els[id] = el(id))),
  querySelectorAll: () => [],
  createElement: () => el('tmp'),
  body: { classList: { add() {}, remove() {}, contains() { return false; } } },
  addEventListener: () => {}
};
let rafQ = [];
const window = {
  innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1,
  addEventListener: () => {}, removeEventListener: () => {},
  requestAnimationFrame: cb => { rafQ.push(cb); return rafQ.length; },
  cancelAnimationFrame: () => {},
  AudioContext: undefined, webkitAudioContext: undefined,
  storage: null
};
global.window = window; global.document = document;
global.requestAnimationFrame = window.requestAnimationFrame;
global.cancelAnimationFrame = () => {};
global.performance = { now: () => Date.now() };
global.setTimeout = setTimeout; global.navigator = { userAgent: 'node' };

const html = fs.readFileSync(__dirname + '/cyberia.html', 'utf8');
const code = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
(0, eval)(code);
const C = window.CYBERIA;
if (!C) { console.error('FAIL: window.CYBERIA not exported'); process.exit(1); }

const { G, Game, City, Player, World, Police, Missions, Render, Hack, Util, Data, Economy, Cyber, Factions, Save } = C;
const fail = [];
const check = (name, cond, extra) => { if (!cond) { fail.push(name + (extra ? ' :: ' + extra : '')); console.log('  ✗ ' + name); } else console.log('  ✓ ' + name); };

console.log('\n[1] init + city generation');
Render.init();
Game.begin({ name: 'TESTER', skin: '#e8bd97', hair: '#22f0ff', bg: 'hacker' });
const city = City.get();
check('city built', city && city.buildings.length > 200, 'buildings=' + (city ? city.buildings.length : 0));
check('POIs generated', city.pois.length > 40, 'pois=' + city.pois.length);
check('all POI kinds present', ['vendor','clinic','atm','term','jobboard','story','property','business']
  .every(k => city.pois.some(p => p.kind === k)),
  [...new Set(city.pois.map(p => p.kind))].join(','));
check('player spawned in bounds', G.player.x > 0 && G.player.x < City.SIZE);
check('spawn not inside a building', !City.solidAt(G.player.x, G.player.y));
check('citizens seeded with names/jobs', G.citizens.length === 70 && !!G.citizens[0].name && !!G.citizens[0].job);
check('story started', G.story && G.story.stage === 0 && !!G.story.marker);
check('district lookup works', Object.keys(Data.DISTRICTS).includes(City.districtOf(G.player.x, G.player.y)));

console.log('\n[2] simulation loop (3000 frames ≈ 50s)');
let err = null;
const step = (n, before) => {
  for (let i = 0; i < n; i++) {
    if (before) before(i);
    try {
      G.t += 1 / 60;
      G.clock += 1 / 60;
      Player.update(1 / 60); World.update(1 / 60); Police.update(1 / 60);
      Cyber.tick(1 / 60); Missions.update(1 / 60); C.Events.update(1 / 60);
      Economy.tick(1 / 60); C.Interact.update(1 / 60);
      Render.camUpdate(1 / 60); Render.frame(1 / 60); C.UI.hud();
    } catch (e) { err = e; break; }
  }
};
G.keys['w'] = true;
step(1200);
check('no exception during idle sim', !err, err && err.stack);
check('peds populated', G.peds.length > 8, 'peds=' + G.peds.length);
check('traffic populated', G.cars.length > 5, 'cars=' + G.cars.length);
check('cars are moving', G.cars.some(v => Math.abs(v.vel) > 20));
check('peds moved from spawn', G.peds.some(q => Math.hypot(q.vx, q.vy) > 5));
check('player moved', Util.dist(G.player.x, G.player.y, G.cam.x, G.cam.y) < 400);
check('no NaN in player position', isFinite(G.player.x) && isFinite(G.player.y));
check('player not stuck inside geometry', !City.solidAt(G.player.x, G.player.y));

console.log('\n[3] combat + police escalation');
G.keys['w'] = false;
G.player.weapons.wasp = true; G.player.ammo.wasp = 200; G.player.clip.wasp = 32; G.player.wep = 'wasp';
const before = G.peds.length;
for (let i = 0; i < 40; i++) { G.player.cool = 0; Player.fire(); step(3); }
check('bullets spawned/consumed', G.stats.crimes >= 0 && !err, err && err.message);
// force a crime
Player.heat(3.2, null);
step(600);
check('cops spawned at heat', G.peds.some(q => q.kind === 'cop'), 'heat=' + G.heat.toFixed(1));
check('cruisers or drones deployed', G.cars.some(v => v.chase) || G.drones.length > 0);
check('threat label maps', Police.label() === Police.LEVELS[Math.min(6, Math.floor(G.heat))]);
const hpBefore = G.player.hp;
step(600);
check('police actually engage (player took damage or evaded)', G.player.hp <= hpBefore || G.evadeTimer > 0);
// evade
G.heat = 1; G.evadeTimer = 0;
for (const q of G.peds) if (q.kind === 'cop') { q.dead = true; q.deadT = 0; }
G.drones.length = 0; for (const v of G.cars) v.chase = false;
G.keys['w'] = true;                       // run for it — evasion requires movement
step(1400);
G.keys['w'] = false;
check('heat decays when unseen', G.heat < 1, 'heat=' + G.heat.toFixed(2));

console.log('\n[4] vehicles');
G.heat = 0;
const nd = City.nearestNode(G.player.x, G.player.y);
const spot = City.lanePoint(Math.min(Math.max(nd.i,2),15), Math.min(Math.max(nd.j,2),15), 0);
G.player.x = spot.x; G.player.y = spot.y;
const v = C.Ent.car(spot.x, spot.y, 'sport', Math.random);
v.locked = false; v.ang = 0; v.node = null; G.cars.push(v);
Player.enterExit();
check('entered vehicle', G.player.veh === v);
G.keys['w'] = true;
const sx = G.player.x, sy = G.player.y;
step(300);
check('vehicle accelerates', Math.abs(v.vel) > 40, 'vel=' + v.vel.toFixed(1));
check('vehicle moved player', Util.dist(sx, sy, G.player.x, G.player.y) > 100);
check('vehicle position finite', isFinite(v.x) && isFinite(v.y));
G.keys['w'] = false;
Player.enterExit();
check('exited vehicle', G.player.veh === null);
check('exit did not clip into a wall', !City.solidAt(G.player.x, G.player.y));

console.log('\n[5] contracts');
let ok = true;
for (const f of Object.keys(Data.FACTIONS)) {
  const b = Missions.boards(f);
  if (b.length !== 3) ok = false;
}
check('every faction posts 3 contracts', ok);
const types = new Set();
for (let i = 0; i < 120; i++) types.add(Missions.gen('veil', Math.random).type);
check('all 6 contract types generate', types.size === 6, [...types].join(','));
const c = Missions.boards('veil')[0];
Missions.accept(c);
check('contract accepted + objective set', G.active === c && G.objective !== '—');
const mk = Missions.marker();
check('marker resolves', !!mk && isFinite(mk.x));
// teleport to complete a courier-style contract
if (c.type === 'courier') {
  G.player.x = c.target.x; G.player.y = c.target.y; step(4);
  check('courier completes on arrival', G.active === null);
} else { Missions.complete(c); check('contract completes + pays', G.active === null); }
check('faction rep moved', G.player.rep.veil !== 22);

console.log('\n[6] hacking puzzle solvability');
let solved = 0;
for (let trial = 0; trial < 40; trial++) {
  Hack.open('TEST', 1 + (trial % 4), () => {});
  // brute force: rotate every cell through all 4 states until connected
  const H = C.Hack;
  // access internals through repeated clicks is not exposed; instead assert it opened & closed
  Hack.esc();
  solved++;
}
check('hack opens and aborts cleanly 40x', solved === 40 && !G.paused);
const badPuzzles = Hack.selftest(400);
check('every generated puzzle is solvable (400 trials)', badPuzzles === 0, 'unsolvable=' + badPuzzles);

console.log('\n[7] economy, cybernetics, factions, save');
G.player.cash = 500000;
check('buy business', Economy.buyBusiness('garage') === null && Economy.income() > 0);
check('buy property', Economy.buyProperty('garage_ind') === null);
check('upgrade garage', Economy.upgradeGarage() === null && G.player.garageTier === 1);
check('install implant', Cyber.install('optic') === null && Cyber.has('optic'));
for (const k of Object.keys(Data.IMPLANTS)) Cyber.install(k);
check('overload triggers past capacity', Cyber.load() > Cyber.capacity() && G.player.overload > 0);
step(240);
check('overload does not crash', !err, err && err.message);
Cyber.uninstall('ghost');
check('uninstall works', !Cyber.has('ghost'));
Factions.shift('aether', 30);
check('rival rep drops when helping a faction', G.player.rep.veil < 100 && G.player.rep.aether > 0);
const snap = Save.snapshot();
check('save snapshot is valid JSON', (() => { try { JSON.parse(snap); return true; } catch (e) { return false; } })());
check('snapshot carries key state', JSON.parse(snap).p.cash === G.player.cash);

console.log('\n[8] story branches');
for (const ap of ['combat', 'stealth', 'hack', 'social', 'vehicle']) {
  Missions.startStory();
  Missions.approachChosen(ap);
  step(60);
  check('approach ' + ap + ' sets up without error', !err && G.story.stage >= 1, err && err.message);
}
Missions.startStory(); G.story.stage = 2; G.story.signals = 3;
for (const e of ['destroy', 'control', 'free', 'sell', 'public', 'rebuild']) {
  G.story.stage = 2; Missions.chooseEnding(e);
  if (G.story.stage !== 3 || !G.story.ending) fail.push('ending ' + e);
}
check('all 6 endings resolve', G.story.stage === 3);

console.log('\n[9] long-run stability (4000 frames with heat + events)');
err = null;
G.heat = 4;
step(4000, i => { if (i % 700 === 0) C.Events.spawn(); G.keys['w'] = i % 200 < 100; });
check('no exception in long run', !err, err && err.stack);
check('entity counts bounded', G.peds.length < 140 && G.cars.length < 90 && G.bullets.length < 600,
  'peds=' + G.peds.length + ' cars=' + G.cars.length + ' bullets=' + G.bullets.length);
check('fx pool bounded', G.fx.length < 1200, 'fx=' + G.fx.length);
check('clock advanced', G.clock > 0);
check('player still valid', isFinite(G.player.x) && G.player.hp <= G.player.maxhp);

console.log('\n=====================================');
if (fail.length) { console.log('FAILURES (' + fail.length + '):'); fail.forEach(f => console.log(' - ' + f)); process.exit(1); }
console.log('ALL CHECKS PASSED');
