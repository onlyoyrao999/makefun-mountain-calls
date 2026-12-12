// main.js — input and wiring: keyboard turns, seed box, help overlay, shot scenes.
import { createGame, playerMove, playerWait, playerBrace, playerTonic, throwStone } from './world.js';
import { render } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(location.search);
let seed = params.get('seed') || String(Math.floor(Math.random() * 90000 + 10000));
let game = createGame(seed);
if (params.get('shot')) game = stageShot(params.get('shot'), game);

const seedInput = document.getElementById('seedInput');
seedInput.value = seed;
function newRun(nextSeed) {
  seed = String(nextSeed);
  seedInput.value = seed;
  game = createGame(seed);
  render(game);
}
document.getElementById('newSeed').addEventListener('click', () => newRun(seedInput.value.trim() || seed));
document.getElementById('randomSeed').addEventListener('click', () => newRun(Math.floor(Math.random() * 90000 + 10000)));
seedInput.addEventListener('keydown', e => { if (e.key === 'Enter') newRun(seedInput.value.trim() || seed); e.stopPropagation(); });

const DIRS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  y: [-1, -1], u: [1, -1], b: null, n: [1, 1], // b is brace, handled below
  Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1],
};
const help = document.getElementById('help');
document.addEventListener('keydown', e => {
  if (e.target === seedInput) return;
  const k = e.key;
  if (k === '?') { help.hidden = !help.hidden; return; }
  if (!help.hidden && (k === 'Escape' || k === '?')) { help.hidden = true; return; }
  if (game.over) {
    if (k === 'Enter') newRun(Math.floor(Math.random() * 90000 + 10000));
    else if (k.toLowerCase() === 'r') newRun(seed);
    return;
  }
  let acted = false;
  if (DIRS[k]) { acted = playerMove(game, DIRS[k][0], DIRS[k][1]); e.preventDefault(); }
  else if (k === '.' || k === ' ') { acted = playerWait(game); e.preventDefault(); }
  else if (k.toLowerCase() === 'b') acted = playerBrace(game);
  else if (k.toLowerCase() === 'q') acted = playerTonic(game);
  else if (k.toLowerCase() === 'f') acted = throwStone(game);
  else if (k.toLowerCase() === 'r') { newRun(seed); return; }
  if (acted !== undefined) render(game);
});
document.getElementById('helpBtn').addEventListener('click', () => { help.hidden = !help.hidden; });
render(game);
