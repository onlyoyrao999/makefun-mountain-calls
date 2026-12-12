// render.js — draws the ASCII pass and the side panel. Legibility is the job:
// colour-coded glyphs, red telegraph tiles, a panel that always names seed,
// region (1-9), quest, true clue, gear, enemy intent and your real options.
import { W, H, REGION_NAMES, GEAR, QUESTS, regionAt, dist, choices, key, sightRadius } from './world.js';

const TILE_CLASS = { '#': 'rock', T: 'pine', ':': 'scree', '~': 'ice', '^': 'high', '.': 'floor',
  '+': 'door', x: 'gate', I: 'gate', '=': 'gate', '<': 'exit', '%': 'rubble', '&': 'altar', '*': 'relic' };
const $ = id => document.getElementById(id);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function render(g) {
  const p = g.player;
  const danger = new Map(); // tile -> foe whose telegraph covers it
  for (const f of g.foes) if (f.hp > 0 && f.intent)
    for (const [x, y] of f.intent.tiles) danger.set(key(x, y), f);
  const itemAt = new Map(g.items.map(it => [key(it.x, it.y), it]));
  let html = '';
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const seen = g.seen.has(key(x, y));
      const inSight = dist({ x, y }, p) <= sightRadius(g);
      let glyph = g.tiles[y][x], cls = TILE_CLASS[glyph] || 'floor';
      const item = itemAt.get(key(x, y));
      if (item && seen) { glyph = item.glyph; cls = item.kind === 'gear' ? 'gear' : 'item'; }
      const foe = g.foes.find(f => f.hp > 0 && f.x === x && f.y === y);
      if (foe && (inSight || foe.intent)) { glyph = foe.glyph; cls = 'foe foe-' + foe.type + (foe.stun ? ' stunned' : ''); }
      if (x === p.x && y === p.y) { glyph = '@'; cls = 'player'; }
      if (!seen) { glyph = glyph === '#' ? '#' : ' '; cls += ' unseen'; }
      else if (!inSight) cls += ' remembered';
      if (danger.has(key(x, y))) cls += ' danger';
      const title = danger.has(key(x, y)) ? ` title="${esc(danger.get(key(x, y)).name)}: ${esc(danger.get(key(x, y)).intent.label)}"` : '';
      html += `<span class="t ${cls}"${title}>${esc(glyph)}</span>`;
    }
    html += '\n';
  }
  $('map').innerHTML = html;

  const region = regionAt(p.x, p.y);
  $('region').textContent = `Region ${region}/9 · ${REGION_NAMES[region - 1]}`;
  $('seedLabel').textContent = `Seed ${g.seed}`;
  $('quest').innerHTML = `<b>Quest:</b> ${esc(QUESTS[g.quest].verb)}${g.objectiveDone ? ' — DONE, return to &lt; in Region 1' : ' in Region 9 · Summit Shrine'}`;
  $('clue').textContent = g.clue;
  // Low HP turns the bar amber, then the whole readout warns — dying to a
  // telegraph you could see coming should never be a surprise.
  const hpPct = Math.max(0, p.hp / p.maxHp * 100);
  const hpBarColour = hpPct <= 25 ? '#ff3b3b' : hpPct <= 50 ? '#e08a3c' : '#e04a5a';
  $('hp').innerHTML = `HP <b${hpPct <= 25 ? ' class="warn"' : ''}>${Math.max(0, p.hp)}/${p.maxHp}</b> <span class="bar"><span style="width:${hpPct}%;background:${hpBarColour}"></span></span>` +
    ` · Turn ${g.turn} · Kills ${g.kills}${p.focus ? ` · Focus +${p.focus}` : ''}${p.braced ? ' · BRACED' : ''}${g.returnChanged ? ' · <span class="warn">PASS CHANGED</span>' : ''}` +
    (hpPct <= 25 && p.tonics > 0 ? ` <span class="warn">— tonic ready (q, x${p.tonics})</span>` : '');
  const gearLines = [...p.gear].map(k => esc(`${GEAR[k].glyph} ${GEAR[k].name} — ${GEAR[k].note}`));
  $('gear').innerHTML = `<b>Gear:</b> ${gearLines.length ? '<br>' + gearLines.join('<br>') : 'none yet — gear gates the danger ahead'}` +
    `<br><b>Pack:</b> ! tonic x${p.tonics} (q, +8 HP) · o stones x${p.stones} (f, 2 dmg + stun, cancels worst telegraph on you)`;
  // Threats covering YOUR tile first (marked ON YOU), then other telegraphs by
  // distance — the panel should answer "am I about to be hit, and by whom?"
  // before it lists every red tile on the map.
  const onMe = f => f.intent.tiles.some(([x, y]) => x === p.x && y === p.y);
  const intents = g.foes.filter(f => f.hp > 0 && f.intent)
    .sort((a, b) => (onMe(b) - onMe(a)) || dist(a, p) - dist(b, p));
  const threatCount = intents.filter(onMe).length;
  $('intent').innerHTML = `<b>Enemy intent (resolves next turn)${threatCount ? ` — <span class="warn">${threatCount} ON YOU</span>` : ''}:</b>` + (intents.length
    ? intents.slice(0, 4).map(f => `<div class="intent-line">${onMe(f) ? '⚠ ON YOU · ' : ''}${f.glyph} ${esc(f.name)} ${f.hp}/${f.maxHp}HP, ${dist(f, p)} tiles — ${esc(f.intent.label)}</div>`).join('')
      + (intents.length > 4 ? `<div class="dim">…and ${intents.length - 4} more telegraph(s) farther away.</div>` : '')
    : '<div class="dim">No telegraphs right now. Foes telegraph before they strike — always.</div>');
  $('choices').innerHTML = '<b>Your tactical choices:</b>' + choices(g).map(c => `<div>• ${esc(c)}</div>`).join('');
  // 3x3 region minimap, numbered as the pass climbs
  const order = [[7, 8, 9], [6, 5, 4], [1, 2, 3]];
  $('minimap').innerHTML = order.map(row => row.map(n =>
    `<span class="${n === region ? 'here' : ''}">${n}${n === 9 ? '★' : ''}</span>`).join(' ')).join('<br>') +
    '<div class="dim">★ quest · you are in the lit region</div>';
  $('log').innerHTML = g.log.slice(-4).map(l => `<div>${esc(l)}</div>`).join('');
  const overlay = $('overlay');
  if (g.over) {
    overlay.hidden = false;
    $('overlayTitle').textContent = g.over.win ? '★ YOU CAME DOWN THE MOUNTAIN' : '☠ THE MOUNTAIN KEEPS YOU';
    $('overlayText').innerHTML = `${esc(g.over.text)}<br>Seed ${esc(g.seed)} · ${g.turn} turns · ${g.kills} foes down · gear carried: ${esc([...p.gear].map(k => GEAR[k].name).join(', ') || 'none')}.<br><b>Enter</b> new seed · <b>R</b> retry this seed`;
  } else overlay.hidden = true;
}
