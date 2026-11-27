# BLD Memo Trainer

No-backend, phone-first web app for practising Rubik's cube blindfold memo (Old Pochmann, Speffz).

- **The spec is the source of truth:** `docs/spec.html` (decisions, engine rules, UI, tests, milestones). Read it fully before implementing. Update it (and its decision log) when a decision changes.
- **Visual reference:** `docs/mockups.html`, version B ("Stickers") is the default style.
- Plain HTML/CSS/JS ES modules, no build step. `index.html` at repo root (GitHub Pages).
- Dev server: `python3 -m http.server` then open http://localhost:8000
- Tests: `node --test` (engine code in `src/cube`, `src/drill`, `src/stats` must stay DOM-free).
- Commit at the end of each milestone (M1–M6 in the spec). Ask before pushing.
