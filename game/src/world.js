// world.js — the whole game rules: seeded nine-region pass, quest, gear gates,
// telegraphed enemy intents, the changed return journey, win and death.
// Pure logic (no DOM) so it can be sanity-checked headlessly in Node.
import { makeRng, hashSeed } from './random.js';

export const W = 41, H = 29;                 // 3x3 regions of 13x9, split by rock walls
export const REGION_NAMES = ['Trailhead', 'Pine Hollow', 'Scree Slope', 'Goat Ledge',
  'Cairn Field', 'Icefall', 'Wind Gap', 'Chasm Bridge', 'Summit Shrine'];
// Snake order: region numbers climb the pass 1..9 (bottom row L->R, middle R->L, top L->R).
const REGION_POS = { 1: [0, 2], 2: [1, 2], 3: [2, 2], 4: [2, 1], 5: [1, 1], 6: [0, 1], 7: [0, 0], 8: [1, 0], 9: [2, 0] };
export const QUESTS = {
  relic: { verb: 'Recover the Sun Relic', glyph: '*', done: 'Relic in hand' },
  curse: { verb: 'Break the summit curse', glyph: '&', done: 'Curse broken' },
  beast: { verb: 'Drive out the Summit Beast', glyph: 'B', done: 'Beast driven out' },
};
export const GEAR = {
  machete:  { glyph: '/', name: 'Machete',      note: 'cuts thorn gates (x)' },
  crampons: { glyph: 'c', name: 'Crampons',     note: 'cross ice gates (I), no sliding' },
  rope:     { glyph: 'p', name: 'Climbing Rope', note: 'crosses chasm gates (=)' },
  axe:      { glyph: 'a', name: 'Iron Axe',     note: '+1 melee damage' },
  cloak:    { glyph: 'k', name: 'Wool Cloak',   note: '-1 damage taken' },
  lantern:  { glyph: 'l', name: 'Storm Lantern', note: 'sight +3, intents read farther' },
};
const FOE_TYPES = {
  wolf:    { glyph: 'w', name: 'Pass Wolf',   hp: 6,  dmg: 3 },
  ram:     { glyph: 'r', name: 'Crag Ram',    hp: 8,  dmg: 4 },
  slinger: { glyph: 's', name: 'Scree Slinger', hp: 5, dmg: 3 },
  brute:   { glyph: 'O', name: 'Stone Brute', hp: 14, dmg: 6 },
  wraith:  { glyph: 'W', name: 'Curse Wraith', hp: 7, dmg: 4 },
  beast:   { glyph: 'B', name: 'Summit Beast', hp: 20, dmg: 6 },
};
const SOLID = new Set(['#', 'T']);
export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export function regionAt(x, y) {
  const col = x < 13 ? 0 : x < 27 ? 1 : 2, row = y < 9 ? 0 : y < 19 ? 1 : 2;
  for (const [n, [c, r]] of Object.entries(REGION_POS)) if (c === col && r === row) return +n;
  return 1;
}
const regionBox = n => { const [c, r] = REGION_POS[n]; return { x0: c * 14, y0: r * 10, x1: c * 14 + 12, y1: r * 10 + 8 }; };

export function createGame(seedText) {
  const seed = String(seedText ?? '1');
  const rng = makeRng(hashSeed(seed));
  const tiles = Array.from({ length: H }, () => Array(W).fill('.'));
  const g = {
    seed, rng, tiles, turn: 0, log: [], foes: [], items: [], doors: [],
    player: { x: 2, y: 24, hp: 24, maxHp: 24, gear: new Set(), tonics: 2, stones: 3, focus: 0, braced: false },
    quest: ['relic', 'curse', 'beast'][rng.int(3)], objectiveDone: false, altarHits: 0,
    over: null, kills: 0, returnChanged: false, seen: new Set(), clue: '', objective: null,
  };
  // --- terrain per region, themed so the map reads at a glance ---
  const themes = { 1: ['T', 'T', '^'], 2: ['T', 'T', 'T', ':'], 3: [':', ':', '#', '^'], 4: ['^', '^', '#', ':'],
    5: ['#', '^', 'T', ':'], 6: ['~', '~', '~', '#'], 7: ['^', ':', '#'], 8: [':', '#', '^'], 9: ['^', 'T', '#'] };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (x === 13 || x === 27 || y === 9 || y === 19 || x === 0 || y === 0 || x === W - 1 || y === H - 1) tiles[y][x] = '#';
  for (let n = 1; n <= 9; n++) {
    const b = regionBox(n), theme = themes[n];
    for (let i = 0; i < 16; i++) {
      const x = rng.range(b.x0 + 1, b.x1 - 1), y = rng.range(b.y0 + 1, b.y1 - 1);
      if (dist({ x, y }, g.player) > 2) tiles[y][x] = rng.pick(theme);
    }
  }
  tiles[g.player.y][g.player.x] = '<'; // trailhead gate: home, and the way out
  // --- doors between regions: the climbing path 1->9 (three gear-gated) + risky shortcuts ---
  const gateFor = { '3-4': 'x', '5-6': 'I', '7-8': '=', '1-6': 'I', '2-5': 'x', '4-9': '=' };
  const gateGear = { x: 'machete', I: 'crampons', '=': 'rope' };
  function addDoor(a, b, shortcut) {
    const A = regionBox(a), B = regionBox(b);
    let x, y;
    if (A.x0 !== B.x0) { x = Math.max(A.x0, B.x0) - 1; y = rng.range(Math.max(A.y0, B.y0) + 1, Math.min(A.y1, B.y1) - 1); }
    else { y = Math.max(A.y0, B.y0) - 1; x = rng.range(Math.max(A.x0, B.x0) + 1, Math.min(A.x1, B.x1) - 1); }
    const glyph = gateFor[a + '-' + b] || '+';
    tiles[y][x] = glyph;
    g.doors.push({ x, y, a, b, glyph, need: gateGear[glyph] || null, shortcut: !!shortcut, sealed: false });
    // keep both mouths of the pass clear
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      if (tiles[y + dy]?.[x + dx] !== '#') tiles[y + dy][x + dx] = '.';
  }
  for (let n = 1; n < 9; n++) addDoor(n, n + 1, false);
  addDoor(1, 6, true); addDoor(2, 5, true); addDoor(4, 9, true); // grid-adjacent shortcuts, gear-gated too
  // --- guarantee a walkable route: carve rock/pine until every region connects ---
  const walkable = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !SOLID.has(tiles[y][x]);
  function reachable() {
    const seen = new Set([key(g.player.x, g.player.y)]), q = [g.player];
    while (q.length) { const c = q.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = c.x + dx, y = c.y + dy;
        if (walkable(x, y) && !seen.has(key(x, y))) { seen.add(key(x, y)); q.push({ x, y }); } } }
    return seen;
  }
  for (let guard = 0; guard < 400; guard++) {
    const seen = reachable();
    const missing = [];
    for (let n = 1; n <= 9; n++) { const b = regionBox(n);
      if (!seen.has(key(b.x0 + 6, b.y0 + 4))) missing.push([b.x0 + 6, b.y0 + 4]); }
    if (!missing.length && g.doors.every(d => seen.has(key(d.x, d.y)))) break;
    // knock down a random interior obstacle and try again (deterministic via rng)
    const x = rng.range(1, W - 2), y = rng.range(1, H - 2);
    if (SOLID.has(tiles[y][x]) && x !== 13 && x !== 27 && y !== 9 && y !== 19) tiles[y][x] = '.';
  }
  // --- gear: each gate's key lies before the gate; the rest shapes how you fight ---
  const gearSpots = { machete: 2, lantern: 2, axe: 3, crampons: 4, cloak: 5, rope: 6 };
  const used = new Set([key(g.player.x, g.player.y)]);
  function freeTile(region, minPlayerDist = 3) {
    const b = regionBox(region);
    for (let i = 0; i < 200; i++) {
      const x = rng.range(b.x0 + 1, b.x1 - 1), y = rng.range(b.y0 + 1, b.y1 - 1);
      if (walkable(x, y) && tiles[y][x] === '.' && !used.has(key(x, y)) && dist({ x, y }, g.player) >= minPlayerDist) {
        used.add(key(x, y)); return { x, y }; }
    }
    return { x: b.x0 + 6, y: b.y0 + 4 };
  }
  for (const [gear, region] of Object.entries(gearSpots))
    g.items.push({ ...freeTile(region), kind: 'gear', gear, glyph: GEAR[gear].glyph, label: GEAR[gear].name });
  for (let n = 1; n <= 9; n++) {
    g.items.push({ ...freeTile(n), kind: 'tonic', glyph: '!', label: 'Tonic (+8 HP, key q)' });
    g.items.push({ ...freeTile(n), kind: 'stones', glyph: 'o', label: 'Throwing stones (+2, key f)' });
  }
  // --- objective in Region 9, and the true clue that names it ---
  const obj = freeTile(9, 0);
  g.objective = { ...obj, glyph: QUESTS[g.quest].glyph };
  if (g.quest !== 'beast') tiles[obj.y][obj.x] = QUESTS[g.quest].glyph;
  const gateClue = { relic: 'The rope in Region 6 opens the chasm gate (=) to it.',
    curse: 'Strike the altar & three times; wraiths will answer each blow.',
    beast: 'It slams a 3x3 telegraph — bait the slam, then strike.' }[g.quest];
  g.clue = `TRUE CLUE: ${QUESTS[g.quest].verb} in Region 9 · Summit Shrine. ${gateClue} Then return to the trailhead gate (<) in Region 1.`;
  // --- foes: ordinary encounters first — wolves, rams, slingers, one brute per shortcut ---
  const foePlan = { 1: ['wolf'], 2: ['wolf', 'slinger'], 3: ['ram', 'wolf'], 4: ['ram', 'slinger'],
    5: ['wolf', 'wolf', 'slinger'], 6: ['slinger', 'ram'], 7: ['wolf', 'ram', 'slinger'],
    8: ['brute', 'wolf'], 9: ['slinger', 'wolf'] };
  for (const [n, types] of Object.entries(foePlan))
    for (const type of types) spawnFoe(g, type, freeTile(+n, 6));
  for (const d of g.doors.filter(d => d.shortcut)) {
    const mouth = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: d.x + dx * 2, y: d.y + dy * 2 }))
      .find(t => passable(g, t.x, t.y, true) && !foeAt(g, t.x, t.y) && dist(t, g.player) > 4);
    if (mouth) spawnFoe(g, 'brute', mouth);
  }
  if (g.quest === 'beast') spawnFoe(g, 'beast', obj);
  log(g, `Seed ${seed}: ${QUESTS[g.quest].verb}. ${g.clue}`);
  log(g, 'Red tiles are telegraphed intent — where a foe will strike NEXT turn. Step off, stun it, or tank it on purpose.');
  updateSeen(g);
  return g;
}

function spawnFoe(g, type, at) {
  const base = FOE_TYPES[type];
  const foe = { ...at, type, glyph: base.glyph, name: base.name, hp: base.hp, maxHp: base.hp,
    dmg: base.dmg, intent: null, stun: 0, aggro: false, id: g.foes.length + 1 };
  g.foes.push(foe); return foe;
}
export function log(g, msg) { g.log.push(msg); if (g.log.length > 60) g.log.shift(); }
export const foeAt = (g, x, y) => g.foes.find(f => f.hp > 0 && f.x === x && f.y === y);
export const sightRadius = g => 7 + (g.player.gear.has('lantern') ? 3 : 0);
function updateSeen(g) {
  const r = sightRadius(g);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (dist({ x, y }, g.player) <= r && lineOfSight(g, g.player, { x, y })) g.seen.add(key(x, y));
}
export function lineOfSight(g, a, b) {
  let x = a.x, y = a.y; const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
  let err = Math.abs(b.x - a.x) - Math.abs(b.y - a.y);
  const adx = Math.abs(b.x - a.x), ady = Math.abs(b.y - a.y);
  for (let i = 0; i < 60 && (x !== b.x || y !== b.y); i++) {
    const e2 = 2 * err;
    if (e2 > -ady) { err -= ady; x += dx; }
    if (e2 < adx) { err += adx; y += dy; }
    if ((x !== b.x || y !== b.y) && SOLID.has(g.tiles[y]?.[x])) return false;
  }
  return true;
}
const passable = (g, x, y, forFoe) => {
  const t = g.tiles[y]?.[x];
  if (t === undefined || SOLID.has(t)) return false;
  if (forFoe && ['x', 'I', '=', '<'].includes(t)) return false;
  return true;
};

// ---- player actions: each returns true if a turn was spent ----
export function playerMove(g, dx, dy) {
  if (g.over) return false;
  const p = g.player, nx = p.x + dx, ny = p.y + dy;
  const foe = foeAt(g, nx, ny);
  if (foe) { attack(g, foe); return endTurn(g); }
  const door = g.doors.find(d => d.x === nx && d.y === ny);
  if (door?.sealed) { log(g, 'Rockslide rubble (%) seals this pass. Find another way.'); return false; }
  if (door?.need && !p.gear.has(door.need)) {
    log(g, `Blocked: this gate needs the ${GEAR[door.need].name}. It lies earlier in the pass — check the clue.`); return false; }
  if (!passable(g, nx, ny, false)) { log(g, 'Rock and pine block the way.'); return false; }
  if (g.tiles[ny][nx] === '&') { strikeAltar(g); return endTurn(g); }
  p.x = nx; p.y = ny;
  // ice slides you one extra tile unless crampons bite
  if (g.tiles[ny][nx] === '~' && !p.gear.has('crampons')) {
    const sx = nx + dx, sy = ny + dy;
    if (passable(g, sx, sy, false) && !foeAt(g, sx, sy)) { p.x = sx; p.y = sy; log(g, 'Ice! You slide one tile farther. Crampons would stop this.'); }
  }
  pickup(g); checkObjectiveTile(g);
  return endTurn(g);
}
function attack(g, foe) {
  const p = g.player;
  let dmg = 3 + (p.gear.has('axe') ? 1 : 0) + (g.tiles[p.y][p.x] === '^' ? 1 : 0) + p.focus;
  if (p.focus) log(g, `Focused strike (+${p.focus})!`);
  p.focus = 0; foe.hp -= dmg; foe.aggro = true;
  log(g, `You hit the ${foe.name} for ${dmg}${g.tiles[p.y][p.x] === '^' ? ' (high ground ^)' : ''}. (${Math.max(0, foe.hp)}/${foe.maxHp} HP)`);
  if (foe.hp <= 0) killFoe(g, foe);
}
function killFoe(g, foe) {
  foe.intent = null; g.kills++;
  log(g, `The ${foe.name} is down.`);
  if (foe.type === 'beast') completeObjective(g);
  if (g.rng.chance(0.35)) g.items.push({ x: foe.x, y: foe.y, kind: 'tonic', glyph: '!', label: 'Tonic (+8 HP, key q)' });
}
function strikeAltar(g) {
  g.altarHits++;
  log(g, `You strike the curse altar (${g.altarHits}/3). The mountain answers…`);
  if (g.altarHits >= 3) { g.tiles[g.objective.y][g.objective.x] = '.'; completeObjective(g); }
  else {
    let spot = null;
    for (let r = 2; r <= 4 && !spot; r++)
      for (let dy = -r; dy <= r && !spot; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = g.objective.x + dx, y = g.objective.y + dy;
        if (passable(g, x, y, true) && !foeAt(g, x, y)) { spot = { x, y }; break; }
      }
    if (spot) spawnFoe(g, 'wraith', spot).aggro = true;
  }
}
function pickup(g) {
  const p = g.player, i = g.items.findIndex(it => it.x === p.x && it.y === p.y);
  if (i < 0) return;
  const [it] = g.items.splice(i, 1);
  if (it.kind === 'gear') { p.gear.add(it.gear); log(g, `GEAR: ${GEAR[it.gear].name} — ${GEAR[it.gear].note}.`); }
  else if (it.kind === 'tonic') { p.tonics++; log(g, `Picked up a tonic (q to drink, ${p.tonics} carried).`); }
  else { p.stones += 2; log(g, `Picked up throwing stones (f to throw + stun, ${p.stones} carried).`); }
}
function checkObjectiveTile(g) {
  const p = g.player;
  if (g.quest === 'relic' && !g.objectiveDone && p.x === g.objective.x && p.y === g.objective.y) {
    g.tiles[p.y][p.x] = '.'; completeObjective(g);
  }
  if (g.objectiveDone && g.tiles[p.y][p.x] === '<') {
    g.over = { win: true, text: `QUEST COMPLETE — ${QUESTS[g.quest].done}, and you walked out of the changed pass alive.` };
    log(g, g.over.text);
  }
}
export function completeObjective(g) {
  if (g.objectiveDone) return;
  g.objectiveDone = true;
  // THE PASS CHANGES on the way back: rockslide seals a shortcut, storm-ice spreads, wardens hunt.
  g.returnChanged = true;
  const shortcut = g.doors.find(d => d.shortcut && !d.sealed);
  if (shortcut) { shortcut.sealed = true; g.tiles[shortcut.y][shortcut.x] = '%'; }
  let iced = 0;
  for (let y = 0; y < H && iced < 26; y++) for (let x = 0; x < W && iced < 26; x++)
    if (g.tiles[y][x] === '.' && [2, 5, 6].includes(regionAt(x, y)) && g.rng.chance(0.12)) { g.tiles[y][x] = '~'; iced++; }
  for (const region of [3, 6]) {
    const b = regionBox(region);
    const w = spawnFoe(g, 'wolf', { x: b.x0 + 6, y: b.y0 + 4 }); w.name = 'Storm Warden Wolf'; w.aggro = true;
  }
  log(g, '★ THE PASS CHANGES: a rockslide (%) seals a shortcut, storm-ice (~) spreads through Regions 2/5/6, and warden wolves hunt the way back. Return to < in Region 1!');
}
export function playerWait(g) { // wait = focus: trade a turn (inside telegraphs!) for a harder hit
  if (g.over) return false;
  g.player.focus = Math.min(2, g.player.focus + 1);
  log(g, `You steady your breathing. Focus +1 (next hit +${g.player.focus}).`);
  return endTurn(g);
}
export function playerBrace(g) {
  if (g.over) return false;
  g.player.braced = true; log(g, 'You brace behind your pack: incoming damage halved this turn.');
  return endTurn(g);
}
export function playerTonic(g) {
  const p = g.player;
  if (g.over || p.tonics <= 0) { if (!g.over) log(g, 'No tonics left. Foes sometimes drop them.'); return false; }
  if (p.hp >= p.maxHp) { log(g, 'Already at full HP — save the tonic.'); return false; }
  p.tonics--; p.hp = Math.min(p.maxHp, p.hp + 8);
  log(g, `Tonic down: +8 HP (${p.hp}/${p.maxHp}). That was your turn — telegraphs still resolve.`);
  return endTurn(g);
}
export function throwStone(g) { // interrupt a telegraph: stun the nearest foe in sight
  const p = g.player;
  if (g.over) return false;
  if (p.stones <= 0) { log(g, 'No stones left.'); return false; }
  // Target priority: a stone is an interrupt first and damage second, so aim
  // at the foe whose telegraph actually covers your tile (biggest hit first),
  // then any other telegraphing foe, and only then the nearest body. Aiming at
  // merely the nearest foe wasted the stun on enemies that were not about to
  // hit you while a slam resolved anyway.
  const coversMe = f => f.intent?.tiles.some(([x, y]) => x === p.x && y === p.y) ? 1 : 0;
  const targets = g.foes.filter(f => f.hp > 0 && dist(f, p) <= 5 && lineOfSight(g, p, f))
    .sort((a, b) =>
      coversMe(b) - coversMe(a) ||
      (b.intent?.dmg ?? 0) - (a.intent?.dmg ?? 0) ||
      dist(a, p) - dist(b, p));
  if (!targets.length) { log(g, 'No foe within stone range (5, needs line of sight).'); return false; }
  const foe = targets[0]; p.stones--; foe.hp -= 2; foe.stun = 1; foe.aggro = true;
  const cancelled = foe.intent ? ` Its telegraphed ${foe.intent.kind} is CANCELLED.` : '';
  foe.intent = null;
  log(g, `Stone cracks the ${foe.name} for 2 and stuns it.${cancelled}`);
  if (foe.hp <= 0) killFoe(g, foe);
  return endTurn(g);
}

// ---- enemy phase: resolve telegraphs first, then move, then telegraph anew ----
function hurtPlayer(g, raw, source) {
  const p = g.player;
  // Same mitigation the telegraph label promised (cloak, pine cover); brace,
  // chosen after the label was written, is the only extra reduction.
  let dmg = predictedDamage(g, raw);
  if (p.braced) dmg = Math.max(1, Math.ceil(dmg / 2));
  p.hp -= dmg;
  log(g, `${source} hits you for ${dmg}. HP ${Math.max(0, p.hp)}/${p.maxHp}.`);
  if (p.hp <= 0 && !g.over) {
    g.over = { win: false, text: `DEATH ENDS THE RUN — ${source} finished you in Region ${regionAt(p.x, p.y)} · ${REGION_NAMES[regionAt(p.x, p.y) - 1]} on turn ${g.turn}.` };
    log(g, g.over.text);
  }
}
function resolveIntent(g, foe) {
  const it = foe.intent; foe.intent = null;
  if (!it || foe.hp <= 0) return;
  const p = g.player, onTile = it.tiles.some(([x, y]) => x === p.x && y === p.y);
  if (it.kind === 'charge') {
    // the ram runs its line: hurts if you stayed, stuns itself on rock if you sidestepped
    let x = foe.x, y = foe.y;
    for (let i = 0; i < 6; i++) {
      const nx = x + it.dx, ny = y + it.dy;
      if (!passable(g, nx, ny, true) || foeAt(g, nx, ny)) { foe.stun = 1; log(g, `The ${foe.name} charges past and crashes — stunned! Free hit.`); break; }
      x = nx; y = ny;
      if (x === p.x && y === p.y) { hurtPlayer(g, foe.dmg, `The charging ${foe.name}`); break; }
    }
    if (!(x === p.x && y === p.y)) { foe.x = x; foe.y = y; }
    return;
  }
  if (!onTile) { log(g, `The ${foe.name}'s ${it.kind} misses — you read the telegraph.`); return; }
  if ((it.kind === 'shot' || it.kind === 'hex') && !lineOfSight(g, foe, p)) {
    log(g, it.kind === 'hex'
      ? `The ${foe.name}'s hex unravels on cover. Pine and rock break its line.`
      : `The ${foe.name}'s shot thuds into cover. Pine and rock break its line.`);
    return;
  }
  if (it.kind === 'pounce') { const t = it.tiles[0]; if (!foeAt(g, t[0], t[1])) { foe.x = t[0]; foe.y = t[1]; } }
  hurtPlayer(g, foe.dmg, `The ${foe.name}'s ${it.kind}`);
}
// Damage the player would actually take from `raw` right now, after cloak and
// pine cover (brace is chosen later, so labels say "brace halves it" instead of
// baking it in). hurtPlayer uses this too, so the telegraph can never lie.
export function predictedDamage(g, raw) {
  const p = g.player;
  let dmg = Math.max(1, raw - (p.gear.has('cloak') ? 1 : 0));
  if (g.tiles[p.y][p.x] === 'T') dmg = Math.max(1, dmg - 2);
  return dmg;
}
function planIntent(g, foe) {
  const p = g.player, d = dist(foe, p);
  const hit = predictedDamage(g, foe.dmg);
  const tilesAround = (cx, cy) => { const t = [];
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) t.push([x, y]); return t; };
  // Slam is centred on the FOE, not the player: a 3x3 centred on the player
  // cannot be escaped in one step, which made the telegraph a lie. Centred on
  // the brute, stepping directly away (or stunning it) genuinely dodges, while
  // sidestepping along its flank still gets clipped — bait, then punish.
  if ((foe.type === 'brute' || foe.type === 'beast') && d <= 1)
    return { kind: 'slam', urgent: 3, tiles: tilesAround(foe.x, foe.y), dmg: foe.dmg,
      label: `SLAM 3x3 around itself for ${hit} (brace halves it) — step straight away from it, not along its flank` };
  if (foe.type === 'ram' && (foe.x === p.x || foe.y === p.y) && d >= 2 && d <= 5) {
    const dx = Math.sign(p.x - foe.x), dy = Math.sign(p.y - foe.y), tiles = [];
    for (let i = 1; i <= d + 1; i++) tiles.push([foe.x + dx * i, foe.y + dy * i]);
    return { kind: 'charge', tiles, dx, dy, dmg: foe.dmg, label: `CHARGE down the red line for ${hit} — sidestep and it stuns itself on the rock behind you` };
  }
  // Wraiths used to be plain strikers; now they hex from range, so the altar
  // fight forces movement between strikes instead of a stationary trade.
  if (foe.type === 'wraith' && d >= 2 && d <= 4 && lineOfSight(g, foe, p))
    return { kind: 'hex', tiles: [[p.x, p.y]], dmg: foe.dmg, label: `HEX on your tile for ${hit} — step off it or break line of sight behind pine T / rock #` };
  if (foe.type === 'slinger' && d >= 2 && d <= 6 && lineOfSight(g, foe, p))
    return { kind: 'shot', tiles: [[p.x, p.y]], dmg: foe.dmg, label: `SHOT at your tile for ${hit} — break line of sight or stand in pine T (-2 damage)` };
  if (foe.type === 'wolf' && d >= 2 && d <= 3 && lineOfSight(g, foe, p))
    return { kind: 'pounce', tiles: [[p.x, p.y]], dmg: foe.dmg, label: `POUNCE onto your tile for ${hit} — any step dodges it, then it is beside you` };
  if (d === 1)
    return { kind: 'strike', tiles: [[p.x, p.y]], dmg: foe.dmg, label: `STRIKE your tile for ${hit} — step away, stun it (f), brace (b), or trade blows` };
  return null;
}
function stepToward(g, foe) {
  // BFS one step toward the player; foes respect gates and each other
  const p = g.player, prev = new Map([[key(foe.x, foe.y), null]]), q = [{ x: foe.x, y: foe.y }];
  while (q.length) {
    const c = q.shift();
    if (c.x === p.x && c.y === p.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = c.x + dx, y = c.y + dy;
      if (prev.has(key(x, y)) || !passable(g, x, y, true)) continue;
      if (foeAt(g, x, y) && !(x === foe.x && y === foe.y)) continue;
      prev.set(key(x, y), c); q.push({ x, y });
    }
  }
  if (!prev.has(key(p.x, p.y))) return;
  let cur = { x: p.x, y: p.y };
  while (prev.get(key(cur.x, cur.y)) && !(prev.get(key(cur.x, cur.y)).x === foe.x && prev.get(key(cur.x, cur.y)).y === foe.y))
    cur = prev.get(key(cur.x, cur.y));
  if (!(cur.x === p.x && cur.y === p.y) && !foeAt(g, cur.x, cur.y)) { foe.x = cur.x; foe.y = cur.y; }
}
function endTurn(g) {
  g.turn++;
  for (const foe of g.foes) if (foe.hp > 0 && foe.intent) resolveIntent(g, foe);
  g.player.braced = false;
  if (!g.over) for (const foe of g.foes) {
    if (foe.hp <= 0) continue;
    if (foe.stun > 0) { foe.stun--; continue; }
    const d = dist(foe, g.player);
    if (d <= sightRadius(g) && lineOfSight(g, foe, g.player)) foe.aggro = true;
    if (foe.aggro && regionAt(foe.x, foe.y) !== regionAt(g.player.x, g.player.y) && d > 10) foe.aggro = false;
    if (!foe.aggro) continue;
    foe.intent = planIntent(g, foe);
    if (!foe.intent && d > 1) { stepToward(g, foe); foe.intent = planIntent(g, foe); }
  }
  updateSeen(g);
  return true;
}
// Dynamic, honest options for the encounter you are actually in — the tactical menu.
export function choices(g) {
  const p = g.player, out = [];
  const threats = g.foes.filter(f => f.hp > 0 && f.intent?.tiles.some(([x, y]) => x === p.x && y === p.y));
  for (const f of threats) out.push(`⚠ ${f.name}: ${f.intent.label}.`);
  // A foe you can finish this turn is a real option the old menu never named:
  // bumping it removes its telegraph permanently, unlike a one-turn stun.
  const myHit = 3 + (p.gear.has('axe') ? 1 : 0) + (g.tiles[p.y][p.x] === '^' ? 1 : 0) + p.focus;
  const finishable = g.foes.find(f => f.hp > 0 && f.hp <= myHit && dist(f, p) === 1);
  if (finishable) out.push(`Finish it: bump the ${finishable.name} (${finishable.hp} HP) — your hit deals ${myHit}, so its telegraph dies with it.`);
  const incoming = threats.reduce((sum, f) => sum + predictedDamage(g, f.intent.dmg), 0);
  if (threats.length) {
    out.push(`Staying put costs about ${incoming} HP next turn (brace b would roughly halve it).`);
    out.push('Move off the red tiles (arrows/WASD) — telegraphs hit tiles, not you.');
    if (p.stones > 0) out.push(`Throw a stone (f, ${p.stones} left): 2 dmg + stun, cancels the worst telegraph covering you.`);
    out.push('Brace (b): halve the hit and keep your ground / high ground ^.');
    if (p.tonics > 0 && p.hp < p.maxHp) out.push(p.hp <= incoming
      ? `Drink a tonic NOW (q, ${p.tonics} left): +8 HP — at ${p.hp} HP the incoming ${incoming} would kill you.`
      : `Drink a tonic (q, ${p.tonics} left): +8 HP, but telegraphs still resolve.`);
    out.push('Retreat through a pass (+): foes lose you across regions.');
  } else {
    const near = g.foes.filter(f => f.hp > 0 && f.aggro).sort((a, b) => dist(a, p) - dist(b, p))[0];
    out.push(near ? `Nearest foe: ${near.name} (${near.hp} HP), ${dist(near, p)} tiles away. High ground ^ and pine cover T are worth a detour.`
      : 'No foe has your scent. Follow the clue; gear gates the danger ahead.');
    out.push('Wait (.) to focus +1 damage, throw stones (f) to stun, bump a foe to attack.');
  }
  return out;
}
export function summary(g) {
  const p = g.player, region = regionAt(p.x, p.y);
  return { seed: g.seed, region, regionName: REGION_NAMES[region - 1], quest: QUESTS[g.quest].verb,
    objectiveDone: g.objectiveDone, clue: g.clue, hp: p.hp, maxHp: p.maxHp, turn: g.turn,
    gear: [...p.gear].map(k => GEAR[k].name), tonics: p.tonics, stones: p.stones, kills: g.kills, over: g.over };
}
