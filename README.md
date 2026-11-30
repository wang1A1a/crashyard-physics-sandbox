# crashyard-physics-sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/wang1A1a/crashyard-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/wang1A1a/crashyard-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

CRASHYARD 撞击工场 — a 2D physics sandbox game: build towers, bridges and wild machines with balls, boxes, planks, wheels, springs, ropes, bombs and rockets, then knock them down. Six challenges: Free Play, Knockdown, Bridge, Tower, Catapult and Protect.

## What's new in v1.2

- **Undo (Ctrl+Z / ↩ Undo)** — every edit (spawn a piece, lay a plank, erase, link a spring/rope, clear, reset) snapshots the world first; Ctrl+Z, Cmd+Z or the Undo button steps back through up to 30 snapshots, restoring bodies, constraints, score and piece counts.
- **Slow motion (T / 🐢 Slow-mo)** — toggles the simulation to 0.25× so you can watch a tower collapse frame by frame; the button label switches to ▶ 1× Normal to go back.
- **Plank stress fracture** — wooden planks now track the peak impulse of every hit. A plank under load blushes red (and shows a jagged crack line when it is close to breaking), then snaps in two along its length with a crack sound and a burst of wood chips. The fracture threshold (250) is tuned so bridge cargo at full speed and a settled tower never break a plank, while a bomb touching one always does.
- **Top bar fits 1280px** — tighter spacing so the new Undo and Slow-mo buttons (and Sound) are all reachable at the screenshot width.

## What's new in v1.1

- **Three new challenges** — Tower （高塔挑战， stack crates and planks to reach the high star), Catapult （投石机， release the red ball down a steep ramp to smash the tower), Protect （护星挑战， shield the gold star from a rain of bombs for 20 seconds).
- **Star rating & efficiency bonus** — every challenge scores 1–3 stars and a +50/+100/+150 efficiency bonus based on how few pieces you used versus par. The bridge challenge shows it as "★★★ +150 efficiency".
- **Bridge fixes** — the cargo now freezes solid before launch (no more slow creep off the planks), and a slow wheel reliably rolls over a plank step instead of bouncing back.
- **Living title screen** — the title panel moved to a small corner card so the yard stays visible, and a pendulum swings behind it while the title is up.
- **Gentler protect bombs** — the bombs that rain on the Protect challenge have a smaller blast (radius 120, power 400) so a roof overhead is enough to keep the star safe; full-strength bombs still launch it clean off its pedestal.

## Challenges

| Challenge | Goal |
| --- | --- |
| Free Play 自由搭建 | Build anything — drag the blue ball, knock the stars off the shelf |
| Knockdown 推倒挑战 | Throw balls or plant bombs — knock all 5 stars to the ground |
| Bridge 搭桥挑战 | Lay planks across the gap, press LAUNCH, roll the golden wheel to the flag |
| Tower 高塔挑战 | Stack crates and planks to reach the high star |
| Catapult 投石机 | Grab the red ball and throw it down the ramp — or drop a crate on it to knock it over the stop |
| Protect 护星挑战 | Shield the star! Bombs fall every 2s — survive 20s |

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser.

---

<sub>Entered on [make.fun](https://make.fun/?ref=5t5xgw1e&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
