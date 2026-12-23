![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)
![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/cengtongming/kart-racer/rank.svg)
![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/cengtongming/kart-racer/reward.svg)
Competition: [Best Kart Racer Game on make.fun](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

# Turbo Kart GP — Sunset Circuit

A complete, original, offline pseudo-3D kart racer in a **single HTML file**.
No external assets, no network requests — just open `index.html` in a desktop
browser and race.

## How to play

- **Enter / Click** — start the race (and race again after finishing)
- **↑ / W** — accelerate
- **↓ / S** — brake
- **← → / A D** — steer
- **Shift / Space** — drift (hold while steering at speed; release to fire a drift boost)
- **P** — pause · **M** — mute

## The race

- 3 laps around the Sunset Circuit against 7 AI rivals (BLAZE, NOVA, PIPER,
  ORBIT, VEX, MILO, ZARA), each with their own pace and racing line.
- Live HUD: position, lap, race/last/best lap times, star-coin count,
  race-progress bar with every racer, and an analogue-style speedometer.
- Cyan **boost pads** on the asphalt and **star coins** to collect.
- Drifting charges a boost meter; going off-road slows you down; bumping a
  rival costs speed and throws sparks.
- Countdown start lights, lap/final-lap callouts, confetti and a full
  results table (with estimated times for racers still on track) at the finish.
- Procedural sunset scenery: gradient sky, striped sun, parallax mountains,
  a lit city skyline, pines, palms, lamps, signs and billboards — all drawn
  in code on a `<canvas>`, plus a tiny WebAudio engine synth.

## Files

- `index.html` — the whole game (HTML + CSS + JS, self-contained, playable offline)
- `main.ts` — the game logic in TypeScript form (same script as embedded in `index.html`)
- `makefun-run.json` — submission metadata for the make.fun kart racer bounty
- `LICENSE` — MIT
- `screenshots/` — gameplay captures

Tip: `index.html?demo=1` runs an autopilot demo; `?demo=1&ff=25`
fast-forwards 25 seconds into the race (used for the screenshots).
