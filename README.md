# 🧊 BLD Memo Trainer

**Train the memory half of blindfolded cubing, without picking up a cube.**

👉 **[Try it now](https://dariusparvin.github.io/bld-memo-trainer/)** (works best on your phone)

Solving a Rubik's cube blindfolded is two jobs: *memorise* where every piece needs to go, then *execute* it with your eyes shut. Executing takes practice with a real cube. Memorising takes reps. This app hands you a fresh, real memo in one tap, as many times as you like.

<p align="center">
  <img src="docs/img/home.png" width="200" alt="Home screen">
  <img src="docs/img/memo-colours.png" width="200" alt="Memo as colour stickers">
  <img src="docs/img/recall.png" width="200" alt="Recall keypad">
  <img src="docs/img/result.png" width="200" alt="Result with the mistake highlighted">
</p>

## How it works

1. **Start.** A random cube state is traced the way you would trace it (Old Pochmann, Speffz letters).
2. **Memorise** the stickers. Take as long as you need, because the timer only counts up.
3. **Recall** them on a keypad coloured like the cube faces.
4. **See what slipped.** The app marks swaps, misses and wrong letters, then you hit Next.

## Features

- 🎲 **Real memos.** Each drill comes from a genuine random cube with a matching scramble, so parity, cycle breaks and flipped pieces all appear as they would in a real solve.
- 🟩 **Think in stickers.** Each item is drawn as a little cubie, with the main colour on the front and its neighbouring colour(s) peeking over the edge. Add the letters on top, or switch to letters only.
- 👆 **One at a time.** Swipe through the memo one sticker at a time, like your eyes moving across the cube.
- 🕵️ **Trace the cube yourself.** Switch to tracing mode, spin a scrambled 3D cube (or flip to a flat net), and type your own letters. Any valid answer passes, whatever cycle breaks you pick. If it doesn't solve, the app shows exactly which letter went wrong and why.
- 🎯 **Focus drills.** Quiz edges, corners or both, and scramble the full cube, the top layer, the middle slice or the bottom layer.
- ⏳ **Recall delay.** A countdown between memo and recall stands in for the time a real execution takes.
- 📱 **Phone first.** No accounts and no backend. Everything stays in your browser.

<p align="center">
  <img src="docs/img/memo-both.png" width="200" alt="Colours and letters">
  <img src="docs/img/memo-solo.png" width="200" alt="One at a time">
  <img src="docs/img/trace-cube.png" width="200" alt="Tracing mode: a 3D cube to spin">
  <img src="docs/img/trace-result.png" width="200" alt="Tracing result pinpointing the wrong letter">
</p>

## Coming soon

A mistake heatmap that shows exactly where your memo breaks down, plus stats and history.

## Run it locally

```sh
python3 -m http.server   # then open http://localhost:8000
node --test              # tests (Node 22+)
```

Plain HTML, CSS and JS with no build step. Happy cubing! 🧠
