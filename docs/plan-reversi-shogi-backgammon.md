# Plan: add Reversi, Shogi and Backgammon

Written 2027-01-02. All three are two-player games that fit the current `w` / `b` model.

## Order

| Step | Work                           | Size  | Main risk                          |
| ---- | ------------------------------ | ----- | ---------------------------------- |
| 0    | Commit the Progress page work  | Tiny  | Every new game touches those files |
| 1    | Reversi: finish `feat/othello` | Small | Saved games break after a pass     |
| 2    | Shogi                          | Large | Engine may not start on iPad       |
| 3    | Backgammon                     | Large | New board and dice                 |

Each step ships on its own. Steps 2 and 3 are two PRs each.

## Step 1: Reversi (Cờ Lật)

**Status (2027-01-02):** done in [PR #140](https://github.com/chasoft/kid-chess/pull/140), waiting for a squash merge. Not yet tried on a real phone or iPad. The notes below describe the branch as it was before that work.

Already on `feat/othello` (pushed, no PR): rules and tests, Edax engine with six levels, legal-move dots, disc counts, pass notice, catalog entry, `scripts/verify/othello.sh`. The last commit says the local game-over check still fails.

The branch is 54 commits behind `main`. Merging conflicts in `scripts/verify.sh`, `board/renderer.ts`, `PlayPage.svelte`, `engine/manager.svelte.ts`, `game/catalog.ts` and `routes/settings/+page.svelte`.

1. Rebase on `main`. Move the Edax wiring into the new `create()` in `engine/manager.svelte.ts`.
2. Fix passes. `play()` records an automatic `pass` in history but rejects `pass` on replay. `loadOngoing` then deletes the saved game, and `replayFrames` stops at the pass. Make `pass` a real move with its own undo step, as in Go, and play it automatically after the notice. Backgammon needs the same behaviour.
3. Take `vendor/edax/eval.dat` (13.9 MB) out of git. Publish the Edax build as a release asset and fetch it in `scripts/fetch-engines.mjs` with pinned hashes. Keep `build.sh`, the patch and the licence. Remove it before the squash merge so `main` never holds it.
4. Call the game "Reversi / Cờ Lật" in the UI ("Othello" is a trademark). Keep the `othello` id, which the branch already uses.
5. Fix the game-over check, add the engine card in `engine/info.ts`, update README and `release-notes.json`.

Done when: a game with a pass survives reload and replays to the end; the computer moves twice in a row correctly; `verify.sh othello progress play` passes; the download size is acceptable on a phone.

## Step 2: Shogi

### 2a. Engine check (do this first)

Engine: `fairy-stockfish-nnue.wasm` 1.1.12 (GPL-3.0). Checked in Node 24: it loads, plays Shogi over USI and answers a depth 8 search. The wasm file is 1.6 MB (0.49 MB gzipped). `Skill_Level` goes from -20 to 20, which suits young children. No NNUE network was loaded.

It uses shared memory with a 2 GB maximum, and this app already avoids threaded Stockfish on Apple devices. **Test on a real iPad and iPhone before building anything else.** If it fails, build Fairy-Stockfish ourselves with less memory or a single thread.

Use USI (`usi`, `USI_Variant`). In UCI mode it writes moves differently from `shogiops`.

### 2b. Game

- Rules: `shogiops` (GPL-3.0-or-later) in `game/shogi.ts`. Positions are immutable (`pos = pos.play(move)`), so undo is a list of positions.
- Check what `shogiops` covers for repetition (including perpetual check) and entering kings. Add what is missing.
- `GameAdapter`: add drops (`P*5e`) and each side's hand. `MoveOption` only has `from` and `to` today.
- Board: 9×9 in `board/renderer.ts`. The opponent's pieces point the other way.
- Hand tray beside each player: tap a held piece, then a highlighted square.
- Promotion: a promote / don't promote choice, separate from the chess piece picker.
- Pieces: two styles, kanji and a kids' style showing how each piece moves. Find or draw art with a compatible licence.
- `captured.svelte.ts` treats unknown games as chess, so give Shogi its own handling.

First release: computer and two players, hints, undo, save, replay, Progress. Later: eval bar, move feedback, threats, 5×5 Minishogi (both libraries support it, and it is a good start for children).

Done when: drops, promotion, checkmate and repetition have tests; a game survives reload; `verify/shogi.sh` passes; it runs on iPad.

## Step 3: Backgammon

Assumed scope: standard rules, single games, no doubling cube, no match scoring.

### 3a. Rules and board

- Rules in `game/backgammon.ts`: bar, bearing off, doubles, and the duty to use both dice (or the larger one).
- Dice: save a random seed as the game's `setup` (as Cờ Úp saves its shuffle) and derive each roll from it. Reload and replay then show the same rolls.
- One history entry per checker step, plus `pass` when nothing is legal. Reuse the Step 1 handling for one side moving several times.
- Undo only within the current turn, so a child cannot see the next roll and take a move back.
- Board: a separate component. Points, the bar and stacks do not fit the grid in `renderer.ts`.
- Two players works at the end of this PR.

### 3b. Computer opponent

- `wildbg` (MIT / Apache-2.0). It has wasm bindings but I found no published package, so we build it with `wasm-pack` from a pinned commit and fetch it as a release asset. This machine has Rust but not `wasm-pack` or the wasm target.
- The `main` branch networks are demo-sized. The `nets` branch has stronger ones, about 1.5 MB in total. Confirm their licence.
- Levels: `wildbg` ranks every legal turn, so lower levels pick weaker ones. Turn its choice into single steps.
- Hints yes. No accuracy score or move grades, because dice luck would mislead (as with Gomoku, hide them).

Done when: rule tests cover bar, bear-off, doubles and forced dice; replay matches the original game; `verify/backgammon.sh` passes.

## Checklist for every new game

- `types.ts` (`GAME_TYPES`), the game list in `app.html`, `url-config.ts`
- `game/index.ts` (`createGame`, `gameSetupOf`), `game/catalog.ts` (entry and which settings apply)
- `engine/manager.svelte.ts`, `packs.ts`, `info.ts`, `scripts/fetch-engines.mjs`, `third-party-licenses.mjs`
- `PlayPage.svelte`, `OpponentModal.svelte`, `GameArt.svelte`, `Icon.svelte`, `Replay.svelte`
- `analytics.ts` (`levelsBeaten`), the Progress page, backup import
- `i18n/en.ts` and `vi.ts`, `release-notes.json`, README
- A `scripts/verify/<game>.sh` area, then `check`, `lint`, `test`, `build`

`PlayPage.svelte` is over 4,400 lines with many per-game branches. Move per-game panels (hand tray, dice, disc counts) into their own components rather than adding to it.
