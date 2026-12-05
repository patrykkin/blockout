# Contributing to BLOCKOUT

Thanks for wanting to help. BLOCKOUT is a small project with one owner (a director / DP, not a programmer), so the rules are short and the changes are small.

## Found a bug or have an idea

Open an issue. For a bug say what you did, what you expected and what happened, with the app version or the date you used the hosted page, your system and, if you can, the `.blk` file. For an idea say what you are trying to get done on a real production; the owner decides what goes in.

Security problems: do not open a public issue. Write to ask@blockout.tools.

## Changing the code

1. **Issue first** for anything bigger than a small fix, so nobody builds something that will not be merged. The app is in a feature freeze until 1.0: bug fixes and polish are welcome, new features wait.
2. **One small pull request per change**, from a branch, to `main`.
3. **Checks must pass**: `npm install`, then `npm run check` (typecheck and tests). They also run on every pull request, with the end-to-end tests (`npm run e2e`, once: `npx playwright install chromium`).
4. **Follow the project rules** in [`AGENTS.md`](AGENTS.md); they are written for coding agents and hold for people too. The ones that matter most:
   - `src/model` is pure TypeScript and every function there has a test; a logic fix starts with a failing test.
   - Derived values are computed from the scene, never stored. Old `.blk` files must keep opening.
   - No new dependencies without asking in the issue first.
   - All text a user reads is English; the top-down drawing is called the overhead.
   - Colours come from `src/ui/tokens.css`, icons from `src/ui/icons.ts`.
5. **Say how to test it** in the pull request: numbered steps with the exact button or key and what should happen. The owner tests every change by hand before merging.

A change a user can see also gets a line in `CHANGELOG.md`.

## Licence of your contribution

BLOCKOUT is released under FSL-1.1-MIT (see [`LICENSE`](LICENSE)). By opening a pull request you confirm that:

- you wrote the contribution yourself, or have the right to submit it, and it contains no code under a licence that does not allow this (for example GPL or AGPL);
- you license your contribution under the MIT License to the project owner and to everyone who receives it.

This lets the project ship your work under FSL-1.1-MIT today and keeps the owner free to change the project's licence later. You keep the copyright to what you wrote. Each pull request has a tick box for this.

## What to expect

Pull requests are read for quality and safety, then tested by the owner. This is a spare-time project: an answer can take a while, and a "no" is about scope, not about you.
