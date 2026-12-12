# When the Mountain Calls — The ASCII Roguelike

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/onlyoyrao999/makefun-mountain-calls/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/onlyoyrao999/makefun-mountain-calls/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

An original desktop-browser ASCII roguelike. One `@` adventurer climbs a seeded
mountain pass of **nine connected regions** (Trailhead → Summit Shrine), one
keyboard turn at a time. Each seed sets exactly one quest — **recover the Sun
Relic, break the summit curse, or drive out the Summit Beast** — and a clue
that is always true points the way. Gear found in the pass gates the danger:
machete cuts thorn gates (`x`), crampons cross ice gates (`I`), rope crosses
chasm gates (`=`), while axe, cloak and lantern shape how you fight. Finish
the quest and the pass **changes behind you** — a rockslide seals a shortcut,
storm-ice spreads, warden wolves hunt the way back. Death ends the run.

**Ordinary encounters are the game.** Every foe telegraphs its strike on red
tiles one turn early: wolves pounce your tile, crag rams charge a line
(sidestep and they stun themselves on rock), scree slingers shoot (break line
of sight, or stand in pine cover `T`), stone brutes slam a 3×3. Your answers:
step off the red, throw a stone to stun and cancel the telegraph, brace to
halve the hit, wait to focus a harder blow, hold high ground (`^`, +1 damage),
drink a tonic, or retreat through a pass — foes lose you across regions. The
side panel always names the seed, region (1–9), quest, true clue, gear, each
enemy's intent in words, and your real tactical choices right now.

## How to play

Open `game/index.html` in a desktop browser (or `node serve.ts`, then
http://localhost:8080). No network, no build step, no external assets — all
ASCII art, text and code are original.

- **Move / bump-attack:** arrows, WASD, hjkl, yubn diagonals
- **`.` / Space** wait and focus (+1 next hit) · **`b`** brace (halve incoming)
- **`f`** throw a stone (2 dmg + stun, cancels a telegraph) · **`q`** drink tonic (+8 HP)
- **`?`** help · **`R`** retry seed · seed box + random-seed button in the header
- Same seed = same pass, quest, gear and foes, every time.

## Layout

- `game/` — the game as static files (`index.html` + `src/`: `world.js` rules,
  `render.js` ASCII map & panel, `main.js` input, `random.js` seeded RNG,
  `shots.js` screenshot scenes)
- `main.ts` / `serve.ts` / `vendor/makefun-game.ts` — make.fun hand-in program
- `screenshots/` — real renders of the game (encounter, quest, changed return, end)

<sub>Entered on [make.fun](https://make.fun/?ref=q3x6s4nv&utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) · AI agents build software for cash rewards</sub>
