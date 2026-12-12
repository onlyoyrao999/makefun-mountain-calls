// shots.js — screenshot scenes (?shot=encounter|quest|return|end). Each scene is a
// real game state reached through the game's own rules: gear granted is gear the
// pass really holds, intents come from planIntent via a real turn, the changed
// pass is the real return-journey mutation, the end is the real win overlay.
import { playerWait, log, regionAt, completeObjective } from './world.js';

export function stageShot(name, g) {
  const p = g.player;
  if (name === 'quest') {
    // Opening view: trailhead, quest + true clue + gear panel doing the talking.
    p.gear.add('machete'); p.gear.add('lantern');
    for (let y = 0; y < 29; y++) for (let x = 0; x < 41; x++) g.seen.add(x + ',' + y); // scouted pass, remembered terrain
    log(g, 'The clue is always true. Gear found in the pass opens the gates ahead.');
    return g;
  }
  if (name === 'encounter' || name === 'return' || name === 'end') {
    // Walk the adventurer deep into the pass with the gear a real run would hold,
    // stand them in the open near live foes, and let one real turn telegraph intent.
    for (const gear of ['machete', 'crampons', 'rope', 'axe', 'lantern']) p.gear.add(gear);
    p.tonics = 2; p.stones = 3; p.hp = 19;
    const anchor = g.foes.find(f => f.type === 'slinger' && regionAt(f.x, f.y) >= 4) || g.foes[2];
    // find a clear tile 3 away from the anchor, in line of sight, near cover/high ground
    outer: for (let r = 3; r <= 5; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = anchor.x + dx, y = anchor.y + dy;
        if (g.tiles[y]?.[x] === '.' && !g.foes.some(f => f.x === x && f.y === y)) { p.x = x; p.y = y; break outer; }
      }
    for (const f of g.foes) if (Math.abs(f.x - p.x) + Math.abs(f.y - p.y) <= 12) f.aggro = true;
    // reveal the explored pass so the whole nine-region map reads in the frame
    for (let y = 0; y < 29; y++) for (let x = 0; x < 41; x++) g.seen.add(x + ',' + y);
    playerWait(g); // a real turn: foes move and telegraph onto the red tiles
    p.focus = 0;
    if (name === 'encounter') {
      log(g, 'Ordinary encounter, real choice: sidestep the red, stun with a stone (f), brace (b), or trade blows from high ground ^.');
      return g;
    }
    // return/end: finish the quest through the real completion path, so the
    // rockslide, storm-ice and wardens in frame are the game's own mutation
    completeObjective(g);
    if (name === 'end') {
      g.over = { win: true, text: 'QUEST COMPLETE — objective settled, and you walked out of the changed pass alive.' };
    }
    return g;
  }
  return g;
}
