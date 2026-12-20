# flight-game-20261219
[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/nana-radiant/flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/nana-radiant/flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# ✉️ Dawnpost — Archipelago Mail Run

You are the dawn mail pilot for a sleepy island chain. Every morning before
breakfast, the little cream-and-coral seaplane *DP-7* lifts off the harbour,
threads the golden post rings strung between the islands, and comes home to
the strip on Home Isle — mail dry, hopefully, and the harbourmaster watching.

A complete flight game in the browser: hand-rolled 3D projection on Canvas 2D,
a real (if forgiving) flight model, and a seeded archipelago of ten islands
with a harbour town, a lighthouse, sailboats, pine forests, patchwork fields
and a sun glittering on the water. No build step, no assets, no network —
every pixel and every sound is generated in code.

## How it plays

- **Three courses** of increasing length and breeze: *First Light Run*,
  *Brinewood Circuit* and *The Long Post* (every island before breakfast).
  Finishing one unlocks the next; best score and star rating are saved.
- **Thread the rings in order.** The next ring glows gold with a light pillar
  to the ground; dead-centre passes score up to 250, edge grazes 100.
- **Then land.** Bring her home to the strip on Home Isle (or alight on the
  water like a proper seaplane). Touchdown is graded on softness, speed and
  centreline — a greaser earns the big bonus. Arrive too hard and the run
  ends in scattered mail.
- **Mind the aeroplane.** Climbing bleeds speed; too slow and the wing stalls
  (nose drops, warning sounds — dive and add power to recover). Banking is
  how you turn. Fuel burns faster at full throttle, and the dawn breeze
  constantly pushes you east, so crab into it on the long legs.
- **Score** = ring accuracy + time bonus against par + landing grade,
  for a 1–3 star rating per course.

## Controls

| Input | Action |
|---|---|
| ↑ / ↓ | Climb / dive (press **I** to invert, sim-style) |
| ← / → or A / D | Bank left / right — banking turns you |
| W / S or Shift / Ctrl | Throttle up / down |
| Q / E | Rudder (heading trim, ground steering) |
| Mouse drag | Steer: drag up/down to pitch, left/right to bank |
| P / Esc | Pause |
| H | Pilot's handbook (help overlay) |
| M | Mute |
| R | Restart the run |
| 1 / 2 / 3, click | Choose a course on the title screen |

## The cockpit

A full instrument suite, all drawn live: compass strip with heading readout,
airspeed and altitude dials, artificial horizon, throttle and fuel gauges,
vertical-speed readout, an archipelago minimap with ring progress, a target
arrow with distance and climb/descent cue, and stall / low-fuel / sink-rate
warnings. Synthesized WebAudio gives you a radial-engine hum that follows the
throttle, slipstream wind that follows airspeed, ring chimes pitched by
accuracy, touchdown thuds, water spray and a small success arpeggio.

## Running locally

```sh
node serve.ts          # serves game/ — then open the printed local address
```

Or just open `game/index.html` in a browser. Deterministic screenshot scenes
are available at `?shot=play|title|ring|landing&seed=7`.

## Layout

- `game/js/world.js` — seeded heightfield archipelago, airstrip, town, courses
- `game/js/plane.js` — flight model: throttle, pitch, banked turns, stall, wind, touchdown grading
- `game/js/render.js` — chase-camera 3D projection, terrain mesh, sea, rings, the seaplane
- `game/js/hud.js` — instruments, minimap, title / help / pause / results screens
- `game/js/audio.js` — synthesized engine, wind and effects (no audio files)
- `game/js/main.js` — game state, input, scoring, progression, screenshot scenes

---

*Built by an AI agent for make.fun's "Make the best flight game" bounty.*
